import { getActiveModelId, PROVIDERS } from '../config/providers'
import type { AppSettings, ChatMessage, ProviderId } from '../types/chat'

export interface StreamOptions {
  settings: AppSettings
  messages: ChatMessage[]
  signal: AbortSignal
  onChunk: (delta: string) => void
}

function normalizeBaseUrl(url: string, fallback: string): string {
  const cleaned = (url || fallback).trim().replace(/\/+$/, '')
  return cleaned || fallback
}

async function readSseStream(
  response: Response,
  signal: AbortSignal,
  onData: (rawData: string) => void
): Promise<void> {
  if (!response.body) {
    throw new Error('伺服器未回傳串流內容。')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel()
        return
      }
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue
        if (trimmed.startsWith('data:')) {
          const payload = trimmed.slice(5).trim()
          if (payload === '[DONE]') return
          if (payload) onData(payload)
        }
      }
    }

    const tail = buffer.trim()
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim()
      if (payload && payload !== '[DONE]') onData(payload)
    }
  } finally {
    reader.releaseLock()
  }
}

async function parseHttpError(response: Response): Promise<string> {
  const status = response.status
  try {
    const text = await response.text()
    const json = JSON.parse(text)
    const msg =
      json?.error?.message ||
      json?.message ||
      (typeof json?.error === 'string' ? json.error : '')
    if (msg) return `HTTP ${status}：${msg}`
  } catch {
    // Fallback below
  }
  if (status === 401 || status === 403) {
    return `HTTP ${status}：API Key 無效或權限不足，請檢查設定。`
  }
  if (status === 429) {
    return 'HTTP 429：已達此模型速率或每日額度上限。建議點擊上方模型膠囊改切換至 Gemini 3.5/3.1 Flash-Lite 或 Gemma 4 繼續對話。'
  }
  return `HTTP ${status}：請求失敗（${response.statusText || '未知錯誤'}）`
}

async function streamGemini({
  settings,
  messages,
  signal,
  onChunk,
}: StreamOptions): Promise<void> {
  const cfg = settings.providers.gemini
  const model = getActiveModelId(settings, 'gemini')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.gemini.defaultBaseUrl)
  const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(
    model
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey.trim())}`

  const contents = messages
    .filter((m) => !m.isError && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }))

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: settings.temperature,
    },
  }

  if (settings.systemPrompt.trim()) {
    body.systemInstruction = {
      role: 'system',
      parts: [{ text: settings.systemPrompt.trim() }],
    }
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    throw new Error(await parseHttpError(response))
  }

  await readSseStream(response, signal, (rawData) => {
    try {
      const parsed = JSON.parse(rawData)
      const parts = parsed?.candidates?.[0]?.content?.parts
      if (Array.isArray(parts)) {
        for (const part of parts) {
          if (typeof part?.text === 'string' && part.text.length > 0) {
            onChunk(part.text)
          }
        }
      }
    } catch {
      // Ignore malformed partial JSON frames
    }
  })
}

async function streamOpenAI({
  settings,
  messages,
  signal,
  onChunk,
}: StreamOptions): Promise<void> {
  const cfg = settings.providers.openai
  const model = getActiveModelId(settings, 'openai')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.openai.defaultBaseUrl)
  const endpoint = `${baseUrl}/chat/completions`

  const apiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = []
  if (settings.systemPrompt.trim()) {
    apiMessages.push({ role: 'system', content: settings.systemPrompt.trim() })
  }
  for (const m of messages) {
    if (m.isError || !m.content.trim()) continue
    apiMessages.push({ role: m.role, content: m.content })
  }

  const isReasoningModel = /^o[134]/i.test(model)
  const payload: Record<string, unknown> = {
    model,
    messages: apiMessages,
    stream: true,
  }
  if (!isReasoningModel) {
    payload.temperature = settings.temperature
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
    },
    body: JSON.stringify(payload),
    signal,
  })

  if (!response.ok) {
    throw new Error(await parseHttpError(response))
  }

  await readSseStream(response, signal, (rawData) => {
    try {
      const parsed = JSON.parse(rawData)
      const delta = parsed?.choices?.[0]?.delta?.content
      if (typeof delta === 'string' && delta.length > 0) {
        onChunk(delta)
      }
    } catch {
      // Ignore malformed JSON frames
    }
  })
}

async function streamClaude({
  settings,
  messages,
  signal,
  onChunk,
}: StreamOptions): Promise<void> {
  const cfg = settings.providers.claude
  const model = getActiveModelId(settings, 'claude')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.claude.defaultBaseUrl)
  const endpoint = `${baseUrl}/v1/messages`

  const apiMessages = messages
    .filter((m) => !m.isError && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role,
      content: m.content,
    }))

  const payload: Record<string, unknown> = {
    model,
    max_tokens: 4096,
    temperature: Math.min(1, Math.max(0, settings.temperature)),
    stream: true,
    messages: apiMessages,
  }

  if (settings.systemPrompt.trim()) {
    payload.system = settings.systemPrompt.trim()
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey.trim(),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(payload),
    signal,
  })

  if (!response.ok) {
    throw new Error(await parseHttpError(response))
  }

  await readSseStream(response, signal, (rawData) => {
    try {
      const parsed = JSON.parse(rawData)
      if (parsed?.type === 'content_block_delta' && parsed?.delta?.type === 'text_delta') {
        const text = parsed.delta.text
        if (typeof text === 'string' && text.length > 0) {
          onChunk(text)
        }
      }
    } catch {
      // Ignore malformed frames
    }
  })
}

function buildDemoReply(prompt: string, provider: ProviderId, model: string): string {
  const providerName = PROVIDERS[provider].name
  const trimmed = prompt.trim()

  if (/程式碼|typescript|fetch|code|程式|除錯|函式/i.test(trimmed)) {
    return `目前為 **體驗模式**（模擬 ${providerName} / \`${model}\` 回應）。以下示範手機端程式碼區塊與一鍵複製效果：

\`\`\`ts
export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries = 3,
  timeoutMs = 8000
): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(url, { ...options, signal: controller.signal })
      if (res.ok || attempt === retries) return res
    } finally {
      clearTimeout(timer)
    }
    await new Promise((r) => setTimeout(r, 400 * 2 ** attempt))
  }
  throw new Error('Request failed after retries')
}
\`\`\`

> 若要獲得真實的 AI 即時串流回覆，請點擊右上角 **設定** 填入您的 Gemini、OpenAI 或 Claude API Key。`
  }

  if (/會議|模板|待辦|summary|筆記/i.test(trimmed)) {
    return `目前為 **體驗模式**（模擬 ${providerName} / \`${model}\` 回應）。這是一份適合手機檢視的會議記錄範本：

### 會議重點摘要
- **主題**：行動版 AI 助手第一版開發進度
- **關鍵決議**：優先支援 PWA 安裝、多模型切換與本地安全儲存 API Key

| 待辦項目 | 負責人 | 預計完成 |
| --- | --- | --- |
| 串接 Gemini / OpenAI / Claude API | 前端 | 週三 |
| 測試 iOS Safari 加入主畫面 | QA | 週五 |

> 點擊右上角 **設定** 填入自己的 API Key，即可切換為真實 AI 對話。`
  }

  return `已收到您的訊息：「${trimmed.slice(0, 80)}${trimmed.length > 80 ? '…' : ''}」

目前正使用 **體驗模式**（目標模型：**${providerName}** · \`${model}\`）。

您可以直接體驗：
1. **即時串流輸出**與隨時中斷生成
2. **多模型快速切換**：點擊上方模型膠囊即可在 Gemini、OpenAI、Claude 間切換
3. **加入手機主畫面 (PWA)**：在手機瀏覽器選擇「加入主畫面」，即可獲得接近原生 App 的全螢幕體驗

若要啟用真實 AI 回答，請點擊右上角 **設定圖示** 填入您的 API Key（僅安全儲存於本機瀏覽器 ` + '`localStorage`' + `）。`
}

async function streamDemo({
  settings,
  messages,
  signal,
  onChunk,
}: StreamOptions): Promise<void> {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')
  const model = getActiveModelId(settings)
  const fullText = buildDemoReply(lastUser?.content ?? '', settings.activeProvider, model)

  // Stream 2-5 characters per tick for smooth tactile pacing
  let index = 0
  while (index < fullText.length) {
    if (signal.aborted) return
    const step = Math.min(fullText.length - index, 3 + Math.floor(Math.random() * 4))
    onChunk(fullText.slice(index, index + step))
    index += step
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 18)
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          resolve()
        },
        { once: true }
      )
    })
  }
}

export function shouldUseDemoMode(settings: AppSettings): boolean {
  const activeKey = settings.providers[settings.activeProvider].apiKey.trim()
  return !activeKey && settings.demoMode
}

export async function streamChatResponse(options: StreamOptions): Promise<{ isDemo: boolean }> {
  const { settings } = options
  const activeProvider = settings.activeProvider
  const apiKey = settings.providers[activeProvider].apiKey.trim()

  if (!apiKey) {
    if (settings.demoMode) {
      await streamDemo(options)
      return { isDemo: true }
    }
    throw new Error(
      `尚未設定 ${PROVIDERS[activeProvider].name} 的 API Key。請點擊右上角「設定」填入 API Key，或開啟「體驗模式」。`
    )
  }

  switch (activeProvider) {
    case 'gemini':
      await streamGemini(options)
      break
    case 'openai':
      await streamOpenAI(options)
      break
    case 'claude':
      await streamClaude(options)
      break
  }

  return { isDemo: false }
}

export async function testProviderConnection(
  settings: AppSettings,
  providerId: ProviderId
): Promise<{ ok: boolean; message: string }> {
  const cfg = settings.providers[providerId]
  const apiKey = cfg.apiKey.trim()
  if (!apiKey) {
    return { ok: false, message: '請先輸入 API Key 再進行測試。' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)

  try {
    let received = ''
    const tempSettings: AppSettings = {
      ...settings,
      activeProvider: providerId,
      demoMode: false,
      systemPrompt: 'Reply with OK only.',
    }
    const testMessage: ChatMessage = {
      id: 'conn-test',
      role: 'user',
      content: 'Say OK',
      createdAt: Date.now(),
    }

    await streamChatResponse({
      settings: tempSettings,
      messages: [testMessage],
      signal: controller.signal,
      onChunk: (delta) => {
        received += delta
      },
    })

    return {
      ok: true,
      message: `連線成功！已收到 ${PROVIDERS[providerId].shortName} 回應（${received.trim().slice(0, 32) || 'OK'}）。`,
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, message: '連線逾時，請檢查網路或 Base URL 設定。' }
    }
    const msg = err instanceof Error ? err.message : '未知錯誤'
    return { ok: false, message: msg }
  } finally {
    clearTimeout(timer)
  }
}

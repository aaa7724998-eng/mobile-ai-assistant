import { getActiveModelId, PROVIDERS } from '../config/providers'
import type { AppSettings, ChatMessage, ProviderId, TokenUsage } from '../types/chat'
import { estimateTokens } from '../utils/tokens'
import {
  type AgentContext,
  type AgentToolSpec,
  buildAgentSystemPrompt,
  executeAgentTool,
  getAgentToolSpecs,
} from './agentHarness'
import { recordApiUsage } from './usageTracker'

export interface StreamOptions {
  settings: AppSettings
  messages: ChatMessage[]
  signal: AbortSignal
  onChunk: (delta: string) => void
  agent?: AgentContext
  isBackground?: boolean
}

const MAX_TOOL_ROUNDS = 3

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

function toGeminiSchema(tool: AgentToolSpec) {
  const properties: Record<string, unknown> = {}
  for (const [key, prop] of Object.entries(tool.parameters.properties)) {
    properties[key] = {
      type: prop.type.toUpperCase(),
      description: prop.description,
      ...(prop.enum ? { enum: prop.enum } : {}),
    }
  }
  return {
    name: tool.name,
    description: tool.description,
    parameters: {
      type: 'OBJECT',
      properties,
      required: tool.parameters.required,
    },
  }
}

async function streamGemini({
  settings,
  messages,
  signal,
  onChunk,
  agent,
  isBackground,
}: StreamOptions): Promise<void> {
  const cfg = settings.providers.gemini
  const model = getActiveModelId(settings, 'gemini')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.gemini.defaultBaseUrl)
  const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(
    model
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey.trim())}`

  const systemText = buildAgentSystemPrompt(settings.systemPrompt, agent)
  const toolSpecs = getAgentToolSpecs(agent)

  const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = messages
    .filter((m) => !m.isError && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }))

  let useTools = toolSpecs.length > 0

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: settings.temperature,
      },
    }

    if (systemText) {
      body.systemInstruction = {
        role: 'system',
        parts: [{ text: systemText }],
      }
    }

    if (useTools && agent && round < MAX_TOOL_ROUNDS) {
      body.tools = [{ functionDeclarations: toolSpecs.map(toGeminiSchema) }]
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })

    if (!response.ok) {
      // Graceful fallback if a specific model (e.g. legacy or custom) rejects function calling
      if (useTools && response.status === 400 && round === 0) {
        useTools = false
        continue
      }
      throw new Error(await parseHttpError(response))
    }

    const rawModelParts: Array<Record<string, unknown>> = []
    const functionCalls: Array<{ name: string; args: Record<string, unknown> }> = []
    let roundText = ''
    let reportedUsage: TokenUsage | null = null

    await readSseStream(response, signal, (rawData) => {
      try {
        const parsed = JSON.parse(rawData)
        if (parsed?.usageMetadata) {
          const u = parsed.usageMetadata
          const promptTokens = Number(u.promptTokenCount ?? 0)
          const outputTokens = Number(u.candidatesTokenCount ?? 0)
          const thinkingTokens = Number(u.thoughtsTokenCount ?? 0)
          const totalTokens = Number(
            u.totalTokenCount ?? promptTokens + outputTokens + thinkingTokens
          )
          reportedUsage = { promptTokens, outputTokens, thinkingTokens, totalTokens }
        }

        const parts = parsed?.candidates?.[0]?.content?.parts
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (!part || typeof part !== 'object') continue
            rawModelParts.push(part as Record<string, unknown>)

            if (typeof part.text === 'string' && part.text.length > 0 && !part.thought) {
              roundText += part.text
              onChunk(part.text)
            }
            if (part.functionCall && typeof part.functionCall.name === 'string') {
              functionCalls.push({
                name: part.functionCall.name,
                args: (part.functionCall.args as Record<string, unknown>) || {},
              })
            }
          }
        }
      } catch {
        // Ignore malformed partial JSON frames
      }
    })

    const finalUsage: TokenUsage = reportedUsage ?? {
      promptTokens: estimateTokens(systemText + JSON.stringify(contents)),
      outputTokens: estimateTokens(roundText),
      thinkingTokens: 0,
      totalTokens:
        estimateTokens(systemText + JSON.stringify(contents)) + estimateTokens(roundText),
      isEstimated: true,
    }
    recordApiUsage({ provider: 'gemini', model, usage: finalUsage, isBackground })

    if (functionCalls.length === 0 || !agent || signal.aborted) {
      return
    }

    // Preserve exact model parts (including thoughtSignature for Gemini 3.x)
    contents.push({
      role: 'model',
      parts: rawModelParts,
    })

    const toolResponseParts = functionCalls.map((fc) => {
      const result = executeAgentTool(fc.name, fc.args, agent)
      return {
        functionResponse: {
          name: fc.name,
          response: result,
        },
      }
    })

    contents.push({
      role: 'user',
      parts: toolResponseParts,
    })
  }
}

async function streamOpenAI({
  settings,
  messages,
  signal,
  onChunk,
  agent,
  isBackground,
}: StreamOptions): Promise<void> {
  const cfg = settings.providers.openai
  const model = getActiveModelId(settings, 'openai')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.openai.defaultBaseUrl)
  const endpoint = `${baseUrl}/chat/completions`

  const systemText = buildAgentSystemPrompt(settings.systemPrompt, agent)
  const toolSpecs = getAgentToolSpecs(agent)
  const isReasoningModel = /^o[134]/i.test(model)
  const supportsStreamUsage = /openai\.com|groq\.com|openrouter\.ai/i.test(baseUrl)

  const apiMessages: Array<Record<string, unknown>> = []
  if (systemText) {
    apiMessages.push({ role: 'system', content: systemText })
  }
  for (const m of messages) {
    if (m.isError || !m.content.trim()) continue
    apiMessages.push({ role: m.role, content: m.content })
  }

  let useTools = toolSpecs.length > 0

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const payload: Record<string, unknown> = {
      model,
      messages: apiMessages,
      stream: true,
    }
    if (supportsStreamUsage) {
      payload.stream_options = { include_usage: true }
    }
    if (!isReasoningModel) {
      payload.temperature = settings.temperature
    }
    if (useTools && agent && round < MAX_TOOL_ROUNDS) {
      payload.tools = toolSpecs.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }))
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
      if (useTools && response.status === 400 && round === 0) {
        useTools = false
        continue
      }
      throw new Error(await parseHttpError(response))
    }

    let roundText = ''
    let reportedUsage: TokenUsage | null = null
    const toolCallMap = new Map<
      number,
      { id: string; name: string; argumentsText: string }
    >()

    await readSseStream(response, signal, (rawData) => {
      try {
        const parsed = JSON.parse(rawData)
        if (parsed?.usage) {
          const promptTokens = Number(parsed.usage.prompt_tokens ?? 0)
          const outputTokens = Number(parsed.usage.completion_tokens ?? 0)
          const totalTokens = Number(parsed.usage.total_tokens ?? promptTokens + outputTokens)
          reportedUsage = { promptTokens, outputTokens, thinkingTokens: 0, totalTokens }
        }

        const delta = parsed?.choices?.[0]?.delta
        if (!delta) return

        if (typeof delta.content === 'string' && delta.content.length > 0) {
          roundText += delta.content
          onChunk(delta.content)
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = typeof tc.index === 'number' ? tc.index : 0
            const existing = toolCallMap.get(idx) ?? {
              id: tc.id || `call_${round}_${idx}`,
              name: '',
              argumentsText: '',
            }
            if (tc.id) existing.id = tc.id
            if (tc.function?.name) existing.name += tc.function.name
            if (tc.function?.arguments) existing.argumentsText += tc.function.arguments
            toolCallMap.set(idx, existing)
          }
        }
      } catch {
        // Ignore malformed JSON frames
      }
    })

    const finalUsage: TokenUsage = reportedUsage ?? {
      promptTokens: estimateTokens(JSON.stringify(apiMessages)),
      outputTokens: estimateTokens(roundText),
      thinkingTokens: 0,
      totalTokens: estimateTokens(JSON.stringify(apiMessages)) + estimateTokens(roundText),
      isEstimated: true,
    }
    recordApiUsage({ provider: 'openai', model, usage: finalUsage, isBackground })

    const calls = [...toolCallMap.values()].filter((c) => c.name)
    if (calls.length === 0 || !agent || signal.aborted) {
      return
    }

    apiMessages.push({
      role: 'assistant',
      content: roundText || null,
      tool_calls: calls.map((c) => ({
        id: c.id,
        type: 'function',
        function: {
          name: c.name,
          arguments: c.argumentsText || '{}',
        },
      })),
    })

    for (const c of calls) {
      let parsedArgs: Record<string, unknown> = {}
      try {
        parsedArgs = JSON.parse(c.argumentsText || '{}') as Record<string, unknown>
      } catch {
        parsedArgs = {}
      }
      const result = executeAgentTool(c.name, parsedArgs, agent)
      apiMessages.push({
        role: 'tool',
        tool_call_id: c.id,
        content: JSON.stringify(result),
      })
    }
  }
}

async function streamClaude({
  settings,
  messages,
  signal,
  onChunk,
  agent,
  isBackground,
}: StreamOptions): Promise<void> {
  const cfg = settings.providers.claude
  const model = getActiveModelId(settings, 'claude')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.claude.defaultBaseUrl)
  const endpoint = `${baseUrl}/v1/messages`

  const systemText = buildAgentSystemPrompt(settings.systemPrompt, agent)
  const toolSpecs = getAgentToolSpecs(agent)

  const apiMessages: Array<Record<string, unknown>> = messages
    .filter((m) => !m.isError && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role,
      content: m.content,
    }))

  let useTools = toolSpecs.length > 0

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const payload: Record<string, unknown> = {
      model,
      max_tokens: 4096,
      temperature: Math.min(1, Math.max(0, settings.temperature)),
      stream: true,
      messages: apiMessages,
    }

    if (systemText) {
      payload.system = systemText
    }
    if (useTools && agent && round < MAX_TOOL_ROUNDS) {
      payload.tools = toolSpecs.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }))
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
      if (useTools && response.status === 400 && round === 0) {
        useTools = false
        continue
      }
      throw new Error(await parseHttpError(response))
    }

    let roundText = ''
    let inputTokens = 0
    let outputTokens = 0
    let sawUsage = false
    const toolUses: Array<{ id: string; name: string; inputJson: string }> = []
    let activeToolIndex = -1

    await readSseStream(response, signal, (rawData) => {
      try {
        const parsed = JSON.parse(rawData)
        if (parsed?.type === 'message_start' && parsed?.message?.usage) {
          inputTokens = Number(parsed.message.usage.input_tokens ?? 0)
          sawUsage = true
        } else if (parsed?.type === 'message_delta' && parsed?.usage) {
          outputTokens = Number(parsed.usage.output_tokens ?? outputTokens)
          sawUsage = true
        } else if (
          parsed?.type === 'content_block_start' &&
          parsed?.content_block?.type === 'tool_use'
        ) {
          toolUses.push({
            id: parsed.content_block.id || `toolu_${round}_${toolUses.length}`,
            name: parsed.content_block.name || '',
            inputJson: '',
          })
          activeToolIndex = toolUses.length - 1
        } else if (parsed?.type === 'content_block_stop') {
          activeToolIndex = -1
        } else if (parsed?.type === 'content_block_delta') {
          if (parsed?.delta?.type === 'text_delta' && typeof parsed.delta.text === 'string') {
            roundText += parsed.delta.text
            onChunk(parsed.delta.text)
          } else if (
            parsed?.delta?.type === 'input_json_delta' &&
            activeToolIndex >= 0 &&
            typeof parsed.delta.partial_json === 'string'
          ) {
            toolUses[activeToolIndex].inputJson += parsed.delta.partial_json
          }
        }
      } catch {
        // Ignore malformed frames
      }
    })

    const finalUsage: TokenUsage = sawUsage
      ? {
          promptTokens: inputTokens,
          outputTokens,
          thinkingTokens: 0,
          totalTokens: inputTokens + outputTokens,
        }
      : {
          promptTokens: estimateTokens(systemText + JSON.stringify(apiMessages)),
          outputTokens: estimateTokens(roundText),
          thinkingTokens: 0,
          totalTokens:
            estimateTokens(systemText + JSON.stringify(apiMessages)) + estimateTokens(roundText),
          isEstimated: true,
        }
    recordApiUsage({ provider: 'claude', model, usage: finalUsage, isBackground })

    if (toolUses.length === 0 || !agent || signal.aborted) {
      return
    }

    const assistantBlocks: Array<Record<string, unknown>> = []
    if (roundText) {
      assistantBlocks.push({ type: 'text', text: roundText })
    }
    const toolResults: Array<Record<string, unknown>> = []

    for (const tu of toolUses) {
      let inputObj: Record<string, unknown> = {}
      try {
        inputObj = JSON.parse(tu.inputJson || '{}') as Record<string, unknown>
      } catch {
        inputObj = {}
      }
      assistantBlocks.push({
        type: 'tool_use',
        id: tu.id,
        name: tu.name,
        input: inputObj,
      })
      const result = executeAgentTool(tu.name, inputObj, agent)
      toolResults.push({
        type: 'tool_result',
        tool_use_id: tu.id,
        content: JSON.stringify(result),
      })
    }

    apiMessages.push({ role: 'assistant', content: assistantBlocks })
    apiMessages.push({ role: 'user', content: toolResults })
  }
}

function buildDemoReply(
  prompt: string,
  provider: ProviderId,
  model: string,
  agent?: AgentContext
): string {
  const providerName = PROVIDERS[provider].name
  const trimmed = prompt.trim()

  // Simulate real Agent Memory tool call in Demo mode
  if (agent?.autoMemory && /^(請)?記住|幫我記住|以後請/i.test(trimmed)) {
    const cleaned = trimmed.replace(/^(請)?(幫我)?記住[：:\s]*/i, '').trim()
    if (cleaned) {
      const result = executeAgentTool(
        'save_memory',
        { content: cleaned, category: 'preference', tier: 'core' },
        agent
      )
      const compactCode = typeof result.compact === 'string' ? result.compact : ''
      return `沒問題！我已經將這項偏好寫入您的本機高密度記憶：

- **人類可讀**：${cleaned}
- **API 壓縮電報碼**：\`${compactCode}\`（僅送壓縮碼給模型，省下 60%+ token）

之後開全新對話也會自動套用。點下方 **記憶標籤** 可切換「核心常駐／封存按需」或執行「一鍵 AI 壓縮整併」。`
    }
  }

  // Simulate archival memory lookup in Demo mode
  if (
    agent &&
    agent.memories.some((m) => m.tier === 'archival') &&
    /之前|記得|專案|備忘|紀錄|筆記|封存/i.test(trimmed)
  ) {
    executeAgentTool('search_memory', { query: trimmed.slice(0, 24) }, agent)
  }

  // Simulate Progressive Disclosure Skill loading in Demo mode
  if (agent?.enableSkills && !agent.pinnedSkillId) {
    if (/英文|翻譯|郵件|潤飾/i.test(trimmed)) {
      executeAgentTool('load_skill', { skill_id: 'english-polish' }, agent)
    } else if (/會議|模板|待辦|筆記|整理/i.test(trimmed)) {
      executeAgentTool('load_skill', { skill_id: 'note-structurer' }, agent)
    } else if (/程式碼|typescript|code|除錯|函式/i.test(trimmed)) {
      executeAgentTool('load_skill', { skill_id: 'code-reviewer' }, agent)
    } else if (/旅遊|行程|京都|旅行/i.test(trimmed)) {
      executeAgentTool('load_skill', { skill_id: 'trip-planner' }, agent)
    }
  }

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

> 若要獲得真實的 AI 即時串流回覆，請點擊右上角 **設定** 填入您的 API Key。`
  }

  if (/會議|模板|待辦|summary|筆記/i.test(trimmed)) {
    return `目前為 **體驗模式**（模擬 ${providerName} / \`${model}\` 回應）。這是一份適合手機檢視的會議記錄範本：

### 會議重點摘要
- **主題**：行動版 AI 助手記憶與技能系統升級
- **關鍵決議**：導入本機 \`MEMORY.md\` 自動記憶與 \`SKILL.md\` 漸進式載入

| 待辦項目 | 負責人 | 預計完成 |
| --- | --- | --- |
| 測試 AI 自動記憶與技能觸發 | 自己 | 今天 |
| 加入手機主畫面安裝 PWA | 自己 | 今天 |

> 試著輸入「**記住我喜歡條列式簡潔回答**」就能立刻體驗 AI 自動寫入記憶！`
  }

  return `已收到您的訊息：「${trimmed.slice(0, 80)}${trimmed.length > 80 ? '…' : ''}」

目前正使用 **體驗模式**（目標模型：**${providerName}** · \`${model}\`）。

您可以直接體驗 2026 Agent 新能力：
1. **自動長期記憶**：試著說「**記住我是前端工程師，偏好簡短回答**」，AI 會自動寫入本機 \`MEMORY.md\`
2. **漸進式 Skills**：點擊輸入框左側的 **技能** 按鈕（或輸入 \`/\`）快速套用，或讓 AI 依情境自動載入 \`SKILL.md\`
3. **自訂 API Key**：點擊右上角 **設定** 填入 Google AI Studio Key，立即啟用真實串流對話。`
}

async function streamDemo({
  settings,
  messages,
  signal,
  onChunk,
  agent,
}: StreamOptions): Promise<void> {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')
  const model = getActiveModelId(settings)
  const fullText = buildDemoReply(lastUser?.content ?? '', settings.activeProvider, model, agent)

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

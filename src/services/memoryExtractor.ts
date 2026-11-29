import type {
  AppSettings,
  ChatMessage,
  MemoryCategory,
  MemoryItem,
  MemoryTier,
} from '../types/chat'
import { buildFallbackCompact, type SaveMemoryPayload } from './agentHarness'
import { shouldUseDemoMode, streamChatResponse } from './aiClient'

export interface ExtractionResult {
  newMemories: SaveMemoryPayload[]
  conversationSummary?: string
}

const TRIVIAL_USER_REGEX =
  /^(你好|嗨|哈囉|早安|晚安|謝謝|感謝|ok|okay|好|好的|對|沒錯|嗯|知道了|收到|測試|test|hi|hello|hey|你知道我.*名字嗎|你記得.*嗎|你會做什麼)[?？!！。~\s]*$/i

export function shouldRunBackgroundExtract(userText: string): boolean {
  const clean = userText.trim()
  if (clean.length < 6) return false
  if (TRIVIAL_USER_REGEX.test(clean)) return false
  return true
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.trim()
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : cleaned
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function extractLocallyForDemo(
  userText: string,
  existingMemories: MemoryItem[]
): ExtractionResult {
  const clean = userText.trim()
  const newMemories: SaveMemoryPayload[] = []

  const alreadyHas = (sub: string) =>
    existingMemories.some((m) => m.content.toLowerCase().includes(sub.toLowerCase()))

  if (/我想(?:要)?(?:寫|做|開發|打造)/.test(clean) && !alreadyHas(clean.slice(0, 12))) {
    const trimmed = clean.length > 42 ? `${clean.slice(0, 42)}…` : clean
    newMemories.push({
      content: `使用者目標：${trimmed}`,
      compact: buildFallbackCompact(trimmed, 'project'),
      category: 'project',
      tier: 'archival',
    })
  }

  return {
    newMemories,
    conversationSummary: clean.length > 48 ? `${clean.slice(0, 48)}…` : clean,
  }
}

/**
 * Quiet background extractor inspired by Mem0 / Letta companion agents.
 * Runs AFTER the main assistant reply finishes (zero added latency to chat),
 * extracting any durable personal facts/goals/events the main turn missed,
 * plus producing a crisp 1-line episodic summary for cross-chat recall.
 */
export async function runBackgroundMemoryExtractor(params: {
  settings: AppSettings
  userMessage: string
  assistantMessage: string
  existingMemories: MemoryItem[]
  previousSummary?: string
}): Promise<ExtractionResult> {
  const { settings, userMessage, assistantMessage, existingMemories, previousSummary } = params

  if (!shouldRunBackgroundExtract(userMessage)) {
    return { newMemories: [] }
  }

  if (shouldUseDemoMode(settings)) {
    return extractLocallyForDemo(userMessage, existingMemories)
  }

  const existingList =
    existingMemories.length > 0
      ? existingMemories.map((m) => `- ${m.content} (${m.compact || ''})`).join('\n')
      : '（無）'

  const prompt = `你是 AI 朋友的「背景記憶萃取器」。請分析剛剛這一輪對話，輸出一個 JSON 物件：

{
  "memories": [
    {
      "content": "給使用者看的精簡繁中一句話（僅記真正值得長期記住的新資訊：姓名、個性喜好、長期目標、正在做的專案、重要生活事件或情緒脈絡；若沒有新資訊則回傳空陣列 []）",
      "compact": "給模型看的精簡英文 key=value（<=48字元，鍵名明確完整，如 user_name=cris、goal=friend-ai-agent、focus=agent-memory，禁止單字母鍵名與 Emoji）",
      "category": "preference | profile | project | note",
      "tier": "core（名字/風格/核心身分，極少數）| archival（目標/專案/事件/細節，預設用這個）"
    }
  ],
  "summary": "用 1 句極精簡繁體中文（<= 35 字）更新這個聊天室目前聊的核心主題（給未來其他聊天室當回憶索引）"
}

嚴格規則：
1. 若「既有記憶」已經包含相同意思，絕對不要重複輸出。
2. 一般知識問答或客套話不要記進 memories（memories 回傳 []），但仍可更新 summary。
3. 只輸出合法 JSON 物件，不要加任何說明文字。

既有記憶：
${existingList}

先前聊天室摘要：
${previousSummary || '（尚無）'}

使用者剛說：
${userMessage.slice(0, 800)}

AI 剛回覆：
${assistantMessage.slice(0, 600)}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 18000)

  try {
    let rawOutput = ''
    const tempSettings: AppSettings = {
      ...settings,
      temperature: 0.1,
      systemPrompt:
        'You are a silent memory extraction engine. Output ONLY a single valid JSON object with no markdown fences or extra prose.',
    }
    const msg: ChatMessage = {
      id: 'bg-extract',
      role: 'user',
      content: prompt,
      createdAt: Date.now(),
    }

    await streamChatResponse({
      settings: tempSettings,
      messages: [msg],
      signal: controller.signal,
      isBackground: true,
      onChunk: (delta) => {
        rawOutput += delta
      },
    })

    const parsed = parseJsonObject(rawOutput)
    if (!parsed) return { newMemories: [] }

    const validCats: MemoryCategory[] = ['preference', 'profile', 'project', 'note']
    const rawMems = Array.isArray(parsed.memories) ? parsed.memories : []
    const newMemories: SaveMemoryPayload[] = []

    for (const item of rawMems.slice(0, 3)) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const content = typeof rec.content === 'string' ? rec.content.trim() : ''
      if (!content) continue

      const category: MemoryCategory = validCats.includes(rec.category as MemoryCategory)
        ? (rec.category as MemoryCategory)
        : 'note'
      const tier: MemoryTier = rec.tier === 'core' ? 'core' : 'archival'
      const rawCompact = typeof rec.compact === 'string' ? rec.compact.trim() : ''
      const compact =
        rawCompact && !/^[A-Z]:/.test(rawCompact)
          ? rawCompact
          : buildFallbackCompact(content, category)

      newMemories.push({ content, compact, category, tier })
    }

    const conversationSummary =
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim().slice(0, 60)
        : undefined

    return { newMemories, conversationSummary }
  } catch {
    // Silent background failure should never disturb the user's chat
    return { newMemories: [] }
  } finally {
    clearTimeout(timer)
  }
}

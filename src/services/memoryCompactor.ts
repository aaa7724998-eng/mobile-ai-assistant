import type {
  AppSettings,
  ChatMessage,
  MemoryCategory,
  MemoryItem,
  MemoryTier,
} from '../types/chat'
import { estimateMemoryTokenStats } from '../utils/tokens'
import { buildFallbackCompact } from './agentHarness'
import { shouldUseDemoMode, streamChatResponse } from './aiClient'

export interface ConsolidationResult {
  memories: MemoryItem[]
  beforeCount: number
  afterCount: number
  beforeInjectedTokens: number
  afterInjectedTokens: number
  isDemo: boolean
}

interface RawConsolidatedEntry {
  content?: string
  compact?: string
  category?: string
  tier?: string
}

function createCompactId(index: number): string {
  return `mem-${Date.now().toString(36).slice(-4)}${index}`
}

function normalizeEntries(raw: RawConsolidatedEntry[]): MemoryItem[] {
  const validCats: MemoryCategory[] = ['preference', 'profile', 'project', 'note']
  const now = Date.now()
  const out: MemoryItem[] = []
  const seen = new Set<string>()

  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i]
    const content = (entry.content || '').trim()
    if (!content) continue
    const key = content.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const category: MemoryCategory = validCats.includes(entry.category as MemoryCategory)
      ? (entry.category as MemoryCategory)
      : 'note'
    const tier: MemoryTier = entry.tier === 'archival' ? 'archival' : 'core'
    const compact = (entry.compact || '').trim() || buildFallbackCompact(content, category)

    out.push({
      id: createCompactId(i),
      content,
      compact,
      category,
      tier,
      source: 'agent',
      createdAt: now,
      updatedAt: now,
    })
  }

  return out
}

function extractJsonArray(text: string): RawConsolidatedEntry[] | null {
  const cleaned = text.trim()
  // Strip markdown fences if present
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : cleaned
  const start = candidate.indexOf('[')
  const end = candidate.lastIndexOf(']')
  if (start === -1 || end === -1 || end <= start) return null

  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1))
    return Array.isArray(parsed) ? (parsed as RawConsolidatedEntry[]) : null
  } catch {
    return null
  }
}

function consolidateLocally(memories: MemoryItem[]): MemoryItem[] {
  // Group identical/overlapping categories in demo mode and generate compact ASCII KV codes
  const seen = new Set<string>()
  const result: MemoryItem[] = []
  let coreUsed = 0

  for (const m of memories) {
    const norm = m.content.trim().toLowerCase()
    if (!norm || seen.has(norm)) continue
    seen.add(norm)

    const shouldBeCore =
      (m.category === 'preference' || m.category === 'profile') && coreUsed < 5
    const tier: MemoryTier = shouldBeCore ? 'core' : 'archival'
    if (tier === 'core') coreUsed++

    result.push({
      ...m,
      compact: m.compact?.trim() || buildFallbackCompact(m.content, m.category),
      tier,
      updatedAt: Date.now(),
    })
  }

  return result
}

export async function consolidateMemories(
  settings: AppSettings,
  memories: MemoryItem[]
): Promise<ConsolidationResult> {
  const beforeStats = estimateMemoryTokenStats(memories, settings.compactMemory)

  if (memories.length === 0) {
    return {
      memories: [],
      beforeCount: 0,
      afterCount: 0,
      beforeInjectedTokens: 0,
      afterInjectedTokens: 0,
      isDemo: shouldUseDemoMode(settings),
    }
  }

  if (shouldUseDemoMode(settings)) {
    const next = consolidateLocally(memories)
    const afterStats = estimateMemoryTokenStats(next, true)
    return {
      memories: next,
      beforeCount: memories.length,
      afterCount: next.length,
      beforeInjectedTokens: beforeStats.injectedTokens,
      afterInjectedTokens: afterStats.injectedTokens,
      isDemo: true,
    }
  }

  const inputPayload = memories.map((m) => ({
    category: m.category,
    tier: m.tier,
    content: m.content,
    compact: m.compact || '',
  }))

  const prompt = `請幫我整併並極致壓縮以下個人記憶清單，目標是「零資訊流失、最低 token 消耗」：

規則：
1. 合併重複、重疊或同主題的記憶條目，刪除已矛盾或過時的項目。
2. 每條輸出 4 個欄位：
   - "content"：給人類看的精簡繁體中文一句話。
   - "compact"：給 LLM 看的精簡且語意明確的英文 key=value（<= 48 字元，使用完整英文鍵名如 user_name=cris、style=concise,bullets、role=dev、project=PocketAI，禁止單字母縮寫與 Emoji）。
   - "category"：只能是 "preference" | "profile" | "project" | "note"。
   - "tier"：只把最關鍵、幾乎每次對話都用得到的語言/風格/身分（最多 5 條）設為 "core"；其餘專案細節、備忘、特定事件一律設為 "archival"。
3. 只回傳合法的 JSON 陣列，不要任何額外解釋文字。

待整併記憶：
${JSON.stringify(inputPayload, null, 2)}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30000)

  try {
    let rawOutput = ''
    const tempSettings: AppSettings = {
      ...settings,
      temperature: 0.2,
      systemPrompt:
        'You are a memory consolidation engine. Output ONLY a valid JSON array with no markdown or extra commentary.',
    }
    const msg: ChatMessage = {
      id: 'mem-consolidate',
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

    const parsed = extractJsonArray(rawOutput)
    if (!parsed || parsed.length === 0) {
      throw new Error('AI 回傳的整併格式無法解析，已保留原本記憶。')
    }

    const normalized = normalizeEntries(parsed)
    if (normalized.length === 0) {
      throw new Error('整併結果為空，已保留原本記憶。')
    }

    const afterStats = estimateMemoryTokenStats(normalized, true)
    return {
      memories: normalized,
      beforeCount: memories.length,
      afterCount: normalized.length,
      beforeInjectedTokens: beforeStats.injectedTokens,
      afterInjectedTokens: afterStats.injectedTokens,
      isDemo: false,
    }
  } finally {
    clearTimeout(timer)
  }
}

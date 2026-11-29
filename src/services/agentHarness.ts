import { MEMORY_CATEGORY_LABELS } from '../config/skills'
import type {
  AgentActivity,
  AgentSkill,
  MemoryCategory,
  MemoryItem,
  MemoryTier,
} from '../types/chat'

export interface AgentToolSpec {
  name: 'load_skill' | 'save_memory' | 'delete_memory' | 'search_memory'
  description: string
  parameters: {
    type: 'object'
    properties: Record<
      string,
      {
        type: 'string'
        description: string
        enum?: string[]
      }
    >
    required: string[]
  }
}

export interface SaveMemoryPayload {
  content: string
  compact?: string
  category: MemoryCategory
  tier: MemoryTier
}

export interface AgentContext {
  memories: MemoryItem[]
  skills: AgentSkill[]
  pinnedSkillId?: string | null
  autoMemory: boolean
  compactMemory: boolean
  enableSkills: boolean
  onSaveMemory: (payload: SaveMemoryPayload) => MemoryItem
  onDeleteMemory: (memoryId: string) => boolean
  onActivity: (activity: AgentActivity) => void
}

function createActivityId(): string {
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

const CATEGORY_PREFIX: Record<MemoryCategory, string> = {
  preference: 'style',
  profile: 'profile',
  project: 'project',
  note: 'note',
}

/**
 * Lightweight local fallback compactor when a model omits the `compact` field
 * or when running in Demo mode. Uses explicit self-explanatory English keys
 * (e.g. name=cris, style=concise,bullets) so lightweight models never misread them.
 */
export function buildFallbackCompact(content: string, category: MemoryCategory): string {
  // Detect user name patterns first
  const nameMatch = content.match(/(?:名字是|叫|稱呼我(?:為)?|我是)\s*([A-Za-z0-9_\u4e00-\u9fff-]{1,20})/)
  if (category === 'profile' && nameMatch?.[1]) {
    return `user_name=${nameMatch[1]}`
  }

  const prefix = CATEGORY_PREFIX[category] ?? 'note'
  const rules: Array<[RegExp, string]> = [
    [/繁體中文|繁中/, 'lang=zh-TW'],
    [/英文|英語/, 'lang=en'],
    [/條列|列點|清單/, 'bullets'],
    [/簡短|精簡|簡潔|不要太長/, 'concise'],
    [/先給結論|先講重點|結論優先/, 'tldr-first'],
    [/不要客套|少廢話|直接/, 'direct'],
    [/台灣|台北/, 'loc=TW'],
    [/工程師|開發者|程式/, 'role=dev'],
    [/前端/, 'frontend'],
    [/後端/, 'backend'],
    [/白話|比喻/, 'plain-analogy'],
  ]

  const tags: string[] = []
  for (const [pattern, tag] of rules) {
    if (pattern.test(content) && !tags.includes(tag)) {
      tags.push(tag)
    }
  }

  const asciiTerms = content.match(/[A-Za-z0-9][A-Za-z0-9.+-]{1,18}/g) ?? []
  for (const term of asciiTerms) {
    if (!tags.some((t) => t.toLowerCase().includes(term.toLowerCase()))) {
      tags.push(term)
    }
  }

  if (tags.length > 0) {
    return `${prefix}:${tags.slice(0, 6).join(',')}`
  }

  return `${prefix}:${content.trim()}`
}

export function buildAgentSystemPrompt(basePrompt: string, ctx?: AgentContext): string {
  const sections: string[] = []
  const cleanedBase = basePrompt.trim()
  if (cleanedBase) sections.push(cleanedBase)

  if (!ctx) return sections.join('\n\n')

  // 1. Core Long-term Memory (ONLY core tier is injected -> archival tier costs 0 tokens at rest)
  const coreMemories = ctx.memories.filter((m) => m.tier === 'core')
  const archivalMemories = ctx.memories.filter((m) => m.tier === 'archival')

  if (coreMemories.length > 0 || archivalMemories.length > 0) {
    if (ctx.compactMemory) {
      const memLines: string[] = [
        '## USER MEMORY (Known facts about the user — trust and use these when answering)',
      ]
      if (coreMemories.length > 0) {
        const dense = coreMemories
          .map((m) => {
            const rawCompact = m.compact?.trim() || ''
            // Guard against ambiguous single-letter prefixes like "N:cris"
            const isAmbiguous = /^[A-Z]:/.test(rawCompact)
            const text = rawCompact && !isAmbiguous ? rawCompact : m.content
            return `[${m.id}] ${text}`
          })
          .join(' | ')
        memLines.push(dense)
      }
      if (archivalMemories.length > 0) {
        memLines.push(
          `Archival(${archivalMemories.length}): call search_memory(query) when past notes/projects/details are relevant.`
        )
      }
      sections.push(memLines.join('\n'))
    } else {
      const memLines: string[] = [
        '## 使用者長期記憶 (MEMORY.md — 以下是關於使用者的已知資訊，請直接參考回答)',
      ]
      if (coreMemories.length > 0) {
        for (const m of coreMemories) {
          const cat = MEMORY_CATEGORY_LABELS[m.category] ?? m.category
          memLines.push(`- [${m.id}] (${cat}) ${m.content}`)
        }
      }
      if (archivalMemories.length > 0) {
        memLines.push(
          `（另有 ${archivalMemories.length} 條封存記憶未載入，若對話涉及過去細節請呼叫 \`search_memory\` 檢索）`
        )
      }
      sections.push(memLines.join('\n'))
    }
  }

  // 2. Pinned Skill (explicitly selected via "/" or Skill button -> loaded immediately)
  const pinnedSkill = ctx.pinnedSkillId
    ? ctx.skills.find((s) => s.id === ctx.pinnedSkillId)
    : undefined
  if (pinnedSkill) {
    sections.push(
      `## 已指定啟用技能：${pinnedSkill.name}\n請嚴格遵循以下技能規範來完成本次回答：\n${pinnedSkill.instructions.trim()}`
    )
  }

  // 3. Progressive Disclosure Skill Index (metadata only)
  const availableSkills = ctx.enableSkills
    ? ctx.skills.filter((s) => s.enabled && s.id !== pinnedSkill?.id)
    : []

  if (availableSkills.length > 0) {
    const indexLines = availableSkills.map(
      (s) => `- \`${s.id}\` (${s.name}): ${s.description}`
    )
    sections.push(
      `## 可用技能索引 (Progressive Disclosure)\n僅於任務明顯符合時呼叫 \`load_skill\` 載入完整指南：\n${indexLines.join('\n')}`
    )
  }

  // 4. Auto-Memory Guidance (explicit readable ASCII key=value format)
  if (ctx.autoMemory) {
    sections.push(
      ctx.compactMemory
        ? `## 記憶規則\n當使用者自我介紹（如告知名字「我叫…」）、要求「記住…」或透露長期偏好/背景/專案時，主動呼叫 \`save_memory\`：\`content\` 寫簡潔繁中給人看；\`compact\` 寫精簡但「鍵名必須明確完整」的英文 key=value（例如 \`user_name=cris\`、\`style=concise,bullets\`、\`project=PocketAI(PWA)\`，禁用單字母縮寫如 N: 或 Emoji）。名字/語言/風格/身分設 \`tier:"core"\`；細節/特定事件設 \`tier:"archival"\`。要遺忘時呼叫 \`delete_memory\`。`
        : `## 記憶規則\n當使用者自我介紹（如告知名字）、要求「記住…」或透露長期偏好/背景/專案時，主動呼叫 \`save_memory\`，一般長期偏好與名字設 \`tier:"core"\`，細節備忘設 \`tier:"archival"\`。若使用者要求忘記請呼叫 \`delete_memory\`。`
    )
  }

  return sections.join('\n\n')
}

export function getAgentToolSpecs(ctx?: AgentContext): AgentToolSpec[] {
  if (!ctx) return []
  const tools: AgentToolSpec[] = []

  const unpinnedEnabledSkills = ctx.enableSkills
    ? ctx.skills.filter((s) => s.enabled && s.id !== ctx.pinnedSkillId)
    : []

  if (unpinnedEnabledSkills.length > 0) {
    tools.push({
      name: 'load_skill',
      description:
        '載入指定技能的完整 SKILL.md 操作指南（Progressive Disclosure）。只在任務符合可用技能索引時呼叫。',
      parameters: {
        type: 'object',
        properties: {
          skill_id: {
            type: 'string',
            description: '可用技能索引中的技能 ID',
            enum: unpinnedEnabledSkills.map((s) => s.id),
          },
        },
        required: ['skill_id'],
      },
    })
  }

  const hasArchival = ctx.memories.some((m) => m.tier === 'archival')
  if (hasArchival) {
    tools.push({
      name: 'search_memory',
      description:
        '依關鍵字檢索使用者的封存長期記憶（Archival Memory）。當對話提到過去的專案、細節、計畫或需要查詢未常駐記憶時呼叫。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '搜尋關鍵字（可包含中英文詞彙，以空白分隔）',
          },
        },
        required: ['query'],
      },
    })
  }

  if (ctx.autoMemory) {
    tools.push({
      name: 'save_memory',
      description:
        '儲存使用者的長期記憶（MEMORY.md），同時提供繁中說明與高密度 ASCII 英文電報碼以節省 token。',
      parameters: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description: '給使用者閱讀的精簡繁體中文記憶一句話',
          },
          compact: {
            type: 'string',
            description:
              '給 AI 閱讀的精簡且語意明確的英文 key=value（<=48字元，禁用單字母鍵名與 Emoji），例如 user_name=cris、style=concise,bullets、project=PocketAI(PWA)',
          },
          category: {
            type: 'string',
            description: '記憶分類',
            enum: ['preference', 'profile', 'project', 'note'],
          },
          tier: {
            type: 'string',
            description:
              'core=每次對話常駐（僅限語言/風格/核心身分）；archival=封存按需檢索（專案細節/旅遊/備忘，平常 0 token）',
            enum: ['core', 'archival'],
          },
        },
        required: ['content', 'compact', 'category', 'tier'],
      },
    })

    if (ctx.memories.length > 0) {
      tools.push({
        name: 'delete_memory',
        description: '從本機長期記憶中刪除已過時或使用者要求忘記的記憶項目。',
        parameters: {
          type: 'object',
          properties: {
            memory_id: {
              type: 'string',
              description: '記憶方括號內的 ID（例如 mem-xxxx）',
            },
          },
          required: ['memory_id'],
        },
      })
    }
  }

  return tools
}

function searchMemoriesLocally(memories: MemoryItem[], query: string): MemoryItem[] {
  const clean = query.trim().toLowerCase()
  if (!clean) return memories.slice(0, 5)

  const terms = clean.split(/[\s,，、;；]+/).filter(Boolean)

  const scored = memories
    .map((m) => {
      const haystack = `${m.content} ${m.compact || ''} ${m.category} ${
        MEMORY_CATEGORY_LABELS[m.category] || ''
      }`.toLowerCase()
      let score = 0
      if (haystack.includes(clean)) score += 5
      for (const term of terms) {
        if (haystack.includes(term)) {
          score += 2
        } else if (term.length >= 2) {
          // Bigram overlap for CJK keywords
          for (let i = 0; i < term.length - 1; i++) {
            if (haystack.includes(term.slice(i, i + 2))) score += 1
          }
        }
      }
      return { item: m, score }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)

  if (scored.length > 0) {
    return scored.slice(0, 5).map((s) => s.item)
  }
  // If no exact token hit, return latest archival memories so the model can still inspect them
  return memories.filter((m) => m.tier === 'archival').slice(0, 5)
}

export function executeAgentTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: AgentContext
): Record<string, unknown> {
  if (toolName === 'load_skill') {
    const skillId = typeof args.skill_id === 'string' ? args.skill_id.trim() : ''
    const skill = ctx.skills.find((s) => s.id === skillId && s.enabled)
    if (!skill) {
      return { ok: false, error: `找不到技能 ID: ${skillId}` }
    }
    ctx.onActivity({
      id: createActivityId(),
      type: 'skill_loaded',
      label: `已載入技能：${skill.name}`,
      detail: skill.id,
    })
    return {
      ok: true,
      skill_id: skill.id,
      name: skill.name,
      instructions: skill.instructions,
    }
  }

  if (toolName === 'search_memory') {
    const query = typeof args.query === 'string' ? args.query.trim() : ''
    const matches = searchMemoriesLocally(ctx.memories, query)
    ctx.onActivity({
      id: createActivityId(),
      type: 'memory_searched',
      label: `檢索封存記憶：「${query || '全部'}」（找到 ${matches.length} 筆）`,
    })
    return {
      ok: true,
      count: matches.length,
      results: matches.map((m) => ({
        id: m.id,
        tier: m.tier,
        category: m.category,
        compact: m.compact,
        content: m.content,
      })),
    }
  }

  if (toolName === 'save_memory') {
    const content = typeof args.content === 'string' ? args.content.trim() : ''
    const rawCat = typeof args.category === 'string' ? args.category : 'note'
    const validCategories: MemoryCategory[] = ['preference', 'profile', 'project', 'note']
    const category: MemoryCategory = validCategories.includes(rawCat as MemoryCategory)
      ? (rawCat as MemoryCategory)
      : 'note'

    const rawTier = typeof args.tier === 'string' ? args.tier : ''
    const coreCount = ctx.memories.filter((m) => m.tier === 'core').length
    const tier: MemoryTier =
      rawTier === 'core' || rawTier === 'archival'
        ? rawTier
        : coreCount < 6 && (category === 'preference' || category === 'profile')
          ? 'core'
          : 'archival'

    if (!content) {
      return { ok: false, error: '記憶內容不可為空' }
    }

    const rawCompact = typeof args.compact === 'string' ? args.compact.trim() : ''
    const compact = rawCompact || buildFallbackCompact(content, category)

    const saved = ctx.onSaveMemory({ content, compact, category, tier })
    const tierLabel = saved.tier === 'core' ? '核心' : '封存'
    ctx.onActivity({
      id: createActivityId(),
      type: 'memory_saved',
      label: `已記住（${tierLabel}）：${saved.content}`,
      detail: saved.compact,
    })
    return {
      ok: true,
      id: saved.id,
      tier: saved.tier,
      compact: saved.compact,
      saved_content: saved.content,
    }
  }

  if (toolName === 'delete_memory') {
    const memoryId = typeof args.memory_id === 'string' ? args.memory_id.trim() : ''
    const target = ctx.memories.find((m) => m.id === memoryId)
    const deleted = ctx.onDeleteMemory(memoryId)
    if (!deleted) {
      return { ok: false, error: `找不到記憶 ID: ${memoryId}` }
    }
    ctx.onActivity({
      id: createActivityId(),
      type: 'memory_deleted',
      label: `已移除記憶：${target?.content ?? memoryId}`,
    })
    return { ok: true, deleted_id: memoryId }
  }

  return { ok: false, error: `不支援的工具：${toolName}` }
}

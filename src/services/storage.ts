import { DEFAULT_SETTINGS, PROVIDERS } from '../config/providers'
import { BUILTIN_SKILLS, MEMORY_CATEGORY_LABELS } from '../config/skills'
import type {
  AgentSkill,
  AppSettings,
  Conversation,
  MemoryItem,
  ProviderId,
} from '../types/chat'

const SETTINGS_KEY = 'pocket_ai_settings_v1'
const CONVERSATIONS_KEY = 'pocket_ai_conversations_v1'
const MEMORIES_KEY = 'pocket_ai_memories_v1'
const SKILLS_KEY = 'pocket_ai_skills_v1'

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return structuredClone(DEFAULT_SETTINGS)
    const parsed = JSON.parse(raw) as Partial<AppSettings>

    const geminiMerged = { ...DEFAULT_SETTINGS.providers.gemini, ...parsed.providers?.gemini }
    const validGeminiIds = new Set(PROVIDERS.gemini.models.map((m) => m.id))
    if (!validGeminiIds.has(geminiMerged.selectedModel)) {
      geminiMerged.selectedModel = DEFAULT_SETTINGS.providers.gemini.selectedModel
    }

    const providers = {
      gemini: geminiMerged,
      openai: { ...DEFAULT_SETTINGS.providers.openai, ...parsed.providers?.openai },
      claude: { ...DEFAULT_SETTINGS.providers.claude, ...parsed.providers?.claude },
    }

    const activeProvider: ProviderId =
      parsed.activeProvider && parsed.activeProvider in providers
        ? parsed.activeProvider
        : DEFAULT_SETTINGS.activeProvider

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      activeProvider,
      providers,
    }
  } catch {
    return structuredClone(DEFAULT_SETTINGS)
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed as Conversation[]
  } catch {
    return []
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMemories(): MemoryItem[] {
  try {
    const raw = localStorage.getItem(MEMORIES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed as MemoryItem[]
  } catch {
    return []
  }
}

export function saveMemories(memories: MemoryItem[]): void {
  try {
    localStorage.setItem(MEMORIES_KEY, JSON.stringify(memories))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSkills(): AgentSkill[] {
  try {
    const raw = localStorage.getItem(SKILLS_KEY)
    if (!raw) return structuredClone(BUILTIN_SKILLS)
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return structuredClone(BUILTIN_SKILLS)
    return parsed as AgentSkill[]
  } catch {
    return structuredClone(BUILTIN_SKILLS)
  }
}

export function saveSkills(skills: AgentSkill[]): void {
  try {
    localStorage.setItem(SKILLS_KEY, JSON.stringify(skills))
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAllLocalData(): void {
  localStorage.removeItem(SETTINGS_KEY)
  localStorage.removeItem(CONVERSATIONS_KEY)
  localStorage.removeItem(MEMORIES_KEY)
  localStorage.removeItem(SKILLS_KEY)
}

export function exportConversationsJson(
  conversations: Conversation[],
  memories: MemoryItem[] = [],
  skills: AgentSkill[] = []
): string {
  return JSON.stringify(
    {
      app: 'PocketAI',
      version: 2,
      exportedAt: new Date().toISOString(),
      memories,
      skills,
      conversations,
    },
    null,
    2
  )
}

export function exportMemoriesMarkdown(memories: MemoryItem[]): string {
  const lines = ['# MEMORY.md — PocketAI 個人記憶', '']
  if (memories.length === 0) {
    lines.push('（尚未建立記憶項目）')
  } else {
    for (const item of memories) {
      const cat = MEMORY_CATEGORY_LABELS[item.category] ?? item.category
      const src = item.source === 'agent' ? 'AI 自動記住' : '手動新增'
      lines.push(`- **[${cat}]** ${item.content} _(${src})_`)
    }
  }
  lines.push('')
  return lines.join('\n')
}

import { DEFAULT_SETTINGS, PROVIDERS } from '../config/providers'
import type { AppSettings, Conversation, ProviderId } from '../types/chat'

const SETTINGS_KEY = 'pocket_ai_settings_v1'
const CONVERSATIONS_KEY = 'pocket_ai_conversations_v1'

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

export function clearAllLocalData(): void {
  localStorage.removeItem(SETTINGS_KEY)
  localStorage.removeItem(CONVERSATIONS_KEY)
}

export function exportConversationsJson(conversations: Conversation[]): string {
  return JSON.stringify(
    {
      app: 'PocketAI',
      version: 1,
      exportedAt: new Date().toISOString(),
      conversations,
    },
    null,
    2
  )
}

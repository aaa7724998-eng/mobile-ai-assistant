export type ProviderId = 'gemini' | 'openai' | 'claude'

export type ThemeMode = 'light' | 'dark' | 'system'

export type MemoryCategory = 'preference' | 'profile' | 'project' | 'note'

export type MemoryTier = 'core' | 'archival'

export interface MemoryItem {
  id: string
  content: string
  compact?: string
  category: MemoryCategory
  tier: MemoryTier
  source: 'agent' | 'user'
  createdAt: number
  updatedAt: number
}

export interface AgentSkill {
  id: string
  name: string
  description: string
  instructions: string
  enabled: boolean
  isBuiltIn?: boolean
  updatedAt: number
}

export interface AgentActivity {
  id: string
  type:
    | 'skill_loaded'
    | 'memory_saved'
    | 'memory_deleted'
    | 'memory_searched'
    | 'history_searched'
  label: string
  detail?: string
}

export interface ModelOption {
  id: string
  label: string
  tagline: string
  contextHint?: string
  freeRpd?: number
  freeRpm?: number
}

export interface TokenUsage {
  promptTokens: number
  outputTokens: number
  thinkingTokens: number
  totalTokens: number
  isEstimated?: boolean
}

export interface ModelDailyUsage {
  provider: ProviderId
  model: string
  requests: number
  backgroundRequests: number
  promptTokens: number
  outputTokens: number
  thinkingTokens: number
  totalTokens: number
  lastUsedAt: number
}

export interface DailyUsageStore {
  /** YYYY-MM-DD in America/Los_Angeles (matches Google AI Studio reset boundary) */
  pacificDate: string
  models: Record<string, ModelDailyUsage>
}

export interface ProviderMeta {
  id: ProviderId
  name: string
  shortName: string
  description: string
  defaultBaseUrl: string
  keyPlaceholder: string
  docsUrl: string
  supportsCustomBaseUrl: boolean
  models: ModelOption[]
}

export interface ProviderConfig {
  apiKey: string
  baseUrl: string
  selectedModel: string
  customModel: string
}

export interface AppSettings {
  activeProvider: ProviderId
  providers: Record<ProviderId, ProviderConfig>
  systemPrompt: string
  temperature: number
  theme: ThemeMode
  demoMode: boolean
  autoMemory: boolean
  compactMemory: boolean
  backgroundExtract: boolean
  crossChatMemory: boolean
  enableSkills: boolean
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
  provider?: ProviderId
  model?: string
  isDemo?: boolean
  isError?: boolean
  activities?: AgentActivity[]
}

export interface Conversation {
  id: string
  title: string
  summary?: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
  provider: ProviderId
  model: string
}

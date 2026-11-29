export type ProviderId = 'gemini' | 'openai' | 'claude'

export type ThemeMode = 'light' | 'dark' | 'system'

export interface ModelOption {
  id: string
  label: string
  tagline: string
  contextHint?: string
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
}

export interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
  provider: ProviderId
  model: string
}

import type { AppSettings, ProviderId, ProviderMeta } from '../types/chat'

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    description: '速度快、長上下文表現優異，適合日常問答與文件整理',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    keyPlaceholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/apikey',
    supportsCustomBaseUrl: true,
    models: [
      {
        id: 'gemini-2.5-flash',
        label: 'Gemini 2.5 Flash',
        tagline: '平衡速度與推理能力（推薦）',
      },
      {
        id: 'gemini-2.5-pro',
        label: 'Gemini 2.5 Pro',
        tagline: '深度分析、程式開發與複雜任務',
      },
      {
        id: 'gemini-2.0-flash',
        label: 'Gemini 2.0 Flash',
        tagline: '輕量高速、低延遲回應',
      },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI / 相容 API',
    shortName: 'OpenAI',
    description: '支援 GPT 系列，也可自訂 Base URL 串接 OpenRouter、DeepSeek 或 Groq',
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    supportsCustomBaseUrl: true,
    models: [
      {
        id: 'gpt-4o',
        label: 'GPT-4o',
        tagline: '全能旗艦模型，中文與程式皆穩定',
      },
      {
        id: 'gpt-4o-mini',
        label: 'GPT-4o mini',
        tagline: '高性價比、即時回應快速',
      },
      {
        id: 'o3-mini',
        label: 'o3-mini',
        tagline: '進階邏輯與數理推理',
      },
    ],
  },
  claude: {
    id: 'claude',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    description: '自然流暢的寫作與嚴謹的程式碼理解能力',
    defaultBaseUrl: 'https://api.anthropic.com',
    keyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    supportsCustomBaseUrl: true,
    models: [
      {
        id: 'claude-sonnet-4-20250514',
        label: 'Claude Sonnet 4',
        tagline: '寫作與程式開發主力（推薦）',
      },
      {
        id: 'claude-3-7-sonnet-latest',
        label: 'Claude 3.7 Sonnet',
        tagline: '細膩語意與結構化思考',
      },
      {
        id: 'claude-3-5-haiku-latest',
        label: 'Claude 3.5 Haiku',
        tagline: '快速精簡的行動端對話',
      },
    ],
  },
}

export const PROVIDER_LIST: ProviderMeta[] = [
  PROVIDERS.gemini,
  PROVIDERS.openai,
  PROVIDERS.claude,
]

export const DEFAULT_SYSTEM_PROMPT =
  '你是一位貼心、精準且條理清晰的行動 AI 助手。預設使用繁體中文回答，善用條列與程式碼區塊讓內容在手機螢幕上易於閱讀。'

export const DEFAULT_SETTINGS: AppSettings = {
  activeProvider: 'gemini',
  providers: {
    gemini: {
      apiKey: '',
      baseUrl: PROVIDERS.gemini.defaultBaseUrl,
      selectedModel: 'gemini-2.5-flash',
      customModel: '',
    },
    openai: {
      apiKey: '',
      baseUrl: PROVIDERS.openai.defaultBaseUrl,
      selectedModel: 'gpt-4o-mini',
      customModel: '',
    },
    claude: {
      apiKey: '',
      baseUrl: PROVIDERS.claude.defaultBaseUrl,
      selectedModel: 'claude-sonnet-4-20250514',
      customModel: '',
    },
  },
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  temperature: 0.7,
  theme: 'system',
  demoMode: true,
}

export interface StarterPrompt {
  id: string
  title: string
  subtitle: string
  prompt: string
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'summary',
    title: '整理會議重點',
    subtitle: '把雜亂筆記轉成待辦清單',
    prompt: '請幫我設計一份簡潔的會議記錄模板，包含重點決議、待辦事項負責人與截止日表格。',
  },
  {
    id: 'code',
    title: '撰寫與除錯程式',
    subtitle: '快速產出乾淨可執行的範例',
    prompt: '請用 TypeScript 寫一個支援自動重試與逾時控制的 fetch 工具函式，並附上簡短使用範例。',
  },
  {
    id: 'polish',
    title: '中英信件潤飾',
    subtitle: '讓商務訊息自然又有禮貌',
    prompt: '請幫我將以下訊息改寫成專業且友善的英文商務郵件：「不好意思這週進度稍微延遲，我們會在週五前完成並同步最新測試結果。」',
  },
  {
    id: 'plan',
    title: '規劃三天小旅行',
    subtitle: '動線順暢的行程與打包建議',
    prompt: '請幫我規劃一趟步調悠閒的京都三天兩夜自由行，注重咖啡廳、散步路線與在地美食。',
  },
]

export function getActiveModelId(settings: AppSettings, providerId = settings.activeProvider): string {
  const cfg = settings.providers[providerId]
  return cfg.customModel.trim() || cfg.selectedModel
}

export function getActiveModelLabel(
  settings: AppSettings,
  providerId = settings.activeProvider
): string {
  const modelId = getActiveModelId(settings, providerId)
  const preset = PROVIDERS[providerId].models.find((m) => m.id === modelId)
  return preset ? preset.label : modelId
}

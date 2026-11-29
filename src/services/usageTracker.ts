import { PROVIDERS } from '../config/providers'
import type { DailyUsageStore, ModelDailyUsage, ProviderId, TokenUsage } from '../types/chat'

const USAGE_KEY = 'pocket_ai_daily_usage_v1'
const USAGE_EVENT = 'pocket-ai-usage-updated'

export function getPacificDateString(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

export function getTimeUntilPacificReset(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now)

    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
    const remainingMinutes = Math.max(1, 24 * 60 - (hour * 60 + minute))
    const h = Math.floor(remainingMinutes / 60)
    const m = remainingMinutes % 60
    return `${h} 小時 ${m} 分`
  } catch {
    return '每日太平洋午夜'
  }
}

export function makeUsageKey(provider: ProviderId, model: string): string {
  return `${provider}:${model}`
}

export function loadDailyUsage(): DailyUsageStore {
  const today = getPacificDateString()
  try {
    const raw = localStorage.getItem(USAGE_KEY)
    if (!raw) return { pacificDate: today, models: {} }
    const parsed = JSON.parse(raw) as Partial<DailyUsageStore>
    if (parsed.pacificDate !== today || !parsed.models || typeof parsed.models !== 'object') {
      const fresh: DailyUsageStore = { pacificDate: today, models: {} }
      localStorage.setItem(USAGE_KEY, JSON.stringify(fresh))
      return fresh
    }
    return {
      pacificDate: today,
      models: parsed.models,
    }
  } catch {
    return { pacificDate: today, models: {} }
  }
}

function saveDailyUsage(store: DailyUsageStore): void {
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(store))
    window.dispatchEvent(new CustomEvent(USAGE_EVENT))
  } catch {
    // Ignore storage errors
  }
}

export function recordApiUsage(params: {
  provider: ProviderId
  model: string
  usage: TokenUsage
  isBackground?: boolean
}): DailyUsageStore {
  const store = loadDailyUsage()
  const key = makeUsageKey(params.provider, params.model)
  const existing: ModelDailyUsage = store.models[key] ?? {
    provider: params.provider,
    model: params.model,
    requests: 0,
    backgroundRequests: 0,
    promptTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    totalTokens: 0,
    lastUsedAt: 0,
  }

  const next: ModelDailyUsage = {
    ...existing,
    requests: existing.requests + 1,
    backgroundRequests: existing.backgroundRequests + (params.isBackground ? 1 : 0),
    promptTokens: existing.promptTokens + Math.max(0, params.usage.promptTokens),
    outputTokens: existing.outputTokens + Math.max(0, params.usage.outputTokens),
    thinkingTokens: existing.thinkingTokens + Math.max(0, params.usage.thinkingTokens),
    totalTokens: existing.totalTokens + Math.max(0, params.usage.totalTokens),
    lastUsedAt: Date.now(),
  }

  store.models[key] = next
  saveDailyUsage(store)
  return store
}

export function resetDailyUsage(): DailyUsageStore {
  const fresh: DailyUsageStore = {
    pacificDate: getPacificDateString(),
    models: {},
  }
  saveDailyUsage(fresh)
  return fresh
}

export function subscribeDailyUsage(callback: () => void): () => void {
  const handler = () => callback()
  window.addEventListener(USAGE_EVENT, handler)
  return () => window.removeEventListener(USAGE_EVENT, handler)
}

export function getModelReferenceRpd(provider: ProviderId, modelId: string): number | undefined {
  return PROVIDERS[provider].models.find((m) => m.id === modelId)?.freeRpd
}

export function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`
  return String(n)
}

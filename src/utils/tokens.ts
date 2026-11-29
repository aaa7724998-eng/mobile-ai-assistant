import type { MemoryItem } from '../types/chat'

const CJK_REGEX = /[\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/g

/**
 * Lightweight, realistic mixed CJK + ASCII token estimator for UI telemetry.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0
  const cjkMatches = text.match(CJK_REGEX)
  const cjkCount = cjkMatches ? cjkMatches.length : 0
  const nonCjkCount = Math.max(0, text.length - cjkCount)
  return Math.ceil(cjkCount * 1.5 + nonCjkCount * 0.28)
}

export interface MemoryTokenStats {
  coreCount: number
  archivalCount: number
  rawTokens: number
  injectedTokens: number
  savedPercent: number
}

export function estimateMemoryTokenStats(
  memories: MemoryItem[],
  compactMemory: boolean
): MemoryTokenStats {
  if (memories.length === 0) {
    return {
      coreCount: 0,
      archivalCount: 0,
      rawTokens: 0,
      injectedTokens: 0,
      savedPercent: 0,
    }
  }

  const core = memories.filter((m) => m.tier === 'core')
  const archival = memories.filter((m) => m.tier === 'archival')

  // Baseline: sending every memory uncompressed as full Chinese text
  const rawPayload = memories.map((m) => `- [${m.id}] (${m.category}) ${m.content}`).join('\n')
  const rawTokens = estimateTokens(rawPayload)

  // Actual: only core memories are injected per turn; compact telegraphic form if enabled
  const injectedCorePayload = core
    .map((m) => {
      const body = compactMemory && m.compact?.trim() ? m.compact.trim() : m.content
      return compactMemory ? `[${m.id}] ${body}` : `- [${m.id}] (${m.category}) ${body}`
    })
    .join(compactMemory ? ' | ' : '\n')

  const archivalHint = archival.length > 0 ? `Archival(${archival.length}):search_memory` : ''
  const injectedTokens = estimateTokens(
    [injectedCorePayload, archivalHint].filter(Boolean).join('\n')
  )

  const savedPercent =
    rawTokens > 0 ? Math.max(0, Math.round(((rawTokens - injectedTokens) / rawTokens) * 100)) : 0

  return {
    coreCount: core.length,
    archivalCount: archival.length,
    rawTokens,
    injectedTokens,
    savedPercent,
  }
}

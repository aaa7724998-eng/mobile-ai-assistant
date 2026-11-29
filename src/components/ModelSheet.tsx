import { Check, KeyRound, X } from 'lucide-react'
import { getActiveModelId, PROVIDER_LIST, PROVIDERS } from '../config/providers'
import { makeUsageKey } from '../services/usageTracker'
import type { AppSettings, DailyUsageStore, ProviderId } from '../types/chat'

interface ModelSheetProps {
  isOpen: boolean
  settings: AppSettings
  dailyUsage: DailyUsageStore
  onClose: () => void
  onSelectModel: (providerId: ProviderId, modelId: string) => void
  onOpenSettingsForProvider: (providerId: ProviderId) => void
}

export function ModelSheet({
  isOpen,
  settings,
  dailyUsage,
  onClose,
  onSelectModel,
  onOpenSettingsForProvider,
}: ModelSheetProps) {
  if (!isOpen) return null

  const activeProvider = settings.activeProvider
  const activeModelId = getActiveModelId(settings)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="選擇 AI 模型"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up safe-bottom flex max-h-[84dvh] w-full max-w-md flex-col rounded-t-3xl border sm:rounded-3xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
          boxShadow: 'var(--shadow-sheet)',
        }}
      >
        {/* Drag handle (mobile visual cue) */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div
            className="h-1 w-10 rounded-full"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
        </div>

        <div className="flex items-center justify-between px-5 pt-3 pb-3">
          <div>
            <h2
              className="text-base font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              切換 AI 模型
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              支援 Google Gemini、OpenAI 與 Anthropic Claude
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="thin-scrollbar flex-1 space-y-5 overflow-y-auto px-5 pb-5">
          {PROVIDER_LIST.map((provider) => {
            const cfg = settings.providers[provider.id]
            const hasKey = Boolean(cfg.apiKey.trim())
            const customModel = cfg.customModel.trim()

            return (
              <section key={provider.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-xs font-semibold tracking-wide"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {provider.name}
                    </span>
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                      style={{
                        backgroundColor: hasKey ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                        color: hasKey ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      {hasKey ? '已連線 Key' : '未設定 Key'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenSettingsForProvider(provider.id)
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>{hasKey ? '管理' : '設定 Key'}</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {provider.models.map((model) => {
                    const isSelected =
                      activeProvider === provider.id && activeModelId === model.id
                    const modelUsage = dailyUsage.models[makeUsageKey(provider.id, model.id)]
                    return (
                      <button
                        key={model.id}
                        type="button"
                        onClick={() => {
                          onSelectModel(provider.id, model.id)
                          onClose()
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors active:scale-[0.99]"
                        style={{
                          backgroundColor: isSelected
                            ? 'var(--accent-soft)'
                            : 'var(--bg-page)',
                          borderColor: isSelected
                            ? 'var(--accent)'
                            : 'var(--border-hairline)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="text-sm font-medium"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {model.label}
                            </span>
                            {modelUsage && modelUsage.requests > 0 && (
                              <span
                                className="rounded-md px-1.5 py-0.5 font-mono text-[10px]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                今日 {modelUsage.requests}
                                {model.freeRpd ? `/${model.freeRpd}` : '次'}
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-0.5 text-xs"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {model.tagline}
                          </div>
                        </div>
                        {isSelected && (
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                            style={{
                              backgroundColor: 'var(--accent)',
                              color: '#ffffff',
                            }}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </button>
                    )
                  })}

                  {customModel && !PROVIDERS[provider.id].models.some((m) => m.id === customModel) && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectModel(provider.id, customModel)
                        onClose()
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors"
                      style={{
                        backgroundColor:
                          activeProvider === provider.id && activeModelId === customModel
                            ? 'var(--accent-soft)'
                            : 'var(--bg-page)',
                        borderColor:
                          activeProvider === provider.id && activeModelId === customModel
                            ? 'var(--accent)'
                            : 'var(--border-hairline)',
                      }}
                    >
                      <div className="min-w-0">
                        <div
                          className="truncate text-sm font-medium"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {customModel}
                        </div>
                        <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          自訂模型 ID
                        </div>
                      </div>
                      {activeProvider === provider.id && activeModelId === customModel && (
                        <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                      )}
                    </button>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}

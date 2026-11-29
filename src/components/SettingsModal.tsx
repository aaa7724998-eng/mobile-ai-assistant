import {
  Activity,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { DEFAULT_SYSTEM_PROMPT, PROVIDER_LIST, PROVIDERS } from '../config/providers'
import { testProviderConnection } from '../services/aiClient'
import {
  formatCompactNumber,
  getModelReferenceRpd,
  getTimeUntilPacificReset,
} from '../services/usageTracker'
import type { AppSettings, DailyUsageStore, ProviderId } from '../types/chat'

export type SettingsTab = 'providers' | 'usage' | 'preferences' | 'data'

interface SettingsModalProps {
  initialProvider?: ProviderId
  initialTab?: SettingsTab
  settings: AppSettings
  dailyUsage: DailyUsageStore
  conversationCount: number
  onClose: () => void
  onUpdateSettings: (next: AppSettings) => void
  onResetDailyUsage: () => void
  onExportChats: () => void
  onClearAllData: () => void
}

export function SettingsModal({
  initialProvider,
  initialTab = 'providers',
  settings,
  dailyUsage,
  conversationCount,
  onClose,
  onUpdateSettings,
  onResetDailyUsage,
  onExportChats,
  onClearAllData,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>(
    initialProvider ?? settings.activeProvider
  )
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  const meta = PROVIDERS[selectedProvider]
  const providerCfg = settings.providers[selectedProvider]

  const usageEntries = Object.values(dailyUsage.models).sort((a, b) => b.lastUsedAt - a.lastUsedAt)
  const totalRequestsToday = usageEntries.reduce((sum, u) => sum + u.requests, 0)
  const totalBgRequestsToday = usageEntries.reduce((sum, u) => sum + u.backgroundRequests, 0)
  const totalTokensToday = usageEntries.reduce((sum, u) => sum + u.totalTokens, 0)
  const resetCountdown = getTimeUntilPacificReset()

  const updateProviderField = (field: keyof typeof providerCfg, value: string) => {
    setTestResult(null)
    onUpdateSettings({
      ...settings,
      providers: {
        ...settings.providers,
        [selectedProvider]: {
          ...providerCfg,
          [field]: value,
        },
      },
    })
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    const result = await testProviderConnection(settings, selectedProvider)
    setTestResult(result)
    setTesting(false)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="API 與偏好設定"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up safe-bottom flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl border sm:rounded-3xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
          boxShadow: 'var(--shadow-sheet)',
        }}
      >
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div
            className="h-1 w-10 rounded-full"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
        </div>

        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 pt-3 pb-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div>
            <h2
              className="text-base font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              設定與用量管理
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              BYOK 本機安全架構 · 金鑰不會傳送至第三方伺服器
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉設定"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-5 pt-3">
          <div
            className="grid grid-cols-4 gap-1 rounded-xl p-1"
            style={{ backgroundColor: 'var(--bg-page)' }}
          >
            {(
              [
                { id: 'providers', label: '金鑰' },
                { id: 'usage', label: '用量' },
                { id: 'preferences', label: '偏好' },
                { id: 'data', label: '資料' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  id={`tab-settings-${tab.id}`}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="rounded-lg py-2 text-xs font-medium transition-all"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? 'var(--shadow-soft)' : 'none',
                  }}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Body */}
        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-4">
          {activeTab === 'providers' && (
            <div className="space-y-4">
              {/* Provider Pills */}
              <div className="grid grid-cols-3 gap-2">
                {PROVIDER_LIST.map((p) => {
                  const selected = selectedProvider === p.id
                  const hasKey = Boolean(settings.providers[p.id].apiKey.trim())
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedProvider(p.id)
                        setTestResult(null)
                        setShowKey(false)
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-xs font-medium transition-all"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-page)',
                        borderColor: selected ? 'var(--accent)' : 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: hasKey ? 'var(--accent)' : 'var(--border-strong)',
                        }}
                      />
                      <span>{p.shortName}</span>
                    </button>
                  )
                })}
              </div>

              <div
                className="rounded-2xl border p-3.5 text-xs leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {meta.name}
                  </span>
                  <a
                    href={meta.docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    <span>取得 API Key</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p className="mt-1 mb-0">{meta.description}</p>
              </div>

              {/* API Key Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="input-provider-apikey"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--text-primary)' }}
                >
                  API Key
                </label>
                <div
                  className="flex items-center rounded-xl border px-3 py-2"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <input
                    id="input-provider-apikey"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={providerCfg.apiKey}
                    onChange={(e) => updateProviderField('apiKey', e.target.value)}
                    placeholder={meta.keyPlaceholder}
                    className="w-full bg-transparent font-mono text-xs outline-none placeholder:text-[var(--text-muted)]"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? '隱藏 API Key' : '顯示 API Key'}
                    className="ml-2 p-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Preset Model Select */}
              <div className="space-y-1.5">
                <label
                  htmlFor="select-provider-model"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--text-primary)' }}
                >
                  預設模型
                </label>
                <select
                  id="select-provider-model"
                  value={providerCfg.selectedModel}
                  onChange={(e) => updateProviderField('selectedModel', e.target.value)}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {meta.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </select>
              </div>

              {/* Custom Model Override */}
              <div className="space-y-1.5">
                <label
                  htmlFor="input-custom-model"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--text-primary)' }}
                >
                  自訂模型 ID（選填，留空則使用上方預設模型）
                </label>
                <input
                  id="input-custom-model"
                  type="text"
                  value={providerCfg.customModel}
                  onChange={(e) => updateProviderField('customModel', e.target.value)}
                  placeholder="例如 llama-3.3-70b-versatile 或新版模型名稱"
                  className="w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none placeholder:text-[var(--text-muted)]"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Base URL */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="input-base-url"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    API Base URL（可接代理站或 OpenAI 相容端點）
                  </label>
                  {providerCfg.baseUrl !== meta.defaultBaseUrl && (
                    <button
                      type="button"
                      onClick={() => updateProviderField('baseUrl', meta.defaultBaseUrl)}
                      className="inline-flex items-center gap-1 text-[11px]"
                      style={{ color: 'var(--accent)' }}
                    >
                      <RotateCcw className="h-3 w-3" />
                      重設預設
                    </button>
                  )}
                </div>
                <input
                  id="input-base-url"
                  type="url"
                  value={providerCfg.baseUrl}
                  onChange={(e) => updateProviderField('baseUrl', e.target.value)}
                  placeholder={meta.defaultBaseUrl}
                  className="w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none placeholder:text-[var(--text-muted)]"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Actions: Set active & Test Connection */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  id="btn-test-connection"
                  type="button"
                  disabled={testing}
                  onClick={handleTest}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{testing ? '連線測試中…' : '測試連線'}</span>
                </button>

                <button
                  id="btn-use-provider"
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ ...settings, activeProvider: selectedProvider })
                    onClose()
                  }}
                  className="flex-1 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: '#ffffff',
                  }}
                >
                  使用 {meta.shortName} 開始對話
                </button>
              </div>

              {testResult && (
                <div
                  className="flex items-start gap-2 rounded-xl border p-3 text-xs leading-relaxed"
                  style={{
                    backgroundColor: testResult.ok
                      ? 'var(--accent-soft)'
                      : 'rgba(220, 38, 38, 0.08)',
                    borderColor: testResult.ok
                      ? 'var(--accent)'
                      : 'rgba(220, 38, 38, 0.3)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {testResult.ok ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                  )}
                  <span>{testResult.message}</span>
                </div>
              )}

              <div
                className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[11px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  color: 'var(--text-muted)',
                }}
              >
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  您的 API Key 僅儲存於本機瀏覽器 <code>localStorage</code>
                  ，請求會由手機直接發送至所選 AI 服務商。
                </span>
              </div>
            </div>
          )}

          {activeTab === 'usage' && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div
                className="grid grid-cols-2 gap-2 rounded-2xl border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    今日已發送請求
                  </div>
                  <div
                    className="mt-0.5 text-lg font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {totalRequestsToday}{' '}
                    <span className="text-xs font-normal" style={{ color: 'var(--text-secondary)' }}>
                      次
                    </span>
                  </div>
                  {totalBgRequestsToday > 0 && (
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      含背景記憶萃取 {totalBgRequestsToday} 次
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    今日累計實際 Token
                  </div>
                  <div
                    className="mt-0.5 text-lg font-semibold"
                    style={{ color: 'var(--accent)' }}
                  >
                    {formatCompactNumber(totalTokensToday)}
                  </div>
                  <div
                    className="inline-flex items-center gap-1 text-[10px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Clock className="h-3 w-3" />
                    <span>約 {resetCountdown} 後重置</span>
                  </div>
                </div>
              </div>

              {/* Official AI Studio Link + Local Reset */}
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="https://aistudio.google.com/rate-limit"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <span>查看 AI Studio 官方配額頁</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                {totalRequestsToday > 0 && (
                  <button
                    type="button"
                    onClick={onResetDailyUsage}
                    className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>歸零</span>
                  </button>
                )}
              </div>

              {/* Per-Model Usage List */}
              {usageEntries.length === 0 ? (
                <div
                  className="rounded-2xl border border-dashed px-4 py-8 text-center"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <Activity
                    className="mx-auto mb-2 h-6 w-6 opacity-40"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    今日尚未有真實 API 呼叫紀錄
                  </div>
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    送出真實對話後，這裡會自動累計每個模型的次數與 API 回傳的實際 Token 消耗。
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {usageEntries.map((entry) => {
                    const refRpd = getModelReferenceRpd(entry.provider, entry.model)
                    const pct = refRpd ? Math.min(100, Math.round((entry.requests / refRpd) * 100)) : 0
                    const barColor =
                      pct >= 95 ? '#dc2626' : pct >= 75 ? '#d97706' : 'var(--accent)'
                    return (
                      <div
                        key={`${entry.provider}:${entry.model}`}
                        className="space-y-2 rounded-2xl border p-3.5"
                        style={{
                          backgroundColor: 'var(--bg-page)',
                          borderColor: 'var(--border-hairline)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className="truncate text-xs font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {entry.model}
                            </div>
                            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                              {PROVIDERS[entry.provider]?.shortName ?? entry.provider}
                              {entry.backgroundRequests > 0
                                ? ` · 對話 ${entry.requests - entry.backgroundRequests} + 背景 ${entry.backgroundRequests}`
                                : ''}
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <div
                              className="font-mono text-xs font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {entry.requests}
                              {refRpd ? ` / ${refRpd.toLocaleString()}` : ' 次'}
                            </div>
                            {refRpd && (
                              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                參考免費額度 {pct}%
                              </div>
                            )}
                          </div>
                        </div>

                        {refRpd && (
                          <div
                            className="h-1.5 w-full overflow-hidden rounded-full"
                            style={{ backgroundColor: 'var(--bg-subtle)' }}
                          >
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${Math.max(2, pct)}%`, backgroundColor: barColor }}
                            />
                          </div>
                        )}

                        <div
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span>輸入 {formatCompactNumber(entry.promptTokens)}</span>
                          <span>輸出 {formatCompactNumber(entry.outputTokens)}</span>
                          {entry.thinkingTokens > 0 && (
                            <span>思考 {formatCompactNumber(entry.thinkingTokens)}</span>
                          )}
                          <span className="ml-auto font-medium" style={{ color: 'var(--text-primary)' }}>
                            合計 {formatCompactNumber(entry.totalTokens)} tok
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <p
                className="m-0 rounded-xl px-3 py-2 text-[11px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  color: 'var(--text-muted)',
                }}
              >
                計數週期依 Google 規則於每日太平洋午夜 00:00（{dailyUsage.pacificDate}）自動歸零。此處僅統計本裝置瀏覽器的呼叫，若同一把 API Key 也在其他裝置使用，請點上方按鈕以 AI Studio 官方頁面為準。
              </p>
            </div>
          )}

          {activeTab === 'preferences' && (
            <div className="space-y-5">
              {/* Demo Mode Toggle */}
              <div
                className="flex items-center justify-between gap-4 rounded-2xl border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    無 Key 時自動使用體驗模式
                  </div>
                  <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    尚未填入 API Key 時，使用模擬串流回應展示排版與互動體驗
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.demoMode}
                  onClick={() =>
                    onUpdateSettings({ ...settings, demoMode: !settings.demoMode })
                  }
                  className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                  style={{
                    backgroundColor: settings.demoMode
                      ? 'var(--accent)'
                      : 'var(--border-strong)',
                  }}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                      settings.demoMode ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Temperature */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="range-temperature"
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    創意度 (Temperature)
                  </label>
                  <span
                    className="rounded-md px-2 py-0.5 font-mono text-xs"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {settings.temperature.toFixed(1)}
                  </span>
                </div>
                <input
                  id="range-temperature"
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={settings.temperature}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      temperature: Number.parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[var(--accent)]"
                />
                <div
                  className="flex justify-between text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>精準嚴謹 (0.0)</span>
                  <span>均衡 (0.7)</span>
                  <span>高創意 (1.5)</span>
                </div>
              </div>

              {/* System Prompt */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="textarea-system-prompt"
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    系統提示詞 (System Prompt)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, systemPrompt: DEFAULT_SYSTEM_PROMPT })
                    }
                    className="text-[11px] hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    恢復預設
                  </button>
                </div>
                <textarea
                  id="textarea-system-prompt"
                  rows={4}
                  value={settings.systemPrompt}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, systemPrompt: e.target.value })
                  }
                  className="w-full rounded-xl border p-3 text-xs leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>
          )}

          {activeTab === 'data' && (
            <div className="space-y-3.5">
              <div
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  匯出本機對話紀錄
                </div>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  目前共保存 {conversationCount} 筆對話。可下載為 JSON 檔案進行備份（不包含 API Key）。
                </p>
                <button
                  type="button"
                  onClick={onExportChats}
                  disabled={conversationCount === 0}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>匯出 JSON 備份</span>
                </button>
              </div>

              <div
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: 'rgba(220, 38, 38, 0.04)',
                  borderColor: 'rgba(220, 38, 38, 0.22)',
                }}
              >
                <div className="text-sm font-medium text-red-600 dark:text-red-400">
                  清除所有本機資料
                </div>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  將立即刪除瀏覽器內儲存的所有對話紀錄、記憶與 API Key 設定，此操作無法復原。
                </p>
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>清除所有資料</span>
                  </button>
                ) : (
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearAllData()
                        setConfirmClear(false)
                        onClose()
                      }}
                      className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700"
                    >
                      確認全部刪除
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="rounded-xl border px-3.5 py-2 text-xs font-medium"
                      style={{
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      取消
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

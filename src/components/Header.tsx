import { ChevronDown, Menu, SlidersHorizontal, SquarePen } from 'lucide-react'
import { getActiveModelLabel, PROVIDERS } from '../config/providers'
import { shouldUseDemoMode } from '../services/aiClient'
import type { AppSettings } from '../types/chat'

interface HeaderProps {
  settings: AppSettings
  onToggleSidebar: () => void
  onOpenModelSheet: () => void
  onNewChat: () => void
  onOpenSettings: () => void
}

export function Header({
  settings,
  onToggleSidebar,
  onOpenModelSheet,
  onNewChat,
  onOpenSettings,
}: HeaderProps) {
  const providerMeta = PROVIDERS[settings.activeProvider]
  const modelLabel = getActiveModelLabel(settings)
  const isDemo = shouldUseDemoMode(settings)
  const hasKey = Boolean(settings.providers[settings.activeProvider].apiKey.trim())

  return (
    <header
      className="safe-top sticky top-0 z-20 shrink-0 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-page) 86%, transparent)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3 sm:px-4">
        <button
          id="btn-toggle-sidebar"
          type="button"
          onClick={onToggleSidebar}
          aria-label="開啟對話紀錄"
          className="flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-[var(--bg-subtle)] active:scale-95"
          style={{ color: 'var(--text-primary)' }}
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          id="btn-model-selector"
          type="button"
          onClick={onOpenModelSheet}
          aria-label="切換 AI 模型"
          className="flex min-w-0 max-w-[62%] items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all hover:bg-[var(--bg-subtle)] active:scale-[0.98]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-soft)',
          }}
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              backgroundColor: hasKey ? 'var(--accent)' : '#d97706',
            }}
          />
          <span className="truncate">{modelLabel}</span>
          {isDemo && (
            <span
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wide"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              體驗
            </span>
          )}
          {!isDemo && !hasKey && (
            <span
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: '#d97706',
              }}
            >
              未設定
            </span>
          )}
          <span className="sr-only">{providerMeta.name}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>

        <div className="flex items-center gap-1">
          <button
            id="btn-new-chat"
            type="button"
            onClick={onNewChat}
            aria-label="新對話"
            title="新對話"
            className="flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-[var(--bg-subtle)] active:scale-95"
            style={{ color: 'var(--text-primary)' }}
          >
            <SquarePen className="h-[19px] w-[19px]" />
          </button>
          <button
            id="btn-open-settings"
            type="button"
            onClick={onOpenSettings}
            aria-label="API 與偏好設定"
            title="設定"
            className="flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-[var(--bg-subtle)] active:scale-95"
            style={{ color: 'var(--text-primary)' }}
          >
            <SlidersHorizontal className="h-[19px] w-[19px]" />
          </button>
        </div>
      </div>
    </header>
  )
}

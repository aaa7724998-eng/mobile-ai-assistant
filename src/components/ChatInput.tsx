import { ArrowUp, Square } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { getActiveModelLabel } from '../config/providers'
import { shouldUseDemoMode } from '../services/aiClient'
import type { AppSettings } from '../types/chat'

interface ChatInputProps {
  value: string
  isStreaming: boolean
  settings: AppSettings
  onChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  onOpenSettings: () => void
}

export function ChatInput({
  value,
  isStreaming,
  settings,
  onChange,
  onSend,
  onStop,
  onOpenSettings,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`
  }, [value])

  const canSend = value.trim().length > 0 && !isStreaming
  const isDemo = shouldUseDemoMode(settings)
  const activeModel = getActiveModelLabel(settings)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      // Allow Enter-to-send on desktop screens; keep soft keyboard newline friendly on narrow touch screens
      if (window.innerWidth >= 768) {
        e.preventDefault()
        if (canSend) onSend()
      }
    }
  }

  return (
    <div
      className="safe-bottom shrink-0 border-t px-3 pt-2.5 pb-3 sm:px-4"
      style={{
        backgroundColor: 'var(--bg-page)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="mx-auto max-w-3xl">
        <div
          className="flex items-end gap-2 rounded-2xl border p-1.5 pl-3.5 transition-colors focus-within:border-[var(--border-strong)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--shadow-soft)',
          }}
        >
          <textarea
            id="chat-composer-input"
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="輸入訊息給 PocketAI…"
            className="thin-scrollbar max-h-36 min-h-[38px] flex-1 resize-none bg-transparent py-2 text-[15px] leading-relaxed outline-none placeholder:text-[var(--text-muted)]"
            style={{ color: 'var(--text-primary)' }}
          />

          {isStreaming ? (
            <button
              id="btn-stop-generation"
              type="button"
              onClick={onStop}
              aria-label="停止生成"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform active:scale-95"
              style={{
                backgroundColor: 'var(--user-bubble-bg)',
                color: 'var(--user-bubble-text)',
              }}
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              id="btn-send-message"
              type="button"
              disabled={!canSend}
              onClick={onSend}
              aria-label="傳送訊息"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 disabled:opacity-30"
              style={{
                backgroundColor: canSend ? 'var(--accent)' : 'var(--bg-subtle)',
                color: canSend ? '#ffffff' : 'var(--text-muted)',
              }}
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          )}
        </div>

        <div
          className="mt-1.5 flex items-center justify-between px-1 text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="truncate">
            {isDemo ? `體驗模式 · ${activeModel}` : `即時串流 · ${activeModel}`}
          </span>
          {isDemo ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 font-medium underline underline-offset-2"
              style={{ color: 'var(--accent)' }}
            >
              填入 API Key 啟用真實 AI
            </button>
          ) : (
            <span className="hidden sm:inline">Enter 傳送 · Shift+Enter 換行</span>
          )}
        </div>
      </div>
    </div>
  )
}

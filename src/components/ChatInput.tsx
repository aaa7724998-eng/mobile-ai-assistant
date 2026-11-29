import { Activity, ArrowUp, Brain, Sparkles, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getActiveModelId, getActiveModelLabel } from '../config/providers'
import { shouldUseDemoMode } from '../services/aiClient'
import { getModelReferenceRpd, makeUsageKey } from '../services/usageTracker'
import type { AgentSkill, AppSettings, DailyUsageStore } from '../types/chat'

interface ChatInputProps {
  value: string
  isStreaming: boolean
  settings: AppSettings
  skills: AgentSkill[]
  pinnedSkillId: string | null
  memoryCount: number
  dailyUsage: DailyUsageStore
  onChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  onPinSkill: (skillId: string | null) => void
  onOpenSettings: () => void
  onOpenUsage: () => void
  onOpenAgentHub: (tab: 'memory' | 'skills') => void
}

export function ChatInput({
  value,
  isStreaming,
  settings,
  skills,
  pinnedSkillId,
  memoryCount,
  dailyUsage,
  onChange,
  onSend,
  onStop,
  onPinSkill,
  onOpenSettings,
  onOpenUsage,
  onOpenAgentHub,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`
  }, [value])

  const enabledSkills = skills.filter((s) => s.enabled)
  const pinnedSkill = pinnedSkillId ? skills.find((s) => s.id === pinnedSkillId) : undefined

  // Also show skill picker when user types "/" at the beginning of the input
  const isSlashMode = value.startsWith('/') && !value.includes('\n') && !value.includes(' ')
  const slashQuery = isSlashMode ? value.slice(1).toLowerCase() : ''
  const showPopover = pickerOpen || isSlashMode

  const visibleSkills = isSlashMode
    ? enabledSkills.filter(
        (s) =>
          s.name.toLowerCase().includes(slashQuery) ||
          s.id.toLowerCase().includes(slashQuery) ||
          s.description.toLowerCase().includes(slashQuery)
      )
    : enabledSkills

  const canSend = value.trim().length > 0 && !isStreaming
  const isDemo = shouldUseDemoMode(settings)
  const activeModel = getActiveModelLabel(settings)
  const activeModelId = getActiveModelId(settings)
  const activeUsage = dailyUsage.models[makeUsageKey(settings.activeProvider, activeModelId)]
  const activeRefRpd = getModelReferenceRpd(settings.activeProvider, activeModelId)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && showPopover) {
      setPickerOpen(false)
      return
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      if (window.innerWidth >= 768) {
        e.preventDefault()
        if (canSend) {
          setPickerOpen(false)
          onSend()
        }
      }
    }
  }

  const handlePickSkill = (skill: AgentSkill) => {
    onPinSkill(skill.id)
    setPickerOpen(false)
    if (isSlashMode) {
      onChange('')
    }
    textareaRef.current?.focus()
  }

  return (
    <div
      className="safe-bottom relative shrink-0 border-t px-3 pt-2.5 pb-3 sm:px-4"
      style={{
        backgroundColor: 'var(--bg-page)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="relative mx-auto max-w-3xl">
        {/* Floating Skill Picker Popover */}
        {showPopover && (
          <div
            className="animate-sheet-up absolute right-0 bottom-full left-0 z-30 mb-2 overflow-hidden rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              boxShadow: 'var(--shadow-sheet)',
            }}
          >
            <div
              className="flex items-center justify-between border-b px-3.5 py-2"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              <span
                className="text-[11px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                選擇本次要套用的技能卡（輸入 / 可快搜）
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false)
                    onOpenAgentHub('skills')
                  }}
                  className="text-[11px] font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  管理技能
                </button>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  aria-label="關閉技能選單"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="thin-scrollbar max-h-56 overflow-y-auto p-1.5">
              {visibleSkills.length === 0 ? (
                <div
                  className="px-3 py-4 text-center text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  找不到符合的技能卡
                </div>
              ) : (
                visibleSkills.map((skill) => {
                  const selected = pinnedSkillId === skill.id
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      onClick={() => handlePickSkill(skill)}
                      className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <Sparkles
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--accent)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-xs font-medium"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {skill.name}
                        </div>
                        <div
                          className="line-clamp-1 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {skill.description}
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        )}

        {/* Pinned Skill Chip */}
        {pinnedSkill && (
          <div className="mb-2 flex items-center gap-1.5 px-0.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              <Sparkles className="h-3 w-3" />
              <span>已指定技能：{pinnedSkill.name}</span>
              <button
                type="button"
                onClick={() => onPinSkill(null)}
                aria-label="取消指定技能"
                className="ml-0.5 rounded-full p-0.5 hover:bg-black/10"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          </div>
        )}

        <div
          className="flex items-end gap-1.5 rounded-2xl border p-1.5 transition-colors focus-within:border-[var(--border-strong)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--shadow-soft)',
          }}
        >
          <button
            id="btn-skill-picker"
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            aria-label="選擇技能卡"
            title="套用技能卡（或輸入 /）"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-[var(--bg-subtle)] active:scale-95"
            style={{
              color: pinnedSkill || pickerOpen ? 'var(--accent)' : 'var(--text-secondary)',
              backgroundColor: pinnedSkill || pickerOpen ? 'var(--accent-soft)' : 'transparent',
            }}
          >
            <Sparkles className="h-[18px] w-[18px]" />
          </button>

          <textarea
            id="chat-composer-input"
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="輸入訊息，或輸入 / 呼叫技能卡…"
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
              onClick={() => {
                setPickerOpen(false)
                onSend()
              }}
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
          className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="truncate">
            {isDemo ? `體驗模式 · ${activeModel}` : `即時串流 · ${activeModel}`}
          </span>

          <div className="flex shrink-0 items-center gap-3">
            {!isDemo && (
              <button
                id="btn-footer-usage"
                type="button"
                onClick={onOpenUsage}
                className="inline-flex items-center gap-1 hover:underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Activity className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                <span>
                  今日 {activeUsage?.requests ?? 0}
                  {activeRefRpd ? `/${activeRefRpd}` : '次'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenAgentHub('memory')}
              className="inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Brain className="h-3 w-3" style={{ color: 'var(--accent)' }} />
              <span>記憶 {memoryCount}</span>
            </button>

            {isDemo && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="font-medium underline underline-offset-2"
                style={{ color: 'var(--accent)' }}
              >
                設定 API Key
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

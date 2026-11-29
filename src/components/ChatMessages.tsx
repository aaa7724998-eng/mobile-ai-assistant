import {
  AlertCircle,
  ArrowDown,
  Brain,
  Check,
  Copy,
  History,
  KeyRound,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PROVIDERS, STARTER_PROMPTS } from '../config/providers'
import { shouldUseDemoMode } from '../services/aiClient'
import type { AgentActivity, AppSettings, ChatMessage } from '../types/chat'
import { renderMarkdown } from '../utils/markdown'

interface ChatMessagesProps {
  messages: ChatMessage[]
  isStreaming: boolean
  settings: AppSettings
  memoryCount: number
  enabledSkillCount: number
  onPickPrompt: (prompt: string) => void
  onRegenerate: () => void
  onOpenSettings: () => void
  onOpenAgentHub: (tab: 'memory' | 'skills') => void
}

function AssistantMarkdown({
  content,
  isStreamingMessage,
}: {
  content: string
  isStreamingMessage: boolean
}) {
  const html = useMemo(() => renderMarkdown(content), [content])

  const handleContainerClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    const copyBtn = target?.closest<HTMLButtonElement>('[data-copy-code]')
    if (!copyBtn) return

    const encoded = copyBtn.getAttribute('data-copy-code')
    if (!encoded) return
    try {
      const code = decodeURIComponent(encoded)
      await navigator.clipboard.writeText(code)
      const original = copyBtn.textContent
      copyBtn.textContent = '已複製'
      setTimeout(() => {
        copyBtn.textContent = original || '複製'
      }, 1500)
    } catch {
      // Clipboard blocked
    }
  }

  return (
    <div onClick={handleContainerClick} className="ai-prose">
      <div dangerouslySetInnerHTML={{ __html: html }} />
      {isStreamingMessage && <span className="streaming-dot" aria-label="生成中" />}
    </div>
  )
}

function ActivityChips({
  activities,
  onOpenAgentHub,
}: {
  activities: AgentActivity[]
  onOpenAgentHub: (tab: 'memory' | 'skills') => void
}) {
  if (activities.length === 0) return null
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {activities.map((act) => {
        const isSkill = act.type === 'skill_loaded'
        const isSearch = act.type === 'memory_searched'
        const isHistory = act.type === 'history_searched'
        return (
          <button
            key={act.id}
            type="button"
            onClick={() => onOpenAgentHub(isSkill ? 'skills' : 'memory')}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
              color: 'var(--accent)',
            }}
          >
            {isSkill ? (
              <Sparkles className="h-3 w-3 shrink-0" />
            ) : isHistory ? (
              <History className="h-3 w-3 shrink-0" />
            ) : isSearch ? (
              <Search className="h-3 w-3 shrink-0" />
            ) : (
              <Brain className="h-3 w-3 shrink-0" />
            )}
            <span className="truncate">{act.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function ChatMessages({
  messages,
  isStreaming,
  settings,
  memoryCount,
  enabledSkillCount,
  onPickPrompt,
  onRegenerate,
  onOpenSettings,
  onOpenAgentHub,
}: ChatMessagesProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const bottomAnchorRef = useRef<HTMLDivElement>(null)
  const [showScrollDown, setShowScrollDown] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const shouldAutoScrollRef = useRef(true)

  const handleScroll = () => {
    const el = scrollContainerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const nearBottom = distanceFromBottom < 96
    shouldAutoScrollRef.current = nearBottom
    setShowScrollDown(!nearBottom && messages.length > 0)
  }

  useEffect(() => {
    if (shouldAutoScrollRef.current) {
      bottomAnchorRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' })
    }
  }, [messages, isStreaming])

  const scrollToBottom = () => {
    shouldAutoScrollRef.current = true
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth' })
    setShowScrollDown(false)
  }

  const copyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content)
      setCopiedId(msg.id)
      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1500)
    } catch {
      // Ignore clipboard failure
    }
  }

  const hasAnyKey = Object.values(settings.providers).some((p) => p.apiKey.trim().length > 0)
  const isDemo = shouldUseDemoMode(settings)

  return (
    <main className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="thin-scrollbar flex-1 overflow-y-auto px-3.5 py-5 sm:px-5"
      >
        <div className="mx-auto max-w-3xl">
          {messages.length === 0 ? (
            <div className="flex min-h-[60dvh] flex-col justify-center py-6">
              <div className="mb-6 space-y-3">
                <img
                  src="./icons/icon.svg"
                  alt="PocketAI 圖示"
                  className="h-11 w-11 rounded-2xl shadow-sm"
                />
                <h1
                  className="text-2xl font-semibold tracking-tight sm:text-3xl"
                  style={{ color: 'var(--text-primary)' }}
                >
                  今天想一起探索什麼？
                </h1>
                <p
                  className="max-w-md text-sm leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  會自動記住您偏好的行動 AI 助手，支援漸進式技能卡與本機安全儲存。
                </p>

                {/* Quick Agent Hub Access */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenAgentHub('memory')}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Brain className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    <span>個人記憶：{memoryCount} 條</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenAgentHub('skills')}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    <span>技能卡：{enabledSkillCount} 個啟用中</span>
                  </button>
                </div>
              </div>

              {!hasAnyKey && (
                <div
                  className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    boxShadow: 'var(--shadow-soft)',
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <KeyRound
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                    <div className="text-xs leading-relaxed">
                      <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {isDemo ? '目前處於體驗模式' : '尚未設定 AI API Key'}
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        填入您自己的 Gemini、OpenAI 或 Claude Key 即可開始真實對話。
                      </div>
                    </div>
                  </div>
                  <button
                    id="btn-welcome-setup-key"
                    type="button"
                    onClick={onOpenSettings}
                    className="rounded-xl px-3.5 py-2 text-xs font-medium transition-opacity hover:opacity-90 active:scale-95"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: '#ffffff',
                    }}
                  >
                    設定 API Key
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onPickPrompt(item.prompt)}
                    className="group flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] active:scale-[0.985]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <span
                      className="text-sm font-medium"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {item.title}
                    </span>
                    <span
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item.subtitle}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 pb-4">
              {messages.map((msg, idx) => {
                const isLastMessage = idx === messages.length - 1
                const isStreamingThis = isStreaming && isLastMessage && msg.role === 'assistant'

                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div
                        className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap sm:max-w-[76%]"
                        style={{
                          backgroundColor: 'var(--user-bubble-bg)',
                          color: 'var(--user-bubble-text)',
                        }}
                      >
                        {msg.content}
                      </div>
                    </div>
                  )
                }

                return (
                  <article key={msg.id} className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <img
                        src="./icons/icon.svg"
                        alt=""
                        className="h-5 w-5 rounded-md"
                      />
                      <span
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {msg.provider ? PROVIDERS[msg.provider].shortName : 'PocketAI'}
                      </span>
                      {msg.model && (
                        <span
                          className="truncate text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {msg.model}
                        </span>
                      )}
                      {msg.isDemo && (
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          體驗回應
                        </span>
                      )}
                    </div>

                    {msg.isError ? (
                      <div
                        className="flex items-start gap-2.5 rounded-2xl border p-3.5 text-sm"
                        style={{
                          backgroundColor: 'rgba(220, 38, 38, 0.06)',
                          borderColor: 'rgba(220, 38, 38, 0.25)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                        <div className="space-y-2">
                          <p className="m-0 leading-relaxed">{msg.content}</p>
                          <button
                            type="button"
                            onClick={onOpenSettings}
                            className="text-xs font-medium underline underline-offset-2"
                            style={{ color: 'var(--accent)' }}
                          >
                            前往檢查 API 設定
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pl-0 sm:pl-7">
                        {msg.activities && msg.activities.length > 0 && (
                          <ActivityChips
                            activities={msg.activities}
                            onOpenAgentHub={onOpenAgentHub}
                          />
                        )}

                        {msg.content.length === 0 && isStreamingThis ? (
                          <div
                            className="inline-flex items-center gap-2 py-1 text-sm"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span>思考中</span>
                            <span className="streaming-dot" />
                          </div>
                        ) : (
                          <AssistantMarkdown
                            content={msg.content}
                            isStreamingMessage={isStreamingThis}
                          />
                        )}

                        {!isStreamingThis && msg.content.length > 0 && (
                          <div className="mt-2.5 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyMessage(msg)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-[var(--bg-subtle)]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                                  <span style={{ color: 'var(--accent)' }}>已複製</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>複製</span>
                                </>
                              )}
                            </button>

                            {isLastMessage && (
                              <button
                                type="button"
                                onClick={onRegenerate}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-[var(--bg-subtle)]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                <span>重新生成</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                )
              })}
              <div ref={bottomAnchorRef} />
            </div>
          )}
        </div>
      </div>

      {showScrollDown && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="捲動到最新訊息"
          className="absolute right-4 bottom-4 flex h-10 w-10 items-center justify-center rounded-full border transition-transform active:scale-95"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-soft)',
          }}
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}
    </main>
  )
}

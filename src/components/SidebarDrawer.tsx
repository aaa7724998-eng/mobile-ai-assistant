import {
  Brain,
  KeyRound,
  MessageSquare,
  Monitor,
  Moon,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { PROVIDERS } from '../config/providers'
import type { Conversation, ThemeMode } from '../types/chat'

interface SidebarDrawerProps {
  isOpen: boolean
  conversations: Conversation[]
  activeId: string | null
  theme: ThemeMode
  configuredCount: number
  memoryCount: number
  enabledSkillCount: number
  onClose: () => void
  onSelectConversation: (id: string) => void
  onNewChat: () => void
  onDeleteConversation: (id: string) => void
  onChangeTheme: (theme: ThemeMode) => void
  onOpenSettings: () => void
  onOpenAgentHub: (tab: 'memory' | 'skills') => void
}

interface ConversationGroup {
  label: string
  items: Conversation[]
}

function groupConversations(items: Conversation[]): ConversationGroup[] {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000

  const today: Conversation[] = []
  const week: Conversation[] = []
  const earlier: Conversation[] = []

  for (const conv of items) {
    if (conv.updatedAt >= startOfToday) {
      today.push(conv)
    } else if (conv.updatedAt >= sevenDaysAgo) {
      week.push(conv)
    } else {
      earlier.push(conv)
    }
  }

  const groups: ConversationGroup[] = []
  if (today.length) groups.push({ label: '今天', items: today })
  if (week.length) groups.push({ label: '過去 7 天', items: week })
  if (earlier.length) groups.push({ label: '更早之前', items: earlier })
  return groups
}

export function SidebarDrawer({
  isOpen,
  conversations,
  activeId,
  theme,
  configuredCount,
  memoryCount,
  enabledSkillCount,
  onClose,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  onChangeTheme,
  onOpenSettings,
  onOpenAgentHub,
}: SidebarDrawerProps) {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt)
    if (!q) return sorted
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    )
  }, [conversations, query])

  const groups = useMemo(() => groupConversations(filtered), [filtered])

  const themeOptions: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
    { value: 'light', label: '淺色', icon: Sun },
    { value: 'dark', label: '深色', icon: Moon },
    { value: 'system', label: '自動', icon: Monitor },
  ]

  return (
    <>
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 lg:hidden ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Drawer / Desktop Sidebar */}
      <aside
        aria-label="對話紀錄側邊欄"
        className={`safe-top safe-bottom fixed inset-y-0 left-0 z-50 flex w-[84vw] max-w-[300px] flex-col border-r transition-transform duration-200 ease-out lg:static lg:z-10 lg:w-[276px] lg:shrink-0 lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:hidden'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {/* Top bar */}
        <div className="flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <img
              src="./icons/icon.svg"
              alt="PocketAI"
              className="h-7 w-7 rounded-lg"
            />
            <span
              className="text-[15px] font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              PocketAI
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉側邊欄"
            className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-subtle)] lg:hidden"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* New chat + search */}
        <div className="space-y-2.5 px-3 pb-3">
          <button
            id="btn-sidebar-new-chat"
            type="button"
            onClick={() => {
              onNewChat()
              onClose()
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--user-bubble-bg)',
              color: 'var(--user-bubble-text)',
            }}
          >
            <Plus className="h-4 w-4" />
            <span>開啟新對話</span>
          </button>

          <div
            className="flex items-center gap-2 rounded-xl border px-3 py-2"
            style={{
              backgroundColor: 'var(--bg-page)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              id="input-search-history"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋對話紀錄…"
              className="w-full bg-transparent text-xs outline-none placeholder:text-[var(--text-muted)]"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
        </div>

        {/* Conversation List */}
        <nav className="thin-scrollbar flex-1 overflow-y-auto px-2.5 pb-4">
          {groups.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <MessageSquare
                className="mx-auto mb-2 h-6 w-6 opacity-35"
                style={{ color: 'var(--text-muted)' }}
              />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {query.trim() ? '找不到符合的對話' : '尚無對話紀錄'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((group) => (
                <div key={group.label}>
                  <div
                    className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {group.label}
                  </div>
                  <ul className="space-y-0.5">
                    {group.items.map((conv) => {
                      const active = conv.id === activeId
                      return (
                        <li key={conv.id} className="group relative flex items-center">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id)
                              onClose()
                            }}
                            className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 pr-9 text-left transition-colors"
                            style={{
                              backgroundColor: active ? 'var(--bg-subtle)' : 'transparent',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13px] font-medium leading-snug">
                                {conv.title || '新對話'}
                              </div>
                              <div
                                className="mt-0.5 flex items-center gap-1.5 text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <span>{PROVIDERS[conv.provider]?.shortName ?? conv.provider}</span>
                                <span>·</span>
                                <span>{conv.messages.length} 則訊息</span>
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`刪除對話：${conv.title}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              onDeleteConversation(conv.id)
                            }}
                            className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-lg opacity-60 transition-opacity hover:bg-[var(--bg-hover)] hover:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </nav>

        {/* Bottom Footer */}
        <div
          className="space-y-2.5 border-t p-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div
            className="grid grid-cols-3 gap-1 rounded-xl p-1"
            style={{ backgroundColor: 'var(--bg-page)' }}
          >
            {themeOptions.map((opt) => {
              const Icon = opt.icon
              const selected = theme === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeTheme(opt.value)}
                  className="flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all"
                  style={{
                    backgroundColor: selected ? 'var(--bg-surface)' : 'transparent',
                    color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: selected ? 'var(--shadow-soft)' : 'none',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{opt.label}</span>
                </button>
              )
            })}
          </div>

          <button
            id="btn-sidebar-agent-hub"
            type="button"
            onClick={() => {
              onClose()
              onOpenAgentHub('memory')
            }}
            className="flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)]"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="flex items-center gap-2">
              <Brain className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>記憶與技能中心</span>
            </span>
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {memoryCount} 記憶 · {enabledSkillCount} 技能
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose()
              onOpenSettings()
            }}
            className="flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)]"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>API Key 與模型設定</span>
            </span>
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {configuredCount}/3 已設定
            </span>
          </button>
        </div>
      </aside>
    </>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AgentHubModal, type AgentHubTab } from './components/AgentHubModal'
import { ChatInput } from './components/ChatInput'
import { ChatMessages } from './components/ChatMessages'
import { Header } from './components/Header'
import { ModelSheet } from './components/ModelSheet'
import { SettingsModal, type SettingsTab } from './components/SettingsModal'
import { SidebarDrawer } from './components/SidebarDrawer'
import { DEFAULT_SETTINGS, getActiveModelId } from './config/providers'
import { BUILTIN_SKILLS } from './config/skills'
import { streamChatResponse } from './services/aiClient'
import { runBackgroundMemoryExtractor } from './services/memoryExtractor'
import {
  clearAllLocalData,
  exportConversationsJson,
  exportMemoriesMarkdown,
  loadConversations,
  loadMemories,
  loadSettings,
  loadSkills,
  saveConversations,
  saveMemories,
  saveSettings,
  saveSkills,
} from './services/storage'
import {
  loadDailyUsage,
  resetDailyUsage,
  subscribeDailyUsage,
} from './services/usageTracker'
import type {
  AgentActivity,
  AgentSkill,
  AppSettings,
  ChatMessage,
  Conversation,
  DailyUsageStore,
  MemoryCategory,
  MemoryItem,
  MemoryTier,
  ProviderId,
  ThemeMode,
} from './types/chat'

function createId(prefix = ''): string {
  const core =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  return prefix ? `${prefix}-${core.slice(0, 8)}` : core
}

function buildConversationTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > 26 ? `${clean.slice(0, 26)}…` : clean || '新對話'
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations())
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories())
  const [skills, setSkills] = useState<AgentSkill[]>(() => loadSkills())
  const [dailyUsage, setDailyUsage] = useState<DailyUsageStore>(() => loadDailyUsage())
  const [activeConvId, setActiveConvId] = useState<string | null>(() => {
    const existing = loadConversations()
    return existing[0]?.id ?? null
  })
  const [input, setInput] = useState('')
  const [pinnedSkillId, setPinnedSkillId] = useState<string | null>(null)
  const [isStreaming, setIsStreaming] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  )
  const [modelSheetOpen, setModelSheetOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialProvider, setSettingsInitialProvider] = useState<ProviderId | undefined>()
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('providers')
  const [agentHubOpen, setAgentHubOpen] = useState(false)
  const [agentHubTab, setAgentHubTab] = useState<AgentHubTab>('memory')

  const abortRef = useRef<AbortController | null>(null)
  const memoriesRef = useRef<MemoryItem[]>(memories)
  const conversationsRef = useRef<Conversation[]>(conversations)

  // Keep daily usage reactively synced across main & background API calls
  useEffect(() => {
    return subscribeDailyUsage(() => {
      setDailyUsage(loadDailyUsage())
    })
  }, [])

  // Persist local data
  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    conversationsRef.current = conversations
    saveConversations(conversations)
  }, [conversations])

  useEffect(() => {
    memoriesRef.current = memories
    saveMemories(memories)
  }, [memories])

  useEffect(() => {
    saveSkills(skills)
  }, [skills])

  // Apply light/dark theme to <html> and mobile status bar
  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = () => {
      const useDark =
        settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
      root.classList.toggle('dark', useDark)
      const metaTheme = document.querySelector('meta[name="theme-color"]')
      if (metaTheme) {
        metaTheme.setAttribute('content', useDark ? '#111110' : '#F8F7F4')
      }
    }

    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [settings.theme])

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [conversations, activeConvId]
  )

  const configuredCount = useMemo(
    () => Object.values(settings.providers).filter((p) => p.apiKey.trim().length > 0).length,
    [settings.providers]
  )

  const enabledSkillCount = useMemo(
    () => skills.filter((s) => s.enabled).length,
    [skills]
  )

  const openAgentHub = useCallback((tab: AgentHubTab) => {
    setAgentHubTab(tab)
    setAgentHubOpen(true)
  }, [])

  const addOrDedupeMemory = useCallback(
    (payload: {
      content: string
      compact?: string
      category: MemoryCategory
      tier: MemoryTier
      source: 'user' | 'agent'
    }): MemoryItem => {
      const clean = payload.content.trim()
      const existing = memoriesRef.current.find(
        (m) => m.content.trim().toLowerCase() === clean.toLowerCase()
      )
      if (existing) {
        const updated: MemoryItem = {
          ...existing,
          compact: payload.compact?.trim() || existing.compact,
          category: payload.category,
          tier: payload.tier,
          updatedAt: Date.now(),
        }
        setMemories((prev) => prev.map((m) => (m.id === existing.id ? updated : m)))
        return updated
      }

      const now = Date.now()
      const created: MemoryItem = {
        id: createId('mem'),
        content: clean,
        compact: payload.compact?.trim() || undefined,
        category: payload.category,
        tier: payload.tier,
        source: payload.source,
        createdAt: now,
        updatedAt: now,
      }
      setMemories((prev) => [created, ...prev])
      return created
    },
    []
  )

  const updateMemory = useCallback(
    (
      id: string,
      updates: { content: string; compact?: string; category: MemoryCategory; tier: MemoryTier }
    ) => {
      setMemories((prev) =>
        prev.map((m) =>
          m.id === id
            ? {
                ...m,
                content: updates.content,
                compact: updates.compact,
                category: updates.category,
                tier: updates.tier,
                updatedAt: Date.now(),
              }
            : m
        )
      )
    },
    []
  )

  const toggleMemoryTier = useCallback((id: string) => {
    setMemories((prev) =>
      prev.map((m) =>
        m.id === id
          ? { ...m, tier: m.tier === 'core' ? 'archival' : 'core', updatedAt: Date.now() }
          : m
      )
    )
  }, [])

  const deleteMemoryById = useCallback((id: string): boolean => {
    const exists = memoriesRef.current.some((m) => m.id === id)
    if (!exists) return false
    setMemories((prev) => prev.filter((m) => m.id !== id))
    return true
  }, [])

  const upsertSkill = useCallback((skill: AgentSkill) => {
    setSkills((prev) => {
      const idx = prev.findIndex((s) => s.id === skill.id)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = skill
        return copy
      }
      return [skill, ...prev]
    })
  }, [])

  const toggleSkill = useCallback((id: string) => {
    setSkills((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled, updatedAt: Date.now() } : s))
    )
  }, [])

  const deleteSkill = useCallback((id: string) => {
    setSkills((prev) => prev.filter((s) => s.id !== id))
    setPinnedSkillId((prev) => (prev === id ? null : prev))
  }, [])

  const resetBuiltInSkills = useCallback(() => {
    setSkills((prev) => {
      const existingIds = new Set(prev.map((s) => s.id))
      const missing = BUILTIN_SKILLS.filter((b) => !existingIds.has(b.id))
      return [...prev, ...structuredClone(missing)]
    })
  }, [])

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setIsStreaming(false)
  }, [])

  const runAssistantStream = useCallback(
    async (
      convId: string,
      historyForApi: ChatMessage[],
      assistantMsgId: string,
      activePinnedSkillId: string | null
    ) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setIsStreaming(true)

      let accumulated = ''
      const activities: AgentActivity[] = []

      if (activePinnedSkillId) {
        const pinned = skills.find((s) => s.id === activePinnedSkillId)
        if (pinned) {
          activities.push({
            id: createId('act'),
            type: 'skill_loaded',
            label: `使用技能：${pinned.name}`,
            detail: pinned.id,
          })
          setConversations((prev) =>
            prev.map((conv) =>
              conv.id !== convId
                ? conv
                : {
                    ...conv,
                    messages: conv.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, activities: [...activities] } : m
                    ),
                  }
            )
          )
        }
      }

      const pushActivity = (activity: AgentActivity) => {
        activities.push(activity)
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id !== convId
              ? conv
              : {
                  ...conv,
                  messages: conv.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, activities: [...activities] } : m
                  ),
                }
          )
        )
      }

      const pastConversations = conversationsRef.current.filter((c) => c.id !== convId)
      const currentSummary = conversationsRef.current.find((c) => c.id === convId)?.summary
      const lastUserMessage =
        [...historyForApi].reverse().find((m) => m.role === 'user')?.content ?? ''

      try {
        const result = await streamChatResponse({
          settings,
          messages: historyForApi,
          signal: controller.signal,
          agent: {
            memories: memoriesRef.current,
            skills,
            pastConversations,
            pinnedSkillId: activePinnedSkillId,
            autoMemory: settings.autoMemory,
            compactMemory: settings.compactMemory,
            crossChatMemory: settings.crossChatMemory,
            enableSkills: settings.enableSkills,
            onSaveMemory: (payload) => addOrDedupeMemory({ ...payload, source: 'agent' }),
            onDeleteMemory: deleteMemoryById,
            onActivity: pushActivity,
          },
          onChunk: (delta) => {
            accumulated += delta
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== convId) return conv
                return {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: accumulated } : m
                  ),
                }
              })
            )
          },
        })

        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== convId) return conv
            return {
              ...conv,
              updatedAt: Date.now(),
              messages: conv.messages.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: accumulated || '（模型未回傳文字內容）',
                      isDemo: result.isDemo,
                      activities: activities.length > 0 ? [...activities] : undefined,
                    }
                  : m
              ),
            }
          })
        )

        // Fire-and-forget silent background memory & episodic summary extractor
        if (
          !controller.signal.aborted &&
          accumulated.trim().length > 0 &&
          settings.autoMemory &&
          settings.backgroundExtract
        ) {
          void runBackgroundMemoryExtractor({
            settings,
            userMessage: lastUserMessage,
            assistantMessage: accumulated,
            existingMemories: memoriesRef.current,
            previousSummary: currentSummary,
          }).then((extracted) => {
            if (extracted.conversationSummary) {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === convId ? { ...c, summary: extracted.conversationSummary } : c
                )
              )
            }

            if (extracted.newMemories.length > 0) {
              for (const payload of extracted.newMemories) {
                const alreadyExists = memoriesRef.current.some(
                  (m) =>
                    m.content.trim().toLowerCase() === payload.content.trim().toLowerCase() ||
                    (payload.compact &&
                      m.compact?.trim().toLowerCase() === payload.compact.trim().toLowerCase())
                )
                if (alreadyExists) continue

                const saved = addOrDedupeMemory({ ...payload, source: 'agent' })
                const tierLabel = saved.tier === 'core' ? '核心' : '封存'
                pushActivity({
                  id: createId('act'),
                  type: 'memory_saved',
                  label: `背景自動記住（${tierLabel}）：${saved.content}`,
                  detail: saved.compact,
                })
              }
            }
          })
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return
        }
        const errorMessage = err instanceof Error ? err.message : '發生未知錯誤，請稍後再試。'
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== convId) return conv
            return {
              ...conv,
              updatedAt: Date.now(),
              messages: conv.messages.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: accumulated
                        ? `${accumulated}\n\n---\n⚠️ ${errorMessage}`
                        : errorMessage,
                      isError: !accumulated,
                    }
                  : m
              ),
            }
          })
        )
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
        }
        setIsStreaming(false)
      }
    },
    [addOrDedupeMemory, deleteMemoryById, settings, skills]
  )

  const sendMessage = useCallback(
    (overrideText?: string) => {
      const content = (overrideText ?? input).trim()
      if (!content || isStreaming) return

      const now = Date.now()
      const activeProvider = settings.activeProvider
      const activeModel = getActiveModelId(settings)
      const activePinned = pinnedSkillId

      const userMsg: ChatMessage = {
        id: createId(),
        role: 'user',
        content,
        createdAt: now,
      }

      const assistantMsgId = createId()
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        provider: activeProvider,
        model: activeModel,
      }

      let targetConvId = activeConvId
      let historyForApi: ChatMessage[] = []

      if (!targetConvId || !conversations.some((c) => c.id === targetConvId)) {
        targetConvId = createId()
        const newConv: Conversation = {
          id: targetConvId,
          title: buildConversationTitle(content),
          messages: [userMsg, assistantPlaceholder],
          createdAt: now,
          updatedAt: now,
          provider: activeProvider,
          model: activeModel,
        }
        historyForApi = [userMsg]
        setConversations((prev) => [newConv, ...prev])
        setActiveConvId(targetConvId)
      } else {
        const current = conversations.find((c) => c.id === targetConvId)!
        historyForApi = [...current.messages, userMsg]
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== targetConvId) return c
            return {
              ...c,
              title: c.messages.length === 0 ? buildConversationTitle(content) : c.title,
              provider: activeProvider,
              model: activeModel,
              updatedAt: now,
              messages: [...c.messages, userMsg, assistantPlaceholder],
            }
          })
        )
      }

      if (!overrideText) setInput('')
      setPinnedSkillId(null)
      void runAssistantStream(targetConvId, historyForApi, assistantMsgId, activePinned)
    },
    [activeConvId, conversations, input, isStreaming, pinnedSkillId, runAssistantStream, settings]
  )

  const handleRegenerate = useCallback(() => {
    if (!activeConversation || isStreaming) return
    const msgs = activeConversation.messages
    if (msgs.length === 0) return

    const baseMessages =
      msgs[msgs.length - 1].role === 'assistant' ? msgs.slice(0, -1) : msgs
    if (baseMessages.length === 0) return

    const activeProvider = settings.activeProvider
    const activeModel = getActiveModelId(settings)
    const assistantMsgId = createId()
    const placeholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      provider: activeProvider,
      model: activeModel,
    }

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              provider: activeProvider,
              model: activeModel,
              updatedAt: Date.now(),
              messages: [...baseMessages, placeholder],
            }
          : c
      )
    )

    void runAssistantStream(activeConversation.id, baseMessages, assistantMsgId, pinnedSkillId)
  }, [activeConversation, isStreaming, pinnedSkillId, runAssistantStream, settings])

  const handleNewChat = () => {
    stopGeneration()
    setActiveConvId(null)
    setInput('')
    setPinnedSkillId(null)
  }

  const handleDeleteConversation = (id: string) => {
    if (id === activeConvId) {
      stopGeneration()
      setActiveConvId(null)
    }
    setConversations((prev) => prev.filter((c) => c.id !== id))
  }

  const handleSelectModel = (providerId: ProviderId, modelId: string) => {
    setSettings((prev) => {
      const current = prev.providers[providerId]
      const isCustom = current.customModel.trim() === modelId
      return {
        ...prev,
        activeProvider: providerId,
        providers: {
          ...prev.providers,
          [providerId]: {
            ...current,
            selectedModel: isCustom ? current.selectedModel : modelId,
            customModel: isCustom ? current.customModel : '',
          },
        },
      }
    })
  }

  const handleChangeTheme = (theme: ThemeMode) => {
    setSettings((prev) => ({ ...prev, theme }))
  }

  const handleExportChats = () => {
    const json = exportConversationsJson(conversations, memories, skills)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pocket-ai-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExportMemoriesMd = () => {
    const md = exportMemoriesMarkdown(memories)
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'MEMORY.md'
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleClearAllData = () => {
    stopGeneration()
    clearAllLocalData()
    setDailyUsage(resetDailyUsage())
    setSettings(structuredClone(DEFAULT_SETTINGS))
    setConversations([])
    setMemories([])
    setSkills(structuredClone(BUILTIN_SKILLS))
    setActiveConvId(null)
    setPinnedSkillId(null)
  }

  const openSettingsModal = (tab: SettingsTab = 'providers', provider?: ProviderId) => {
    setSettingsInitialTab(tab)
    setSettingsInitialProvider(provider ?? settings.activeProvider)
    setSettingsOpen(true)
  }

  return (
    <div
      className="flex h-[100dvh] w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      <SidebarDrawer
        isOpen={sidebarOpen}
        conversations={conversations}
        activeId={activeConvId}
        theme={settings.theme}
        configuredCount={configuredCount}
        memoryCount={memories.length}
        enabledSkillCount={enabledSkillCount}
        onClose={() => setSidebarOpen(false)}
        onSelectConversation={(id) => {
          stopGeneration()
          setActiveConvId(id)
        }}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onChangeTheme={handleChangeTheme}
        onOpenSettings={() => openSettingsModal('providers')}
        onOpenAgentHub={openAgentHub}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          settings={settings}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onOpenModelSheet={() => setModelSheetOpen(true)}
          onNewChat={handleNewChat}
          onOpenSettings={() => openSettingsModal('providers')}
        />

        <ChatMessages
          messages={activeConversation?.messages ?? []}
          isStreaming={isStreaming}
          settings={settings}
          memoryCount={memories.length}
          enabledSkillCount={enabledSkillCount}
          onPickPrompt={(prompt) => sendMessage(prompt)}
          onRegenerate={handleRegenerate}
          onOpenSettings={() => openSettingsModal('providers')}
          onOpenAgentHub={openAgentHub}
        />

        <ChatInput
          value={input}
          isStreaming={isStreaming}
          settings={settings}
          skills={skills}
          pinnedSkillId={pinnedSkillId}
          memoryCount={memories.length}
          dailyUsage={dailyUsage}
          onChange={setInput}
          onSend={() => sendMessage()}
          onStop={stopGeneration}
          onPinSkill={setPinnedSkillId}
          onOpenSettings={() => openSettingsModal('providers')}
          onOpenUsage={() => openSettingsModal('usage')}
          onOpenAgentHub={openAgentHub}
        />
      </div>

      <ModelSheet
        isOpen={modelSheetOpen}
        settings={settings}
        dailyUsage={dailyUsage}
        onClose={() => setModelSheetOpen(false)}
        onSelectModel={handleSelectModel}
        onOpenSettingsForProvider={(providerId) => openSettingsModal('providers', providerId)}
      />

      {settingsOpen && (
        <SettingsModal
          initialProvider={settingsInitialProvider}
          initialTab={settingsInitialTab}
          settings={settings}
          dailyUsage={dailyUsage}
          conversationCount={conversations.length}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={setSettings}
          onResetDailyUsage={() => setDailyUsage(resetDailyUsage())}
          onExportChats={handleExportChats}
          onClearAllData={handleClearAllData}
        />
      )}

      {agentHubOpen && (
        <AgentHubModal
          initialTab={agentHubTab}
          settings={settings}
          memories={memories}
          skills={skills}
          onClose={() => setAgentHubOpen(false)}
          onUpdateSettings={setSettings}
          onAddMemory={addOrDedupeMemory}
          onUpdateMemory={updateMemory}
          onToggleMemoryTier={toggleMemoryTier}
          onDeleteMemory={deleteMemoryById}
          onReplaceMemories={setMemories}
          onExportMemoriesMd={handleExportMemoriesMd}
          onUpsertSkill={upsertSkill}
          onToggleSkill={toggleSkill}
          onDeleteSkill={deleteSkill}
          onResetBuiltInSkills={resetBuiltInSkills}
          onPinSkill={setPinnedSkillId}
        />
      )}
    </div>
  )
}

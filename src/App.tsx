import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChatInput } from './components/ChatInput'
import { ChatMessages } from './components/ChatMessages'
import { Header } from './components/Header'
import { ModelSheet } from './components/ModelSheet'
import { SettingsModal } from './components/SettingsModal'
import { SidebarDrawer } from './components/SidebarDrawer'
import { DEFAULT_SETTINGS, getActiveModelId } from './config/providers'
import { streamChatResponse } from './services/aiClient'
import {
  clearAllLocalData,
  exportConversationsJson,
  loadConversations,
  loadSettings,
  saveConversations,
  saveSettings,
} from './services/storage'
import type { AppSettings, ChatMessage, Conversation, ProviderId, ThemeMode } from './types/chat'

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function buildConversationTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > 26 ? `${clean.slice(0, 26)}…` : clean || '新對話'
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations())
  const [activeConvId, setActiveConvId] = useState<string | null>(() => {
    const existing = loadConversations()
    return existing[0]?.id ?? null
  })
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  )
  const [modelSheetOpen, setModelSheetOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialProvider, setSettingsInitialProvider] = useState<ProviderId | undefined>()

  const abortRef = useRef<AbortController | null>(null)

  // Persist settings
  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  // Persist conversations
  useEffect(() => {
    saveConversations(conversations)
  }, [conversations])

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

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setIsStreaming(false)
  }, [])

  const runAssistantStream = useCallback(
    async (convId: string, historyForApi: ChatMessage[], assistantMsgId: string) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setIsStreaming(true)

      let accumulated = ''

      try {
        const result = await streamChatResponse({
          settings,
          messages: historyForApi,
          signal: controller.signal,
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
                    }
                  : m
              ),
            }
          })
        )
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
                      content: accumulated ? `${accumulated}\n\n---\n⚠️ ${errorMessage}` : errorMessage,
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
    [settings]
  )

  const sendMessage = useCallback(
    (overrideText?: string) => {
      const content = (overrideText ?? input).trim()
      if (!content || isStreaming) return

      const now = Date.now()
      const activeProvider = settings.activeProvider
      const activeModel = getActiveModelId(settings)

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
      void runAssistantStream(targetConvId, historyForApi, assistantMsgId)
    },
    [activeConvId, conversations, input, isStreaming, runAssistantStream, settings]
  )

  const handleRegenerate = useCallback(() => {
    if (!activeConversation || isStreaming) return
    const msgs = activeConversation.messages
    if (msgs.length === 0) return

    // Trim trailing assistant message if present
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

    void runAssistantStream(activeConversation.id, baseMessages, assistantMsgId)
  }, [activeConversation, isStreaming, runAssistantStream, settings])

  const handleNewChat = () => {
    stopGeneration()
    setActiveConvId(null)
    setInput('')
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
    const json = exportConversationsJson(conversations)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pocket-ai-chats-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleClearAllData = () => {
    stopGeneration()
    clearAllLocalData()
    setSettings(structuredClone(DEFAULT_SETTINGS))
    setConversations([])
    setActiveConvId(null)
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
        onClose={() => setSidebarOpen(false)}
        onSelectConversation={(id) => {
          stopGeneration()
          setActiveConvId(id)
        }}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onChangeTheme={handleChangeTheme}
        onOpenSettings={() => {
          setSettingsInitialProvider(settings.activeProvider)
          setSettingsOpen(true)
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          settings={settings}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onOpenModelSheet={() => setModelSheetOpen(true)}
          onNewChat={handleNewChat}
          onOpenSettings={() => {
            setSettingsInitialProvider(settings.activeProvider)
            setSettingsOpen(true)
          }}
        />

        <ChatMessages
          messages={activeConversation?.messages ?? []}
          isStreaming={isStreaming}
          settings={settings}
          onPickPrompt={(prompt) => sendMessage(prompt)}
          onRegenerate={handleRegenerate}
          onOpenSettings={() => {
            setSettingsInitialProvider(settings.activeProvider)
            setSettingsOpen(true)
          }}
        />

        <ChatInput
          value={input}
          isStreaming={isStreaming}
          settings={settings}
          onChange={setInput}
          onSend={() => sendMessage()}
          onStop={stopGeneration}
          onOpenSettings={() => {
            setSettingsInitialProvider(settings.activeProvider)
            setSettingsOpen(true)
          }}
        />
      </div>

      <ModelSheet
        isOpen={modelSheetOpen}
        settings={settings}
        onClose={() => setModelSheetOpen(false)}
        onSelectModel={handleSelectModel}
        onOpenSettingsForProvider={(providerId) => {
          setSettingsInitialProvider(providerId)
          setSettingsOpen(true)
        }}
      />

      {settingsOpen && (
        <SettingsModal
          initialProvider={settingsInitialProvider}
          settings={settings}
          conversationCount={conversations.length}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={setSettings}
          onExportChats={handleExportChats}
          onClearAllData={handleClearAllData}
        />
      )}
    </div>
  )
}

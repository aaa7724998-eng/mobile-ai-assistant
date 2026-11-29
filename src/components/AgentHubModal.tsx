import {
  BookOpen,
  Brain,
  Check,
  Download,
  FileUp,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useRef, useState } from 'react'
import {
  BUILTIN_SKILLS,
  formatSkillAsMarkdown,
  MEMORY_CATEGORY_LABELS,
  parseSkillMarkdown,
} from '../config/skills'
import type { AgentSkill, AppSettings, MemoryCategory, MemoryItem } from '../types/chat'

export type AgentHubTab = 'memory' | 'skills'

interface AgentHubModalProps {
  initialTab: AgentHubTab
  settings: AppSettings
  memories: MemoryItem[]
  skills: AgentSkill[]
  onClose: () => void
  onUpdateSettings: (next: AppSettings) => void
  onAddMemory: (content: string, category: MemoryCategory, source: 'user' | 'agent') => void
  onUpdateMemory: (id: string, content: string, category: MemoryCategory) => void
  onDeleteMemory: (id: string) => void
  onExportMemoriesMd: () => void
  onUpsertSkill: (skill: AgentSkill) => void
  onToggleSkill: (id: string) => void
  onDeleteSkill: (id: string) => void
  onResetBuiltInSkills: () => void
  onPinSkill: (skillId: string) => void
}

const CATEGORIES: MemoryCategory[] = ['preference', 'profile', 'project', 'note']

function createSkillSlug(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const suffix = Math.random().toString(36).slice(2, 6)
  return ascii ? `${ascii}-${suffix}` : `skill-${suffix}`
}

export function AgentHubModal({
  initialTab,
  settings,
  memories,
  skills,
  onClose,
  onUpdateSettings,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onExportMemoriesMd,
  onUpsertSkill,
  onToggleSkill,
  onDeleteSkill,
  onResetBuiltInSkills,
  onPinSkill,
}: AgentHubModalProps) {
  const [tab, setTab] = useState<AgentHubTab>(initialTab)

  // Memory state
  const [newMemContent, setNewMemContent] = useState('')
  const [newMemCategory, setNewMemCategory] = useState<MemoryCategory>('preference')
  const [editingMemId, setEditingMemId] = useState<string | null>(null)
  const [editingMemText, setEditingMemText] = useState('')
  const [editingMemCat, setEditingMemCat] = useState<MemoryCategory>('preference')

  // Skill editor state
  const [skillEditorOpen, setSkillEditorOpen] = useState(false)
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null)
  const [skillName, setSkillName] = useState('')
  const [skillDesc, setSkillDesc] = useState('')
  const [skillInstructions, setSkillInstructions] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleAddMemorySubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = newMemContent.trim()
    if (!clean) return
    onAddMemory(clean, newMemCategory, 'user')
    setNewMemContent('')
  }

  const startEditMemory = (item: MemoryItem) => {
    setEditingMemId(item.id)
    setEditingMemText(item.content)
    setEditingMemCat(item.category)
  }

  const saveEditMemory = () => {
    if (!editingMemId || !editingMemText.trim()) return
    onUpdateMemory(editingMemId, editingMemText.trim(), editingMemCat)
    setEditingMemId(null)
  }

  const openNewSkillEditor = () => {
    setEditingSkillId(null)
    setSkillName('')
    setSkillDesc('')
    setSkillInstructions('')
    setImportError(null)
    setSkillEditorOpen(true)
  }

  const openEditSkillEditor = (skill: AgentSkill) => {
    setEditingSkillId(skill.id)
    setSkillName(skill.name)
    setSkillDesc(skill.description)
    setSkillInstructions(skill.instructions)
    setImportError(null)
    setSkillEditorOpen(true)
  }

  const handleSaveSkill = (e: React.FormEvent) => {
    e.preventDefault()
    if (!skillName.trim() || !skillInstructions.trim()) return

    const existing = editingSkillId ? skills.find((s) => s.id === editingSkillId) : undefined
    const skill: AgentSkill = {
      id: existing?.id ?? createSkillSlug(skillName),
      name: skillName.trim(),
      description: skillDesc.trim() || `在需要「${skillName.trim()}」時自動套用`,
      instructions: skillInstructions.trim(),
      enabled: existing?.enabled ?? true,
      isBuiltIn: existing?.isBuiltIn ?? false,
      updatedAt: Date.now(),
    }
    onUpsertSkill(skill)
    setSkillEditorOpen(false)
  }

  const handleImportSkillFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const text = await file.text()
      const parsed = parseSkillMarkdown(text)
      setEditingSkillId(null)
      setSkillName(parsed.name)
      setSkillDesc(parsed.description)
      setSkillInstructions(parsed.instructions)
      setImportError(null)
      setSkillEditorOpen(true)
    } catch {
      setImportError('無法讀取此 Markdown 檔案，請確認格式。')
    }
  }

  const handleDownloadSkill = (skill: AgentSkill) => {
    const md = formatSkillAsMarkdown(skill)
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${skill.id}.SKILL.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const missingBuiltInCount = BUILTIN_SKILLS.filter(
    (b) => !skills.some((s) => s.id === b.id)
  ).length

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="個人記憶與技能管理"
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
              Agent 記憶與技能中心
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              本機 MEMORY.md 自動記憶 · SKILL.md 漸進式載入
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉記憶與技能中心"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3">
          <div
            className="grid grid-cols-2 gap-1 rounded-xl p-1"
            style={{ backgroundColor: 'var(--bg-page)' }}
          >
            <button
              id="tab-agent-memory"
              type="button"
              onClick={() => setTab('memory')}
              className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-all"
              style={{
                backgroundColor: tab === 'memory' ? 'var(--bg-surface)' : 'transparent',
                color: tab === 'memory' ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: tab === 'memory' ? 'var(--shadow-soft)' : 'none',
              }}
            >
              <Brain className="h-3.5 w-3.5" />
              <span>個人記憶 ({memories.length})</span>
            </button>

            <button
              id="tab-agent-skills"
              type="button"
              onClick={() => setTab('skills')}
              className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-all"
              style={{
                backgroundColor: tab === 'skills' ? 'var(--bg-surface)' : 'transparent',
                color: tab === 'skills' ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: tab === 'skills' ? 'var(--shadow-soft)' : 'none',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>技能卡 ({skills.filter((s) => s.enabled).length}/{skills.length})</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-4">
          {tab === 'memory' && (
            <div className="space-y-4">
              {/* Auto-Memory Toggle */}
              <div
                className="flex items-center justify-between gap-3 rounded-2xl border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    AI 自動記憶（MEMORY.md）
                  </div>
                  <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    對話中提到偏好、背景或說「記住…」時自動寫入本機，開新對話也記得您
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.autoMemory}
                  onClick={() =>
                    onUpdateSettings({ ...settings, autoMemory: !settings.autoMemory })
                  }
                  className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                  style={{
                    backgroundColor: settings.autoMemory
                      ? 'var(--accent)'
                      : 'var(--border-strong)',
                  }}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                      settings.autoMemory ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Manual Add Memory Form */}
              <form
                onSubmit={handleAddMemorySubmit}
                className="space-y-2.5 rounded-2xl border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {CATEGORIES.map((cat) => {
                    const selected = newMemCategory === cat
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setNewMemCategory(cat)}
                        className="rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          color: selected ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {MEMORY_CATEGORY_LABELS[cat]}
                      </button>
                    )
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    id="input-new-memory"
                    type="text"
                    value={newMemContent}
                    onChange={(e) => setNewMemContent(e.target.value)}
                    placeholder="例如：我都用 TypeScript，偏好簡短重點回答"
                    className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs outline-none placeholder:text-[var(--text-muted)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!newMemContent.trim()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium text-white transition-opacity disabled:opacity-40"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>新增</span>
                  </button>
                </div>
              </form>

              {/* Memory List */}
              {memories.length === 0 ? (
                <div
                  className="rounded-2xl border border-dashed px-4 py-8 text-center"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <Brain
                    className="mx-auto mb-2 h-6 w-6 opacity-40"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    尚未儲存任何個人記憶
                  </div>
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    可以直接在對話說「記住我喜歡條列式回覆」，或在上方手動新增。
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      已儲存 {memories.length} 條記憶（僅存於本機裝置）
                    </span>
                    <button
                      type="button"
                      onClick={onExportMemoriesMd}
                      className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Download className="h-3 w-3" />
                      <span>匯出 MEMORY.md</span>
                    </button>
                  </div>

                  {memories.map((item) => {
                    const isEditing = editingMemId === item.id
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl border p-3"
                        style={{
                          backgroundColor: 'var(--bg-page)',
                          borderColor: 'var(--border-hairline)',
                        }}
                      >
                        {isEditing ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1">
                              {CATEGORIES.map((cat) => (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => setEditingMemCat(cat)}
                                  className="rounded-md px-2 py-0.5 text-[10px] font-medium"
                                  style={{
                                    backgroundColor:
                                      editingMemCat === cat
                                        ? 'var(--accent-soft)'
                                        : 'var(--bg-surface)',
                                    color:
                                      editingMemCat === cat
                                        ? 'var(--accent)'
                                        : 'var(--text-secondary)',
                                  }}
                                >
                                  {MEMORY_CATEGORY_LABELS[cat]}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              value={editingMemText}
                              onChange={(e) => setEditingMemText(e.target.value)}
                              className="w-full rounded-xl border px-2.5 py-1.5 text-xs outline-none"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border-strong)',
                                color: 'var(--text-primary)',
                              }}
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingMemId(null)}
                                className="rounded-lg px-2.5 py-1 text-[11px]"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={saveEditMemory}
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-white"
                                style={{ backgroundColor: 'var(--accent)' }}
                              >
                                <Check className="h-3 w-3" />
                                儲存
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                                  style={{
                                    backgroundColor: 'var(--accent-soft)',
                                    color: 'var(--accent)',
                                  }}
                                >
                                  {MEMORY_CATEGORY_LABELS[item.category]}
                                </span>
                                <span
                                  className="text-[10px]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {item.source === 'agent' ? 'AI 自動記住' : '手動新增'}
                                </span>
                              </div>
                              <p
                                className="m-0 text-xs leading-relaxed"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {item.content}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => startEditMemory(item)}
                                aria-label="編輯記憶"
                                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteMemory(item.id)}
                                aria-label="刪除記憶"
                                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'skills' && (
            <div className="space-y-4">
              {skillEditorOpen ? (
                <form onSubmit={handleSaveSkill} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3
                      className="text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {editingSkillId ? '編輯技能卡' : '新增技能卡（SKILL.md）'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSkillEditorOpen(false)}
                      className="text-xs hover:underline"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      返回列表
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="input-skill-name"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      技能名稱
                    </label>
                    <input
                      id="input-skill-name"
                      type="text"
                      required
                      value={skillName}
                      onChange={(e) => setSkillName(e.target.value)}
                      placeholder="例如：新聞重點快讀、社群貼文寫手"
                      className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-page)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="input-skill-desc"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      觸發條件描述（AI 依此決定何時自動載入）
                    </label>
                    <input
                      id="input-skill-desc"
                      type="text"
                      required
                      value={skillDesc}
                      onChange={(e) => setSkillDesc(e.target.value)}
                      placeholder="例如：當使用者貼上新聞連結或長文要求快速抓重點時使用"
                      className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-page)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="textarea-skill-instructions"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      完整指令內容（支援 Markdown，載入後才消耗 token）
                    </label>
                    <textarea
                      id="textarea-skill-instructions"
                      rows={6}
                      required
                      value={skillInstructions}
                      onChange={(e) => setSkillInstructions(e.target.value)}
                      placeholder="撰寫明確的步驟、輸出格式與注意事項…"
                      className="w-full rounded-xl border p-3 text-xs leading-relaxed outline-none"
                      style={{
                        backgroundColor: 'var(--bg-page)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSkillEditorOpen(false)}
                      className="flex-1 rounded-xl border py-2.5 text-xs font-medium"
                      style={{
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="flex-1 rounded-xl py-2.5 text-xs font-medium text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      儲存技能卡
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {/* Progressive Disclosure Toggle */}
                  <div
                    className="flex items-center justify-between gap-3 rounded-2xl border p-3.5"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div>
                      <div
                        className="text-sm font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        漸進式自動載入技能（Progressive Disclosure）
                      </div>
                      <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        平時只送技能簡介省 token，符合情境時 AI 自動呼叫載入完整指令
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.enableSkills}
                      onClick={() =>
                        onUpdateSettings({ ...settings, enableSkills: !settings.enableSkills })
                      }
                      className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                      style={{
                        backgroundColor: settings.enableSkills
                          ? 'var(--accent)'
                          : 'var(--border-strong)',
                      }}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                          settings.enableSkills ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      id="btn-create-skill"
                      type="button"
                      onClick={openNewSkillEditor}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>新增技能卡</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      <span>匯入 SKILL.md</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".md,.markdown,.txt"
                      onChange={handleImportSkillFile}
                      className="hidden"
                    />
                  </div>

                  {importError && (
                    <p className="m-0 text-xs text-red-500">{importError}</p>
                  )}

                  {/* Skill Cards */}
                  <div className="space-y-2.5">
                    {skills.map((skill) => (
                      <div
                        key={skill.id}
                        className="rounded-2xl border p-3.5 transition-opacity"
                        style={{
                          backgroundColor: 'var(--bg-page)',
                          borderColor: 'var(--border-hairline)',
                          opacity: skill.enabled ? 1 : 0.65,
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <BookOpen
                                className="h-3.5 w-3.5 shrink-0"
                                style={{ color: 'var(--accent)' }}
                              />
                              <span
                                className="truncate text-sm font-medium"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {skill.name}
                              </span>
                            </div>
                            <p
                              className="mt-1 mb-0 text-xs leading-relaxed"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {skill.description}
                            </p>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={skill.enabled}
                            aria-label={`切換技能 ${skill.name}`}
                            onClick={() => onToggleSkill(skill.id)}
                            className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors"
                            style={{
                              backgroundColor: skill.enabled
                                ? 'var(--accent)'
                                : 'var(--border-strong)',
                            }}
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                                skill.enabled ? 'translate-x-4' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
                          <button
                            type="button"
                            onClick={() => {
                              onPinSkill(skill.id)
                              onClose()
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                            }}
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>本次對話直接套用</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDownloadSkill(skill)}
                              title="匯出 SKILL.md"
                              aria-label={`匯出 ${skill.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSkillEditor(skill)}
                              title="編輯技能"
                              aria-label={`編輯 ${skill.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSkill(skill.id)}
                              title="刪除技能"
                              aria-label={`刪除 ${skill.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {missingBuiltInCount > 0 && (
                    <button
                      type="button"
                      onClick={onResetBuiltInSkills}
                      className="inline-flex items-center gap-1.5 text-xs hover:underline"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>補回 {missingBuiltInCount} 個預設內建技能</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

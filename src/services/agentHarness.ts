import { MEMORY_CATEGORY_LABELS } from '../config/skills'
import type {
  AgentActivity,
  AgentSkill,
  MemoryCategory,
  MemoryItem,
} from '../types/chat'

export interface AgentToolSpec {
  name: 'load_skill' | 'save_memory' | 'delete_memory'
  description: string
  parameters: {
    type: 'object'
    properties: Record<
      string,
      {
        type: 'string'
        description: string
        enum?: string[]
      }
    >
    required: string[]
  }
}

export interface AgentContext {
  memories: MemoryItem[]
  skills: AgentSkill[]
  pinnedSkillId?: string | null
  autoMemory: boolean
  enableSkills: boolean
  onSaveMemory: (content: string, category: MemoryCategory) => MemoryItem
  onDeleteMemory: (memoryId: string) => boolean
  onActivity: (activity: AgentActivity) => void
}

function createActivityId(): string {
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function buildAgentSystemPrompt(basePrompt: string, ctx?: AgentContext): string {
  const sections: string[] = []
  const cleanedBase = basePrompt.trim()
  if (cleanedBase) sections.push(cleanedBase)

  if (!ctx) return sections.join('\n\n')

  // 1. Long-term Memory Section (MEMORY.md)
  if (ctx.memories.length > 0) {
    const lines = ctx.memories.map((m) => {
      const cat = MEMORY_CATEGORY_LABELS[m.category] ?? m.category
      return `- [${m.id}] (${cat}) ${m.content}`
    })
    sections.push(
      `## 使用者長期記憶 (MEMORY.md)\n以下是已記住的使用者背景與偏好，請自然融入回應（不必刻意複述）：\n${lines.join('\n')}`
    )
  }

  // 2. Pinned Skill (explicitly selected via "/" or Skill button -> full instructions loaded immediately)
  const pinnedSkill = ctx.pinnedSkillId
    ? ctx.skills.find((s) => s.id === ctx.pinnedSkillId)
    : undefined
  if (pinnedSkill) {
    sections.push(
      `## 已指定啟用技能：${pinnedSkill.name}\n請嚴格遵循以下技能規範來完成本次回答：\n${pinnedSkill.instructions.trim()}`
    )
  }

  // 3. Progressive Disclosure Skill Index (metadata only -> ~40 tokens per skill)
  const availableSkills = ctx.enableSkills
    ? ctx.skills.filter((s) => s.enabled && s.id !== pinnedSkill?.id)
    : []

  if (availableSkills.length > 0) {
    const indexLines = availableSkills.map(
      (s) => `- \`${s.id}\` (${s.name}): ${s.description}`
    )
    sections.push(
      `## 可用技能索引 (Progressive Disclosure)\n目前僅提供技能名稱與適用情境。若使用者任務明顯符合某項技能，請先呼叫 \`load_skill\` 載入完整指令再回答；若一般閒聊則無需載入：\n${indexLines.join('\n')}`
    )
  }

  // 4. Auto-Memory Guidance
  if (ctx.autoMemory) {
    sections.push(
      `## 記憶管理規則\n當使用者主動要求「記住…」，或在對話中透露具有長期價值的個人偏好、職業背景或進行中的專案資訊時，請呼叫 \`save_memory\` 儲存為精簡的一句話（避免重複記住已存在的項目）。若使用者要求忘記某項資訊，請依記憶 ID 呼叫 \`delete_memory\`。`
    )
  }

  return sections.join('\n\n')
}

export function getAgentToolSpecs(ctx?: AgentContext): AgentToolSpec[] {
  if (!ctx) return []
  const tools: AgentToolSpec[] = []

  const unpinnedEnabledSkills = ctx.enableSkills
    ? ctx.skills.filter((s) => s.enabled && s.id !== ctx.pinnedSkillId)
    : []

  if (unpinnedEnabledSkills.length > 0) {
    tools.push({
      name: 'load_skill',
      description:
        '載入指定技能的完整 SKILL.md 操作指南（Progressive Disclosure）。只在任務符合可用技能索引時呼叫。',
      parameters: {
        type: 'object',
        properties: {
          skill_id: {
            type: 'string',
            description: '可用技能索引中的技能 ID',
            enum: unpinnedEnabledSkills.map((s) => s.id),
          },
        },
        required: ['skill_id'],
      },
    })
  }

  if (ctx.autoMemory) {
    tools.push({
      name: 'save_memory',
      description:
        '將使用者的長期偏好、個人背景、進行中專案或明確要求記住的事項寫入本機長期記憶（MEMORY.md）。',
      parameters: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description: '精簡明確的一句話記憶內容（例如：偏好繁體中文且條列式回覆）',
          },
          category: {
            type: 'string',
            description: '記憶分類',
            enum: ['preference', 'profile', 'project', 'note'],
          },
        },
        required: ['content', 'category'],
      },
    })

    if (ctx.memories.length > 0) {
      tools.push({
        name: 'delete_memory',
        description: '從本機長期記憶中刪除已過時或使用者要求忘記的記憶項目。',
        parameters: {
          type: 'object',
          properties: {
            memory_id: {
              type: 'string',
              description: 'MEMORY.md 中方括號內的記憶 ID',
            },
          },
          required: ['memory_id'],
        },
      })
    }
  }

  return tools
}

export function executeAgentTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: AgentContext
): Record<string, unknown> {
  if (toolName === 'load_skill') {
    const skillId = typeof args.skill_id === 'string' ? args.skill_id.trim() : ''
    const skill = ctx.skills.find((s) => s.id === skillId && s.enabled)
    if (!skill) {
      return { ok: false, error: `找不到技能 ID: ${skillId}` }
    }
    ctx.onActivity({
      id: createActivityId(),
      type: 'skill_loaded',
      label: `已載入技能：${skill.name}`,
      detail: skill.id,
    })
    return {
      ok: true,
      skill_id: skill.id,
      name: skill.name,
      instructions: skill.instructions,
    }
  }

  if (toolName === 'save_memory') {
    const content = typeof args.content === 'string' ? args.content.trim() : ''
    const rawCat = typeof args.category === 'string' ? args.category : 'note'
    const validCategories: MemoryCategory[] = ['preference', 'profile', 'project', 'note']
    const category: MemoryCategory = validCategories.includes(rawCat as MemoryCategory)
      ? (rawCat as MemoryCategory)
      : 'note'

    if (!content) {
      return { ok: false, error: '記憶內容不可為空' }
    }

    const saved = ctx.onSaveMemory(content, category)
    ctx.onActivity({
      id: createActivityId(),
      type: 'memory_saved',
      label: `已記住：${saved.content}`,
      detail: MEMORY_CATEGORY_LABELS[saved.category],
    })
    return {
      ok: true,
      id: saved.id,
      saved_content: saved.content,
      category: saved.category,
    }
  }

  if (toolName === 'delete_memory') {
    const memoryId = typeof args.memory_id === 'string' ? args.memory_id.trim() : ''
    const target = ctx.memories.find((m) => m.id === memoryId)
    const deleted = ctx.onDeleteMemory(memoryId)
    if (!deleted) {
      return { ok: false, error: `找不到記憶 ID: ${memoryId}` }
    }
    ctx.onActivity({
      id: createActivityId(),
      type: 'memory_deleted',
      label: `已移除記憶：${target?.content ?? memoryId}`,
    })
    return { ok: true, deleted_id: memoryId }
  }

  return { ok: false, error: `不支援的工具：${toolName}` }
}

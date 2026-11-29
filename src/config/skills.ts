import type { AgentSkill, MemoryCategory } from '../types/chat'

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: '偏好習慣',
  profile: '個人背景',
  project: '進行中專案',
  note: '長期備忘',
}

export const BUILTIN_SKILLS: AgentSkill[] = [
  {
    id: 'english-polish',
    name: '英文潤飾與翻譯',
    description: '將中文草稿或生硬英文改寫為自然道地的商務／日常英文，並附語氣版本與重點用詞說明。',
    instructions: `當使用此技能時，請依以下步驟回覆：
1. 先理解使用者想表達的核心意圖與對象（主管、客戶、朋友等）。
2. 提供兩個英文版本：
   - **自然日常／友善專業版**（預設推薦，簡潔流暢）
   - **正式商務版**（較禮貌嚴謹）
3. 用 2–3 點簡短繁體中文說明關鍵替換字詞與語氣差異。
4. 排版保持精簡，讓手機螢幕一眼能直接複製寄出。`,
    enabled: true,
    isBuiltIn: true,
    updatedAt: 1,
  },
  {
    id: 'note-structurer',
    name: '會議與筆記重點整理',
    description: '將雜亂的對話紀錄、會議筆記或長篇文章整理成重點摘要、決議與待辦清單表格。',
    instructions: `當使用此技能時，請將使用者提供的原始內容重組為手機易讀的結構化筆記：
1. **一句話結論**：用 1–2 句說清核心結果。
2. **關鍵重點**：以 3–5 條精簡條列整理核心資訊，去除贅字。
3. **待辦清單（Action Items）**：使用 Markdown 表格列出「項目｜負責人（若未提及寫待確認）｜期限」。
4. **待釐清／風險事項**：列出尚未有結論或需要注意的地方。`,
    enabled: true,
    isBuiltIn: true,
    updatedAt: 1,
  },
  {
    id: 'code-reviewer',
    name: '程式除錯與架構顧問',
    description: '針對程式碼錯誤、重構、效能或架構問題，提供精準根因分析與可直接套用的最小修正。',
    instructions: `當使用此技能時，請以資深工程師視角精準回答：
1. **問題根因**：先用 2–3 句直指核心原因，不繞圈子。
2. **最小修正程式碼**：提供乾淨、可直接貼上執行的程式碼區塊，並標出關鍵改動處。
3. **潛在風險與驗證方式**：簡短提醒邊界條件（edge cases）以及如何快速測試確認已修好。
避免長篇理論，保持在手機上閱讀順暢。`,
    enabled: true,
    isBuiltIn: true,
    updatedAt: 1,
  },
  {
    id: 'trip-planner',
    name: '行程與日常規劃師',
    description: '規劃旅遊行程、一日動線、打包清單或生活排程，考量順路程度、節奏與雨天備案。',
    instructions: `當使用此技能時，請規劃務實且節奏舒服的行程：
1. **依天數分段**（上午／下午／晚上），標註區域與大致移動方式，確保動線順路不折返。
2. **亮點與用餐建議**：每段提供 1–2 個具體地點或食物類型，避免過度塞滿。
3. **實用提醒**：結尾附上簡短的交通／預約提醒或雨天備案。`,
    enabled: true,
    isBuiltIn: true,
    updatedAt: 1,
  },
]

/**
 * Parse a standard SKILL.md string with optional YAML frontmatter:
 * ---
 * name: my-skill
 * description: When to use this skill
 * ---
 * Markdown instructions...
 */
export function parseSkillMarkdown(raw: string): {
  name: string
  description: string
  instructions: string
} {
  const trimmed = raw.trim()
  const fmMatch = trimmed.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/)

  if (!fmMatch) {
    const firstLine = trimmed.split(/\r?\n/)[0]?.replace(/^#+\s*/, '').trim() || '自訂技能'
    return {
      name: firstLine.slice(0, 40),
      description: '自訂匯入的技能指令',
      instructions: trimmed,
    }
  }

  const frontmatter = fmMatch[1]
  const body = fmMatch[2].trim()

  const extractField = (key: string): string => {
    const regex = new RegExp(`^${key}\\s*:\\s*(.+)$`, 'im')
    const match = frontmatter.match(regex)
    if (!match) return ''
    return match[1].trim().replace(/^['"]|['"]$/g, '')
  }

  return {
    name: extractField('name') || '自訂技能',
    description: extractField('description') || '自訂匯入的技能指令',
    instructions: body || trimmed,
  }
}

export function formatSkillAsMarkdown(skill: AgentSkill): string {
  const safeName = skill.name.replace(/"/g, '\\"')
  const safeDesc = skill.description.replace(/"/g, '\\"')
  return `---
name: "${safeName}"
description: "${safeDesc}"
---

${skill.instructions.trim()}
`
}

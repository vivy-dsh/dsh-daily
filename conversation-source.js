/**
 * 对话 / 短期记忆素材：把最近的日记（昨天的对话摘要）与昨天真人的对话摘录写进
 * daily/inbox.json，给副手（dsh-daily-watch）当「沉淀 fact」的原料。
 *
 * 只搬已有素材，不生成内容、不调模型；ref 稳定，同一份素材不重复入队：
 * - 日记：`diary:<date>`，最近 7 天（再老的不再入队，避免无限回灌）；
 * - 对话摘录：`conversation:<yesterday>:<hash>`，一天只拉一次（读会话文件较重，
 *   日期记在 `daily/conversation-state.json`，结果为空也记，避免每分钟重读）。
 *
 * @module dsh-daily/conversation-source
 */
import { join } from 'node:path'
import { localDate, readJsonFile, writeJsonAtomic } from './job.js'
import { listDiary } from './diary.js'
import { enqueueInbox } from './inbox.js'

/** 最近多少天的日记可以进 inbox。 */
export const DIARY_DAYS = 7
/** 昨天对话摘录最多入队多少条（取最近的）。 */
export const MAX_CONVERSATION_LINES = 12
/** 太短的不算素材（「继续」「好」这类）。 */
const MIN_LINE_LENGTH = 6
/** 寒暄 / 确认 / 收尾：没有信息量，不入队。 */
const TRIVIAL_LINE = /^(继续|你好|您好|好|好的|嗯|嗯嗯|是的|对|谢谢|感谢|辛苦|收到|明白|可以|行|thanks|thank you|ok|okay|hi|hello|yes|no|test)[。.!！?？\s]*$/i

const clip = (value, max) => (typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '')

function statePath(root) {
  return join(root, 'daily', 'conversation-state.json')
}

/** 稳定短 hash（FNV-1a）：同一句对话 ref 稳定。 */
function hashText(value) {
  let hash = 0x811c9dc5
  const text = String(value ?? '')
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** 过滤真人对话摘录：去空白、去太短/寒暄、取最近的若干条。 */
export function filterConversationLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .map(line => (typeof line === 'string' ? line.replace(/\s+/g, ' ').trim() : ''))
    .filter(line => line.length >= MIN_LINE_LENGTH && !TRIVIAL_LINE.test(line))
    .slice(-MAX_CONVERSATION_LINES)
}

/**
 * 把日记与昨天对话摘录入 inbox（当天）。`loadConversations` 只在还没拉过昨天对话时调用。
 * @param {{root: string, now?: number, timeZone?: string, loadConversations?: (() => Promise<string[]>|string[])|null}} input
 * @returns {Promise<{ok: true, added: number, duplicates: number, diaries: number, lines: number}>}
 */
export async function observeConversation({ root, now = Date.now(), timeZone = 'Asia/Shanghai', loadConversations = null } = {}) {
  const today = localDate(now, timeZone)
  const yesterday = localDate(now - 86_400_000, timeZone)
  const floor = localDate(now - DIARY_DAYS * 86_400_000, timeZone)
  const items = []
  let diaries = 0

  /* 1) 最近 7 天的日记：昨天的对话摘要，是提炼用户偏好最直接的素材。 */
  const entries = await listDiary(root, 30)
  for (const entry of entries) {
    if (typeof entry?.date !== 'string' || entry.date < floor || entry.date > today) continue
    const text = clip(entry.text, 600)
    if (text === '') continue
    items.push({
      source: 'conversation',
      ref: 'diary:' + entry.date,
      at: typeof entry.at === 'string' && entry.at !== '' ? entry.at : new Date(now).toISOString(),
      title: entry.date + ' 的对话摘要',
      text,
      meta: { kind: 'diary', date: entry.date },
    })
    diaries += 1
  }

  /* 2) 昨天真人的对话摘录：每个昨天只拉一次。 */
  let lines = 0
  if (typeof loadConversations === 'function') {
    const saved = await readJsonFile(statePath(root), { version: 1, lastConversationDate: null })
    const lastDate = saved !== null && typeof saved === 'object' && typeof saved.lastConversationDate === 'string' ? saved.lastConversationDate : null
    if (lastDate !== yesterday) {
      let raw = []
      let loaded = true
      try {
        raw = await loadConversations()
      } catch {
        loaded = false
      }
      if (loaded) {
        const picked = filterConversationLines(raw)
        for (const line of picked) {
          items.push({
            source: 'conversation',
            ref: 'conversation:' + yesterday + ':' + hashText(line),
            at: new Date(now).toISOString(),
            title: '你昨天说过的话（' + yesterday + '）',
            text: line.slice(0, 600),
            meta: { kind: 'conversation', date: yesterday },
          })
        }
        lines = picked.length
        await writeJsonAtomic(statePath(root), { version: 1, lastConversationDate: yesterday })
      }
    }
  }

  if (items.length === 0) return { ok: true, added: 0, duplicates: 0, diaries, lines }
  const result = await enqueueInbox(root, { date: today, items })
  return { ok: true, added: result.added, duplicates: result.duplicates, diaries, lines }
}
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
/** 对话摘录最多入队多少条（取最近的）。 */
export const MAX_CONVERSATION_LINES = 36
/** 对话补拉最多回溯多少天。 */
export const CONVERSATION_CATCHUP_DAYS = 14
/** 太短的不算素材（「继续」「好」这类）。 */
const MIN_LINE_LENGTH = 6
/** 寒暄 / 确认 / 收尾：没有信息量，不入队。 */
const TRIVIAL_LINE = /^(继续|你好|您好|好|好的|嗯|嗯嗯|是的|对|谢谢|感谢|辛苦|收到|明白|可以|行|thanks|thank you|ok|okay|hi|hello|yes|no|test)[。.!！?？\s]*$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

const clip = (value, max) => (typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '')

function statePath(root) {
  return join(root, 'daily', 'conversation-state.json')
}

function addDays(isoDate, delta) {
  return new Date(Date.parse(isoDate + 'T00:00:00Z') + delta * 86_400_000).toISOString().slice(0, 10)
}

/** 计算需要补拉的日期列表（升序，不含今天，最多回溯 CONVERSATION_CATCHUP_DAYS 天）。 */
export function datesToCatchUp(lastDate, yesterday, today) {
  if (!lastDate) return [yesterday]
  if (lastDate >= yesterday) return []
  const floor = addDays(today, -CONVERSATION_CATCHUP_DAYS)
  let cursor = addDays(lastDate, 1)
  if (cursor < floor) cursor = floor
  const dates = []
  for (let i = 0; i < CONVERSATION_CATCHUP_DAYS && cursor <= yesterday; i += 1) {
    dates.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return dates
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

/** 过滤真人对话摘录：去空白、去太短/寒暄、取最近的若干条；兼容纯字符串与 `{ text, context?, at? }`。 */
export function filterConversationLines(lines) {
  const result = []
  for (const element of Array.isArray(lines) ? lines : []) {
    if (typeof element === 'string') {
      const text = element.replace(/\s+/g, ' ').trim()
      if (text.length >= MIN_LINE_LENGTH && !TRIVIAL_LINE.test(text)) result.push(text)
    } else if (element !== null && typeof element === 'object') {
      const text = String(element.text ?? '').replace(/\s+/g, ' ').trim()
      if (text.length < MIN_LINE_LENGTH || TRIVIAL_LINE.test(text)) continue
      const context = typeof element.context === 'string' ? clip(element.context, 200) : ''
      const at = typeof element.at === 'string' && element.at !== '' ? element.at.slice(0, 40) : ''
      result.push({
        text,
        ...(context !== '' ? { context } : {}),
        ...(at !== '' ? { at } : {}),
      })
    }
  }
  return result.slice(-MAX_CONVERSATION_LINES)
}

/**
 * 把日记与对话摘录（按日游标补拉）入 inbox（当天）。
 * @param {{root: string, now?: number, timeZone?: string, loadConversations?: ((date: string) => Promise<Array<string|{text:string,context?:string,at?:string}>>|Array<string|{text:string,context?:string,at?:string}>)|null}} input
 * @returns {Promise<{ok: true, added: number, duplicates: number, diaries: number, lines: number}>}
 */
export async function observeConversation({ root, now = Date.now(), timeZone = 'Asia/Shanghai', loadConversations = null } = {}) {
  const today = localDate(now, timeZone)
  const yesterday = localDate(now - 86_400_000, timeZone)
  const floor = localDate(now - DIARY_DAYS * 86_400_000, timeZone)
  const diaryItems = []
  let diaries = 0
  let added = 0
  let duplicates = 0

  /* 1) 最近 7 天的日记：昨天的对话摘要，是提炼用户偏好最直接的素材。 */
  const entries = await listDiary(root, 30)
  for (const entry of entries) {
    if (typeof entry?.date !== 'string' || entry.date < floor || entry.date > today) continue
    const text = clip(entry.text, 600)
    if (text === '') continue
    diaryItems.push({
      source: 'conversation',
      ref: 'diary:' + entry.date,
      at: typeof entry.at === 'string' && entry.at !== '' ? entry.at : new Date(now).toISOString(),
      title: entry.date + ' 的对话摘要',
      text,
      meta: { kind: 'diary', date: entry.date },
    })
    diaries += 1
  }
  if (diaryItems.length > 0) {
    const res = await enqueueInbox(root, { date: today, items: diaryItems })
    added += res.added
    duplicates += res.duplicates
  }

  /* 2) 按日游标补拉真人的对话摘录：失败即停，不越过未成功日期推进游标。 */
  let lines = 0
  if (typeof loadConversations === 'function') {
    const saved = await readJsonFile(statePath(root), { version: 1, lastConversationDate: null })
    const rawLast = saved !== null && typeof saved === 'object' && typeof saved.lastConversationDate === 'string'
      ? saved.lastConversationDate
      : null
    const lastDate = rawLast !== null && ISO_DATE.test(rawLast) ? rawLast : null
    const targetDates = datesToCatchUp(lastDate, yesterday, today)
    for (const targetDate of targetDates) {
      let raw = []
      try {
        raw = await loadConversations(targetDate)
      } catch {
        break
      }
      const picked = filterConversationLines(raw)
      const dayItems = []
      for (const entry of picked) {
        const text = typeof entry === 'string' ? entry : entry.text
        const context = typeof entry === 'object' && entry !== null ? entry.context : undefined
        const entryAt = typeof entry === 'object' && entry !== null ? entry.at : undefined
        dayItems.push({
          source: 'conversation',
          ref: 'conversation:' + targetDate + ':' + hashText(text),
          at: entryAt || new Date(now).toISOString(),
          title: targetDate === yesterday ? '你昨天说过的话（' + targetDate + '）' : '你说过的话（' + targetDate + '）',
          text: text.slice(0, 600),
          meta: { kind: 'conversation', date: targetDate, ...(context ? { context } : {}) },
        })
      }
      if (dayItems.length > 0) {
        const res = await enqueueInbox(root, { date: today, items: dayItems })
        added += res.added
        duplicates += res.duplicates
      }
      await writeJsonAtomic(statePath(root), { version: 1, lastConversationDate: targetDate })
      lines += picked.length
    }
  }

  return { ok: true, added, duplicates, diaries, lines }
}
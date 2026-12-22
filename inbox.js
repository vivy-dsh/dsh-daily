/**
 * dsh-daily inbox（第 1 步）：当天原始观察的短期队列。
 *
 * - 文件：$DSH_HOME/daily/inbox.json，按天保存；只放**未处理**项。
 * - 处理 / 忽略 / 筛掉由 removeInbox 移除；近期移除的 ref 记在 inbox-recent.json，
 *   7 天内不再入队（避免源端每次扫描把 drop 项重新塞回来）。
 * - 去重只看 ref；不建候选账、不存状态机。
 *
 * @module dsh-daily/inbox
 */
import { join } from 'node:path'
import { readJsonFile, writeJsonAtomic, localDate } from './job.js'
import { createHomeQueue } from './home-queue.js'

export const INBOX_DAYS = 14
export const RECENT_DAYS = 7
const DATE = /^\d{4}-\d{2}-\d{2}$/
/* 同一 home 的入队/移除各自都是读-改-写；串行化，避免并发时互相覆盖。 */
const serializeMutation = createHomeQueue()

function inboxPath(root) { return join(root, 'daily', 'inbox.json') }
function recentPath(root) { return join(root, 'daily', 'inbox-recent.json') }
const clip = (value, max = 400) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : ''
const empty = () => ({ version: 1, days: {} })
const emptyRecent = () => ({ version: 1, refs: {} })

function dayOf(value, date) {
  /* inbox 的 date 字段曾被错误地存成前一天对象；按外层日期规范化，读取旧数据也兼容。 */
  return { date, items: Array.isArray(value?.items) ? value.items : [] }
}

/** 读 inbox：date 为空返回整份；否则只返回那天的 items。 */
export async function readInbox(root, date) {
  const state = await readJsonFile(inboxPath(root), empty())
  const days = state !== null && typeof state === 'object' && state.days !== null && typeof state.days === 'object' ? state.days : {}
  if (typeof date === 'string' && DATE.test(date)) {
    return { version: 1, date, items: dayOf(days[date], date).items }
  }
  const normalized = {}
  for (const [key, value] of Object.entries(days)) normalized[key] = dayOf(value, key)
  return { version: 1, days: normalized }
}

/** 读近期移除的 ref（调试/自检用）。 */
export async function readRecentInboxRefs(root) {
  const state = await readJsonFile(recentPath(root), emptyRecent())
  return state !== null && typeof state === 'object' && state.refs !== null && typeof state.refs === 'object' ? state.refs : {}
}

function pruneDays(days, now) {
  const cutoff = localDate(now - INBOX_DAYS * 86_400_000)
  const next = {}
  for (const [date, value] of Object.entries(days)) {
    if (!DATE.test(date)) continue
    if (date >= cutoff) next[date] = dayOf(value, date)
  }
  return next
}

function pruneRecent(refs, now) {
  const cutoff = now - RECENT_DAYS * 86_400_000
  const next = {}
  for (const [ref, value] of Object.entries(refs)) {
    const at = Date.parse(value?.at ?? '')
    if (Number.isFinite(at) && at >= cutoff) next[ref] = value
  }
  return next
}

/**
 * 入队：按 ref 去重（当天 + 其它未处理天 + 近 7 天移除）。
 * @param {string} root DSH_HOME。
 * @param {{date:string, items:Array<object>}} input
 * @returns {Promise<{ok:true, added:number, duplicates:number}>}
 */
export function enqueueInbox(root, { date, items } = {}) {
  return serializeMutation(root, () => enqueueInboxUnlocked(root, { date, items }))
}

async function enqueueInboxUnlocked(root, { date, items } = {}) {
  if (!DATE.test(String(date ?? ''))) throw new Error('inbox date 要写成 YYYY-MM-DD')
  const now = Date.now()
  const state = await readJsonFile(inboxPath(root), empty())
  const days = pruneDays(state !== null && typeof state === 'object' && state.days !== null && typeof state.days === 'object' ? state.days : {}, now)
  const recent = pruneRecent(await readRecentInboxRefs(root), now)
  const activeRefs = new Set()
  for (const [dayKey, value] of Object.entries(days)) {
    for (const item of dayOf(value, dayKey).items) if (typeof item.ref === 'string') activeRefs.add(item.ref)
  }
  const day = dayOf(days[date], date)
  let added = 0
  let duplicates = 0
  for (const raw of Array.isArray(items) ? items : []) {
    if (raw === null || typeof raw !== 'object') continue
    const ref = clip(raw.ref, 300)
    if (ref === '') continue
    if (activeRefs.has(ref) || recent[ref] !== undefined) { duplicates += 1; continue }
    const item = {
      id: 'inbox_' + hashRef(ref + '|' + date),
      source: clip(raw.source, 40) || 'unknown',
      ref,
      ...(typeof raw.subject === 'string' && raw.subject.trim() !== '' ? { subject: clip(raw.subject, 300) } : {}),
      at: typeof raw.at === 'string' && Number.isFinite(Date.parse(raw.at)) ? raw.at : new Date(now).toISOString(),
      title: clip(raw.title, 200),
      text: clip(raw.text, 600),
      ...(raw.meta !== null && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? { meta: raw.meta } : {}),
    }
    day.items.push(item)
    activeRefs.add(ref)
    added += 1
  }
  if (added === 0) return { ok: true, added: 0, duplicates }
  days[date] = day
  await writeJsonAtomic(inboxPath(root), { version: 1, days })
  return { ok: true, added, duplicates }
}

/**
 * 移除一条：处理/忽略/筛掉都走这里；ref 记入近期，7 天内不再入队。
 * @param {{date:string, id?:string, ref?:string, reason?:string}} input
 * @returns {Promise<{ok:true, removed:boolean}>}
 */
export function removeInbox(root, { date, id, ref, reason = 'processed' } = {}) {
  return serializeMutation(root, () => removeInboxUnlocked(root, { date, id, ref, reason }))
}

async function removeInboxUnlocked(root, { date, id, ref, reason = 'processed' } = {}) {
  if (!DATE.test(String(date ?? ''))) throw new Error('inbox date 要写成 YYYY-MM-DD')
  const state = await readJsonFile(inboxPath(root), empty())
  const days = state !== null && typeof state === 'object' && state.days !== null && typeof state.days === 'object' ? state.days : {}
  const day = dayOf(days[date], date)
  const index = day.items.findIndex(item => (typeof id === 'string' && item.id === id) || (typeof ref === 'string' && item.ref === ref))
  if (index < 0) return { ok: true, removed: false }
  const [removed] = day.items.splice(index, 1)
  days[date] = day
  const recent = pruneRecent(await readRecentInboxRefs(root), Date.now())
  if (typeof removed.ref === 'string' && removed.ref !== '') {
    recent[removed.ref] = { at: new Date().toISOString(), reason: clip(reason, 40) || 'processed', date }
  }
  await writeJsonAtomic(inboxPath(root), { version: 1, days })
  await writeJsonAtomic(recentPath(root), { version: 1, refs: recent })
  return { ok: true, removed: true }
}

function hashRef(value) {
  // 稳定短 id，不依赖外部 hash 模块（格式只需在 inbox 内部稳定）。
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
    h2 = Math.imul(h2 + code, 0x85ebca6b) >>> 0
  }
  return (h2.toString(16) + h1.toString(16)).padStart(16, '0').slice(0, 16)
}

/**
 * daily/facts.json —— 副手写的「高层次用户洞察」，不是记忆层、不是 FactRecord。
 * - 形状见 docs/research/daily-personal-assistant-architecture-final.md §2.2。
 * - 主会话/关于她只读；面板「对/不对/别记」写 facts-feedback.json（不把状态塞进 facts）。
 * @module dsh-daily/facts
 */
import { join } from 'node:path'
import { readJsonFile, writeJsonAtomic } from './job.js'

const ACTIONS = new Set(['confirm', 'reject', 'forget'])
const emptyFacts = () => ({ version: 1, updatedAt: null, summary: null, facts: [] })
const emptyFeedback = () => ({ version: 1, confirmed: {}, removed: {}, muted: [] })
const clip = (value, max) => (typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '')
const normalizeStatement = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().toLowerCase() : '')

/** 稳定的短 hash（FNV-1a）：同一句陈述生成同一个 fact id。 */
function hashText(value) {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

const factsPath = root => join(root, 'daily', 'facts.json')
const feedbackPath = root => join(root, 'daily', 'facts-feedback.json')

export async function readFacts(root) {
  const saved = await readJsonFile(factsPath(root), emptyFacts())
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return emptyFacts()
  return {
    version: 1,
    updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : null,
    summary: saved.summary !== null && typeof saved.summary === 'object' && typeof saved.summary.text === 'string'
      ? { text: saved.summary.text.slice(0, 2000), at: typeof saved.summary.at === 'string' ? saved.summary.at : null }
      : null,
    facts: (Array.isArray(saved.facts) ? saved.facts : []).filter(item => item !== null && typeof item === 'object' && typeof item.id === 'string' && typeof item.statement === 'string')
      .map(item => ({
        id: item.id,
        statement: item.statement.slice(0, 600),
        evidence: Array.isArray(item.evidence) ? item.evidence.filter(e => e !== null && typeof e === 'object') : [],
        at: typeof item.at === 'string' ? item.at : null,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : null,
      })),
  }
}

/** 直接覆盖写（测试/手工用）；自动 writer（副手 watch）走 mergeFacts。 */
export async function writeFacts(root, value) {
  const facts = { ...emptyFacts(), ...value, updatedAt: new Date().toISOString() }
  await writeJsonAtomic(factsPath(root), facts)
  return facts
}

/** 没有模型时的兜底描述：把已有观察用一句人话串起来。 */
export function composeFactsSummary(facts) {
  const statements = (Array.isArray(facts) ? facts : [])
    .map(item => (typeof item === 'string' ? item : item?.statement))
    .map(statement => (typeof statement === 'string' ? statement.replace(/\s+/g, ' ').trim().replace(/[。.]$/, '') : ''))
    .filter(statement => statement !== '')
  if (statements.length === 0) return ''
  return ('我目前了解到的你：' + statements.slice(0, 6).join('；') + '。').slice(0, 600)
}

/**
 * 合并一批新事实（副手 watch 的出口）：按 statement 去重；没有证据的不写；
 * 同一证据 ref 已经产出过事实的不再换句话重复写（同一条素材一次可产出多条）；
 * 「别记」过的 ref（feedback.muted）与「不对/别记」过的陈述（feedback.removed）不复活；
 * 可同时写入新的 summary。已有 facts 只增不删（删除只由用户动作触发）。
 * @param {string} root `$DSH_HOME`。
 * @param {{facts?: Array<object>, summary?: {text?: string, at?: string}|string|null, at?: string}} input
 * @returns {Promise<{added: number, total: number, summary: object|null, facts: Array<object>, written: boolean}>}
 */
export async function mergeFacts(root, { facts = [], summary = null, at = new Date().toISOString() } = {}) {
  const current = await readFacts(root)
  const feedback = await readFactsFeedback(root)
  const removed = feedback.removed !== null && typeof feedback.removed === 'object' && !Array.isArray(feedback.removed) ? feedback.removed : {}
  const removedIds = new Set(Object.keys(removed))
  const removedStatements = new Set(Object.values(removed)
    .map(entry => normalizeStatement(entry !== null && typeof entry === 'object' ? entry.statement : ''))
    .filter(text => text !== ''))
  const muted = new Set(Array.isArray(feedback.muted) ? feedback.muted.filter(ref => typeof ref === 'string' && ref !== '') : [])
  const seen = new Set(current.facts.map(fact => normalizeStatement(fact.statement)))
  const seenEvidenceRefs = new Set(current.facts
    .flatMap(fact => (Array.isArray(fact.evidence) ? fact.evidence : []))
    .map(item => (item !== null && typeof item === 'object' && typeof item.ref === 'string' ? item.ref : ''))
    .filter(ref => ref !== ''))
  const next = [...current.facts]
  let added = 0
  for (const row of Array.isArray(facts) ? facts : []) {
    if (row === null || typeof row !== 'object') continue
    const statement = clip(row.statement, 600)
    const normalized = normalizeStatement(statement)
    if (statement === '' || normalized === '') continue
    if (seen.has(normalized) || removedStatements.has(normalized)) continue
    const evidence = (Array.isArray(row.evidence) ? row.evidence : [])
      .filter(item => item !== null && typeof item === 'object' && typeof item.ref === 'string' && item.ref.trim() !== '')
      .map(item => ({
        kind: clip(item.kind, 40) || 'inbox',
        ref: clip(item.ref, 300),
        ...(typeof item.at === 'string' && item.at !== '' ? { at: item.at.slice(0, 40) } : {}),
        ...(typeof item.quote === 'string' && item.quote.trim() !== '' ? { quote: clip(item.quote, 200) } : {}),
      }))
    if (evidence.length === 0) continue
    if (evidence.every(item => muted.has(item.ref))) continue
    /* 同一证据 ref 已经产出过事实：这条素材不重复提炼（同批里多条事实仍会全部写入）。 */
    if (evidence.every(item => seenEvidenceRefs.has(item.ref))) continue
    const id = typeof row.id === 'string' && row.id.trim() !== '' ? clip(row.id, 120) : 'fact_' + hashText(normalized)
    if (removedIds.has(id)) continue
    seen.add(normalized)
    next.push({
      id,
      statement,
      evidence,
      at: typeof row.at === 'string' && row.at !== '' ? row.at.slice(0, 40) : at,
      updatedAt: at,
    })
    added += 1
  }
  let nextSummary = current.summary
  let summaryChanged = false
  const summaryText = summary !== null && typeof summary === 'object'
    ? clip(summary.text, 2000)
    : (typeof summary === 'string' ? clip(summary, 2000) : '')
  if (summaryText !== '') {
    const summaryAt = summary !== null && typeof summary === 'object' && typeof summary.at === 'string' && summary.at !== '' ? summary.at : at
    nextSummary = { text: summaryText, at: summaryAt }
    summaryChanged = current.summary === null || current.summary.text !== summaryText
  }
  if (added === 0 && !summaryChanged) {
    return { added: 0, total: next.length, summary: nextSummary, facts: next, written: false }
  }
  await writeJsonAtomic(factsPath(root), { version: 1, updatedAt: at, summary: nextSummary, facts: next })
  return { added, total: next.length, summary: nextSummary, facts: next, written: true }
}

export async function readFactsFeedback(root) {
  const saved = await readJsonFile(feedbackPath(root), emptyFeedback())
  return saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? { ...emptyFeedback(), ...saved } : emptyFeedback()
}

/**
 * 面板动作：confirm 只记反馈；reject 删除该事实；forget 删除并把它 evidence 的 ref 记入 muted。
 * 不改 facts 的 schema（没有 status/confidence）。
 */
export async function applyFactAction(root, { action, id } = {}) {
  if (!ACTIONS.has(action)) throw new Error('action 必须是 confirm / reject / forget')
  if (typeof id !== 'string' || id === '') throw new Error('id 必填')
  const current = await readFacts(root)
  const target = current.facts.find(item => item.id === id)
  if (target === undefined) return { ok: false, code: 'not_found' }
  const feedback = await readFactsFeedback(root)
  const now = new Date().toISOString()
  if (action === 'confirm') {
    feedback.confirmed[id] = now
    await writeJsonAtomic(feedbackPath(root), feedback)
    return { ok: true, action, removed: false }
  }
  const facts = current.facts.filter(item => item.id !== id)
  /* 删掉一条就重写描述：不让被纠正的说法继续留在顶部那句里（没有模型时用其余事实拼一句）。 */
  const summary = current.summary === null
    ? null
    : (facts.length === 0 ? null : { text: composeFactsSummary(facts), at: now })
  await writeJsonAtomic(factsPath(root), { ...current, summary, facts, updatedAt: now })
  feedback.removed[id] = {
    at: now,
    action,
    ...(typeof target.statement === 'string' && target.statement !== '' ? { statement: target.statement.slice(0, 600) } : {}),
  }
  if (action === 'forget') {
    const muted = new Set(Array.isArray(feedback.muted) ? feedback.muted : [])
    for (const evidence of target.evidence) if (evidence !== null && typeof evidence === 'object' && typeof evidence.ref === 'string') muted.add(evidence.ref)
    feedback.muted = [...muted].slice(-500)
  }
  await writeJsonAtomic(feedbackPath(root), feedback)
  return { ok: true, action, removed: true }
}

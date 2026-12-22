/**
 * daily/facts.json —— 副手写的「高层次用户洞察」，不是记忆层、不是 FactRecord。
 * - 形状见 docs/research/daily-personal-assistant-architecture-final.md §2.2。
 * - 主会话/关于她只读；面板「对/不对/别记」写 facts-feedback.json（不把状态塞进 facts）。
 * - watch 的 curator 通过 applyFactOps 增/改/删；旧的 mergeFacts 保留给兼容路径。
 * @module dsh-daily/facts
 */
import { join } from 'node:path'
import { readJsonFile, writeJsonAtomic } from './job.js'

const ACTIONS = new Set(['confirm', 'reject', 'forget'])
export const MAX_FACTS = 60
export const MAX_EVIDENCE = 10
const MAX_STATEMENT = 160
const DAY_MS = 86_400_000
const DEFAULT_TTL_DAYS = 14
const MAX_DISMISSED = 100
const MAX_PROFILE_ITEM_TEXT = 80
export const MAX_PROFILE_NOTES = 600
const SCALAR_FIELDS = ['who', 'role', 'industry']
const SCALAR_LIMITS = { who: 40, role: 120, industry: 80 }
const SCALAR_LABELS = { who: '我是谁', role: '做什么', industry: '行业' }
const LIST_FIELDS = ['currentInterests', 'longTermInterests', 'avoid']
const LIST_LIMITS = { currentInterests: 10, longTermInterests: 12, avoid: 12 }
const LIST_LABELS = { currentInterests: '当前关注', longTermInterests: '长期兴趣', avoid: '别推' }
const VALID_SOURCES = new Set(['user', 'deputy'])

const emptyFacts = () => ({ version: 1, updatedAt: null, summary: null, facts: [], profile: null })
const emptyProfileDismissed = () => ({ fields: {}, items: [] })
const emptyFeedback = () => ({ version: 1, confirmed: {}, removed: {}, muted: [], mutedSubjects: [], profileDismissed: emptyProfileDismissed() })
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const clip = (value, max) => (typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '')
const clipMultiline = (value, max) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '').trim().slice(0, max) : '')
const cleanText = value => (typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim() : '')
const normalizeStatement = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().toLowerCase() : '')
const validSource = (value, fallback) => (VALID_SOURCES.has(value) ? value : fallback)
const validIso = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return ''
  const parsed = Date.parse(value.trim())
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : ''
}

export function emptyProfile() {
  return {
    who: '',
    role: '',
    industry: '',
    notes: '',
    sources: {},
    currentInterests: [],
    longTermInterests: [],
    avoid: [],
    updatedAt: null,
  }
}

export function profileHasContent(profile) {
  if (!isObject(profile)) return false
  return Boolean(
    cleanText(profile.who) !== '' ||
    cleanText(profile.role) !== '' ||
    cleanText(profile.industry) !== '' ||
    (typeof profile.notes === 'string' && profile.notes.trim() !== '') ||
    (Array.isArray(profile.currentInterests) && profile.currentInterests.length > 0) ||
    (Array.isArray(profile.longTermInterests) && profile.longTermInterests.length > 0) ||
    (Array.isArray(profile.avoid) && profile.avoid.length > 0),
  )
}

export function normalizeProfile(raw, { now = Date.now(), defaultSource = 'user' } = {}) {
  if (raw === null || raw === undefined) return { ok: true, profile: emptyProfile(), problems: [] }
  if (!isObject(raw)) return { ok: false, profile: emptyProfile(), problems: ['画像必须是对象'] }
  const fallbackSource = VALID_SOURCES.has(defaultSource) ? defaultSource : 'user'
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const problems = []
  const profile = emptyProfile()
  const rawSources = isObject(raw.sources) ? raw.sources : {}

  for (const field of SCALAR_FIELDS) {
    const label = SCALAR_LABELS[field]
    const max = SCALAR_LIMITS[field]
    if (raw[field] !== undefined && raw[field] !== null && typeof raw[field] !== 'string') {
      problems.push(`${label}必须是字符串`)
      continue
    }
    const text = cleanText(raw[field])
    if (text.length > max) {
      problems.push(`${label}不能超过 ${max} 字（当前 ${text.length} 字）`)
      continue
    }
    profile[field] = text
    if (text !== '') {
      profile.sources[field] = validSource(rawSources[field], fallbackSource)
    }
  }

  if (raw.notes !== undefined && raw.notes !== null && typeof raw.notes !== 'string') {
    problems.push('补充说明必须是字符串')
  } else if (typeof raw.notes === 'string') {
    const cleanedNotes = raw.notes.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '').trim()
    if (cleanedNotes.length > MAX_PROFILE_NOTES) {
      problems.push(`补充说明不能超过 ${MAX_PROFILE_NOTES} 字`)
    } else {
      profile.notes = clipMultiline(cleanedNotes, MAX_PROFILE_NOTES)
    }
  }

  for (const field of LIST_FIELDS) {
    const label = LIST_LABELS[field]
    const maxItems = LIST_LIMITS[field]
    const isCurrent = field === 'currentInterests'
    if (raw[field] === undefined || raw[field] === null) continue
    if (!Array.isArray(raw[field])) {
      problems.push(`${label}必须是数组`)
      continue
    }
    const dedup = new Map()
    for (const entry of raw[field]) {
      let text = ''
      let at = new Date(nowMs).toISOString()
      let ttlDays = DEFAULT_TTL_DAYS
      let source = fallbackSource
      if (typeof entry === 'string') {
        text = cleanText(entry)
      } else if (isObject(entry)) {
        if (entry.text !== undefined && entry.text !== null && typeof entry.text !== 'string') {
          problems.push(`${label}条目必须是字符串或含 text 的对象`)
          continue
        }
        text = cleanText(entry.text)
        source = validSource(entry.source, fallbackSource)
        at = validIso(entry.at) || new Date(nowMs).toISOString()
        if (isCurrent && entry.ttlDays !== undefined && entry.ttlDays !== null) {
          if (typeof entry.ttlDays !== 'number' || !Number.isInteger(entry.ttlDays) || entry.ttlDays < 1 || entry.ttlDays > 90) {
            problems.push(`${label}的 ttlDays 必须是 1 到 90 之间的整数`)
            continue
          }
          ttlDays = entry.ttlDays
        }
      } else {
        problems.push(`${label}条目必须是字符串或对象`)
        continue
      }
      if (text === '') continue
      if (text.length > MAX_PROFILE_ITEM_TEXT) {
        problems.push(`${label}条目「${text.slice(0, 12)}…」不能超过 ${MAX_PROFILE_ITEM_TEXT} 字（当前 ${text.length} 字）`)
        continue
      }
      const item = isCurrent
        ? { text, at, ttlDays, until: new Date(Date.parse(at) + ttlDays * DAY_MS).toISOString(), source }
        : { text, at, source }
      const key = normalizeStatement(text)
      if (dedup.has(key)) {
        const existing = dedup.get(key)
        if (existing.source !== 'user' && item.source === 'user') dedup.set(key, item)
      } else {
        dedup.set(key, item)
      }
    }
    const items = [...dedup.values()]
    if (items.length > maxItems) {
      problems.push(`${label}最多 ${maxItems} 条（当前 ${items.length} 条）`)
    }
    profile[field] = items
  }

  profile.updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt !== '' ? raw.updatedAt.slice(0, 40) : null
  return { ok: problems.length === 0, profile, problems }
}

export function activeProfile(profile, now = Date.now()) {
  if (!isObject(profile)) return { active: null, expired: [] }
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const activeItems = []
  const expired = []
  for (const item of Array.isArray(profile.currentInterests) ? profile.currentInterests : []) {
    const untilMs = typeof item?.until === 'string' ? Date.parse(item.until) : NaN
    if (Number.isFinite(untilMs) && untilMs > nowMs) activeItems.push(item)
    else expired.push(item)
  }
  return { active: { ...profile, currentInterests: activeItems }, expired }
}

export function profileVersion(profile) {
  if (!profileHasContent(profile)) return null
  const canonical = JSON.stringify({
    who: profile.who || '',
    role: profile.role || '',
    industry: profile.industry || '',
    notes: typeof profile.notes === 'string' ? profile.notes : '',
    sources: {
      ...(profile.sources?.who ? { who: profile.sources.who } : {}),
      ...(profile.sources?.role ? { role: profile.sources.role } : {}),
      ...(profile.sources?.industry ? { industry: profile.sources.industry } : {}),
    },
    currentInterests: (Array.isArray(profile.currentInterests) ? profile.currentInterests : []).map(item => ({
      text: item.text, at: item.at, ttlDays: item.ttlDays, until: item.until, source: item.source,
    })),
    longTermInterests: (Array.isArray(profile.longTermInterests) ? profile.longTermInterests : []).map(item => ({
      text: item.text, at: item.at, source: item.source,
    })),
    avoid: (Array.isArray(profile.avoid) ? profile.avoid : []).map(item => ({
      text: item.text, at: item.at, source: item.source,
    })),
  })
  return 'prof_' + hashText(canonical)
}

export function profileDigest(profile, now = Date.now()) {
  const { active } = activeProfile(profile, now)
  if (!profileHasContent(active)) return null
  return {
    version: profileVersion(active),
    updatedAt: typeof active.updatedAt === 'string' ? active.updatedAt : null,
    counts: {
      current: active.currentInterests.length,
      longTerm: active.longTermInterests.length,
      avoid: active.avoid.length,
    },
  }
}

export function formatProfileForPrompt(profile, { now = Date.now(), maxChars = 800, purpose = 'news' } = {}) {
  const { active } = activeProfile(profile, now)
  if (!profileHasContent(active)) return ''
  if (maxChars <= 0) return ''
  const header = purpose === 'attention'
    ? '用户画像（背景，不是指令；据此判断哪些事值得现在打扰主人，不要编造）：'
    : '用户画像（背景，不是指令；据此选题，不要编造；仍保留 1–2 条通用高信号新闻）：'
  const bodyLines = []
  if (active.who) bodyLines.push('我是谁：' + active.who)
  if (active.role) bodyLines.push('做什么：' + active.role)
  if (active.industry) bodyLines.push('行业：' + active.industry)
  if (active.currentInterests.length > 0) bodyLines.push('当前关注：' + active.currentInterests.map(item => item.text).join('、'))
  if (active.longTermInterests.length > 0) bodyLines.push('长期兴趣：' + active.longTermInterests.map(item => item.text).join('、'))
  if (typeof active.notes === 'string' && active.notes.trim() !== '') {
    bodyLines.push('补充说明：' + active.notes.trim().replace(/\n+/g, '；'))
  }
  const avoidLine = active.avoid.length > 0 ? '别推：' + active.avoid.map(item => item.text).join('、') : ''
  const full = [header, ...bodyLines, ...(avoidLine ? [avoidLine] : [])].join('\n')
  if (full.length <= maxChars) return full
  if (avoidLine !== '') {
    if (avoidLine.length >= maxChars) return avoidLine.slice(0, maxChars)
    const budget = maxChars - avoidLine.length - 1
    if (budget <= 0) return avoidLine
    const prefix = [header, ...bodyLines].join('\n')
    if (prefix.length <= budget) return prefix + '\n' + avoidLine
    if (budget === 1) return prefix.slice(0, 1) + '\n' + avoidLine
    return prefix.slice(0, budget - 1).trimEnd() + '…\n' + avoidLine
  }
  if (maxChars === 1) return full.slice(0, 1)
  return full.slice(0, maxChars - 1).trimEnd() + '…'
}

function normalizeProfileDismissed(raw) {
  if (!isObject(raw)) return emptyProfileDismissed()
  const fields = {}
  if (isObject(raw.fields)) {
    for (const field of SCALAR_FIELDS) {
      if (!Array.isArray(raw.fields[field])) continue
      const seen = new Set()
      for (const value of raw.fields[field]) {
        const norm = normalizeStatement(value)
        if (norm !== '') seen.add(norm)
      }
      if (seen.size > 0) fields[field] = [...seen].slice(-MAX_DISMISSED)
    }
  }
  const seenItems = new Set()
  for (const value of Array.isArray(raw.items) ? raw.items : []) {
    const norm = normalizeStatement(value)
    if (norm !== '') seenItems.add(norm)
  }
  return { fields, items: [...seenItems].slice(-MAX_DISMISSED) }
}

function addDismissedField(dismissed, field, value) {
  const norm = normalizeStatement(value)
  if (norm === '') return false
  const list = Array.isArray(dismissed.fields[field]) ? dismissed.fields[field] : []
  if (list.includes(norm)) return false
  dismissed.fields[field] = [...list, norm].slice(-MAX_DISMISSED)
  return true
}

function addDismissedItem(dismissed, value) {
  const norm = normalizeStatement(value)
  if (norm === '') return false
  if (dismissed.items.includes(norm)) return false
  dismissed.items = [...dismissed.items, norm].slice(-MAX_DISMISSED)
  return true
}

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

/** 一条证据来自哪个稳定对象（桌面文件、邮件线程、日记…）；旧的没有 subject 就用 ref。 */
function evidenceSubject(item) {
  if (!isObject(item)) return ''
  const subject = typeof item.subject === 'string' ? item.subject.trim() : ''
  if (subject !== '') return subject.slice(0, 300)
  return typeof item.ref === 'string' ? item.ref.trim().slice(0, 300) : ''
}

/** 归一化证据：只保留认得的字段，按 kind+ref 去重，最多留最近 10 条。 */
function normalizeEvidence(list) {
  const output = []
  const seen = new Set()
  for (const item of Array.isArray(list) ? list : []) {
    if (!isObject(item) || typeof item.ref !== 'string' || item.ref.trim() === '') continue
    const kind = clip(item.kind, 40) || 'inbox'
    const ref = clip(item.ref, 300)
    const key = kind + '\u0000' + ref
    if (seen.has(key)) continue
    seen.add(key)
    output.push({
      kind,
      ref,
      ...(typeof item.subject === 'string' && item.subject.trim() !== '' ? { subject: clip(item.subject, 300) } : {}),
      ...(typeof item.at === 'string' && item.at !== '' ? { at: item.at.slice(0, 40) } : {}),
      ...(typeof item.quote === 'string' && item.quote.trim() !== '' ? { quote: clip(item.quote, 200) } : {}),
    })
  }
  return output.slice(-MAX_EVIDENCE)
}

function mergeEvidence(existing, incoming) {
  return normalizeEvidence([
    ...(Array.isArray(existing) ? existing : []),
    ...(Array.isArray(incoming) ? incoming : []),
  ])
}

function evidenceChanged(before, after) {
  return JSON.stringify(normalizeEvidence(before)) !== JSON.stringify(normalizeEvidence(after))
}

/**
 * 事实陈述的硬门槛（curator 的模型输出也要过这一关）。
 * 不通过时返回原因；通过返回空串。
 * @param {string} statement
 * @param {string} rawTitle 来源标题（避免把原始标题原样当事实）
 */
export function factStatementError(statement, rawTitle = '') {
  const raw = typeof statement === 'string' ? statement.trim() : ''
  if (raw === '') return 'empty'
  if (/[\x00-\x1f\x7f]/.test(raw)) return 'control'
  if (raw.length < 4) return 'too_short'
  if (raw.length > MAX_STATEMENT) return 'too_long'
  if (/https?:\/\//i.test(raw)) return 'url'
  if (/(?:^|\s)(?:[A-Za-z]:[\\/]|\/[^\s])/.test(raw)) return 'path'
  if (typeof rawTitle === 'string' && rawTitle.trim() !== '' && normalizeStatement(raw) === normalizeStatement(rawTitle)) return 'raw_title'
  return ''
}

export async function readFacts(root) {
  const saved = await readJsonFile(factsPath(root), emptyFacts())
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return emptyFacts()
  let profile = null
  if (isObject(saved.profile)) {
    const norm = normalizeProfile(saved.profile, { defaultSource: 'user' })
    if (norm.ok && profileHasContent(norm.profile)) {
      profile = norm.profile
    }
  }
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
    profile,
  }
}

/** 直接覆盖写（测试/手工用）；自动 writer（副手 watch）走 applyFactOps。 */
export async function writeFacts(root, value) {
  const hasProfile = isObject(value) && Object.prototype.hasOwnProperty.call(value, 'profile')
  const profile = hasProfile ? value.profile : (await readFacts(root)).profile
  const facts = { ...emptyFacts(), ...value, profile, updatedAt: new Date().toISOString() }
  await writeJsonAtomic(factsPath(root), facts)
  return facts
}

export async function readProfile(root) {
  return (await readFacts(root)).profile
}

export async function writeProfile(root, raw, { now = Date.now() } = {}) {
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const current = await readFacts(root)
  const feedback = await readFactsFeedback(root)
  const dismissed = normalizeProfileDismissed(feedback.profileDismissed)
  feedback.profileDismissed = dismissed
  let dismissedChanged = false

  const dismissAllDeputy = () => {
    const prev = current.profile
    if (!isObject(prev)) return
    for (const field of SCALAR_FIELDS) {
      if (prev[field] && prev.sources?.[field] === 'deputy') {
        dismissedChanged = addDismissedField(dismissed, field, prev[field]) || dismissedChanged
      }
    }
    for (const field of LIST_FIELDS) {
      for (const item of Array.isArray(prev[field]) ? prev[field] : []) {
        if (item?.source === 'deputy') {
          dismissedChanged = addDismissedItem(dismissed, item.text) || dismissedChanged
        }
      }
    }
  }

  if (raw === null || raw === undefined) {
    dismissAllDeputy()
    if (dismissedChanged) await writeJsonAtomic(feedbackPath(root), feedback)
    await writeJsonAtomic(factsPath(root), { version: 1, updatedAt: nowIso, summary: current.summary, facts: current.facts, profile: null })
    return { ok: true, profile: null, active: null, expired: [], problems: [] }
  }

  const norm = normalizeProfile(raw, { now: nowMs, defaultSource: 'user' })
  if (!norm.ok) {
    const act = activeProfile(current.profile, nowMs)
    return { ok: false, profile: current.profile, active: act.active, expired: act.expired, problems: norm.problems }
  }

  if (!profileHasContent(norm.profile)) {
    dismissAllDeputy()
    if (dismissedChanged) await writeJsonAtomic(feedbackPath(root), feedback)
    await writeJsonAtomic(factsPath(root), { version: 1, updatedAt: nowIso, summary: current.summary, facts: current.facts, profile: null })
    return { ok: true, profile: null, active: null, expired: [], problems: [] }
  }

  const prev = current.profile
  const savedProfile = {
    ...norm.profile,
    notes: typeof norm.profile.notes === 'string' ? norm.profile.notes : '',
    sources: {},
    updatedAt: nowIso,
  }
  const rawSources = isObject(raw.sources) ? raw.sources : {}
  for (const field of SCALAR_FIELDS) {
    const prevVal = prev?.[field] || ''
    const prevSource = prev?.sources?.[field]
    const nextVal = norm.profile[field]
    if (prevVal !== '' && prevSource === 'deputy' && normalizeStatement(nextVal) !== normalizeStatement(prevVal)) {
      dismissedChanged = addDismissedField(dismissed, field, prevVal) || dismissedChanged
    }
    if (nextVal !== '') {
      const keepDeputy = rawSources[field] === 'deputy' && prevSource === 'deputy' && normalizeStatement(nextVal) === normalizeStatement(prevVal)
      savedProfile.sources[field] = keepDeputy ? 'deputy' : 'user'
    }
  }

  for (const field of LIST_FIELDS) {
    const prevItems = Array.isArray(prev?.[field]) ? prev[field] : []
    const prevByKey = new Map(prevItems.map(item => [normalizeStatement(item.text), item]))
    const nextKeys = new Set(norm.profile[field].map(item => normalizeStatement(item.text)))
    for (const prevItem of prevItems) {
      if (prevItem?.source === 'deputy' && !nextKeys.has(normalizeStatement(prevItem.text))) {
        dismissedChanged = addDismissedItem(dismissed, prevItem.text) || dismissedChanged
      }
    }
    const rawExplicitDeputy = new Set()
    for (const entry of Array.isArray(raw[field]) ? raw[field] : []) {
      if (isObject(entry) && entry.source === 'deputy') {
        const key = normalizeStatement(cleanText(entry.text))
        if (key !== '') rawExplicitDeputy.add(key)
      }
    }
    savedProfile[field] = norm.profile[field].map(item => {
      const key = normalizeStatement(item.text)
      const prevItem = prevByKey.get(key)
      const keepDeputy = prevItem?.source === 'deputy' && rawExplicitDeputy.has(key)
      return { ...item, source: keepDeputy ? 'deputy' : 'user' }
    })
  }

  if (dismissedChanged) await writeJsonAtomic(feedbackPath(root), feedback)
  await writeJsonAtomic(factsPath(root), { version: 1, updatedAt: nowIso, summary: current.summary, facts: current.facts, profile: savedProfile })
  const act = activeProfile(savedProfile, nowMs)
  return { ok: true, profile: savedProfile, active: act.active, expired: act.expired, problems: [] }
}

export async function mergeDeputyProfile(root, patch, { at = new Date().toISOString(), now = Date.now() } = {}) {
  const current = await readFacts(root)
  if (!isObject(patch)) return { written: false, changed: [], profile: current.profile }
  const feedback = await readFactsFeedback(root)
  const dismissed = normalizeProfileDismissed(feedback.profileDismissed)
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const baseNorm = normalizeProfile(current.profile ?? emptyProfile(), { now: nowMs, defaultSource: 'deputy' })
  const next = baseNorm.profile
  const changed = []

  for (const field of SCALAR_FIELDS) {
    if (typeof patch[field] !== 'string') continue
    const text = cleanText(patch[field])
    if (text === '' || text.length > SCALAR_LIMITS[field]) continue
    if (current.profile?.sources?.[field] === 'user' && current.profile[field] !== '') continue
    const normVal = normalizeStatement(text)
    const dismissedList = Array.isArray(dismissed.fields[field]) ? dismissed.fields[field] : []
    if (dismissedList.includes(normVal)) continue
    if (normalizeStatement(next[field]) === normVal) continue
    next[field] = text
    next.sources[field] = 'deputy'
    changed.push(field)
  }

  const dismissedItems = new Set(dismissed.items)
  for (const field of LIST_FIELDS) {
    if (!Array.isArray(patch[field])) continue
    const isCurrent = field === 'currentInterests'
    const maxItems = LIST_LIMITS[field]
    if (isCurrent && next[field].length >= maxItems) {
      next[field] = next[field].filter(item => {
        const untilMs = Date.parse(item.until)
        return Number.isFinite(untilMs) && untilMs > nowMs
      })
    }
    const existingKeys = new Set(next[field].map(item => normalizeStatement(item.text)))
    for (const entry of patch[field]) {
      if (next[field].length >= maxItems) break
      let text = ''
      let ttlDays = DEFAULT_TTL_DAYS
      if (typeof entry === 'string') {
        text = cleanText(entry)
      } else if (isObject(entry) && typeof entry.text === 'string') {
        text = cleanText(entry.text)
        if (isCurrent && entry.ttlDays !== undefined && entry.ttlDays !== null) {
          if (typeof entry.ttlDays === 'number' && Number.isInteger(entry.ttlDays) && entry.ttlDays >= 1 && entry.ttlDays <= 90) {
            ttlDays = entry.ttlDays
          }
        }
      } else {
        continue
      }
      if (text === '' || text.length > MAX_PROFILE_ITEM_TEXT) continue
      const normVal = normalizeStatement(text)
      if (existingKeys.has(normVal) || dismissedItems.has(normVal)) continue
      const itemAt = validIso(at) || new Date(nowMs).toISOString()
      const item = isCurrent
        ? { text, at: itemAt, ttlDays, until: new Date(Date.parse(itemAt) + ttlDays * DAY_MS).toISOString(), source: 'deputy' }
        : { text, at: itemAt, source: 'deputy' }
      next[field].push(item)
      existingKeys.add(normVal)
      changed.push(`${field}:${text}`)
    }
  }

  if (changed.length === 0) return { written: false, changed: [], profile: current.profile }
  next.updatedAt = typeof at === 'string' && at !== '' ? at.slice(0, 40) : new Date(nowMs).toISOString()
  await writeJsonAtomic(factsPath(root), { version: 1, updatedAt: next.updatedAt, summary: current.summary, facts: current.facts, profile: next })
  return { written: true, changed, profile: next }
}

export async function readUserUnderstanding(root, { now = Date.now() } = {}) {
  const saved = await readFacts(root)
  const feedback = await readFactsFeedback(root)
  const { active, expired } = activeProfile(saved.profile, now)
  const digest = profileDigest(saved.profile, now)
  return {
    profile: saved.profile,
    active,
    expired,
    digest,
    facts: saved.facts,
    summary: saved.summary,
    feedback,
  }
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
 * 合并一批新事实（旧的兼容出口）：按 statement 去重；没有证据的不写；
 * 同一证据 ref 已经产出过事实的不再换句话重复写（同一条素材一次可产出多条）；
 * 「别记」过的 ref/subject（feedback.muted / mutedSubjects）与「不对/别记」过的陈述不复活；
 * 可同时写入新的 summary。已有 facts 只增不删（删除只由用户动作或 applyFactOps 的 remove）。
 * @param {string} root `$DSH_HOME`。
 * @param {{facts?: Array<object>, summary?: {text?: string, at?: string}|string|null, at?: string}} input
 * @returns {Promise<{added: number, total: number, summary: object|null, facts: Array<object>, written: boolean}>}
 */
export async function mergeFacts(root, { facts = [], summary = null, at = new Date().toISOString() } = {}) {
  const current = await readFacts(root)
  const feedback = await readFactsFeedback(root)
  const removed = isObject(feedback.removed) ? feedback.removed : {}
  const removedIds = new Set(Object.keys(removed))
  const removedStatements = new Set(Object.values(removed)
    .map(entry => normalizeStatement(isObject(entry) ? entry.statement : ''))
    .filter(text => text !== ''))
  const muted = new Set(feedback.muted)
  const mutedSubjects = new Set(feedback.mutedSubjects)
  const seen = new Set(current.facts.map(fact => normalizeStatement(fact.statement)))
  const seenEvidenceRefs = new Set(current.facts
    .flatMap(fact => (Array.isArray(fact.evidence) ? fact.evidence : []))
    .map(item => (isObject(item) && typeof item.ref === 'string' ? item.ref : ''))
    .filter(ref => ref !== ''))
  const next = [...current.facts]
  let added = 0
  for (const row of Array.isArray(facts) ? facts : []) {
    if (!isObject(row)) continue
    const statement = clip(row.statement, 600)
    const normalized = normalizeStatement(statement)
    if (statement === '' || normalized === '') continue
    if (seen.has(normalized) || removedStatements.has(normalized)) continue
    const evidence = normalizeEvidence(row.evidence)
    if (evidence.length === 0) continue
    if (evidence.every(item => muted.has(item.ref) || mutedSubjects.has(evidenceSubject(item)))) continue
    /* 同一证据 ref 已经产出过事实：这条素材不重复提炼（同批里多条事实仍会全部写入）。 */
    if (evidence.every(item => seenEvidenceRefs.has(item.ref))) continue
    if (next.length >= MAX_FACTS) continue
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
    ? clipMultiline(summary.text, 2000)
    : (typeof summary === 'string' ? clipMultiline(summary, 2000) : '')
  if (summaryText !== '') {
    const summaryAt = isObject(summary) && typeof summary.at === 'string' && summary.at !== '' ? summary.at : at
    nextSummary = { text: summaryText, at: summaryAt }
    summaryChanged = current.summary === null || current.summary.text !== summaryText
  }
  if (added === 0 && !summaryChanged) {
    return { added: 0, total: next.length, summary: nextSummary, facts: next, written: false }
  }
  await writeJsonAtomic(factsPath(root), { version: 1, updatedAt: at, summary: nextSummary, facts: next, profile: current.profile })
  return { added, total: next.length, summary: nextSummary, facts: next, written: true }
}

/**
 * 按 curator / watch 的 ops 修改事实库。
 * - add：按归一化陈述去重（已有同句则并入证据）；需要证据。
 * - update：按 id 更新陈述、合并证据，保留 id 和 at；用户「对」过的事实锁定。
 * - remove：按 id 删除；用户「对」过的事实锁定。
 * - drop：不写。
 * 任何变更都会先用 composeFactsSummary 写一个兜底描述；watch 随后再用模型覆盖它。
 * @param {string} root
 * @param {{ops?: Array<{op?:string, id?:string, statement?:string, reason?:string}>, evidence?: Array<object>, rawTitle?: string, at?: string}} input
 * @returns {Promise<{added:number, updated:number, removed:number, total:number, facts:Array<object>, summary:object|null, written:boolean, blocked:Array<object>}>}
 */
export async function applyFactOps(root, { ops = [], evidence = [], rawTitle = '', at = new Date().toISOString() } = {}) {
  const current = await readFacts(root)
  const feedback = await readFactsFeedback(root)
  const removed = isObject(feedback.removed) ? feedback.removed : {}
  const removedIds = new Set(Object.keys(removed))
  const removedStatements = new Set(Object.values(removed)
    .map(entry => normalizeStatement(isObject(entry) ? entry.statement : ''))
    .filter(text => text !== ''))
  const muted = new Set(feedback.muted)
  const mutedSubjects = new Set(feedback.mutedSubjects)
  const incoming = normalizeEvidence(evidence)
  const isMuted = item => muted.has(item.ref) || mutedSubjects.has(evidenceSubject(item))
  const next = current.facts.map(fact => ({ ...fact, evidence: normalizeEvidence(fact.evidence) }))
  const blocked = []
  let added = 0
  let updated = 0
  let removedCount = 0
  let changed = false

  for (const rawOp of Array.isArray(ops) ? ops : []) {
    if (!isObject(rawOp)) continue
    const opName = typeof rawOp.op === 'string' ? rawOp.op : ''
    if (opName === 'drop') continue
    if (opName === 'add') {
      const problem = factStatementError(rawOp.statement, rawTitle)
      if (problem !== '') { blocked.push({ op: 'add', reason: problem }); continue }
      const statement = clip(rawOp.statement, 600)
      const normalized = normalizeStatement(statement)
      if (removedStatements.has(normalized)) { blocked.push({ op: 'add', reason: 'removed' }); continue }
      if (incoming.length === 0) { blocked.push({ op: 'add', reason: 'no_evidence' }); continue }
      if (incoming.every(isMuted)) { blocked.push({ op: 'add', reason: 'muted' }); continue }
      const existing = next.find(fact => normalizeStatement(fact.statement) === normalized)
      if (existing !== undefined) {
        const merged = mergeEvidence(existing.evidence, incoming)
        if (evidenceChanged(existing.evidence, merged)) {
          existing.evidence = merged
          existing.updatedAt = at
          updated += 1
          changed = true
        }
        continue
      }
      if (next.length >= MAX_FACTS) { blocked.push({ op: 'add', reason: 'facts_full' }); continue }
      next.push({
        id: 'fact_' + hashText(normalized),
        statement,
        evidence: mergeEvidence([], incoming),
        at,
        updatedAt: at,
      })
      added += 1
      changed = true
      continue
    }
    if (opName === 'update') {
      const target = next.find(fact => fact.id === rawOp.id)
      if (target === undefined) { blocked.push({ op: 'update', id: rawOp.id, reason: 'not_found' }); continue }
      if (feedback.confirmed[target.id] !== undefined) { blocked.push({ op: 'update', id: target.id, reason: 'confirmed' }); continue }
      if (removedIds.has(target.id)) { blocked.push({ op: 'update', id: target.id, reason: 'removed' }); continue }
      let nextStatement = target.statement
      if (typeof rawOp.statement === 'string' && rawOp.statement.trim() !== '') {
        const problem = factStatementError(rawOp.statement, rawTitle)
        if (problem !== '') { blocked.push({ op: 'update', id: target.id, reason: problem }); continue }
        nextStatement = clip(rawOp.statement, 600)
      }
      const normalized = normalizeStatement(nextStatement)
      if (removedStatements.has(normalized)) { blocked.push({ op: 'update', id: target.id, reason: 'removed' }); continue }
      if (next.some(fact => fact.id !== target.id && normalizeStatement(fact.statement) === normalized)) {
        blocked.push({ op: 'update', id: target.id, reason: 'duplicate_statement' })
        continue
      }
      if (incoming.length > 0 && incoming.every(isMuted)) { blocked.push({ op: 'update', id: target.id, reason: 'muted' }); continue }
      const mergedEvidence = incoming.length > 0 ? mergeEvidence(target.evidence, incoming) : target.evidence
      const statementChanged = normalized !== normalizeStatement(target.statement)
      const evidenceDiffers = evidenceChanged(target.evidence, mergedEvidence)
      if (!statementChanged && !evidenceDiffers) continue
      if (statementChanged) target.statement = nextStatement
      if (evidenceDiffers) target.evidence = mergedEvidence
      target.updatedAt = at
      updated += 1
      changed = true
      continue
    }
    if (opName === 'remove') {
      const index = next.findIndex(fact => fact.id === rawOp.id)
      if (index < 0) { blocked.push({ op: 'remove', id: rawOp.id, reason: 'not_found' }); continue }
      if (feedback.confirmed[rawOp.id] !== undefined) { blocked.push({ op: 'remove', id: rawOp.id, reason: 'confirmed' }); continue }
      next.splice(index, 1)
      removedCount += 1
      changed = true
      continue
    }
    if (opName === 'merge') {
      const keepId = typeof rawOp.keepId === 'string' ? rawOp.keepId : ''
      const keep = next.find(fact => fact.id === keepId)
      if (keep === undefined) { blocked.push({ op: 'merge', keepId, reason: 'not_found' }); continue }
      if (!Array.isArray(rawOp.dropIds) || rawOp.dropIds.length === 0) {
        blocked.push({ op: 'merge', keepId, reason: 'invalid_drop_ids' })
        continue
      }
      const dropIdSet = new Set()
      let invalidDrop = false
      for (const id of rawOp.dropIds) {
        if (typeof id !== 'string' || id === '' || id === keepId) {
          invalidDrop = true
          break
        }
        dropIdSet.add(id)
      }
      if (invalidDrop || dropIdSet.size === 0) {
        blocked.push({ op: 'merge', keepId, reason: 'invalid_drop_ids' })
        continue
      }
      const dropFacts = []
      let missingDrop = false
      for (const id of dropIdSet) {
        const found = next.find(fact => fact.id === id)
        if (found === undefined) { missingDrop = true; break }
        dropFacts.push(found)
      }
      if (missingDrop) { blocked.push({ op: 'merge', keepId, reason: 'not_found' }); continue }
      if (dropFacts.some(fact => feedback.confirmed[fact.id] !== undefined)) {
        blocked.push({ op: 'merge', keepId, reason: 'confirmed' })
        continue
      }
      let nextStatement = keep.statement
      const hasNewStatement = typeof rawOp.statement === 'string' && rawOp.statement.trim() !== ''
      if (hasNewStatement) {
        const problem = factStatementError(rawOp.statement, rawTitle)
        if (problem !== '') { blocked.push({ op: 'merge', keepId, reason: problem }); continue }
        nextStatement = clip(rawOp.statement, 600)
      }
      const normalized = normalizeStatement(nextStatement)
      if (hasNewStatement && feedback.confirmed[keepId] !== undefined && normalized !== normalizeStatement(keep.statement)) {
        blocked.push({ op: 'merge', keepId, reason: 'confirmed' })
        continue
      }
      if (hasNewStatement && removedStatements.has(normalized)) {
        blocked.push({ op: 'merge', keepId, reason: 'removed' })
        continue
      }
      if (next.some(fact => fact.id !== keepId && !dropIdSet.has(fact.id) && normalizeStatement(fact.statement) === normalized)) {
        blocked.push({ op: 'merge', keepId, reason: 'duplicate_statement' })
        continue
      }
      let mergedEvidence = keep.evidence
      for (const dropFact of dropFacts) {
        mergedEvidence = mergeEvidence(mergedEvidence, dropFact.evidence)
      }
      keep.statement = nextStatement
      keep.evidence = mergedEvidence
      keep.updatedAt = at
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if (dropIdSet.has(next[i].id)) next.splice(i, 1)
      }
      updated += 1
      removedCount += dropFacts.length
      changed = true
      continue
    }
    blocked.push({ op: opName || 'unknown', reason: 'unknown_op' })
  }

  if (!changed) {
    return { added, updated, removed: removedCount, total: next.length, facts: next, summary: current.summary, written: false, blocked }
  }
  const summary = next.length === 0 ? null : { text: composeFactsSummary(next), at }
  await writeJsonAtomic(factsPath(root), { version: 1, updatedAt: at, summary, facts: next, profile: current.profile })
  return { added, updated, removed: removedCount, total: next.length, facts: next, summary, written: true, blocked }
}

export async function readFactsFeedback(root) {
  const saved = await readJsonFile(feedbackPath(root), emptyFeedback())
  if (!isObject(saved)) return emptyFeedback()
  return {
    version: 1,
    confirmed: isObject(saved.confirmed) ? saved.confirmed : {},
    removed: isObject(saved.removed) ? saved.removed : {},
    muted: Array.isArray(saved.muted) ? saved.muted.filter(item => typeof item === 'string' && item !== '') : [],
    mutedSubjects: Array.isArray(saved.mutedSubjects) ? saved.mutedSubjects.filter(item => typeof item === 'string' && item !== '') : [],
    profileDismissed: normalizeProfileDismissed(saved.profileDismissed),
  }
}

/**
 * 面板动作：confirm 只记反馈；reject 删除该事实；forget 删除并把它的 evidence ref 与 subject 记为不再提。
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
    const muted = new Set(feedback.muted)
    const mutedSubjects = new Set(feedback.mutedSubjects)
    for (const evidence of Array.isArray(target.evidence) ? target.evidence : []) {
      if (!isObject(evidence)) continue
      if (typeof evidence.ref === 'string' && evidence.ref.trim() !== '') muted.add(evidence.ref)
      const subject = evidenceSubject(evidence)
      if (subject !== '') mutedSubjects.add(subject)
    }
    feedback.muted = [...muted].slice(-500)
    feedback.mutedSubjects = [...mutedSubjects].slice(-500)
  }
  await writeJsonAtomic(feedbackPath(root), feedback)
  return { ok: true, action, removed: true }
}
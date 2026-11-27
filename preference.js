/**
 * dsh-daily/preference.js —— 简报的偏好投影（**只读、纯函数**）。
 *
 * 三路偏好，优先级从高到低：
 * 1. **显式纠正**：用户原话，形如 `{at, text?, topics?: string[], exclude?: string[]}`；
 *    `topics` 是要点出的主题，`exclude` 是「以后别再给我这个」的长期偏好。
 *    带 `at` 时按新→旧，同一主题以**最新一次显式表达**为准（旧的排除可被新的点名撤销）。
 * 2. **显式兴趣**：`config.digest.topics`，面板里用户自己写的主题。
 * 3. **推断洞察**：`user-insight.json` 的 `items`（带 `id`），但 `dismissed` 里的 id
 *    **整条丢掉**——那是观察级否定，只否掉那一条观察，不生成任何主题级排除。
 *
 * 本模块不做 IO，也不碰 ActMem / Memory Palace / Laputa：读盘与写入仍归各自所有者。
 * 长期偏好若需要落盘，走现有记忆所有者的接口，不在这里建第二个偏好库。
 * @module dsh-daily/preference
 */

/** 一类偏好最多带这么多条主题（与配置面板上限同档）。 */
export const MAX_TOPICS = 8

/** 显式主题（配置与纠正）每条最多这么多字；配置本身也限制 40。 */
export const EXPLICIT_TOPIC_LENGTH = 40

/** 洞察原句可能是一句完整的话，当检索主题用时最多留这么多字。 */
export const INSIGHT_TOPIC_LENGTH = 120

/** 默认取前几条主题去检索（与既有 Worker 的 3 条一致）。 */
export const DEFAULT_TOPIC_LIMIT = 3

/** 纠正原话最多留这么多字（只用来写依据引用，不参与匹配）。 */
const MAX_WORDS = 300

const plain = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

const keyOf = value => plain(value).toLowerCase()

function asTopics(value, maxLength) {
  const topics = []
  for (const entry of Array.isArray(value) ? value : []) {
    const topic = plain(entry).slice(0, maxLength)
    if (topic === '' || topics.some(existing => keyOf(existing) === keyOf(topic))) continue
    topics.push(topic)
    if (topics.length >= MAX_TOPICS) break
  }
  return topics
}

function stampOf(value) {
  const stamp = Date.parse(value)
  return Number.isFinite(stamp) ? stamp : null
}

/**
 * 归一化纠正列表：丢掉坏条目、去重每条内的主题、按时间新→旧排序。
 * 没有 `at` 的条目当作最旧；同一时刻按输入顺序，后写的算更新。
 * @param {unknown} raw 磁盘上或调用方给的纠正数组。
 * @returns {Array<{at: number|null, words: string, topics: string[], exclude: string[], seq: number}>}
 */
export function normalizeCorrections(raw) {
  const entries = []
  let seq = 0
  for (const item of Array.isArray(raw) ? raw : []) {
    if (item === null || typeof item !== 'object') continue
    const topics = asTopics(item.topics, EXPLICIT_TOPIC_LENGTH)
    const exclude = asTopics(item.exclude, EXPLICIT_TOPIC_LENGTH)
    const words = plain(item.text).slice(0, MAX_WORDS)
    if (topics.length === 0 && exclude.length === 0 && words === '') continue
    seq += 1
    entries.push({ at: stampOf(item.at), words, topics, exclude, seq })
  }
  return entries.sort((left, right) => {
    if (left.at !== right.at) {
      if (left.at === null) return 1
      if (right.at === null) return -1
      return right.at - left.at
    }
    return right.seq - left.seq
  })
}

function basisOf(correction) {
  return {
    kind: 'correction',
    ...(correction.at === null ? {} : { at: new Date(correction.at).toISOString() }),
    ...(correction.words === '' ? {} : { text: correction.words }),
  }
}

function insightItems(insight) {
  const dismissed = new Set((Array.isArray(insight?.dismissed) ? insight.dismissed : [])
    .filter(id => typeof id === 'string'))
  const items = []
  for (const item of Array.isArray(insight?.items) ? insight.items : []) {
    if (item === null || typeof item !== 'object') continue
    /* 没有 id 的观察既不能被否定也不能当依据引用，直接不参与。 */
    if (typeof item.id !== 'string' || item.id === '' || dismissed.has(item.id)) continue
    const text = plain(item.text)
    if (text === '') continue
    items.push({ id: item.id, text, ...(plain(item.source) === '' ? {} : { source: plain(item.source) }) })
    if (items.length >= MAX_TOPICS) break
  }
  return items
}

/**
 * 把三路偏好投影成「这次简报该看哪些主题」。
 *
 * 只读输入、不改输入；同样输入永远得到同样输出。
 * @param {object} [input]
 * @param {string[]} [input.interests] 显式兴趣（`config.digest.topics`）。
 * @param {{items?: object[], dismissed?: string[]}|null} [input.insight] 洞察快照。
 * @param {object[]} [input.corrections] 显式纠正（优先于快照里的同名数组）。
 * @param {number} [input.limit] 最多返回几条主题。
 * @returns {{topics: Array<{text: string, basis: object}>, excluded: Array<{text: string, basis: object}>}}
 */
export function projectPreferences({ interests = [], insight = null, corrections = [], limit = DEFAULT_TOPIC_LIMIT } = {}) {
  const bound = Number.isInteger(limit) && limit >= 0 ? limit : DEFAULT_TOPIC_LIMIT
  const ordered = normalizeCorrections(Array.isArray(corrections) ? corrections : insight?.corrections)

  /* 旧→新逐个表态：同一主题后写的覆盖先写的（最新显式表达为准）。 */
  const decided = new Map()
  for (const correction of [...ordered].reverse()) {
    const basis = basisOf(correction)
    for (const topic of correction.exclude) {
      decided.set(keyOf(topic), { action: 'exclude', text: topic, basis, seq: correction.seq })
    }
    for (const topic of correction.topics) {
      decided.set(keyOf(topic), { action: 'include', text: topic, basis, seq: correction.seq })
    }
  }

  const excluded = [...decided.values()]
    .filter(entry => entry.action === 'exclude')
    .map(entry => ({ text: entry.text, basis: entry.basis }))
  const excludedKeys = new Set(excluded.map(entry => keyOf(entry.text)))

  const topics = []
  const seen = new Set()
  const push = (text, basis, maxLength) => {
    const label = plain(text).slice(0, maxLength)
    if (label === '') return
    const key = keyOf(label)
    if (seen.has(key)) return
    seen.add(key)
    topics.push({ text: label, basis })
  }

  /* 1) 纠正点名的主题：新的在前。 */
  for (const entry of [...decided.values()].filter(item => item.action === 'include').sort((left, right) => right.seq - left.seq)) {
    push(entry.text, entry.basis, EXPLICIT_TOPIC_LENGTH)
  }

  /* 2) 显式兴趣：让位给纠正已经表过态的主题。 */
  for (const topic of asTopics(interests, EXPLICIT_TOPIC_LENGTH)) {
    if (decided.has(keyOf(topic))) continue
    push(topic, { kind: 'interest' }, EXPLICIT_TOPIC_LENGTH)
  }

  /* 3) 有效洞察：dismiss 过的整条不进（也不变成排除）；命中长期偏好的跳过。 */
  for (const item of insightItems(insight)) {
    const key = keyOf(item.text)
    if (decided.has(key)) continue
    if ([...excludedKeys].some(topic => topic !== '' && key.includes(topic))) continue
    push(item.text, { kind: 'insight', id: item.id, ...(item.source === undefined ? {} : { source: item.source }) }, INSIGHT_TOPIC_LENGTH)
  }

  return { topics: topics.slice(0, bound), excluded }
}

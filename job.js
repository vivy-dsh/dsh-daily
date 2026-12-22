/**
 * dsh-daily —— 个人助手作业：配置、状态、到点判定与产物落盘。
 *
 * 只做三件事，别的一律不做：
 * 1. **配置**：`$DSH_HOME/daily/config.json`，面板写、归一化、越界给 `problems`；
 * 2. **状态**：`$DSH_HOME/daily/state.json`，作业写（上次扫描、连续失败、是否暂停）；
 * 3. **产物**：`$DSH_HOME/daily/<YYYY-MM-DD>.json`，一次扫描一份，原子替换。
 *
 * 为什么配置与状态分两个文件：作业每跑一次都会写状态；同一个文件里「写状态」
 * 就有覆盖用户刚保存配置的窗口（读-改-写竞态）。两个文件各有一个写者。
 *
 * 扫描本身在 `sources.js`；这里只管「什么时候扫、扫完写哪、失败怎么记」。
 * 扫描与推荐分别记录状态。
 *
 * 时间基准：配置里的 `timeZone`（默认 Asia/Shanghai），日期与时刻都按它算，
 * 不依赖宿主进程的 TZ——`npm test` 在别的时区也跑得出同一份结论。
 * @module dsh-daily/job
 */

import { readDeveloperMode } from '../_shared/developer-mode.mjs'

/** 配置 schema 版本；将来改形状时靠它分流。 */
export const CONFIG_VERSION = 1

/** 五路数据源的名字（与 `config.attention.sources` 的键一致）。TODOLIST 数据源已于 2026-12-15 摘除。 */
export const SOURCE_TYPES = Object.freeze(['tickets', 'proposals', 'schedules', 'goals'])

/** 产品的默认值；面板读到的一半「推荐值」就是这一份。 */
export const DEFAULTS = Object.freeze({
  version: CONFIG_VERSION,
  enabled: true,
  timeZone: 'Asia/Shanghai',
  attention: {
    everyMinutes: 15,
    sources: {
      tickets: true,
      proposals: true,
      schedules: true,
      goals: false,
    },
  },
  digest: {
    at: '08:30',
    days: 'daily',
    /* 2026-12-18：宿主/机器重启错过 08:30 时，启动后补跑当天那一期（以前默认 skip，
       结果重启当天「每日新闻」就整天空着）。要「错过不补」的用户可在设置里改回 skip。 */
    missed: 'run-on-start',
    maxItems: 8,
    language: 'zh',
    length: 'short',
    topics: [],
  },
  failure: { maxConsecutive: 3 },
  retentionDays: 30,
})

/** `digest.days` 的枚举。 */
export const DIGEST_DAYS = Object.freeze(['daily', 'weekdays'])
/** `digest.missed` 的枚举。 */
export const MISSED_MODES = Object.freeze(['skip', 'run-on-start'])
/** `digest.language` / `digest.length` 的枚举。 */
export const DIGEST_LANGUAGES = Object.freeze(['zh', 'en'])
export const DIGEST_LENGTHS = Object.freeze(['short', 'normal'])

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const MAX_BRIEF_BYTES = 256 * 1024
const MAX_ITEMS = 40
const MAX_TITLE = 120
const MAX_WHY = 240
/** 「需要注意」卡片正文上限（与 agent-briefing 的 ATTENTION_BODY_MAX 一致）。 */
const MAX_BODY = 240
const MAX_EVIDENCE = 200
const NEWS_SEEN_TTL = 7 * 86_400_000

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const text = (value) => (typeof value === 'string' ? value : '')

const clip = (value, max) => {
  const string = typeof value === 'string' ? value.trim() : ''
  return string.length > max ? string.slice(0, max) : string
}

const intIn = (value, min, max, fallback) =>
  Number.isInteger(value) && value >= min && value <= max ? value : fallback

/**
 * 校验并归一化一份配置。**缺键用默认值，坏值用默认值并记一条 problem**；
 * 面板保存时 `problems` 不为空就拒绝落盘（见 `index.js` 的 PUT `/config`）。
 * 未知键一律丢掉——配置不是记事本，多写的键不该悄悄存活。
 * @param {unknown} raw 磁盘上或请求体里的原样配置。
 * @returns {{config: object, problems: string[]}}
 */
export function normalizeConfig(raw) {
  const problems = []
  const source = isObject(raw) ? raw : {}
  if (raw !== undefined && !isObject(raw)) problems.push('配置必须是一个对象')

  const enabled = typeof source.enabled === 'boolean' ? source.enabled : DEFAULTS.enabled
  if (source.enabled !== undefined && typeof source.enabled !== 'boolean') problems.push('enabled 必须是布尔值')

  const timeZone = typeof source.timeZone === 'string' && isTimeZone(source.timeZone) ? source.timeZone : DEFAULTS.timeZone
  if (source.timeZone !== undefined && timeZone === DEFAULTS.timeZone && source.timeZone !== DEFAULTS.timeZone) {
    problems.push(`timeZone 不认识：${clip(source.timeZone, 64)}`)
  }

  const attention = isObject(source.attention) ? source.attention : {}
  const everyMinutes = intIn(attention.everyMinutes, 5, 240, DEFAULTS.attention.everyMinutes)
  if (attention.everyMinutes !== undefined && everyMinutes !== attention.everyMinutes) {
    problems.push('attention.everyMinutes 要在 5–240 之间')
  }

  const rawSources = isObject(attention.sources) ? attention.sources : {}
  const sources = {}
  for (const type of SOURCE_TYPES) {
    const value = rawSources[type]
    if (value === undefined) sources[type] = DEFAULTS.attention.sources[type]
    else if (typeof value === 'boolean') sources[type] = value
    else {
      sources[type] = DEFAULTS.attention.sources[type]
      problems.push(`attention.sources.${type} 必须是布尔值`)
    }
  }

  const digest = isObject(source.digest) ? source.digest : {}
  const at = typeof digest.at === 'string' && HHMM.test(digest.at) ? digest.at : DEFAULTS.digest.at
  if (digest.at !== undefined && at === DEFAULTS.digest.at && digest.at !== DEFAULTS.digest.at) {
    problems.push('digest.at 要写成 HH:mm（例如 08:30）')
  }
  const days = DIGEST_DAYS.includes(digest.days) ? digest.days : DEFAULTS.digest.days
  if (digest.days !== undefined && !DIGEST_DAYS.includes(digest.days)) problems.push('digest.days 只能是 daily 或 weekdays')
  const missed = MISSED_MODES.includes(digest.missed) ? digest.missed : DEFAULTS.digest.missed
  if (digest.missed !== undefined && !MISSED_MODES.includes(digest.missed)) {
    problems.push('digest.missed 只能是 skip 或 run-on-start')
  }
  const maxItems = intIn(digest.maxItems, 3, 20, DEFAULTS.digest.maxItems)
  if (digest.maxItems !== undefined && maxItems !== digest.maxItems) problems.push('digest.maxItems 要在 3–20 之间')
  const language = DIGEST_LANGUAGES.includes(digest.language) ? digest.language : DEFAULTS.digest.language
  if (digest.language !== undefined && !DIGEST_LANGUAGES.includes(digest.language)) problems.push('digest.language 只能是 zh 或 en')
  const length = DIGEST_LENGTHS.includes(digest.length) ? digest.length : DEFAULTS.digest.length
  if (digest.length !== undefined && !DIGEST_LENGTHS.includes(digest.length)) problems.push('digest.length 只能是 short 或 normal')

  const topics = []
  if (digest.topics !== undefined) {
    if (!Array.isArray(digest.topics)) problems.push('digest.topics 必须是字符串数组')
    else {
      if (digest.topics.length > 8) problems.push('digest.topics 最多 8 条')
      if (digest.topics.length > 0 && digest.topics.length < 3) problems.push('digest.topics 至少 3 条，或留空')
      for (const topic of digest.topics.slice(0, 8)) {
        if (typeof topic !== 'string' || topic.trim() === '') problems.push('digest.topics 里每条都要是非空字符串')
        else if (topic.trim().length > 40) problems.push('digest.topics 每条最多 40 字')
        else topics.push(topic.trim())
      }
    }
  }

  const failure = isObject(source.failure) ? source.failure : {}
  const maxConsecutive = intIn(failure.maxConsecutive, 1, 10, DEFAULTS.failure.maxConsecutive)
  if (failure.maxConsecutive !== undefined && maxConsecutive !== failure.maxConsecutive) {
    problems.push('failure.maxConsecutive 要在 1–10 之间')
  }

  const retentionDays = intIn(source.retentionDays, 1, 365, DEFAULTS.retentionDays)
  if (source.retentionDays !== undefined && retentionDays !== source.retentionDays) {
    problems.push('retentionDays 要在 1–365 之间')
  }


  return {
    config: {
      version: CONFIG_VERSION,
      enabled,
      timeZone,
      attention: { everyMinutes, sources },
      digest: { at, days, missed, maxItems, language, length, topics },
      failure: { maxConsecutive },
      retentionDays,
    },
    problems,
  }
}

function isTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date())
    return true
  } catch {
    return false
  }
}

/**
 * 在指定时区把「现在」拆成日期与时刻。用 `formatToParts` 而不是本地 `getHours`，
 * 这样宿主在 UTC 的机器上跑测试也得到同一份结果。
 * @param {Date|number} now 时刻。
 * @param {string} timeZone IANA 时区。
 * @returns {{date: string, hour: number, minute: number}}
 */
export function zoneParts(now, timeZone = DEFAULTS.timeZone) {
  const date = now instanceof Date ? now : new Date(now)
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = {}
  for (const part of format.formatToParts(date)) parts[part.type] = part.value
  /* 有的 ICU 版本把午夜写成 24：归一成 0，否则「到点判定」会在 00:xx 错一小时。 */
  const hour = parts.hour === '24' ? 0 : Number(parts.hour)
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number.isFinite(hour) ? hour : 0,
    minute: Number(parts.minute) || 0,
  }
}

/** `YYYY-MM-DD`（目标时区的今天）。 */
export function localDate(now, timeZone = DEFAULTS.timeZone) {
  return zoneParts(now, timeZone).date
}

/** `HH:mm`（目标时区的当前时刻）。 */
export function localClock(now, timeZone = DEFAULTS.timeZone) {
  const { hour, minute } = zoneParts(now, timeZone)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/**
 * 一次扫描是否到点。没扫过就算到点（启动后先跑一次）。
 * @param {{attention: {everyMinutes: number}}} config 归一化配置。
 * @param {{lastScanAt?: number|null}} state 状态。
 * @param {number} now 毫秒。
 * @returns {boolean}
 */
export function isScanDue(config, state, now) {
  const last = Number(state?.lastScanAt)
  if (!Number.isFinite(last) || last <= 0) return true
  return now - last >= config.attention.everyMinutes * 60_000
}

/** 下一次扫描的毫秒时刻（没扫过返回 null）。 */
export function nextScanAt(config, state) {
  const last = Number(state?.lastScanAt)
  if (!Number.isFinite(last) || last <= 0) return null
  return last + config.attention.everyMinutes * 60_000
}

/** 本地日期加 N 天（只做公历运算，不碰时区）。 */
function addDateDays(date, days) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

/** 某地某天的 `HH:mm` 对应的绝对毫秒；落在夏令时缺口里的钟点返回 null。 */
function localInstant(date, hhmm, timeZone) {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = hhmm.split(':').map(Number)
  const asUtc = Date.UTC(year, month - 1, day, hour, minute)
  let ms = asUtc
  for (let pass = 0; pass < 2; pass += 1) {
    const parts = zoneParts(ms, timeZone)
    const [shownYear, shownMonth, shownDay] = parts.date.split('-').map(Number)
    const shownAsUtc = Date.UTC(shownYear, shownMonth - 1, shownDay, parts.hour, parts.minute)
    ms += asUtc - shownAsUtc
  }
  const back = zoneParts(ms, timeZone)
  return back.date === date && back.hour === hour && back.minute === minute ? ms : null
}

/**
 * 下一次**自动**生成简报的毫秒时刻；没开 / 暂停 / 排不出时间时返回 null。
 *
 * 规则与 `digest()` 同源：今天已经 attempt 过就等下一天；`weekdays` 跳过周末；
 * 到点且 `missed` 不是 `skip` 时返回 `now`（表示「已经到点、等下一拍」）。
 * @param {object} config 归一化配置。
 * @param {object} state `digest-state.json`（看 `attemptDate` / `paused`）。
 * @param {number} [now] 毫秒。
 * @returns {number|null}
 */
export function nextDigestAt(config, state, now = Date.now()) {
  if (!config?.enabled || state?.paused === true) return null
  const digest = config.digest ?? {}
  const timeZone = config.timeZone
  if (typeof timeZone !== 'string' || typeof digest.at !== 'string' || !HHMM.test(digest.at)) return null
  const today = localDate(now, timeZone)
  const clock = localClock(now, timeZone)
  const allowed = (date) => {
    if (digest.days !== 'weekdays') return true
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
    return weekday !== 0 && weekday !== 6
  }
  if (state?.attemptDate !== today && allowed(today)) {
    if (clock < digest.at) {
      const at = localInstant(today, digest.at, timeZone)
      if (at !== null) return at
    } else if (digest.missed !== 'skip') {
      /* 已过点、还没 attempt：这一拍就会补跑；nextAt 就是「马上」。 */
      return now
    }
  }
  for (let offset = 1; offset <= 8; offset += 1) {
    const day = addDateDays(today, offset)
    if (!allowed(day)) continue
    const at = localInstant(day, digest.at, timeZone)
    if (at !== null) return at
  }
  return null
}

/** `$DSH_HOME/daily`。 */
export function dailyDir(root) {
  return join(root, 'daily')
}

/** 配置文件路径。 */
export function configPath(root) {
  return join(dailyDir(root), 'config.json')
}

/** 状态文件路径。 */
export function statePath(root) {
  return join(dailyDir(root), 'state.json')
}

/** 某天的「需要注意」产物路径（task-81 起写在 today/；旧 daily/<date>.json 只读保留）。 */
export function briefPath(root, date) {
  return join(root, 'today', `${date}.json`)
}

/** 旧 brief 路径：只读兼容历史数据，不再写。 */
export function legacyBriefPath(root, date) {
  return join(dailyDir(root), `${date}.json`)
}

/** 某天某个分区的卡片文件（与 brief 分开写，避免两个写者互相覆盖）。 */
export function sectionPath(root, date, channel) {
  return join(root, 'today', `${date}.${channel}.json`)
}

/** 一张卡只保留 card 契约字段，别把内部 storyKey 等塞进文件。 */
function publicCard(card) {
  const value = { title: String(card.title ?? '').slice(0, 200) }
  if (typeof card.body === 'string' && card.body !== '') value.body = card.body.slice(0, 600)
  if (Array.isArray(card.nodes) && card.nodes.length > 0) value.nodes = card.nodes
  if (typeof card.url === 'string' && /^https?:\/\//i.test(card.url)) value.url = card.url.slice(0, 600)
  return value
}

/**
 * 7 天内已经推过的 storyKey；给 worker 在抓正文前先跳过，省掉会被丢掉的那批抓取与翻译。
 * @param {string} root DSH_HOME。
 * @returns {Promise<string[]>} 仍在 7 天去重窗口内的 story key。
 */
export async function readSeenNews(root) {
  const stored = await readJsonFile(join(dailyDir(root), 'news', 'seen.json'), {})
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) return []
  const now = Date.now()
  return Object.entries(stored)
    .filter(([, at]) => {
      const stamp = Date.parse(at)
      return Number.isFinite(stamp) && now - stamp < NEWS_SEEN_TTL
    })
    .map(([key]) => key)
}

/**
 * 新闻跨天去重：7 天内同一 storyKey 不再推。
 * @param {string} root DSH_HOME。
 * @param {Array<object>} cards buildNewsCards 的结果。
 * @returns {Promise<Array<object>>} 本轮真正要写的卡。
 */
async function filterSeenNews(root, cards) {
  const seenFile = join(dailyDir(root), 'news', 'seen.json')
  const stored = await readJsonFile(seenFile, {})
  const now = Date.now()
  const keep = []
  const state = stored !== null && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  for (const card of Array.isArray(cards) ? cards : []) {
    const key = typeof card.storyKey === 'string' ? card.storyKey : ''
    if (key !== '') {
      const previous = Date.parse(state[key] ?? '')
      if (Number.isFinite(previous) && now - previous < NEWS_SEEN_TTL) continue
      state[key] = new Date(now).toISOString()
    }
    keep.push(card)
  }
  const cutoff = now - NEWS_SEEN_TTL
  for (const key of Object.keys(state)) {
    const at = Date.parse(state[key])
    if (!Number.isFinite(at) || at < cutoff) delete state[key]
  }
  await writeJsonAtomic(seenFile, state)
  return keep
}

/** 原子写一个分区文件；空数组也写，让界面能区分「跑了但没有」与「没跑过」。 */
async function writeSection(root, date, channel, cards, generatedAt) {
  const list = Array.isArray(cards) ? cards.filter(card => card && typeof card.title === 'string' && card.title !== '') : []
  await writeJsonAtomic(sectionPath(root, date, channel), {
    channel, generatedAt, cards: list.map(publicCard),
  })
  return list.length
}

function join(root, ...parts) {
  return [root.replace(/[\\/]+$/, ''), ...parts].join('/')
}

async function readFileLimited(file, limit) {
  const { readFile, stat } = await import('node:fs/promises')
  try {
    const info = await stat(file)
    if (!info.isFile() || info.size > limit) return null
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

/** 读 JSON；不存在、坏 JSON、读不了都返回 `fallback`。 */
export async function readJsonFile(file, fallback) {
  const body = await readFileLimited(file, MAX_BRIEF_BYTES)
  if (body === null) return fallback
  try {
    return JSON.parse(body)
  } catch {
    return fallback
  }
}

/**
 * 原子写 JSON：先写同目录临时文件，再 `rename` 覆盖。
 * 权限 0o600：产物与状态里可能有本机路径与对话摘要，不给其他用户读。
 * @param {string} file 目标文件。
 * @param {unknown} value 要写的值。
 */
export async function writeJsonAtomic(file, value) {
  const { mkdir, open, rename, unlink } = await import('node:fs/promises')
  const { dirname } = await import('node:path')
  const { randomUUID } = await import('node:crypto')
  const folder = dirname(file)
  await mkdir(folder, { recursive: true })
  const temporary = `${file}.${randomUUID()}.tmp`
  const handle = await open(temporary, 'wx', 0o600)
  try {
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  try {
    await rename(temporary, file)
  } catch (error) {
    await unlink(temporary).catch(() => {})
    throw error
  }
}

/** 读配置：坏文件回落默认值，并把不合法项作为 `problems` 交出去。 */
export async function readConfig(root) {
  const raw = await readJsonFile(configPath(root), undefined)
  if (raw === undefined) return { config: normalizeConfig(DEFAULTS).config, problems: [], present: false }
  const { config, problems } = normalizeConfig(raw)
  return { config, problems, present: true }
}

/** 保存配置（先校验，`problems` 非空时由调用方拒绝）。 */
export async function writeConfig(root, raw) {
  const { config, problems } = normalizeConfig(raw)
  if (problems.length > 0) return { ok: false, problems, config }
  await writeJsonAtomic(configPath(root), config)
  return { ok: true, problems: [], config }
}

const EMPTY_STATE = Object.freeze({
  version: 1,
  lastScanAt: null,
  lastDigestAt: null,
  consecutiveFailures: 0,
  paused: false,
  lastError: null,
  lastAttemptAt: null,
})

/** 读状态；坏文件按「从没扫过」处理。 */
export async function readState(root) {
  const raw = await readJsonFile(statePath(root), {})
  const source = isObject(raw) ? raw : {}
  return {
    ...EMPTY_STATE,
    lastScanAt: Number.isFinite(Number(source.lastScanAt)) && Number(source.lastScanAt) > 0 ? Number(source.lastScanAt) : null,
    lastDigestAt: typeof source.lastDigestAt === 'string' ? source.lastDigestAt : null,
    consecutiveFailures: intIn(source.consecutiveFailures, 0, 1000, 0),
    paused: source.paused === true,
    lastError: typeof source.lastError === 'string' ? source.lastError : null,
    lastAttemptAt: Number.isFinite(Number(source.lastAttemptAt)) && Number(source.lastAttemptAt) > 0 ? Number(source.lastAttemptAt) : null,
  }
}

/** 写状态。 */
export async function writeState(root, state) {
  await writeJsonAtomic(statePath(root), {
    version: 1,
    lastScanAt: state.lastScanAt ?? null,
    lastDigestAt: state.lastDigestAt ?? null,
    consecutiveFailures: state.consecutiveFailures ?? 0,
    paused: state.paused === true,
    lastError: state.lastError ?? null,
    lastAttemptAt: state.lastAttemptAt ?? null,
  })
}

function normalizeItem(row, kind) {
  if (!isObject(row)) return null
  const title = clip(row.title, MAX_TITLE)
  if (title === '') return null
  const source = isObject(row.source) ? row.source : {}
  const type = typeof source.type === 'string' && source.type !== '' ? source.type : 'todos'
  const item = {
    key: clip(row.key, 160) || `${type}:${title}`,
    title,
    why: clip(row.why, MAX_WHY),
    body: clip(row.body, MAX_BODY),
    severity: ['high', 'normal', 'low'].includes(row.severity) ? row.severity : 'normal',
    source: {
      type,
      ...(typeof source.url === 'string' && source.url.length <= 400 && /^https:\/\/mail\.google\.com\/mail\/#all\/[\w%-]+$/.test(source.url) && type === 'gmail'
        ? { url: source.url } : {}),
      ...(type === 'calendar' && source.url === 'https://calendar.google.com/calendar/' ? { url: source.url } : {}),
      ...(typeof source.id === 'string' && source.id !== '' ? { id: clip(source.id, 160) } : {}),
      ...(typeof source.sessionId === 'string' && source.sessionId !== '' ? { sessionId: clip(source.sessionId, 160) } : {}),
    },
    evidence: clip(row.evidence, MAX_EVIDENCE),
    ...(typeof row.since === 'string' && row.since !== '' ? { since: clip(row.since, 40) } : {}),
    ...(typeof row.due === 'string' && row.due !== '' ? { due: clip(row.due, 40) } : {}),
    ...(isObject(row.action) && typeof row.action.label === 'string'
      ? { action: { type: row.action.type === 'open' ? 'open' : 'text', label: clip(row.action.label, 60) } }
      : {}),
    kind,
  }
  return item
}

/** 「需要注意」的忽略清单：按条目 key 去重，落 `$DSH_HOME/daily/ignored.json`。 */
export function ignoredPath(root) {
  return join(root, 'daily', 'ignored.json')
}

const MAX_IGNORED = 2000
/** 同一份 ignored.json 的读改写串行队列（按文件路径）。 */
const ignoredWriteQueues = new Map()

/**
 * 把针对同一份 ignored.json 的读改写排成一队。
 * 2026-12-20 修：之前是裸的 read-modify-write，快速连点多张卡时并发 POST 互相覆盖，
 * 甚至在 Windows 上并发 rename 同一目标报 EPERM，导致有的「忽略」没落盘、下次打开又出现。
 * @param {string} root `$DSH_HOME`。
 * @param {() => Promise<T>} task 队列里执行的任务。
 * @returns {Promise<T>}
 * @template T
 */
function queueIgnoredWrite(root, task) {
  const path = ignoredPath(root)
  const previous = ignoredWriteQueues.get(path) ?? Promise.resolve()
  const run = previous.catch(() => {}).then(task)
  const tracked = run.catch(() => {})
  ignoredWriteQueues.set(path, tracked)
  void tracked.then(() => {
    if (ignoredWriteQueues.get(path) === tracked) ignoredWriteQueues.delete(path)
  })
  return run
}

function normalizeIgnoredEntries(raw) {
  const keys = []
  const seen = new Set()
  for (const key of (isObject(raw) && Array.isArray(raw.keys) ? raw.keys : [])) {
    if (typeof key !== 'string' || key === '' || key.length > 160 || seen.has(key)) continue
    seen.add(key)
    keys.push(key)
  }
  const items = {}
  if (isObject(raw) && isObject(raw.items)) {
    for (const [key, value] of Object.entries(raw.items)) {
      if (!seen.has(key) || !isObject(value)) continue
      const title = clip(value.title, 120)
      const body = clip(value.body, 400)
      const sourceType = clip(value.sourceType, 40)
      items[key] = {
        key,
        ...(title !== '' ? { title } : {}),
        ...(body !== '' ? { body } : {}),
        ...(sourceType !== '' ? { sourceType } : {}),
        ...(typeof value.at === 'string' && value.at !== '' ? { at: value.at.slice(0, 40) } : {}),
      }
    }
  }
  return { keys: keys.slice(-MAX_IGNORED), items }
}

async function readIgnoredState(root) {
  return normalizeIgnoredEntries(await readJsonFile(ignoredPath(root), { version: 1, keys: [] }))
}

async function writeIgnoredState(root, keys, items) {
  const kept = keys.slice(-MAX_IGNORED)
  const keptSet = new Set(kept)
  const nextItems = {}
  for (const [key, value] of Object.entries(items)) if (keptSet.has(key)) nextItems[key] = value
  await writeJsonAtomic(ignoredPath(root), {
    version: 1,
    keys: kept,
    ...(Object.keys(nextItems).length > 0 ? { items: nextItems } : {}),
    updatedAt: new Date().toISOString(),
  })
}

/**
 * 读忽略清单。
 * @param {string} root `$DSH_HOME`。
 * @returns {Promise<Set<string>>} 被忽略的条目 key。
 */
export async function readIgnored(root) {
  return new Set((await readIgnoredState(root)).keys)
}

/**
 * 忽略清单命中：新卡片 key 是 `attention:<ref>`，旧清单里存的是 `<ref>`（如 `ticket:t1`），两种都认。
 * @param {Set<string>} ignored 忽略清单。
 * @param {string} key 条目的 key。
 * @returns {boolean}
 */
function isIgnoredKey(ignored, key) {
  if (ignored.has(key)) return true
  return key.startsWith('attention:') && ignored.has(key.slice('attention:'.length))
}

/**
 * 记一条忽略；同一个 key 不重复写。可带 `{title, body, sourceType}` 快照，给「已忽略」入口展示与恢复用。
 * 所有写操作经 queueIgnoredWrite 串行，连点多个「忽略」不会互相覆盖。
 * @param {string} root `$DSH_HOME`。
 * @param {string} key 条目 key（客户端原样送来，长度已校验）。
 * @param {{title?: string, body?: string, sourceType?: string}|null} [meta] 可选的展示快照。
 * @returns {Promise<boolean>} 写成功为 true。
 */
export async function addIgnored(root, key, meta = null) {
  if (typeof key !== 'string' || key === '' || key.length > 160) return false
  return queueIgnoredWrite(root, async () => {
    const state = await readIgnoredState(root)
    const keys = [...state.keys]
    if (!keys.includes(key)) keys.push(key)
    const items = { ...state.items }
    if (isObject(meta)) {
      const title = clip(meta.title, 120)
      const body = clip(meta.body, 400)
      const sourceType = clip(meta.sourceType, 40)
      if (title !== '' || body !== '' || sourceType !== '') {
        items[key] = {
          key,
          ...(title !== '' ? { title } : {}),
          ...(body !== '' ? { body } : {}),
          ...(sourceType !== '' ? { sourceType } : {}),
          at: new Date().toISOString(),
        }
      }
    }
    await writeIgnoredState(root, keys, items)
    return true
  })
}

/**
 * 从忽略清单里恢复一条：keys 与展示快照一起删掉；之后 readBrief 不再过滤，Today 会重新显示它。
 * @param {string} root `$DSH_HOME`。
 * @param {string} key 条目 key。
 * @returns {Promise<boolean>} 原来在清单里并删掉为 true。
 */
export async function removeIgnored(root, key) {
  if (typeof key !== 'string' || key === '' || key.length > 160) return false
  return queueIgnoredWrite(root, async () => {
    const state = await readIgnoredState(root)
    if (!state.keys.includes(key)) return false
    const keys = state.keys.filter(item => item !== key)
    const items = { ...state.items }
    delete items[key]
    await writeIgnoredState(root, keys, items)
    return true
  })
}

/** 在最近的 today/daily 产物里找被忽略条目的标题/正文（旧清单只有 key，没有快照）。 */
async function findIgnoredInBriefs(root, keys) {
  const found = {}
  if (keys.length === 0) return found
  const { readdir } = await import('node:fs/promises')
  const pending = new Set(keys)
  for (const dirName of ['today', 'daily']) {
    let names = []
    try { names = await readdir(join(root, dirName)) } catch { continue }
    const dates = names
      .filter(name => /^\d{4}-\d{2}-\d{2}\.json$/.test(name))
      .sort()
      .reverse()
      .slice(0, 30)
    for (const name of dates) {
      if (pending.size === 0) break
      const raw = await readJsonFile(join(root, dirName, name), null)
      if (!isObject(raw)) continue
      const rows = [...(Array.isArray(raw.attention) ? raw.attention : []), ...(Array.isArray(raw.workerAttention) ? raw.workerAttention : [])]
      for (const row of rows) {
        if (!isObject(row) || typeof row.key !== 'string') continue
        for (const key of [...pending]) {
          if (row.key !== key && row.key !== 'attention:' + key && 'attention:' + row.key !== key) continue
          const title = clip(row.title, 120)
          const body = clip(typeof row.body === 'string' && row.body !== '' ? row.body : row.why, 400)
          const sourceType = isObject(row.source) ? clip(row.source.type, 40) : ''
          found[key] = {
            title,
            body,
            sourceType,
            date: name.slice(0, 10),
          }
          pending.delete(key)
        }
      }
    }
  }
  return found
}

/**
 * 「已忽略」入口：按忽略顺序返回条目（最近忽略的在最后）。有快照用快照；
 * 旧清单只有 key 的，去最近 30 天的产物里找回标题/正文，找不到就只给 key。
 * @param {string} root `$DSH_HOME`。
 * @returns {Promise<Array<{key: string, title: string, body: string, sourceType: string, at?: string, date?: string}>>}
 */
export async function readIgnoredEntries(root) {
  const state = await readIgnoredState(root)
  const missing = state.keys.filter(key => (state.items[key]?.title ?? '') === '')
  const found = await findIgnoredInBriefs(root, missing)
  return state.keys.map((key) => {
    const stored = state.items[key] ?? {}
    const recovered = found[key] ?? {}
    const title = (stored.title ?? '') || recovered.title || ''
    const body = (stored.body ?? '') || recovered.body || ''
    const sourceType = (stored.sourceType ?? '') || recovered.sourceType || ''
    return {
      key,
      title,
      body,
      sourceType,
      ...(typeof stored.at === 'string' && stored.at !== '' ? { at: stored.at } : {}),
      ...(typeof recovered.date === 'string' && recovered.date !== '' ? { date: recovered.date } : {}),
    }
  })
}

/**
 * 把磁盘上的产物洗成能交给右栏的形状：只认白名单键、截断、封顶。
 * 坏文件当「今天还没扫过」（null），不报错。
 * @param {string} root `$DSH_HOME`。
 * @param {string} date `YYYY-MM-DD`。
 * @returns {Promise<object|null>}
 */
export async function readBrief(root, date) {
  if (!DATE.test(date)) return null
  let raw = await readJsonFile(briefPath(root, date), undefined)
  /* 旧 daily/<date>.json 只读兼容；新 today/<date>.json 才算 brief。 */
  if (!isObject(raw) || (!Array.isArray(raw.attention) && !Array.isArray(raw.workerAttention) && !Array.isArray(raw.digest))) {
    raw = await readJsonFile(legacyBriefPath(root, date), undefined)
  }
  if (raw === undefined || !isObject(raw)) return null
  /* 被忽略过的条目不再出现在「需要注意」（按 key 去重，落盘在 daily/ignored.json）。 */
  const ignored = await readIgnored(root)
  const attention = [...(Array.isArray(raw.workerAttention) ? raw.workerAttention : []),
    ...(Array.isArray(raw.attention) ? raw.attention : [])]
    .map(row => normalizeItem(row, 'attention')).filter(Boolean)
    .filter(item => !isIgnoredKey(ignored, item.key)).slice(0, MAX_ITEMS)
  const digest = Array.isArray(raw.digest)
    ? raw.digest
        .map((row) => {
          if (!isObject(row)) return null
          const title = clip(row.title, MAX_TITLE)
          if (title === '') return null
          /* 依据是推荐卡的证据，必须一路到 Today：只放行 kind/text/id，不认识的字段不投影。 */
          const basis = isObject(row.basis) && typeof row.basis.kind === 'string'
            ? {
                kind: clip(row.basis.kind, 20),
                ...(typeof row.basis.text === 'string' && row.basis.text !== '' ? { text: clip(row.basis.text, 80) } : {}),
                ...(typeof row.basis.id === 'string' && row.basis.id !== '' ? { id: clip(row.basis.id, 80) } : {}),
              }
            : null
          return {
            title,
            summary: clip(row.summary, 400),
            why: clip(row.why, MAX_WHY),
            url: typeof row.url === 'string' && /^https?:\/\//.test(row.url) ? clip(row.url, 400) : '',
            source: isObject(row.source) && typeof row.source.label === 'string' ? clip(row.source.label, 80) : '',
            basis,
          }
        })
        .filter(Boolean)
        .slice(0, 20)
    : []
  const warnings = [...(Array.isArray(raw.workerWarnings) ? raw.workerWarnings : []),
    ...(Array.isArray(raw.warnings) ? raw.warnings : [])]
    .filter(row => isObject(row) && typeof row.source === 'string' && typeof row.reason === 'string')
    .map(row => ({ source: clip(row.source, 40), reason: clip(row.reason, 120) }))
    .slice(0, 12)
  return {
    version: 1,
    ranAt: typeof raw.ranAt === 'string' ? raw.ranAt : null,
    durationMs: Number.isFinite(Number(raw.durationMs)) ? Number(raw.durationMs) : null,
    attention,
    digest,
    ...(typeof raw.digestRanAt === 'string' ? { digestRanAt: raw.digestRanAt } : {}),
    ...(isObject(raw.digestStats) ? {
      digestStats: {
        web: Number.isFinite(Number(raw.digestStats.web)) ? Number(raw.digestStats.web) : 0,
        topics: Array.isArray(raw.digestStats.topics) ? raw.digestStats.topics.filter(topic => typeof topic === 'string').slice(0, 3).map(topic => clip(topic, 60)) : [],
        ...(isObject(raw.digestStats.profile) && typeof raw.digestStats.profile.version === 'string' && raw.digestStats.profile.version !== '' ? {
          profile: {
            version: clip(raw.digestStats.profile.version, 40),
            updatedAt: typeof raw.digestStats.profile.updatedAt === 'string' ? raw.digestStats.profile.updatedAt.slice(0, 40) : null,
            counts: {
              current: Number.isFinite(Number(raw.digestStats.profile.counts?.current)) ? Number(raw.digestStats.profile.counts.current) : 0,
              longTerm: Number.isFinite(Number(raw.digestStats.profile.counts?.longTerm)) ? Number(raw.digestStats.profile.counts.longTerm) : 0,
              avoid: Number.isFinite(Number(raw.digestStats.profile.counts?.avoid)) ? Number(raw.digestStats.profile.counts.avoid) : 0,
            },
          },
        } : {}),
      },
    } : {}),
    warnings,
    error: typeof raw.error === 'string' ? clip(raw.error, 300) : null,
  }
}

/**
 * 删掉超过保留期的 brief（只碰 `today/<日期>.json`；旧 `daily/<日期>.json` 只读保留）。
 * @param {string} root `$DSH_HOME`。
 * @param {number} retentionDays 保留天数。
 * @param {string} today 目标时区的今天。
 * @returns {Promise<number>} 删了几个。
 */
export async function cleanupBriefs(root, retentionDays, today) {
  const { readdir, unlink } = await import('node:fs/promises')
  let names
  try {
    names = await readdir(join(root, 'today'))
  } catch {
    return 0
  }
  const floor = new Date(`${today}T00:00:00Z`)
  floor.setUTCDate(floor.getUTCDate() - Math.max(1, retentionDays))
  const floorDate = floor.toISOString().slice(0, 10)
  let removed = 0
  for (const name of names) {
    const match = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(name)
    if (match === null || match[1] >= floorDate) continue
    try {
      await unlink(join(root, 'today', name))
      removed += 1
    } catch {
      /* 删不掉不是故障：下次再删。 */
    }
  }
  return removed
}

/**
 * 取消时区外的时刻：`HH:mm` → 当天的分钟数。
 * @param {string} clock `HH:mm`。
 * @returns {number} 0–1439。
 */
export function minutesOf(clock) {
  const match = HHMM.exec(clock)
  return match === null ? 0 : Number(match[1]) * 60 + Number(match[2])
}

/**
 * 造一个作业实例。**不自己起定时器**：`startDailyJob` 负责挂到 `appReady` 上，
 * 测试直接调 `tick()` / `scan()`。
 *
 * @param {object} options
 * @param {string|(() => string|null)} options.root `$DSH_HOME` 或它的读取函数。
 * @param {{collect: Function}} options.sources 六源收集器（见 `sources.js`）。
 * @param {() => (string|null)} [options.origin] 宿主自己的 origin（给工单源自请求）。
 * @param {() => number} [options.now] 时钟，测试注入。
 * @param {(message: string) => void} [options.log] 普通日志。
 * @param {(message: string) => void} [options.warn] 告警日志。
 */
/** 同一份 today/<date>.json 的读改写串行队列（按归一化文件路径）。 */
const briefQueues = new Map()

function normalizeQueuePath(path) {
  return String(path).replace(/\\/g, '/')
}

function serializeBriefWrite(path, fn) {
  const key = normalizeQueuePath(path)
  const prev = briefQueues.get(key) ?? Promise.resolve()
  const next = prev.then(fn, fn)
  const tracked = next.catch(() => {})
  briefQueues.set(key, tracked)
  void tracked.then(() => {
    if (briefQueues.get(key) === tracked) briefQueues.delete(key)
  })
  return next
}

/**
 * 原子更新某天 `today/<date>.json` 的 `attention` 分区：与 `job.updateBrief` 共用串行队列，
 * 保留 `digest` / `digestRanAt` / `digestStats` / `workerAttention` / `workerWarnings` 等全部既有字段，
 * 仅替换 `attention`（封顶 MAX_ITEMS）、`ranAt`、`trigger` 与去重合并后的 `warnings`（封顶 12）。
 * @param {string} root `$DSH_HOME`。
 * @param {string} date `YYYY-MM-DD`。
 * @param {{attention?: Array<object>, warnings?: Array<object>, ranAt?: string, trigger?: string}} [options]
 * @returns {Promise<object>}
 */
export async function writeBriefAttention(root, date, { attention = [], warnings = [], ranAt = new Date().toISOString(), trigger = 'deputy' } = {}) {
  const path = briefPath(root, date)
  return serializeBriefWrite(path, async () => {
    const previous = await readJsonFile(path, {})
    const prev = isObject(previous) ? previous : {}
    const mergedWarnings = []
    const seenWarnings = new Set()
    for (const row of [...(Array.isArray(prev.warnings) ? prev.warnings : []), ...(Array.isArray(warnings) ? warnings : [])]) {
      if (!isObject(row) || typeof row.source !== 'string' || typeof row.reason !== 'string') continue
      const source = clip(row.source, 40)
      const reason = clip(row.reason, 120)
      const key = `${source}\u0000${reason}`
      if (seenWarnings.has(key)) continue
      seenWarnings.add(key)
      mergedWarnings.push({ source, reason })
      if (mergedWarnings.length >= 12) break
    }
    const brief = {
      version: 1,
      digest: [],
      ...prev,
      attention: (Array.isArray(attention) ? attention : []).slice(0, MAX_ITEMS),
      ranAt,
      trigger,
      warnings: mergedWarnings,
    }
    await writeJsonAtomic(path, brief)
    return brief
  })
}

async function fallbackAttentionItems(dir, today, collectedItems, nowMs) {
  if (Array.isArray(collectedItems) && collectedItems.length > 0) return collectedItems
  const existing = await readBrief(dir, today)
  if (Array.isArray(existing?.attention) && existing.attention.length > 0) {
    return existing.attention
  }
  const cache = await readJsonFile(join(dailyDir(dir), 'attention-cache.json'), null)
  if (Array.isArray(cache?.attention) && cache.attention.length > 0) {
    return cache.attention
  }
  try {
    const { readAssistantTodoCandidates } = await import('./agent-briefing.js')
    const todos = await readAssistantTodoCandidates(dir, nowMs)
    if (Array.isArray(todos) && todos.length > 0) {
      return todos.slice(0, MAX_ITEMS).map(candidate => ({
        key: 'attention:' + candidate.key,
        title: candidate.title,
        body: candidate.why,
        why: candidate.why,
        severity: candidate.severity,
        source: candidate.source,
        evidence: candidate.evidence,
        ...(candidate.since ? { since: candidate.since } : {}),
        ...(candidate.due ? { due: candidate.due } : {}),
      }))
    }
  } catch { /* 待办保底读取失败时保持空数组 */ }
  return []
}

export function createJob({ root, sources, search, worker, attentionWorker, deputy, origin = () => null, now = () => Date.now(), log = () => {}, warn = () => {} }) {
  let running = false

  const home = () => {
    const value = typeof root === 'function' ? root() : root
    return typeof value === 'string' && value !== '' ? value : null
  }

  let digestRunning = false
  const digestStatePath = dir => join(dailyDir(dir), 'digest-state.json')

  function updateBrief(dir, date, update) {
    const path = briefPath(dir, date)
    return serializeBriefWrite(path, async () => {
      const previous = await readJsonFile(path, {})
      const changes = typeof update === 'function' ? update(previous) : update
      const brief = { version: 1, attention: [], digest: [], warnings: [], ...previous, ...changes }
      await writeJsonAtomic(path, brief)
      return brief
    })
  }

  async function digest({ force = false } = {}) {
    const dir = home()
    if (dir === null || digestRunning) return { ok: false, skipped: dir === null ? 'no-home' : 'busy' }
    digestRunning = true
    try {
      const { config } = await readConfig(dir)
      /* 没有兴趣主题也照常跑：worker 会用 Hacker News 热榜兜底（2026-12-18 起不再要求先连 Google）。
         只有没接 worker 的搜索直连路径才需要主题。 */
      if (config.digest.topics.length === 0 && !worker) return { ok: false, skipped: 'no-topics' }
      if (!worker && typeof search !== 'function') return { ok: false, skipped: 'search-unavailable' }
      const started = now()
      const date = localDate(started, config.timeZone)
      const state = await readJsonFile(digestStatePath(dir), {})
      if (!force) {
        if (!config.enabled || state.paused) return { ok: false, skipped: 'disabled' }
        const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
        const clock = localClock(started, config.timeZone)
        if (state.attemptDate === date || clock < config.digest.at
            || (clock !== config.digest.at && config.digest.missed === 'skip')
            || (config.digest.days === 'weekdays' && (weekday === 0 || weekday === 6))) {
          return { ok: false, skipped: 'not-due' }
        }
      }
      await writeJsonAtomic(digestStatePath(dir), { ...state, attemptDate: date })
      try {
        if (worker) {
          const previous = Date.parse(state.lastCompleteAt)
          const day = 86_400_000
          const since = Number.isFinite(previous) && previous <= started
            ? Math.max(previous, started - 7 * day) : started - day
          const seenNews = await readSeenNews(dir)
          const result = await worker({ started, since, timeZone: config.timeZone, config: config.digest, seenNews })
          const digestRanAt = new Date(started).toISOString()
          const rawNews = Array.isArray(result.news) ? result.news : []
          const newsCards = await filterSeenNews(dir, rawNews)
          const newsCount = await writeSection(dir, date, 'news', newsCards, digestRanAt)
          /* 7 天去重会悄悄少卡（2026-12-18：主编交 7 条、页面 6 条）：把少掉的数量写进 warnings，页面上看得见。 */
          const workerWarnings = Array.isArray(result.warnings) ? [...result.warnings] : []
          const droppedNews = rawNews.length - newsCards.length
          if (droppedNews > 0) workerWarnings.push({ source: '每日新闻', reason: droppedNews + ' 条 7 天内已推过，已跳过' })
          const learnCount = await writeSection(dir, date, 'learn', result.learn ?? [], digestRanAt)
          const diaryDate = localDate(started - 86_400_000, config.timeZone)
          if (typeof result.diary === 'string' && result.diary.trim() !== '') {
            /* 先把日记写进 daily（权威）；mempalace 只做 best-effort 镜像。 */
            try {
              const { writeDiary } = await import('./diary.js')
              await writeDiary(dir, { date: diaryDate, text: result.diary.trim(), at: digestRanAt })
            } catch (error) {
              warn('日记写 daily 失败：' + String(error?.message ?? error))
            }
            try {
              const { callComponent } = await import('../_shared/ipc.mjs')
              await callComponent({
                home: dir, name: 'mempalace', path: '/diary/write',
                body: { agent_name: 'daily', date: diaryDate, entry: result.diary.trim() },
              })
            } catch (error) {
              warn('mempalace 日记镜像失败（daily 已写）：' + String(error?.message ?? error))
            }
          }
          const brief = await updateBrief(dir, date, existing => {
            const items = new Map(result.attention.map(item => [item.key, item]))
            let retainedMail = 0
            /* 旧记录里的 Gmail 注意项只读保留，给已生成的日子继续显示；新管线不再产生这类条目。 */
            for (const item of existing.workerAttention ?? []) {
              if (item.source?.type === 'gmail' && !items.has(item.key) && retainedMail < 8) {
                items.set(item.key, item)
                retainedMail += 1
              }
            }
            return {
              workerAttention: [...items.values()], workerWarnings,
              digest: result.digest, digestRanAt, digestStats: result.stats ?? null,
            }
          })
          /* 空推荐写一条可追溯的事实，别让 lastError=null 把「0 条」伪装成成功。 */
          const emptyReason = result.digest.length === 0
            ? '空结果：搜索 ' + (result.stats?.web ?? 0) + ' 条（本次没有生成推荐）'
              + (newsCount > 0 ? '；每日新闻 ' + newsCount + ' 张已生成' : '')
            : null
          await writeJsonAtomic(digestStatePath(dir), {
            attemptDate: date, lastDigestAt: digestRanAt, lastError: emptyReason, paused: false,
            consecutiveFailures: 0, warnings: workerWarnings,
            ...(emptyReason === null ? {} : { emptyReason }),
            lastCompleteAt: result.complete ? digestRanAt : state.lastCompleteAt ?? null,
          })
          return { ok: true, brief, sections: { news: newsCount, learn: learnCount } }
        }
        const cards = new Map()
        const searchWarnings = []
        const topics = config.digest.topics.slice(0, 3)
        for (const topic of topics) {
          const query = config.digest.language === 'en' ? topic + ' recent updates' : topic + ' 最新动态'
          let result
          try {
            result = await search({ query, maxResults: config.digest.maxItems }, AbortSignal.timeout(25000))
          } catch (error) {
            searchWarnings.push(clip(String(error?.message ?? error), 300))
            continue
          }
          for (const source of result.sources) {
            if (cards.size >= config.digest.maxItems) break
            if (typeof source.url !== 'string' || source.url.length > 400) continue
            const url = URL.parse(source.url)
            if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue
            url.hash = ''
            if (cards.has(url.href)) continue
            cards.set(url.href, {
              title: clip(source.title, MAX_TITLE) || url.hostname,
              summary: clip(source.snippet, config.digest.length === 'short' ? 80 : 160),
              why: config.digest.language === 'en' ? 'Found for your topic: ' + topic : '来自你关注的主题：' + topic,
              url: url.href,
              source: { label: url.hostname },
            })
          }
        }
        if (searchWarnings.length === topics.length) throw new Error(searchWarnings[0])
        const digestRanAt = new Date(started).toISOString()
        const brief = await updateBrief(dir, date, { digest: [...cards.values()], digestRanAt })
        await writeJsonAtomic(digestStatePath(dir), {
          attemptDate: date, lastDigestAt: digestRanAt, lastError: null,
          consecutiveFailures: 0, paused: false, warnings: searchWarnings,
        })
        return { ok: true, brief }
      } catch (error) {
        const consecutiveFailures = (state.consecutiveFailures ?? 0) + 1
        const lastError = clip(String(error?.message ?? error), 300)
        await writeJsonAtomic(digestStatePath(dir), {
          ...state, attemptDate: date, lastError, consecutiveFailures,
          paused: consecutiveFailures >= config.failure.maxConsecutive,
        })
        return { ok: false, skipped: worker ? 'worker-failed' : 'search-failed', message: lastError }
      }
    } finally {
      digestRunning = false
    }
  }

  async function scan({ force = false, trigger = 'schedule' } = {}) {
    const dir = home()
    if (dir === null) throw new Error('DSH_HOME 未设置，找不到 daily 目录')
    const { config, problems } = await readConfig(dir)
    for (const problem of problems) warn(`配置有问题，已按默认值跑：${problem}`)
    if (!force && !config.enabled) return { ok: false, skipped: 'disabled' }
    if (!force) {
      const state = await readState(dir)
      if (state.paused) return { ok: false, skipped: 'paused' }
    }
    if (running) return { ok: false, skipped: 'busy' }
    running = true
    const startedAt = now()
    try {
      const state = await readState(dir)
      /* Companion mode: the work attention sources are not read at all. The
         daily briefing worker (public search) is a separate path and keeps
         running. */
      const types = SOURCE_TYPES.filter((type) => config.attention.sources[type] !== false)
      const collected = await sources.collect({
        root: dir,
        types,
        timeZone: config.timeZone,
        now: startedAt,
        origin: origin(),
      })
      const today = localDate(startedAt, config.timeZone)
      /* 第 3 步的 inbox 来源：工作域里值得副手看的四路；todo 已在工作看板，不重复灌 inbox。
         先入队再调副手/需要注意，确保副手这一轮能看到刚采集的工作项。 */
      try {
        const { enqueueInbox } = await import('./inbox.js')
        const watchSources = new Set(['tickets', 'proposals', 'schedules', 'goals'])
        await enqueueInbox(dir, {
          date: today,
          items: collected.items
            .filter(item => watchSources.has(item.source?.type))
            .map(item => ({
              source: item.source.type,
              ref: String(item.key ?? '').slice(0, 300),
              at: new Date(startedAt).toISOString(),
              title: String(item.title ?? '').slice(0, 200),
              text: String(item.why ?? '').slice(0, 600),
              meta: { kind: item.kind ?? '', severity: item.severity ?? '', evidence: item.evidence ?? '', due: item.due ?? '' },
            }))
            .filter(item => item.ref !== ''),
        })
      } catch (error) {
        warn('工作源写 inbox 失败：' + String(error?.message ?? error))
      }
      /* 2026-12-21：需要注意优先走 legacy attentionWorker（测试 mock），其次走副手 runNow，
         都没有时静默退回零模型规则扫描（collected.items）。 */
      let attention = collected.items
      let scanWarnings = [...collected.warnings]
      if (typeof attentionWorker === 'function') {
        try {
          const reviewed = await attentionWorker({
            collected, config: config.attention, timeZone: config.timeZone, now: startedAt, trigger, types,
          })
          if (reviewed !== null && reviewed !== undefined && Array.isArray(reviewed.attention)) {
            attention = reviewed.attention
            if (Array.isArray(reviewed.warnings)) scanWarnings = [...scanWarnings, ...reviewed.warnings]
          } else {
            scanWarnings.push({ source: '需要注意 agent', reason: '本轮不可用，沿用规则扫描' })
          }
        } catch (error) {
          scanWarnings.push({ source: '需要注意 agent', reason: '本轮没跑成，沿用规则扫描：' + clip(String(error?.message ?? error), 120) })
        }
      } else {
        const deputySvc = typeof deputy === 'function' ? deputy() : deputy
        if (typeof deputySvc?.runNow === 'function') {
          try {
            const res = await deputySvc.runNow({ trigger, collected, now: startedAt, timeZone: config.timeZone })
            if (res?.ok === true && Array.isArray(res.attention)) {
              attention = res.attention
              if (Array.isArray(res.warnings)) scanWarnings = [...scanWarnings, ...res.warnings]
            } else {
              attention = await fallbackAttentionItems(dir, today, collected.items, startedAt)
              if (collected.items.length > 0) {
                scanWarnings.push({ source: '副手', reason: '本轮不可用，沿用规则扫描' })
              } else if (typeof res?.attentionError === 'string' && res.attentionError !== '') {
                scanWarnings.push({ source: '副手', reason: '本轮未刷新（' + clip(res.attentionError, 80) + '），已保留已有提醒' })
              } else {
                scanWarnings.push({ source: '副手', reason: '本轮不可用，已保留已有提醒' })
              }
            }
          } catch (error) {
            attention = await fallbackAttentionItems(dir, today, collected.items, startedAt)
            scanWarnings.push({ source: '副手', reason: '本轮没跑成，沿用规则扫描：' + clip(String(error?.message ?? error), 120) })
          }
        }
      }
      const brief = await updateBrief(dir, today, {
        ranAt: new Date(startedAt).toISOString(),
        durationMs: now() - startedAt,
        trigger,
        attention: attention.slice(0, MAX_ITEMS),
        warnings: scanWarnings.slice(0, 12),
        error: null,
      })
      await cleanupBriefs(dir, config.retentionDays, today)
      const failures = 0
      await writeState(dir, {
        ...state,
        lastScanAt: startedAt,
        lastAttemptAt: startedAt,
        consecutiveFailures: failures,
        paused: false,
        lastError: null,
      })
      log(`扫描完成：${brief.attention.length} 条需要注意，${brief.warnings.length} 条告警`)
      return { ok: true, brief, path: briefPath(dir, today) }
    } catch (error) {
      const state = await readState(dir).catch(() => EMPTY_STATE)
      const failures = state.consecutiveFailures + 1
      const config = (await readConfig(dir).catch(() => ({ config: normalizeConfig(DEFAULTS).config }))).config
      const paused = failures >= config.failure.maxConsecutive
      await writeState(dir, {
        ...state,
        lastAttemptAt: now(),
        consecutiveFailures: failures,
        paused,
        lastError: clip(String(error?.message ?? error), 300),
      }).catch(() => {})
      warn(`扫描失败（第 ${failures} 次）${paused ? '，已自动暂停' : ''}：${error?.message ?? error}`)
      throw error
    } finally {
      running = false
    }
  }

  async function tick() {
    const dir = home()
    if (dir === null) return { ok: false, skipped: 'no-home' }
    let config
    let state
    try {
      config = (await readConfig(dir)).config
      state = await readState(dir)
    } catch (error) {
      warn(`读配置/状态失败：${error?.message ?? error}`)
      return { ok: false, skipped: 'unreadable' }
    }
    if (!config.enabled) return { ok: false, skipped: 'disabled' }
    if (worker || (search && config.digest.topics.length)) await digest()
    if (state.paused) return { ok: false, skipped: 'paused' }
    if (!isScanDue(config, state, now())) return { ok: false, skipped: 'not-due' }
    return scan({ trigger: 'schedule' })
  }

  async function status() {
    const dir = home()
    if (dir === null) return { ok: false, message: 'DSH_HOME 未设置' }
    const { config, problems } = await readConfig(dir)
    const state = await readState(dir)
    const due = nextScanAt(config, state)
    const digestState = await readJsonFile(digestStatePath(dir), {})
    const nextDigest = nextDigestAt(config, digestState, now())
    return {
      ok: true,
      enabled: config.enabled,
      paused: state.paused,
      everyMinutes: config.attention.everyMinutes,
      lastScanAt: state.lastScanAt === null ? null : new Date(state.lastScanAt).toISOString(),
      nextScanAt: due === null ? null : new Date(due).toISOString(),
      consecutiveFailures: state.consecutiveFailures,
      lastError: state.lastError,
      problems,
      running,
      digest: {
        ...digestState,
        running: digestRunning,
        nextAt: nextDigest === null ? null : new Date(nextDigest).toISOString(),
      },
    }
  }

  return { scan, digest, tick, status, get running() { return running } }
}

/**
 * 把作业挂到 `appReady`：启动时立刻 tick 一次，之后每分钟检查一次到点。
 * 去重键沿用 AutoDream 的做法——插件 reload 不重复起表，真重启才会重来。
 * @param {object} ctx Cordis 上下文。
 * @param {ReturnType<typeof createJob>} job 作业实例。
 * @param {{intervalMs?: number, timer?: Function, clear?: Function}} [options]
 * @returns {() => void} 停止函数（主要给测试用）。
 */
export function startDailyJob(ctx, job, { intervalMs = 60_000, timer = setInterval, clear = clearInterval } = {}) {
  const ready = typeof ctx?.get === 'function' ? ctx.get('appReady') : undefined
  if (typeof ready?.onReady !== 'function') return () => {}
  const key = Symbol.for('diva.daily.job.started')
  const started = globalThis[key] ??= new Set()
  let active = null
  const launch = () => {
    const identity = (typeof ctx.get === 'function' && ctx.get('sessionPersistence')?.identity) || 'daily'
    if (started.has(identity)) return
    started.add(identity)
    ctx.effect?.(() => {
      active = timer(() => { void job.tick().catch(() => {}) }, intervalMs)
      active?.unref?.()
      return () => {
        if (active !== null) clear(active)
        active = null
        started.delete(identity)
      }
    }, 'daily: 个人助手定时扫描')
    void job.tick().catch(() => {})
  }
  const cancel = ready.onReady(launch)
  ctx.effect?.(() => cancel, 'daily: 个人助手启动时机')
  return () => {
    if (active !== null) clear(active)
    active = null
  }
}

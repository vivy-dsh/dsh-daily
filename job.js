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

/** 配置 schema 版本；将来改形状时靠它分流。 */
export const CONFIG_VERSION = 1

/** 六路数据源的名字（与 `config.attention.sources` 的键一致）。 */
export const SOURCE_TYPES = Object.freeze(['todolist', 'tickets', 'proposals', 'schedules', 'todos', 'goals'])

/** 产品的默认值；面板读到的一半「推荐值」就是这一份。 */
export const DEFAULTS = Object.freeze({
  version: CONFIG_VERSION,
  enabled: true,
  timeZone: 'Asia/Shanghai',
  attention: {
    everyMinutes: 15,
    sources: {
      todolist: true,
      tickets: true,
      proposals: true,
      schedules: true,
      todos: true,
      goals: false,
    },
  },
  digest: {
    at: '08:30',
    days: 'daily',
    missed: 'skip',
    maxItems: 8,
    language: 'zh',
    length: 'short',
    topics: [],
  },
  failure: { maxConsecutive: 3 },
  retentionDays: 30,
  paths: { repoRoot: '' },
  userInsight: { enabled: true, allowMainSession: false, workspaceIds: [] },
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
const MAX_EVIDENCE = 200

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

  const insight = isObject(source.userInsight) ? source.userInsight : {}
  if (insight.enabled !== undefined && typeof insight.enabled !== 'boolean') problems.push('userInsight.enabled 必须是布尔值')
  if (insight.allowMainSession !== undefined && typeof insight.allowMainSession !== 'boolean') problems.push('userInsight.allowMainSession 必须是布尔值')
  const validId = id => typeof id === 'string' && id.trim() && id.length <= 160
  if (insight.workspaceIds !== undefined && (!Array.isArray(insight.workspaceIds) || insight.workspaceIds.length > 8
      || insight.workspaceIds.some(id => !validId(id)))) {
    problems.push('userInsight.workspaceIds 最多包含 8 个有效的工作区 ID')
  }
  const workspaceIds = Array.isArray(insight.workspaceIds) ? [...new Set(insight.workspaceIds.filter(validId))].slice(0, 8) : []
  const paths = isObject(source.paths) ? source.paths : {}
  const repoRoot = clip(paths.repoRoot, 400)

  return {
    config: {
      version: CONFIG_VERSION,
      enabled,
      timeZone,
      attention: { everyMinutes, sources },
      digest: { at, days, missed, maxItems, language, length, topics },
      failure: { maxConsecutive },
      retentionDays,
      paths: { repoRoot },
      userInsight: { enabled: insight.enabled !== false, allowMainSession: insight.allowMainSession === true, workspaceIds },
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

/** 某天的产物路径。 */
export function briefPath(root, date) {
  return join(dailyDir(root), `${date}.json`)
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
  const type = SOURCE_TYPES.includes(source.type) || ['gmail', 'calendar'].includes(source.type) ? source.type : 'todolist'
  const item = {
    key: clip(row.key, 160) || `${type}:${title}`,
    title,
    why: clip(row.why, MAX_WHY),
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

/**
 * 把磁盘上的产物洗成能交给右栏的形状：只认白名单键、截断、封顶。
 * 坏文件当「今天还没扫过」（null），不报错。
 * @param {string} root `$DSH_HOME`。
 * @param {string} date `YYYY-MM-DD`。
 * @returns {Promise<object|null>}
 */
export async function readBrief(root, date) {
  if (!DATE.test(date)) return null
  const raw = await readJsonFile(briefPath(root, date), undefined)
  if (raw === undefined || !isObject(raw)) return null
  const attention = [...(Array.isArray(raw.workerAttention) ? raw.workerAttention : []),
    ...(Array.isArray(raw.attention) ? raw.attention : [])]
    .map(row => normalizeItem(row, 'attention')).filter(Boolean).slice(0, MAX_ITEMS)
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
        mail: Number.isFinite(Number(raw.digestStats.mail)) ? Number(raw.digestStats.mail) : 0,
        web: Number.isFinite(Number(raw.digestStats.web)) ? Number(raw.digestStats.web) : 0,
        topics: Array.isArray(raw.digestStats.topics) ? raw.digestStats.topics.filter(topic => typeof topic === 'string').slice(0, 3).map(topic => clip(topic, 60)) : [],
      },
    } : {}),
    warnings,
    error: typeof raw.error === 'string' ? clip(raw.error, 300) : null,
  }
}

/**
 * 删掉超过保留期的产物（只碰 `daily/<日期>.json`，`today/` 不归它管）。
 * @param {string} root `$DSH_HOME`。
 * @param {number} retentionDays 保留天数。
 * @param {string} today 目标时区的今天。
 * @returns {Promise<number>} 删了几个。
 */
export async function cleanupBriefs(root, retentionDays, today) {
  const { readdir, unlink } = await import('node:fs/promises')
  let names
  try {
    names = await readdir(dailyDir(root))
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
      await unlink(join(dailyDir(root), name))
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
export function createJob({ root, sources, search, worker, hasPersonalSources = () => true, origin = () => null, now = () => Date.now(), log = () => {}, warn = () => {} }) {
  let running = false

  const home = () => {
    const value = typeof root === 'function' ? root() : root
    return typeof value === 'string' && value !== '' ? value : null
  }

  let digestRunning = false
  let writes = Promise.resolve()
  const digestStatePath = dir => join(dailyDir(dir), 'digest-state.json')

  function updateBrief(dir, date, update) {
    const path = briefPath(dir, date)
    const commit = writes.then(async () => {
      const previous = await readJsonFile(path, {})
      const changes = typeof update === 'function' ? update(previous) : update
      const brief = { version: 1, attention: [], digest: [], warnings: [], ...previous, ...changes }
      await writeJsonAtomic(path, brief)
      return brief
    })
    writes = commit.catch(() => {})
    return commit
  }

  async function digest({ force = false } = {}) {
    const dir = home()
    if (dir === null || digestRunning) return { ok: false, skipped: dir === null ? 'no-home' : 'busy' }
    digestRunning = true
    try {
      const { config } = await readConfig(dir)
      if (config.digest.topics.length === 0 && !(worker && hasPersonalSources())) return { ok: false, skipped: 'no-topics' }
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
          const result = await worker({ started, since, timeZone: config.timeZone, config: config.digest })
          const digestRanAt = new Date(started).toISOString()
          const brief = await updateBrief(dir, date, existing => {
            const items = new Map(result.attention.map(item => [item.key, item]))
            let retainedMail = 0
            for (const item of existing.workerAttention ?? []) {
              if (item.source?.type === 'gmail' && !items.has(item.key) && retainedMail < 8) {
                items.set(item.key, item)
                retainedMail += 1
              }
            }
            return {
              workerAttention: [...items.values()], workerWarnings: result.warnings,
              digest: result.digest, digestRanAt, digestStats: result.stats ?? null,
            }
          })
          /* 空推荐写一条可追溯的事实，别让 lastError=null 把「0 条」伪装成成功。 */
          const emptyReason = result.digest.length === 0
            ? '空结果：搜索 ' + (result.stats?.web ?? 0) + ' 条、邮件 ' + (result.stats?.mail ?? 0) + ' 条（本次没有生成推荐）'
            : null
          await writeJsonAtomic(digestStatePath(dir), {
            attemptDate: date, lastDigestAt: digestRanAt, lastError: emptyReason, paused: false,
            consecutiveFailures: 0, warnings: result.warnings,
            ...(emptyReason === null ? {} : { emptyReason }),
            lastCompleteAt: result.complete ? digestRanAt : state.lastCompleteAt ?? null,
          })
          return { ok: true, brief }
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
      const types = SOURCE_TYPES.filter((type) => config.attention.sources[type] !== false)
      const collected = await sources.collect({
        root: dir,
        types,
        repoRoot: config.paths.repoRoot,
        timeZone: config.timeZone,
        now: startedAt,
        origin: origin(),
      })
      const today = localDate(startedAt, config.timeZone)
      const brief = await updateBrief(dir, today, {
        ranAt: new Date(startedAt).toISOString(),
        durationMs: now() - startedAt,
        trigger,
        attention: collected.items.slice(0, MAX_ITEMS),
        warnings: collected.warnings.slice(0, 12),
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
      digest: { ...(await readJsonFile(digestStatePath(dir), {})), running: digestRunning },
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

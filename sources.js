/**
 * dsh-daily —— 个人助手的六路只读扫描。
 *
 * 一条规矩：**只读，不改任何人**。TODOLIST、工单、提案、schedule、会话投影
 * 都是别人的数据；这里只读、只截断、只给「证据指针」，写盘由 `job.js` 负责。
 *
 * 每一路都单独 try/catch：一路读不到（401、库被锁、文件还没写）只丢自己一条
 * warning，别的照常。**「读失败」和「0 条」必须分得开**——前者进 warnings，
 * 后者就是空数组，右栏文案不一样。
 *
 * 一期不调模型，所以截断只按字数：标题 120、理由 240。工单 prompt、TODOLIST
 * 的 Scope 这类可能带本机路径的长文一律不进产物。
 * @module dsh-daily/sources
 */

import { readFile, readdir, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'

/** 每路最多交出的条数，防止一次扫描把产物撑爆。 */
const MAX_PER_SOURCE = 20
/** todo 每会话最多 3 条、全部最多 12 条：会话有 114 个，全收会把右栏变成流水账。 */
const MAX_TODOS_PER_SESSION = 3
const MAX_TODOS = 12
const MAX_TITLE = 120
const MAX_WHY = 240
const MAX_EVIDENCE = 200
const MAX_TASK_BYTES = 512 * 1024

const clip = (value, max) => {
  const string = typeof value === 'string' ? value.trim() : ''
  return string.length > max ? string.slice(0, max) : string
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const SEVERITY_RANK = { high: 0, normal: 1, low: 2 }

const join = (root, ...parts) => [String(root).replace(/[\\/]+$/, ''), ...parts].join('/')

/**
 * 仓库根目录：配置里写了就用配置，否则依次试环境变量、`process.cwd()`、
 * `DSH_HOME` 的上两级。判据只有一个——那里有 `TODOLIST.md`。
 * @param {{root: string, configured?: string, cwd?: string, env?: object}} input
 * @returns {string|null}
 */
export function resolveRepoRoot({ root, configured = '', cwd = process.cwd(), env = process.env }) {
  const candidates = [configured, env.DIVA_REPO_ROOT, cwd, join(root, '..', '..')]
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate === '') continue
    try {
      if (existsSync(join(candidate, 'TODOLIST.md'))) return candidate
    } catch {
      /* 访问不了就当这个候选不存在。 */
    }
  }
  return null
}

async function readText(file, limit = MAX_TASK_BYTES) {
  const info = await stat(file)
  if (!info.isFile() || info.size > limit) throw new Error('文件过大或不是普通文件')
  return readFile(file, 'utf8')
}

/**
 * 解析 `TODOLIST.md` 的 `## NOW` 块。只认两种行：`- [ ]`（未完成）与紧随其后的
 * `状态:` / `目标:` / `开始:` 行；`- [x]` 和状态写着 done 的一律跳过。
 * 纯函数，测试直接喂字符串。
 * @param {string} markdown 文件全文。
 * @returns {Array<object>} 归一化之前的原始条目（`evidence` 带行号）。
 */
export function parseTodolist(markdown) {
  const lines = String(markdown).split(/\r?\n/)
  const start = lines.findIndex((line) => /^##\s+NOW\b/.test(line))
  if (start < 0) return []
  const items = []
  let current = null
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (/^##\s+/.test(line)) break
    const heading = /^[-*]\s+\[( |x|X)\]\s+\*\*(.+?)\*\*/.exec(line)
    if (heading !== null) {
      if (current !== null) items.push(current)
      current = heading[1] === ' '
        ? { line: index + 1, titleLine: line, title: heading[2].trim(), status: '', goal: '', since: '' }
        : null
      continue
    }
    if (current === null) continue
    if (/^[-*]\s+\[[ xX]\]/.test(line)) {
      /* 没有粗体标题的复选框：不认识就不收，免得把子项当条目。 */
      items.push(current)
      current = null
      continue
    }
    const field = /^\s+(状态|目标|开始|owner|Scope)[:：]\s*(.+)$/.exec(line)
    if (field === null) continue
    const value = field[2].trim()
    if (field[1] === '状态') current.status = value
    else if (field[1] === '目标') current.goal = value
    else if (field[1] === '开始') current.since = value
  }
  if (current !== null) items.push(current)
  return items.map(toTodolistItem).filter(Boolean)
}

function toTodolistItem(entry) {
  const id = /(DV-[A-Z]+-\d+)/.exec(entry.title)?.[1] ?? ''
  const statusToken = /^([A-Za-z\u4e00-\u9fa5-]+)/.exec(entry.status)?.[1] ?? ''
  if (/^(done|completed|完成|已完成)$/i.test(statusToken)) return null
  const severity = /sev-(P[1-3])/.exec(entry.titleLine)
  const rank = severity?.[1]
  /* 标题里去掉编号：编号进 key/source，标题只留人读的那半句，右栏不重复两遍。 */
  const displayTitle = entry.title.replace(/^DV-[A-Z]+-\d+\s*/, '').trim() || entry.title
  return {
    key: `todolist:${id || clip(entry.title, 60)}`,
    title: clip(displayTitle, MAX_TITLE),
    why: clip(entry.goal || `状态：${entry.status || '未标注'}`, MAX_WHY),
    severity: rank === 'P1' ? 'high' : rank === 'P3' ? 'low' : 'normal',
    source: { type: 'todolist', ...id === '' ? {} : { id } },
    evidence: `TODOLIST.md:${entry.line}`,
  }
}

async function todolistSource({ repoRoot }) {
  if (repoRoot === null) return { items: [], warnings: [{ source: 'todolist', reason: '根目录没定位到（找不到 TODOLIST.md）' }] }
  try {
    const markdown = await readText(join(repoRoot, 'TODOLIST.md'))
    return { items: parseTodolist(markdown).slice(0, MAX_PER_SOURCE), warnings: [] }
  } catch (error) {
    return { items: [], warnings: [{ source: 'todolist', reason: `读不到：${clip(String(error?.message ?? error), 80)}` }] }
  }
}

/**
 * 工单源：向宿主自己请求 `/orchestrator/api/tickets?state=person`。
 * 阶段判定在上游（`superagent/src/core/stage.ts:9`），这里不重算——重算就会和
 * 面板看到的不一致。头 `x-orchestrator-request: 1` 是上游的闸门（缺了 403）。
 * @param {{origin: string|null, fetchImpl?: Function}} input
 * @returns {Promise<{items: object[], warnings: object[]}>}
 */
export async function fetchTickets({ origin, fetchImpl = globalThis.fetch } = {}) {
  if (typeof origin !== 'string' || origin === '') {
    return { items: [], warnings: [{ source: 'tickets', reason: '拿不到宿主 origin' }] }
  }
  if (typeof fetchImpl !== 'function') return { items: [], warnings: [{ source: 'tickets', reason: '当前运行时没有 fetch' }] }
  const url = `${origin.replace(/\/$/, '')}/orchestrator/api/tickets?state=person&limit=100`
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/json', 'x-orchestrator-request': '1' } })
    if (!response.ok) return { items: [], warnings: [{ source: 'tickets', reason: `宿主回了 HTTP ${response.status}` }] }
    const body = await response.json()
    const rows = Array.isArray(body?.items) ? body.items : []
    const items = rows
      .filter((row) => isObject(row) && typeof row.id === 'string')
      .slice(0, MAX_PER_SOURCE)
      .map((row) => ({
        key: `ticket:${row.id}`,
        title: clip(row.title, MAX_TITLE) || `工单 ${row.id.slice(0, 8)}`,
        why: clip(row.summary, MAX_WHY) || '等你处理（上游判为 person 阶段）',
        severity: 'high',
        source: { type: 'tickets', id: row.id },
        evidence: `ticket:${row.id}`,
        ...(typeof row.updatedAt === 'string' ? { since: clip(row.updatedAt, 40) } : {}),
      }))
    return { items, warnings: [] }
  } catch (error) {
    return { items: [], warnings: [{ source: 'tickets', reason: `请求失败：${clip(String(error?.message ?? error), 80)}` }] }
  }
}

/**
 * 提案源：只读打开 `evolution.db`，取每个提案的最新版本，只看 `proposed` / `validated`。
 * 最新版本的取法与 `records.mjs:1719` 一致（`version = (SELECT max(q.version) …)`）。
 * @param {{dbPath: string}} input
 */
export async function readProposals({ dbPath }) {
  try {
    await stat(dbPath)
  } catch {
    return { items: [], warnings: [{ source: 'proposal', reason: '提案库还没建（没跑过 Dream）' }] }
  }
  let DatabaseSync
  try {
    ;({ DatabaseSync } = await import('node:sqlite'))
  } catch {
    return { items: [], warnings: [{ source: 'proposal', reason: '当前 Node 没有 node:sqlite' }] }
  }
  let db = null
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const rows = db.prepare(`
      SELECT p.id, p.version, p.state, p.summary, p.candidate_kind, p.owner_kind, p.created_at
      FROM proposal p
      WHERE p.version = (SELECT max(q.version) FROM proposal q WHERE q.id = p.id)
        AND p.state IN ('proposed', 'validated')
      ORDER BY p.created_at DESC
      LIMIT ?
    `).all(MAX_PER_SOURCE)
    const items = rows.map((row) => ({
      key: `proposal:${row.id}@${row.version}`,
      title: clip(row.summary, MAX_TITLE) || `提案 ${row.candidate_kind}`,
      why: `${row.candidate_kind} / ${row.owner_kind}：${row.state === 'validated' ? '已验证，等你发布' : '待验证'}`,
      severity: row.state === 'validated' ? 'high' : 'normal',
      source: { type: 'proposals', id: `${row.id}@${row.version}` },
      evidence: `proposal:${row.id}@v${row.version}`,
      since: clip(row.created_at, 40),
    }))
    return { items, warnings: [] }
  } catch (error) {
    const message = String(error?.message ?? error)
    const reason = /no such table/i.test(message) ? '提案表还没建（没跑过 Dream）' : `读不到：${clip(message, 80)}`
    return { items: [], warnings: [{ source: 'proposal', reason }] }
  } finally {
    try {
      db?.close()
    } catch {
      /* 关不掉也不影响结论。 */
    }
  }
}

/**
 * schedule 源：只认 `status === 'active'` 且 48 小时内到期（含已逾期）的定时任务。
 * @param {object} raw `storages/schedule.json` 的原样内容。
 * @param {{now: number}} options
 */
export function parseSchedule(raw, { now }) {
  const tasks = isObject(raw?.tables?.tasks) ? raw.tables.tasks : {}
  const items = []
  for (const [taskId, task] of Object.entries(tasks)) {
    if (!isObject(task) || task.status !== 'active') continue
    const record = isObject(task.record) ? task.record : {}
    const scheduledAt = typeof record.scheduledAt === 'string' ? record.scheduledAt : ''
    const due = Date.parse(scheduledAt)
    if (!Number.isFinite(due)) continue
    if (due > now + 48 * 60 * 60 * 1000) continue
    const overdue = due <= now
    items.push({
      key: `schedule:${record.id ?? taskId}`,
      title: clip(record.title, MAX_TITLE) || clip(record.prompt, MAX_TITLE) || '一个定时任务',
      why: overdue ? '已到期，还没送达' : '48 小时内到期',
      severity: overdue ? 'high' : 'normal',
      source: { type: 'schedules', id: record.id ?? taskId, ...(typeof task.sessionId === 'string' ? { sessionId: task.sessionId } : {}) },
      evidence: `schedule.json:${record.id ?? taskId}`,
      due: clip(scheduledAt, 40),
    })
    if (items.length >= MAX_PER_SOURCE) break
  }
  return items
}

async function scheduleSource({ root, now }) {
  try {
    const body = await readText(join(root, 'storages', 'schedule.json'))
    return { items: parseSchedule(JSON.parse(body), { now }), warnings: [] }
  } catch (error) {
    return { items: [], warnings: [{ source: 'schedule', reason: `读不到：${clip(String(error?.message ?? error), 80)}` }] }
  }
}

/**
 * 会话投影里的 todo 与 goal。投影是**写后缓存**（可能比会话晚一轮），所以
 * 结论里带一句「基于最近一次保存」，不承诺实时。
 * @param {{dir: string, wantTodos: boolean, wantGoals: boolean}} input
 */
export async function readProjections({ dir, wantTodos = true, wantGoals = false }) {
  const warnings = []
  const todos = []
  const goals = []
  let names
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith('.json'))
  } catch {
    return { todos, goals, warnings: [{ source: 'projection', reason: '投影缓存还没生成' }] }
  }
  let unreadable = 0
  for (const name of names) {
    if (todos.length >= MAX_TODOS && (!wantGoals || goals.length >= MAX_PER_SOURCE)) break
    const sessionId = name.replace(/\.json$/, '')
    let record
    try {
      record = JSON.parse(await readFile(join(dir, name), 'utf8'))
    } catch {
      unreadable += 1
      continue
    }
    const rows = record?.record?.rows
    if (!isObject(rows)) continue
    if (wantTodos) {
      const list = Array.isArray(rows.todos?.val) ? rows.todos.val : []
      let taken = 0
      for (const todo of list) {
        if (taken >= MAX_TODOS_PER_SESSION || todos.length >= MAX_TODOS) break
        if (!isObject(todo) || todo.status !== 'in_progress') continue
        const content = clip(todo.content, MAX_TITLE)
        if (content === '') continue
        taken += 1
        todos.push({
          key: `todo:${sessionId}:${todos.length}`,
          title: content,
          why: '会话里正在做的这一项还没收尾',
          severity: 'normal',
          source: { type: 'todos', id: `${sessionId}#${todos.length}`, sessionId },
          evidence: `session:${sessionId}`,
        })
      }
    }
    if (wantGoals) {
      const goal = rows.goal?.val?.current?.goal
      if (!isObject(goal)) continue
      const phase = typeof goal.phase === 'string' ? goal.phase : ''
      if (!['active', 'paused', 'blocked'].includes(phase)) continue
      const objective = clip(goal.objective, MAX_TITLE)
      if (objective === '') continue
      goals.push({
        key: `goal:${sessionId}`,
        title: objective,
        why: phase === 'blocked' ? '被卡住了' : phase === 'paused' ? '已暂停' : '进行中的目标',
        severity: phase === 'blocked' ? 'high' : 'normal',
        source: { type: 'goals', id: String(goal.id ?? sessionId), sessionId },
        evidence: `session:${sessionId}`,
      })
    }
  }
  if (unreadable > 0) warnings.push({ source: 'projection', reason: `${unreadable} 个会话投影读不了，已跳过` })
  return { todos, goals, warnings }
}

/**
 * 六源汇总：每路独立 try/catch，按 `key` 去重，按严重度与时间排序，封顶 40 条。
 * @param {object} input
 * @param {string} input.root `$DSH_HOME`。
 * @param {string[]} input.types 要跑哪几路（`config.attention.sources` 里为真的）。
 * @param {string} input.repoRoot 配置里的仓库根（可为空）。
 * @param {number} input.now 毫秒。
 * @param {string|null} input.origin 宿主 origin。
 * @param {Function} [input.fetchImpl] 注入用（测试）。
 * @returns {Promise<{items: object[], warnings: object[], counts: object}>}
 */
export async function collect({ root, types, repoRoot: configuredRoot = '', now, origin = null, fetchImpl = globalThis.fetch }) {
  const wanted = new Set(types)
  const items = []
  const warnings = []
  const counts = {}
  const repoRoot = wanted.has('todolist') ? resolveRepoRoot({ root, configured: configuredRoot }) : null

  const run = async (name, task) => {
    try {
      const result = await task()
      items.push(...(result.items ?? []))
      warnings.push(...(result.warnings ?? []))
      counts[name] = (result.items ?? []).length
    } catch (error) {
      warnings.push({ source: name, reason: `扫描出错：${clip(String(error?.message ?? error), 80)}` })
      counts[name] = 0
    }
  }

  if (wanted.has('todolist')) await run('todolist', () => todolistSource({ repoRoot }))
  if (wanted.has('tickets')) await run('tickets', () => fetchTickets({ origin, fetchImpl }))
  if (wanted.has('proposals')) {
    await run('proposal', () => readProposals({ dbPath: join(root, 'evolution', 'evolution.db') }))
  }
  if (wanted.has('schedules')) await run('schedules', () => scheduleSource({ root, now }))
  if (wanted.has('todos') || wanted.has('goals')) {
    await run('projection', () => readProjections({
      dir: join(root, 'storages', 'session_projcache', 'sessions'),
      wantTodos: wanted.has('todos'),
      wantGoals: wanted.has('goals'),
    }))
  }

  const seen = new Set()
  const unique = []
  for (const item of items) {
    if (seen.has(item.key)) continue
    seen.add(item.key)
    unique.push(item)
  }
  /* 严重度优先，同级保持各源自己的顺序（Array#sort 在 Node 上是稳定的）。 */
  unique.sort((left, right) => (SEVERITY_RANK[left.severity] ?? 1) - (SEVERITY_RANK[right.severity] ?? 1))
  return { items: unique.slice(0, 40), warnings: warnings.slice(0, 12), counts }
}

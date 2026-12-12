/**
 * dsh-daily —— 工作看板存储：一个目标一块看板。
 *
 * 为什么不在 `GoalRecord` 里加字段：`GET /dsh-assistant/api/state` 是全量投影，
 * `assistant_goal` 的 list 也返回全部目标；把最多 200 张卡片塞进去，会让任务页与
 * 模型上下文一起膨胀。看板是「工作」页自己的规划层，落在自己的目录里：
 *
 *   $DSH_HOME/daily/boards/<goalId>.json
 *
 * 一块看板 = 四列默认（待办 / 进行中 / 持久化 / 已完成）+ 可选自定义分区。
 * **2026-12-11 起这里只存布局**（列与顺序，schema 2）：卡片搬进个人助手的
 * `todos.json` / `persists.json`，落盘前 `layoutOnly()` 把每列的 `cards` 清空；
 * 读旧 schema 1 文件仍按原样读出（里面的卡片页面不再使用），下次保存即清空。
 * 保存是整板一次 CAS：`expectedVersion` 不等于当前版本就回 `version_conflict`，
 * 绝不静默覆盖。同一文件的读-改-写走串行队列，两个请求同时保存也只会有一个成功。
 *
 * 读失败（坏 JSON / 缺字段 / 超过 1 MB）一律回 `dependency_missing`，**不**回空看板：
 * 空看板会让用户的下一次编辑把原文件覆盖掉。文件不存在才是「种子看板」。
 * @module dsh-daily/board
 */

import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { writeJsonAtomic } from './job.js'

/** 目标业务 ID（与 dsh-assistant 的 `goal_…` 同一形状）；拼路径前必须先过它。 */
export const BOARD_ID = /^goal_[A-Za-z0-9-]+$/

/** 列 / 卡的业务 ID。 */
export const COLUMN_ID = /^col_[A-Za-z0-9-]{1,48}$/
export const CARD_ID = /^card_[A-Za-z0-9-]{1,64}$/

/** 一块看板的列数、卡片总数与字段长度上限。 */
export const MAX_COLUMNS = 12
export const MAX_CARDS = 200
export const MAX_COLUMN_TITLE = 40
export const MAX_CARD_TITLE = 200
export const MAX_CARD_NOTE = 1000

/** POST 体上限与单文件读取上限。卡片全写满也就两百多 KB。 */
export const MAX_BODY_BYTES = 512 * 1024
export const MAX_FILE_BYTES = 1024 * 1024

/** 列的语义类型：前四个是默认四列，自定义分区用 `custom`。 */
export const COLUMN_KINDS = Object.freeze(['todo', 'doing', 'persistent', 'done', 'custom'])

/** 默认四列。`seedColumns()` 每次给一份可改的深拷贝，别直接改这个常量。 */
export const DEFAULT_COLUMNS = Object.freeze([
  Object.freeze({ id: 'col_todo', title: '待办', kind: 'todo' }),
  Object.freeze({ id: 'col_doing', title: '进行中', kind: 'doing' }),
  Object.freeze({ id: 'col_persistent', title: '持久化', kind: 'persistent' }),
  Object.freeze({ id: 'col_done', title: '已完成', kind: 'done' }),
])

/** 存储 schema。
 *  1 = 卡片住在看板文件里（2026-12-09 起）；2 = 2026-12-11 起看板只存布局（列与顺序），
 *  卡片搬进个人助手的待办 / 持久化库。读的时候两个版本都认，写的永远是 2。 */
const SCHEMA = 2

/** 结构化失败。调用方（路由/页面）按 `code` 决定状态码与文案。 */
function failure(code, message) {
  return { ok: false, code, message }
}

function success(value) {
  return { ok: true, ...value }
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 校验失败的内部异常：`normalizeColumns` 捕获后转成 `invalid_input`。 */
class BoardInputError extends Error {}

function invalid(message) {
  throw new BoardInputError(message)
}

/** 非空、已 trim、长度受限的字符串；不合格直接抛，由调用方给字段名。 */
function requiredText(value, label, maximum) {
  if (typeof value !== 'string') invalid(`${label}必须是字符串`)
  const text = value.trim()
  if (text === '') invalid(`${label}不能为空`)
  if (text.length > maximum) invalid(`${label}最多 ${maximum} 字`)
  return text
}

/**
 * 默认四列的深拷贝（卡片为空）。
 * @returns {Array<{id: string, title: string, kind: string, cards: object[]}>}
 */
export function seedColumns() {
  return DEFAULT_COLUMNS.map((column) => ({ id: column.id, title: column.title, kind: column.kind, cards: [] }))
}

/**
 * 校验并规范化整块看板的列。
 *
 * 白名单取 `id/title/kind/cards`；卡片取 `id/title/note`。未知字段剥掉，输入不被就地修改。
 * 第一个不合格的字段就拒（带第几列/哪张卡），不做部分接受。
 * @param {unknown} value 候选列数组。
 * @returns {{ok: true, columns: object[]}|{ok: false, code: string, message: string}}
 */
export function normalizeColumns(value) {
  try {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_COLUMNS) {
      invalid(`columns 必须是 1–${MAX_COLUMNS} 列的数组`)
    }
    const columns = []
    const columnIds = new Set()
    const cardIds = new Set()
    let totalCards = 0
    for (const [index, rawColumn] of value.entries()) {
      const label = `第 ${index + 1} 列`
      if (!isPlainObject(rawColumn)) invalid(`${label}必须是对象`)
      const id = requiredText(rawColumn.id, `${label}的 id `, 64)
      if (!COLUMN_ID.test(id)) invalid(`${label}的 id 要写成 col_…`)
      if (columnIds.has(id)) invalid(`列 id 重复：${id}`)
      columnIds.add(id)
      const title = requiredText(rawColumn.title, `${label}的标题`, MAX_COLUMN_TITLE)
      const kind = typeof rawColumn.kind === 'string' ? rawColumn.kind : 'custom'
      if (!COLUMN_KINDS.includes(kind)) invalid(`${label}的 kind 必须是 ${COLUMN_KINDS.join(' / ')}`)
      if (!Array.isArray(rawColumn.cards)) invalid(`${label}的 cards 必须是数组`)

      const cards = []
      for (const [at, rawCard] of rawColumn.cards.entries()) {
        const cardLabel = `${label}的第 ${at + 1} 张卡`
        if (!isPlainObject(rawCard)) invalid(`${cardLabel}必须是对象`)
        const cardId = requiredText(rawCard.id, `${cardLabel}的 id `, 64)
        if (!CARD_ID.test(cardId)) invalid(`${cardLabel}的 id 要写成 card_…`)
        if (cardIds.has(cardId)) invalid(`卡片 id 重复：${cardId}`)
        cardIds.add(cardId)
        const cardTitle = requiredText(rawCard.title, `${cardLabel}的标题`, MAX_CARD_TITLE)
        const rawNote = rawCard.note === undefined || rawCard.note === null ? '' : rawCard.note
        if (typeof rawNote !== 'string') invalid(`${cardLabel}的备注必须是字符串`)
        const note = rawNote.trim()
        if (note.length > MAX_CARD_NOTE) invalid(`${cardLabel}的备注最多 ${MAX_CARD_NOTE} 字`)
        cards.push({ id: cardId, title: cardTitle, note })
      }
      totalCards += cards.length
      if (totalCards > MAX_CARDS) invalid(`一块看板最多 ${MAX_CARDS} 张卡片`)
      columns.push({ id, title, kind, cards })
    }
    return success({ columns })
  } catch (error) {
    if (error instanceof BoardInputError) return failure('invalid_input', error.message)
    throw error
  }
}

/** 落盘前的布局投影：schema 2 只存列的身份，卡片一律清空（卡片住在助手待办库）。 */
function layoutOnly(columns) {
  return columns.map((column) => ({ id: column.id, title: column.title, kind: column.kind, cards: [] }))
}

/** 看板文件路径。`goalId` 调用方必须先过 `BOARD_ID`，这里只负责拼。 */
function boardPath(root, goalId) {
  return join(root, 'daily', 'boards', goalId + '.json')
}

/** 把磁盘上的一份文件读成投影；不存在回 `{ok:true, board:null}`。 */
async function readBoardFile(file, goalId) {
  let info
  try {
    info = await stat(file)
  } catch (error) {
    if (error?.code === 'ENOENT') return success({ board: null })
    return failure('dependency_missing', `读不到看板文件：${error?.message ?? String(error)}`)
  }
  if (!info.isFile()) return failure('dependency_missing', `看板路径不是文件：${file}`)
  if (info.size > MAX_FILE_BYTES) return failure('dependency_missing', `看板文件超过 1 MB：${file}`)
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    return failure('dependency_missing', `读不到看板文件：${error?.message ?? String(error)}`)
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return failure('dependency_missing', `看板文件不是合法 JSON：${file}`)
  }
  if (!isPlainObject(parsed) || (parsed.schema !== SCHEMA && parsed.schema !== 1) || parsed.goalId !== goalId
    || !Number.isInteger(parsed.version) || parsed.version < 1) {
    return failure('dependency_missing', `看板文件形状不对：${file}`)
  }
  const checked = normalizeColumns(parsed.columns)
  if (checked.ok !== true) return failure('dependency_missing', `看板文件里的 columns 不合法（${checked.message}）：${file}`)
  return success({
    board: {
      goalId,
      version: parsed.version,
      columns: checked.columns,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    },
  })
}

/**
 * 读一块看板；文件不存在时给种子（`version: 0`, `persisted: false`），不写盘。
 * @param {string} root `$DSH_HOME`。
 * @param {string} goalId `goal_…`。
 * @returns {Promise<{ok: true, board: object, persisted: boolean}|{ok: false, code: string, message: string}>}
 */
export async function readBoard(root, goalId) {
  if (typeof goalId !== 'string' || !BOARD_ID.test(goalId)) return failure('invalid_input', 'goalId 必须写成 goal_…')
  if (typeof root !== 'string' || root === '') return failure('dependency_missing', 'DSH_HOME 未设置，看板没有落点')
  const file = boardPath(root, goalId)
  const read = await readBoardFile(file, goalId)
  if (read.ok !== true) return read
  if (read.board !== null) return success({ board: read.board, persisted: true })
  return success({
    board: { goalId, version: 0, columns: seedColumns(), updatedAt: '' },
    persisted: false,
  })
}

/* ── 同一文件的读-改-写串行：两个 POST 同时到，也只有一个版本能成 ─────────── */

const queues = new Map()

function withFileLock(file, run) {
  const previous = queues.get(file) ?? Promise.resolve()
  const next = previous.then(run, run)
  queues.set(file, next.then(() => undefined, () => undefined))
  return next
}

async function writeBoardFile(file, board) {
  try {
    await writeJsonAtomic(file, {
      schema: SCHEMA,
      goalId: board.goalId,
      version: board.version,
      columns: board.columns,
      updatedAt: board.updatedAt,
    })
    return undefined
  } catch (error) {
    return failure('dependency_missing', `写不进看板文件：${error?.message ?? String(error)}`)
  }
}

/**
 * 保存整块看板（CAS）。
 *
 * 新建：`expectedVersion` 只接受缺省或 `0`，写 `version: 1`。
 * 更新：必须给 `expectedVersion` 且等于当前版本，写 `version + 1`；否则不写盘。
 * @param {string} root `$DSH_HOME`。
 * @param {{goalId: string, expectedVersion?: number, columns: unknown}} body 请求体。
 * @returns {Promise<{ok: true, board: object, created: boolean}|{ok: false, code: string, message: string}>}
 */
export async function saveBoard(root, body) {
  if (!isPlainObject(body)) return failure('invalid_input', '保存看板需要对象')
  const goalId = typeof body.goalId === 'string' ? body.goalId : ''
  if (!BOARD_ID.test(goalId)) return failure('invalid_input', 'goalId 必须写成 goal_…')
  const checked = normalizeColumns(body.columns)
  if (checked.ok !== true) return checked
  const expected = body.expectedVersion
  if (expected !== undefined && (!Number.isInteger(expected) || expected < 0)) {
    return failure('invalid_input', 'expectedVersion 必须是 ≥0 的整数')
  }
  if (typeof root !== 'string' || root === '') return failure('dependency_missing', 'DSH_HOME 未设置，看板没有落点')
  const file = boardPath(root, goalId)

  return withFileLock(file, async () => {
    const current = await readBoardFile(file, goalId)
    if (current.ok !== true) return current
    const now = new Date().toISOString()
    if (current.board === null) {
      if (expected !== undefined && expected !== 0) {
        return failure('version_conflict', `看板还不存在，期望版本只能是 0，收到 ${expected}`)
      }
      const board = { goalId, version: 1, columns: layoutOnly(checked.columns), updatedAt: now }
      const written = await writeBoardFile(file, board)
      return written ?? success({ board, created: true })
    }
    if (expected === undefined) return failure('invalid_input', '更新看板必须给 expectedVersion')
    if (expected !== current.board.version) {
      return failure('version_conflict', `看板版本是 ${current.board.version}，命令期望 ${expected}`)
    }
    const board = { goalId, version: current.board.version + 1, columns: layoutOnly(checked.columns), updatedAt: now }
    const written = await writeBoardFile(file, board)
    return written ?? success({ board, created: false })
  })
}

/**
 * 读-改-写一块看板：整段在同一个文件队列里完成。
 *
 * 给「按动作改一格」的调用方（`daily_board` 工具）用：调用方只描述改什么，
 * 不用先 GET 再 POST，也就不会把网页上刚保存的那一版覆盖掉。同一把锁与
 * {@link saveBoard} 共用，所以网页保存与工具改动同时到，只会一个接一个地落盘。
 *
 * `mutate` 收到一份列数组的深拷贝（可以就地改），返回：
 * - `{ok: true, columns}`：写盘，`version + 1`；
 * - `{ok: true, unchanged: true, focus?}`：不改不写，原样回当前看板（只读动作）；
 * - `{ok: false, code, message}`：按结构化失败回给调用方，一个字节都不写。
 *
 * 文件不存在时以种子四列起步，第一次改动写 `version: 1`（与 `saveBoard` 一致）。
 * @param {string} root `$DSH_HOME`。
 * @param {string} goalId `goal_…`。
 * @param {(columns: object[]) => object|Promise<object>} mutate 改动函数。
 * @returns {Promise<{ok: true, board: object, created: boolean, focus?: object}|{ok: false, code: string, message: string}>}
 */
export async function mutateBoard(root, goalId, mutate) {
  if (typeof goalId !== 'string' || !BOARD_ID.test(goalId)) return failure('invalid_input', 'goalId 必须写成 goal_…')
  if (typeof root !== 'string' || root === '') return failure('dependency_missing', 'DSH_HOME 未设置，看板没有落点')
  if (typeof mutate !== 'function') return failure('invalid_input', 'mutate 必须是函数')
  const file = boardPath(root, goalId)

  return withFileLock(file, async () => {
    const current = await readBoardFile(file, goalId)
    if (current.ok !== true) return current
    const before = current.board ?? { goalId, version: 0, columns: seedColumns(), updatedAt: '' }
    let result
    try {
      result = await mutate(structuredClone(before.columns))
    } catch (error) {
      if (error instanceof BoardInputError) return failure('invalid_input', error.message)
      throw error
    }
    if (result?.ok !== true) return result ?? failure('invalid_input', '改动没有给出结果')
    if (result.unchanged === true) {
      return success({ board: before, created: false, unchanged: true, ...(result.focus === undefined ? {} : { focus: result.focus }) })
    }
    const checked = normalizeColumns(result.columns ?? before.columns)
    if (checked.ok !== true) return checked
    const board = { goalId, version: before.version + 1, columns: layoutOnly(checked.columns), updatedAt: new Date().toISOString() }
    const written = await writeBoardFile(file, board)
    return written ?? success({ board, created: before.version === 0, ...(result.focus === undefined ? {} : { focus: result.focus }) })
  })
}

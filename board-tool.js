/**
 * dsh-daily —— `daily_board`：「日常 → 工作」看板的工具面。
 *
 * 看板的写入口原本只有网页（`POST /dsh-daily/api/boards`）。主人在聊天里说
 * 「把这条加到进行中」时，模型没有手可用；这个模块补的就是那一双手。
 *
 * 四条边界：
 * 1. **布局只走 `board.js` 的服务函数**，不自己拼路径、不自己写 JSON：看板规则（白名单、
 *    上限、原子写）只有一份，网页与工具不可能写出两种形状。
 * 2. **卡片不写看板文件**（2026-12-11 起）：`card_*` 转发给 `assistantTodo`，看板文件只存列；
 *    `applyBoardCommand` 只认 `column_*`，遇到 `card_*` 明确拒绝，不留「看着像写进去了」的分支。
 * 3. **一次调用只改一格**：分区命令在同一把文件锁里读-改-写（`mutateBoard`），不必先 GET
 *    再 POST，也不会覆盖网页刚保存的版本；卡片命令走待办服务自己的写队列与 CAS。
 * 4. **只挂用户可见的顶层会话**：子代理 / 委派会话拿不到这个工具。看板是用户自己的
 *    规划层，不该被工人会话顺手改掉。
 *
 * 页面不会自己刷新：工具改完后要让用户刷新工作页（或切换目标）才看得到。
 * @module dsh-daily/board-tool
 */

import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  BOARD_ID, MAX_CARD_NOTE, MAX_CARD_TITLE, MAX_COLUMNS, MAX_COLUMN_TITLE,
  mutateBoard, readBoard,
} from './board.js'

/** 工具动作（冻结；新增动作要先改 `docs/daily-work-board.md`）。 */
export const BOARD_ACTIONS = [
  'list', 'read', 'focus', 'goal_create',
  'card_add', 'card_update', 'card_move', 'card_remove',
  'column_add', 'column_rename', 'column_remove',
]

/** 待办字段的取值（与 `dsh-assistant/todo/domain.js` 的冻结词表一致；看板不另造一套）。 */
const LANES = ['attention', 'approval', 'agent']
const PRIORITIES = ['high', 'normal', 'low']
const TODO_STATUSES = ['open', 'doing', 'done']

/** 一次 `focus` 里每组最多几条：给模型的是「先看这些」，不是第二个看板。 */
const FOCUS_LIMIT = 8
const STALE_DAYS = 14

/** `goal_create` 的上限：与目标引擎（契约 §5）同一套，早拒比服务端拒更好读。 */
const MAX_GOAL_STATEMENT = 2000
const MAX_CRITERIA = 20
const MAX_CRITERION = 500

function failure(code, message) {
  return { ok: false, code, message }
}

function success(value) {
  return { ok: true, ...value }
}

/** 校验失败的内部异常：`applyBoardCommand` 捕获后转成 `invalid_input`。 */
class BoardCommandError extends Error {}

/** 非空（或可选）、已 trim、长度受限的字符串。 */
function text(value, label, maximum, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new BoardCommandError(`${label}不能为空`)
    return undefined
  }
  if (typeof value !== 'string') throw new BoardCommandError(`${label}必须是字符串`)
  const trimmed = value.trim()
  if (required && trimmed === '') throw new BoardCommandError(`${label}不能为空`)
  if (trimmed.length > maximum) throw new BoardCommandError(`${label}最多 ${maximum} 字`)
  return trimmed
}

/** 列选择器：分区 id（`col_…`）或分区标题（「进行中」）都认。 */
export function findColumn(columns, selector) {
  if (typeof selector !== 'string' || selector.trim() === '') return undefined
  const key = selector.trim()
  return columns.find((column) => column.id === key) ?? columns.find((column) => column.title === key)
}

/** 读个人助手的待办 / 持久化服务；没装就是没就绪，不炸工具。 */
function resolveTodo(ctx) {
  try {
    return typeof ctx?.get === 'function' ? ctx.get('assistantTodo') : undefined
  } catch {
    return undefined
  }
}

function resolvePersist(ctx) {
  try {
    return typeof ctx?.get === 'function' ? ctx.get('assistantPersist') : undefined
  } catch {
    return undefined
  }
}

/**
 * 条目归到哪一列：与页面 `client.js` 的 `columnOfCard` 是同一套规则（两边各一份，
 * 改一处要同时改另一处）：给了 `column` 且这列还在就认它；没给按状态落默认列
 * （done→已完成、doing→进行中、其余→待办）；持久化一律进 `persistent` 列。
 * @returns {string|undefined} 列 id；没处落回 undefined。
 */
function columnIdOfItem(item, columns) {
  if (item.column !== undefined) {
    const named = columns.find((column) => column.id === item.column)
    if (named !== undefined && named.kind !== 'persistent') return named.id
  }
  if (item.kind === 'persist') return columns.find((column) => column.kind === 'persistent')?.id
  const kind = item.status === 'done' ? 'done' : item.status === 'doing' ? 'doing' : 'todo'
  return columns.find((column) => column.kind === kind)?.id
}

/**
 * 一块看板的条目：`persistent` 列读持久化，其余列读待办（按 `column` 归位）。
 *
 * 统一投影成 `{id, title, note, kind, status, column?, lane?, priority?, dueAt?, updatedAt?, version?}`——
 * 页面与工具只认这一种形状，不必知道背后是两份库。`column` 为空表示还没归位（按 kind 落到默认列）。
 * 待办额外带 `lane / priority / dueAt / updatedAt / version`：没有这些，「读一块看板」就只剩标题，
 * agent 无法判断轻重缓急，也没法带着版本去改。
 * @param {object|undefined} todo `assistantTodo`。
 * @param {object|undefined} persist `assistantPersist`。
 * @param {string} goalId `goal_…`。
 * @returns {Promise<{ok:true, items:object[]}|{ok:false, code:string, message:string}>}
 */
export async function readBoardItems(todo, persist, goalId) {
  const items = []
  if (todo !== undefined && todo !== null && typeof todo.list === 'function') {
    const listed = await todo.list({ domain: 'work', goalId })
    if (listed?.ok !== true) return listed ?? failure('dependency_missing', '待办服务没有给结果')
    for (const record of listed.items) {
      items.push({
        id: record.id,
        title: record.title,
        note: typeof record.note === 'string' ? record.note : '',
        kind: 'todo',
        status: record.status,
        lane: typeof record.lane === 'string' ? record.lane : 'agent',
        priority: typeof record.priority === 'string' ? record.priority : 'normal',
        ...(record.column === undefined ? {} : { column: record.column }),
        ...(record.dueAt === undefined ? {} : { dueAt: record.dueAt }),
        ...(record.updatedAt === undefined ? {} : { updatedAt: record.updatedAt }),
        ...(Number.isInteger(record.version) ? { version: record.version } : {}),
        ...(Array.isArray(record.subtasks) && record.subtasks.length > 0
          ? {
            subtasks: record.subtasks,
            subtaskProgress: {
              done: record.subtasks.filter(item => item.done === true).length,
              total: record.subtasks.length,
            },
          }
          : {}),
      })
    }
  }
  if (persist !== undefined && persist !== null && typeof persist.list === 'function') {
    const listed = await persist.list({ domain: 'work', goalId })
    if (listed?.ok !== true) return listed ?? failure('dependency_missing', '持久化服务没有给结果')
    for (const record of listed.items) {
      items.push({
        id: record.id,
        title: record.title,
        note: '',
        kind: 'persist',
        status: record.status,
        ...(record.updatedAt === undefined ? {} : { updatedAt: record.updatedAt }),
        ...(Number.isInteger(record.version) ? { version: record.version } : {}),
      })
    }
  }
  return success({ items })
}

/** 词表内取值；undefined 走 `fallback`，其他值明确拒绝，不静默改写成默认。 */
function choice(value, label, allowed, fallback) {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new BoardCommandError(`${label}必须是 ${allowed.join(' / ')}`)
  }
  return value
}

/** 到期时刻：`null` 是清空，其他交给待办服务校验（必须带偏移）。 */
function dueOf(value) {
  if (value === undefined || value === null) return value
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BoardCommandError('dueAt 要写成带显式偏移的 ISO 时刻，或传 null 清空')
  }
  return value.trim()
}

/** 优先级排序权重：high 在前。 */
function priorityWeight(priority) {
  return priority === 'high' ? 0 : priority === 'low' ? 2 : 1
}

/** 到期时刻：没有排期的排在有排期之后；坏值也当没有。 */
function dueWeight(dueAt) {
  const ms = typeof dueAt === 'string' ? Date.parse(dueAt) : Number.NaN
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY
}

/** 最近更新时刻：坏值当「很久以前」，让它更早被看见而不是消失。 */
function updatedWeight(updatedAt) {
  const ms = typeof updatedAt === 'string' ? Date.parse(updatedAt) : Number.NaN
  return Number.isFinite(ms) ? ms : 0
}

/** 给模型的卡片摘要：标题、状态、档位、优先级、到期与备注节选，不带内部字段。 */
function focusCard(item) {
  const note = typeof item.note === 'string' ? item.note.trim().replace(/\s+/g, ' ') : ''
  return {
    id: item.id,
    title: item.title,
    kind: item.kind,
    status: item.status,
    ...(item.column === undefined ? {} : { column: item.column }),
    ...(item.lane === undefined ? {} : { lane: item.lane }),
    ...(item.priority === undefined ? {} : { priority: item.priority }),
    ...(item.dueAt === undefined ? {} : { dueAt: item.dueAt }),
    ...(item.updatedAt === undefined ? {} : { updatedAt: item.updatedAt }),
    ...(note === '' ? {} : { note: note.slice(0, 240) }),
  }
}

/**
 * 项目经理视图（纯函数）：把一块看板的条目分成「需要你」「agent 可推进」「放久了」三组。
 *
 * 这是给主会话的表情：一次 `read` 可能回一百多条，模型没有余量逐条判断轻重缓急；
 * 先看这几条，再决定把哪几条的 `lane` 调成 attention / approval。分组只读，不写盘。
 * @param {object[]} items `readBoardItems` 的条目。
 * @param {{now?: number, limit?: number}} [options]
 * @returns {object} `{generatedAt, counts, needsYou, agentNext, stale, dueSoon}`
 */
export function focusOf(items, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : FOCUS_LIMIT
  const rows = Array.isArray(items) ? items : []
  const open = rows.filter((item) => item.kind !== 'persist' && (item.status === 'open' || item.status === 'doing'))
  const counts = {
    open: open.filter((item) => item.status === 'open').length,
    doing: open.filter((item) => item.status === 'doing').length,
    attention: open.filter((item) => item.lane === 'attention').length,
    approval: open.filter((item) => item.lane === 'approval').length,
    agent: open.filter((item) => item.lane === 'agent').length,
    high: open.filter((item) => item.priority === 'high').length,
    overdue: open.filter((item) => Number.isFinite(Date.parse(item.dueAt ?? '')) && Date.parse(item.dueAt) < now).length,
    persist: rows.filter((item) => item.kind === 'persist' && item.status === 'active').length,
  }
  const rank = (left, right) => {
    const byPriority = priorityWeight(left.priority) - priorityWeight(right.priority)
    if (byPriority !== 0) return byPriority
    const byDue = dueWeight(left.dueAt) - dueWeight(right.dueAt)
    if (byDue !== 0) return byDue
    return updatedWeight(left.updatedAt) - updatedWeight(right.updatedAt)
  }
  const needsYou = open
    .filter((item) => item.lane === 'attention' || item.lane === 'approval')
    .sort(rank)
    .slice(0, limit)
    .map(focusCard)
  const agentNext = open
    .filter((item) => item.lane === 'agent')
    .sort((left, right) => (left.status === 'doing' ? 0 : 1) - (right.status === 'doing' ? 0 : 1) || rank(left, right))
    .slice(0, limit)
    .map(focusCard)
  const stale = open
    .filter((item) => updatedWeight(item.updatedAt) < now - STALE_DAYS * 24 * 60 * 60 * 1000)
    .sort((left, right) => updatedWeight(left.updatedAt) - updatedWeight(right.updatedAt))
    .slice(0, limit)
    .map(focusCard)
  const dueSoon = open
    .filter((item) => Number.isFinite(Date.parse(item.dueAt ?? '')) && Date.parse(item.dueAt) - now <= 48 * 60 * 60 * 1000)
    .sort((left, right) => dueWeight(left.dueAt) - dueWeight(right.dueAt))
    .slice(0, limit)
    .map(focusCard)
  return { generatedAt: new Date(now).toISOString(), counts, needsYou, agentNext, stale, dueSoon }
}

/**
 * 卡片动作：转发到待办库，不再写看板文件。
 *
 * 这一层只做「列解析 + 校验 + 映射」；并发、版本与落盘都在 `assistantTodo` 里。
 * 新卡默认 `lane: 'agent'`——看板上的一张卡不等于一条要主人办的事；要进 Today 得显式给 attention。
 *
 * 2026-12-12：`card_add / card_update` 收 `lane / priority / dueAt`，`card_move` 可带 `status`。
 * 没有这三个字段，agent 读到的看板就只剩标题，无法做「谁该被提醒、今天推进什么」的判断。
 * @param {object[]} columns 已读的列（用来把分区标题解析成 id）。
 * @param {{todo: object, goalId: string, args: object}} options
 * @returns {Promise<object>} 冻结服务结果；成功时带 `focus`。
 */
export async function applyCardCommand(columns, { todo, persist, goalId, args }) {
  if (todo === undefined || todo === null || typeof todo.upsert !== 'function') {
    return failure('dependency_missing', '待办服务未就绪：看板只存列，卡片活在待办库里')
  }
  const action = args?.action
  const cardId = typeof args?.cardId === 'string' ? args.cardId.trim() : ''
  const column = findColumn(columns, args?.column)
  try {
    switch (action) {
      case 'card_add': {
        if (column === undefined) throw new BoardCommandError('card_add 要指定已有的分区（id 或标题）')
        const title = text(args?.title, '卡片标题', MAX_CARD_TITLE, { required: true })
        const note = text(args?.note, '卡片备注', MAX_CARD_NOTE) ?? ''
        const lane = choice(args?.lane, 'lane', LANES, 'agent')
        const priority = choice(args?.priority, 'priority', PRIORITIES, 'normal')
        const dueAt = dueOf(args?.dueAt)
        if (args?.subtasks !== undefined && column.kind === 'persistent') {
          throw new BoardCommandError('持久化卡不能带子待办；子待办只属于待办卡')
        }
        /* 持久化列 = 持久化库：卡片加进来就建一条 persist（方案 2），不再往待办库里塞一张哑卡。 */
        if (column.kind === 'persistent') {
          if (persist === undefined || persist === null || typeof persist.upsert !== 'function') {
            throw new BoardCommandError('持久化服务未就绪，不能往「持久化」列加卡')
          }
          const instruction = note === '' ? '到点检查：' + title : note
          const created = await persist.upsert({ domain: 'work', goalId, title, instruction })
          return created?.ok === true
            ? { ...created, focus: { columnId: column.id, cardId: created.item?.id } }
            : created
        }
        const result = await todo.upsert({
          domain: 'work', goalId, title, note, column: column.id, lane, priority, source: { kind: 'agent' },
          ...(dueAt === undefined || dueAt === null ? {} : { dueAt }),
          ...(args?.subtasks === undefined ? {} : { subtasks: args.subtasks }),
        })
        return result?.ok === true
          ? { ...result, focus: { columnId: column.id, cardId: result.item?.id } }
          : result
      }
      case 'card_update': {
        if (cardId === '') throw new BoardCommandError('card_update 要指定 cardId')
        if (args?.title === undefined && args?.note === undefined && args?.lane === undefined
          && args?.priority === undefined && args?.dueAt === undefined && args?.subtasks === undefined) {
          throw new BoardCommandError('card_update 至少要给 title / note / lane / priority / dueAt / subtasks 之一')
        }
        const patch = { id: cardId }
        const title = text(args?.title, '卡片标题', MAX_CARD_TITLE)
        const note = text(args?.note, '卡片备注', MAX_CARD_NOTE)
        if (title !== undefined) patch.title = title
        if (note !== undefined) patch.note = note
        const lane = choice(args?.lane, 'lane', LANES, undefined)
        if (lane !== undefined) patch.lane = lane
        const priority = choice(args?.priority, 'priority', PRIORITIES, undefined)
        if (priority !== undefined) patch.priority = priority
        const dueAt = dueOf(args?.dueAt)
        if (dueAt !== undefined) patch.dueAt = dueAt
        if (args?.subtasks !== undefined) patch.subtasks = args.subtasks
        return todo.upsert(patch)
      }
      case 'card_move': {
        if (cardId === '') throw new BoardCommandError('card_move 要指定 cardId')
        const status = choice(args?.status, 'status', TODO_STATUSES, undefined)
        if (column === undefined && status === undefined) {
          throw new BoardCommandError('card_move 要指定目标分区（id 或标题）或 status')
        }
        const result = await todo.move({
          id: cardId,
          ...(column === undefined ? {} : { column: column.id }),
          ...(status === undefined ? {} : { status }),
        })
        return result?.ok === true
          ? { ...result, focus: { ...(column === undefined ? {} : { columnId: column.id }), cardId } }
          : result
      }
      case 'card_remove': {
        if (cardId === '') throw new BoardCommandError('card_remove 要指定 cardId')
        return todo.remove({ id: cardId })
      }
      default:
        return failure('invalid_input', `不认识的卡片动作：${String(action)}`)
    }
  } catch (error) {
    if (error instanceof BoardCommandError) return failure('invalid_input', error.message)
    throw error
  }
}

/** 1 起的位置；越界按最近的端点算，不给「位置 0」造出 `splice(-1)` 这种车祸。 */
function at(position, length) {
  if (position === undefined || position === null) return length
  if (!Number.isInteger(position)) throw new BoardCommandError('position 必须是整数（从 1 开始）')
  return Math.min(Math.max(position, 1), length + 1) - 1
}

/**
 * 把一条**布局**命令打进列数组（就地改，返回值只带焦点）。
 *
 * 2026-12-11 起卡片不在这里：`card_*` 由 {@link applyCardCommand} 转发给助手待办库，
 * 看板文件只存列。这里只认 `column_*`；遇到 `card_*` 明确拒绝，不让人以为写进去了。
 *
 * 纯函数：不碰磁盘、不看环境，测试与工具调用走同一条路。
 * @param {object[]} columns 列数组（调用方给的是深拷贝）。
 * @param {object} command `{action, column, title, position}`。
 * @returns {{ok: true, columns: object[], focus?: object}|{ok: false, code: string, message: string}}
 */
export function applyBoardCommand(columns, command) {
  try {
    const action = command?.action
    const column = findColumn(columns, command?.column)
    if (typeof action === 'string' && action.startsWith('card_')) {
      throw new BoardCommandError('卡片动作走待办库（applyCardCommand），不写看板文件')
    }

    switch (action) {
      case 'column_add': {
        if (columns.length >= MAX_COLUMNS) throw new BoardCommandError(`一块看板最多 ${MAX_COLUMNS} 个分区`)
        const title = text(command?.title, '分区标题', MAX_COLUMN_TITLE, { required: true })
        const added = { id: `col_${randomUUID()}`, title, kind: 'custom', cards: [] }
        columns.splice(at(command?.position, columns.length), 0, added)
        return success({ columns, focus: { columnId: added.id } })
      }

      case 'column_rename': {
        if (column === undefined) throw new BoardCommandError('column_rename 要指定分区（id 或标题）')
        column.title = text(command?.title, '分区标题', MAX_COLUMN_TITLE, { required: true })
        return success({ columns, focus: { columnId: column.id } })
      }

      case 'column_remove': {
        if (column === undefined) throw new BoardCommandError('column_remove 要指定分区（id 或标题）')
        if (columns.length <= 1) throw new BoardCommandError('最后一个分区不能删')
        if (column.cards.length > 0) {
          throw new BoardCommandError(`分区里还有 ${column.cards.length} 张卡片，先把它们移走再删`)
        }
        columns.splice(columns.findIndex((candidate) => candidate.id === column.id), 1)
        return success({ columns, focus: {} })
      }

      default:
        return failure('invalid_input', `action 必须是 ${BOARD_ACTIONS.join(' / ')}`)
    }
  } catch (error) {
    if (error instanceof BoardCommandError) return failure('invalid_input', error.message)
    throw error
  }
}

/**
 * 读目标列表（只读 `$DSH_HOME/assistant/goals.json`，是助手自己的文件）。
 *
 * 看板工具要能先用一句话回答「有哪些目标」，否则模型得先让用户手抄 goalId。
 * 文件不存在＝还没有目标（空列表）；坏文件明确报错，不冒充空。
 * @param {string} root `$DSH_HOME`。
 * @returns {Promise<{ok: true, goals: object[]}|{ok: false, code: string, message: string}>}
 */
export async function listGoals(root) {
  if (typeof root !== 'string' || root === '') return failure('dependency_missing', 'DSH_HOME 未设置，读不到目标')
  let raw
  try {
    raw = await readFile(join(root, 'assistant', 'goals.json'), 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return success({ goals: [] })
    return failure('dependency_missing', `读不到目标文件：${error?.message ?? String(error)}`)
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return failure('dependency_missing', '目标文件不是合法 JSON')
  }
  const items = Array.isArray(parsed?.items) ? parsed.items : []
  const goals = []
  for (const item of items) {
    if (typeof item?.id !== 'string' || !BOARD_ID.test(item.id)) continue
    if (item.domain === 'life') continue /* 工作看板工具不把生活目标当工作目标列出；旧记录缺省算工作。 */
    goals.push({
      id: item.id,
      statement: typeof item.statement === 'string' ? item.statement : '',
      status: typeof item.status === 'string' ? item.status : '',
      criteria: Array.isArray(item.successCriteria) ? item.successCriteria.length : 0,
    })
  }
  return success({ goals })
}

/**
 * 目标列表 + 每块看板的概况（列、每列条目数、版本）。
 *
 * 条目数从待办 / 持久化库现算（2026-12-11 起卡不住在看板文件里）；服务没就绪就只给列。
 * @param {string} root `$DSH_HOME`。
 * @param {object|undefined} todo `assistantTodo`。
 * @param {object|undefined} persist `assistantPersist`。
 */
export async function listBoards(root, todo, persist) {
  const listed = await listGoals(root)
  if (listed.ok !== true) return listed
  const goals = []
  for (const goal of listed.goals) {
    const read = await readBoard(root, goal.id)
    if (read.ok !== true) {
      goals.push({ ...goal, error: read.message })
      continue
    }
    const items = await readBoardItems(todo, persist, goal.id)
    const rows = items.ok === true ? items.items : []
    goals.push({
      ...goal,
      persisted: read.persisted,
      version: read.board.version,
      columns: read.board.columns.map((column) => ({
        id: column.id,
        title: column.title,
        kind: column.kind,
        cards: rows.filter((row) => columnIdOfItem(row, read.board.columns) === column.id).length,
      })),
      cards: rows.length,
      ...(items.ok === true ? {} : { itemsError: items.message }),
    })
  }
  return success({ goals })
}

/**
 * 这个 agent 是不是用户可见的顶层会话（不是子代理、不是委派工人）。
 * @param {object} agent Cordis agent。
 * @returns {boolean}
 */
export function isManageableAgent(agent) {
  const session = agent?.session
  if (typeof session?.id !== 'string' || session.id === '') return false
  const header = session.header ?? {}
  if (header.parentSession) return false
  if (header.origin === 'subagent') return false
  if (Number(header.delegationDepth ?? 0) > 0) return false
  return true
}

/** 读个人助手目标服务；服务没装（最小假件 / 别的 harness）就是没就绪，不炸工具。 */
function resolveWork(ctx) {
  try {
    return typeof ctx?.get === 'function' ? ctx.get('assistantWork') : undefined
  } catch {
    return undefined /* ctx.get 在服务不存在时可能抛，按「没就绪」处理。 */
  }
}

/**
 * 新建目标：走 `assistantWork.upsert`，不自己碰 `goals.json`。
 *
 * 目标 ID 由目标引擎生成；返回 `goalId` 后，调用方再用 `card_add` 往它的看板里放卡。
 * @param {object|undefined} work `assistantWork` 服务。
 * @param {object} args 工具参数（`statement` / `successCriteria`）。
 * @returns {Promise<object>} `{ok:true, goalId, goal}` 或冻结错误。
 */
export async function createGoal(work, args) {
  if (work === undefined || work === null || typeof work.upsert !== 'function') {
    return failure('dependency_missing', '个人助手目标服务未就绪，建不了目标')
  }
  let statement
  let criteria
  try {
    statement = text(args?.statement, '目标原话', MAX_GOAL_STATEMENT, { required: true })
    const raw = args?.successCriteria
    if (!Array.isArray(raw) || raw.length === 0) throw new BoardCommandError('目标至少要一条成功条件')
    if (raw.length > MAX_CRITERIA) throw new BoardCommandError(`成功条件最多 ${MAX_CRITERIA} 条`)
    criteria = raw.map((item, index) => text(item, `第 ${index + 1} 条成功条件`, MAX_CRITERION, { required: true }))
  } catch (error) {
    if (error instanceof BoardCommandError) return failure('invalid_input', error.message)
    throw error
  }
  let result
  try {
    result = await work.upsert({ statement, successCriteria: criteria })
  } catch (error) {
    return failure('dependency_missing', `建目标失败：${error?.message ?? String(error)}`)
  }
  if (result?.ok !== true) return result ?? failure('dependency_missing', '建目标失败：服务没有给结果')
  const item = result.item ?? {}
  return success({
    goalId: item.id,
    goal: {
      id: item.id,
      statement: typeof item.statement === 'string' ? item.statement : statement,
      status: typeof item.status === 'string' ? item.status : 'active',
      successCriteria: Array.isArray(item.successCriteria) ? item.successCriteria : criteria,
    },
  })
}

/** 工具定义（`allowed` 是已绑定的 agent 表，与 `work/tool.js` 同一写法）。 */
function boardTool(root, allowed, ctx) {
  return {
    name: 'daily_board',
    description: '管理「日常 → 工作」页的工作看板。看板只存布局（分区与顺序），卡片活在个人助手的待办库里（2026-12-11 起）：list 列出目标与各看板概况；read 读一块看板（列 + 条目的 lane / priority / dueAt / version）；focus 是项目经理视图——把一块看板的条目分成「需要你（attention/approval）」「agent 可推进」「放久了」「48 小时内到期」四组并给计数，读完再决定调哪几条的 lane；goal_create 新建目标（原话 + 成功条件，返回 goalId，不需要 goalId）；card_add / card_update / card_move / card_remove 增改移删卡片（写待办库；card_add/update 可给 lane / priority / dueAt / subtasks，card_move 可给 status）；column_add / column_rename / column_remove 增改删分区。lane：attention（要主人看，进 Today）/ approval（要主人拍板，进 Today）/ agent（agent 自己办，不打扰主人）。priority：high / normal / low。column 可以写分区 id 或分区标题（如「进行中」）。删分区前会先查待办库：列里还有内容就拒绝。改完要让用户刷新工作页才看得到。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: BOARD_ACTIONS, description: '要做的动作。' },
        goalId: { type: 'string', maxLength: 64, description: '目标 ID（goal_…）；list / goal_create 之外的动作都要它。' },
        column: { type: 'string', maxLength: 64, description: '分区 id（col_…）或分区标题。' },
        cardId: { type: 'string', maxLength: 64, description: '卡片 id（todo_…）；card_update / card_move / card_remove 必填。' },
        title: { type: 'string', maxLength: 200, description: '卡片或分区的标题。' },
        note: { type: 'string', maxLength: 1000, description: '卡片备注；card_add / card_update 可选。' },
        lane: { type: 'string', enum: LANES, description: 'card_add / card_update：谁要看。attention 进 Today，approval 要主人拍板，agent 不打扰。' },
        priority: { type: 'string', enum: PRIORITIES, description: 'card_add / card_update：优先级；决定 Today 与看板里的排序。' },
        dueAt: { type: 'string', maxLength: 40, description: 'card_add / card_update：到期时刻（带 Z 或 ±hh:mm 的 ISO）；传 null 清空。' },
        subtasks: {
          type: 'array', maxItems: 50,
          description: 'card_add / card_update：子待办 checklist（update 整组替换，null 清空）。不单独进 Today。',
          items: {
            type: 'object', additionalProperties: false, required: ['title'],
            properties: {
              id: { type: 'string', maxLength: 44 },
              title: { type: 'string', maxLength: 200 },
              note: { type: 'string', maxLength: 1000 },
              done: { type: 'boolean' },
            },
          },
        },
        status: { type: 'string', enum: TODO_STATUSES, description: 'card_move：同时改状态（open / doing / done）；不给就只换列。' },
        position: { type: 'integer', minimum: 1, description: '插到第几个（从 1 开始）；省略就追加到末尾。' },
        statement: { type: 'string', maxLength: 2000, description: 'goal_create：目标原话，原样保存。' },
        successCriteria: {
          type: 'array', minItems: 1, maxItems: MAX_CRITERIA,
          items: { type: 'string', maxLength: MAX_CRITERION },
          description: 'goal_create：成功条件，至少一条。',
        },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, context) {
      if (!allowed.has(context?.agent)) throw new Error('仅用户可见的会话可管理看板')
      const action = args?.action
      if (action === 'goal_create') return await createGoal(resolveWork(ctx), args)
      const value = rootOf(root)
      if (value === null) return failure('dependency_missing', 'DSH_HOME 未设置，看板没有落点')
      if (action === 'list') return await listBoards(value, resolveTodo(ctx), resolvePersist(ctx))
      const goalId = typeof args?.goalId === 'string' ? args.goalId.trim() : ''
      if (!BOARD_ID.test(goalId)) return failure('invalid_input', 'goalId 必须写成 goal_…（先 list 拿）')
      if (action === 'focus') {
        const items = await readBoardItems(resolveTodo(ctx), resolvePersist(ctx), goalId)
        if (items.ok !== true) return items
        return success({ goalId, ...focusOf(items.items) })
      }
      if (action === 'read') {
        const read = await readBoard(value, goalId)
        if (read.ok !== true) return read
        const items = await readBoardItems(resolveTodo(ctx), resolvePersist(ctx), goalId)
        if (items.ok !== true) return items
        return success({ goalId, persisted: read.persisted, board: read.board, items: items.items })
      }
      /* 卡片动作改走待办库（2026-12-11）：看板文件只剩列，不再往 cards 里写。 */
      if (typeof action === 'string' && action.startsWith('card_')) {
        const read = await readBoard(value, goalId)
        if (read.ok !== true) return read
        return await applyCardCommand(read.board.columns, { todo: resolveTodo(ctx), persist: resolvePersist(ctx), goalId, args })
      }
      /* 删分区：看板文件里的 cards 永远是空的，真正要先搬走的是待办库里的条目——
         不挡住就会让人以为「删了列，里面那几条也没了」。 */
      if (action === 'column_remove') {
        const read = await readBoard(value, goalId)
        if (read.ok !== true) return read
        const column = findColumn(read.board.columns, args?.column)
        if (column === undefined) return failure('invalid_input', 'column_remove 要指定分区（id 或标题）')
        const items = await readBoardItems(resolveTodo(ctx), resolvePersist(ctx), goalId)
        if (items.ok !== true) return items
        const inside = items.items.filter((row) => columnIdOfItem(row, read.board.columns) === column.id)
        if (inside.length > 0) {
          return failure('invalid_input', `分区里还有 ${inside.length} 条内容（待办或持久化），先挪走或收起再删`)
        }
      }
      return await mutateBoard(value, goalId, (columns) => applyBoardCommand(columns, args))
    },
  }
}

/** `root` 允许是函数（插件里是 `home()`，测试里是字符串）。 */
function rootOf(root) {
  const value = typeof root === 'function' ? root() : root
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * 把工具绑到当前与将来的顶层会话上，会话销毁即释放。
 * @param {{ctx: object, agents: object, root: string|(() => string|null)}} options
 * @returns {{refresh: Function, visible: Function, dispose: Function}}
 */
export function bindBoardTool({ ctx, agents, root }) {
  const allowed = new Map()
  const bind = ({ agent }) => {
    if (allowed.has(agent) || !isManageableAgent(agent)) return
    // 最小假件/别的 harness 可能没有工具注册面：跳过绑定，不炸整个装配。
    if (typeof agent?.ctx?.tools?.register !== 'function') return
    const dispose = agent.ctx.tools.register(boardTool(root, allowed, ctx))
    allowed.set(agent, dispose)
  }
  const release = ({ agent }) => {
    const dispose = allowed.get(agent)
    allowed.delete(agent)
    if (typeof dispose === 'function') {
      try {
        dispose()
      } catch {
        // 单个工具释放失败不影响其余；agent 已经销毁。
      }
    }
  }
  const stopCreated = ctx?.on?.('agent/created', (payload) => { if (payload?.agent) bind(payload) })
  const stopDisposed = ctx?.on?.('agent/disposed', (payload) => { if (payload?.agent) release(payload) })
  for (const agent of agents?.list?.() ?? []) bind({ agent })
  return {
    refresh() {
      for (const agent of agents?.list?.() ?? []) bind({ agent })
    },
    visible(agent) {
      return allowed.has(agent)
    },
    /** 当前挂了几张会话（给启动日志用：0 就说明这条注入没有会话可挂）。 */
    bound() {
      return allowed.size
    },
    dispose() {
      stopCreated?.()
      stopDisposed?.()
      for (const agent of [...allowed.keys()]) release({ agent })
    },
  }
}

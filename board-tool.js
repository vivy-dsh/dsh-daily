/**
 * dsh-daily —— `daily_board`：「日常 → 工作」看板的工具面。
 *
 * 看板的写入口原本只有网页（`POST /dsh-daily/api/boards`）。主人在聊天里说
 * 「把这条加到进行中」时，模型没有手可用；这个模块补的就是那一双手。
 *
 * 三条边界：
 * 1. **只走 `board.js` 的服务函数**，不自己拼路径、不自己写 JSON：看板规则（白名单、
 *    上限、原子写）只有一份，网页与工具不可能写出两种形状。
 * 2. **一次调用只改一格**：调用方描述改什么（加卡 / 移列 / 删分区），宿主在同一把文件
 *    锁里读-改-写（`mutateBoard`），不必先 GET 再 POST，也不会覆盖网页刚保存的版本。
 * 3. **只挂用户可见的顶层会话**：子代理 / 委派会话拿不到这个工具。看板是用户自己的
 *    规划层，不该被工人会话顺手改掉。
 *
 * 页面不会自己刷新：工具改完后要让用户刷新工作页（或切换目标）才看得到。
 * @module dsh-daily/board-tool
 */

import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  BOARD_ID, MAX_CARDS, MAX_CARD_NOTE, MAX_CARD_TITLE, MAX_COLUMNS, MAX_COLUMN_TITLE,
  mutateBoard, readBoard,
} from './board.js'

/** 工具动作（冻结；新增动作要先改 `docs/daily-work-board.md`）。 */
export const BOARD_ACTIONS = [
  'list', 'read',
  'card_add', 'card_update', 'card_move', 'card_remove',
  'column_add', 'column_rename', 'column_remove',
]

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

/** 列里按 id 找卡片。 */
function findCard(column, cardId) {
  return column.cards.find((card) => card.id === cardId)
}

/** 1 起的位置；越界按最近的端点算，不给「位置 0」造出 `splice(-1)` 这种车祸。 */
function at(position, length) {
  if (position === undefined || position === null) return length
  if (!Number.isInteger(position)) throw new BoardCommandError('position 必须是整数（从 1 开始）')
  return Math.min(Math.max(position, 1), length + 1) - 1
}

/**
 * 把一条命令打进列数组（就地改，返回值只带焦点）。
 *
 * 纯函数：不碰磁盘、不看环境，测试与工具调用走同一条路。
 * @param {object[]} columns 列数组（调用方给的是深拷贝）。
 * @param {object} command `{action, column, cardId, title, note, position}`。
 * @returns {{ok: true, columns: object[], focus?: object}|{ok: false, code: string, message: string}}
 */
export function applyBoardCommand(columns, command) {
  try {
    const action = command?.action
    const cardId = typeof command?.cardId === 'string' ? command.cardId.trim() : ''
    const column = findColumn(columns, command?.column)

    switch (action) {
      case 'card_add': {
        if (column === undefined) throw new BoardCommandError('card_add 要指定已有的分区（id 或标题）')
        if (column.cards.length >= MAX_CARDS) throw new BoardCommandError(`一块看板最多 ${MAX_CARDS} 张卡片`)
        const title = text(command?.title, '卡片标题', MAX_CARD_TITLE, { required: true })
        const note = text(command?.note, '卡片备注', MAX_CARD_NOTE) ?? ''
        const card = { id: `card_${randomUUID()}`, title, note }
        column.cards.splice(at(command?.position, column.cards.length), 0, card)
        return success({ columns, focus: { columnId: column.id, cardId: card.id } })
      }

      case 'card_update': {
        if (cardId === '') throw new BoardCommandError('card_update 要指定 cardId')
        if (command?.title === undefined && command?.note === undefined) {
          throw new BoardCommandError('card_update 至少要给新的 title 或 note')
        }
        const holder = columns.find((candidate) => findCard(candidate, cardId) !== undefined)
        if (holder === undefined) throw new BoardCommandError(`没有这张卡片：${cardId}`)
        const card = findCard(holder, cardId)
        const title = text(command?.title, '卡片标题', MAX_CARD_TITLE)
        if (title !== undefined) card.title = title
        const note = text(command?.note, '卡片备注', MAX_CARD_NOTE)
        if (note !== undefined) card.note = note
        return success({ columns, focus: { columnId: holder.id, cardId } })
      }

      case 'card_move': {
        if (cardId === '') throw new BoardCommandError('card_move 要指定 cardId')
        if (column === undefined) throw new BoardCommandError('card_move 要指定目标分区（id 或标题）')
        const source = columns.find((candidate) => findCard(candidate, cardId) !== undefined)
        if (source === undefined) throw new BoardCommandError(`没有这张卡片：${cardId}`)
        if (source !== column && column.cards.length >= MAX_CARDS) {
          throw new BoardCommandError(`一块看板最多 ${MAX_CARDS} 张卡片`)
        }
        const index = source.cards.findIndex((card) => card.id === cardId)
        const [card] = source.cards.splice(index, 1)
        column.cards.splice(at(command?.position, column.cards.length), 0, card)
        return success({ columns, focus: { columnId: column.id, cardId } })
      }

      case 'card_remove': {
        if (cardId === '') throw new BoardCommandError('card_remove 要指定 cardId')
        const holder = columns.find((candidate) => findCard(candidate, cardId) !== undefined)
        if (holder === undefined) throw new BoardCommandError(`没有这张卡片：${cardId}`)
        const index = holder.cards.findIndex((card) => card.id === cardId)
        const [card] = holder.cards.splice(index, 1)
        return success({ columns, focus: { columnId: holder.id, cardId: card.id } })
      }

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
 * 目标列表 + 每块看板的概况（列、每列张数、版本）。
 * @param {string} root `$DSH_HOME`。
 */
export async function listBoards(root) {
  const listed = await listGoals(root)
  if (listed.ok !== true) return listed
  const goals = []
  for (const goal of listed.goals) {
    const read = await readBoard(root, goal.id)
    if (read.ok !== true) {
      goals.push({ ...goal, error: read.message })
      continue
    }
    goals.push({
      ...goal,
      persisted: read.persisted,
      version: read.board.version,
      columns: read.board.columns.map((column) => ({
        id: column.id, title: column.title, kind: column.kind, cards: column.cards.length,
      })),
      cards: read.board.columns.reduce((total, column) => total + column.cards.length, 0),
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

/** 工具定义（`allowed` 是已绑定的 agent 表，与 `work/tool.js` 同一写法）。 */
function boardTool(root, allowed) {
  return {
    name: 'daily_board',
    description: '管理「日常 → 工作」页的工作看板：每个目标一块看板，默认四列「待办 / 进行中 / 持久化 / 已完成」。list 列出目标与各看板概况（拿 goalId 用它）；read 读一块看板，含分区与卡片 id；card_add / card_update / card_move / card_remove 增改移删卡片；column_add / column_rename / column_remove 增改删分区。column 可以写分区 id 或分区标题（如「进行中」）。改完要让用户刷新工作页才看得到。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: BOARD_ACTIONS, description: '要做的动作。' },
        goalId: { type: 'string', maxLength: 64, description: '目标 ID（goal_…）；list 之外的动作都要它。' },
        column: { type: 'string', maxLength: 64, description: '分区 id（col_…）或分区标题。' },
        cardId: { type: 'string', maxLength: 64, description: '卡片 id（card_…）；card_update / card_move / card_remove 必填。' },
        title: { type: 'string', maxLength: 200, description: '卡片或分区的标题。' },
        note: { type: 'string', maxLength: 1000, description: '卡片备注；card_add / card_update 可选。' },
        position: { type: 'integer', minimum: 1, description: '插到第几个（从 1 开始）；省略就追加到末尾。' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, context) {
      if (!allowed.has(context?.agent)) throw new Error('仅用户可见的会话可管理看板')
      const value = rootOf(root)
      if (value === null) return failure('dependency_missing', 'DSH_HOME 未设置，看板没有落点')
      const action = args?.action
      if (action === 'list') return await listBoards(value)
      const goalId = typeof args?.goalId === 'string' ? args.goalId.trim() : ''
      if (!BOARD_ID.test(goalId)) return failure('invalid_input', 'goalId 必须写成 goal_…（先 list 拿）')
      if (action === 'read') {
        const read = await readBoard(value, goalId)
        return read.ok === true
          ? success({ goalId, persisted: read.persisted, board: read.board })
          : read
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
    const dispose = agent.ctx.tools.register(boardTool(root, allowed))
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

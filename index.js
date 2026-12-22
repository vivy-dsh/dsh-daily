/**
 * dsh-daily —— 宿主半身。
 *
 * 浏览器半身（`client.js`）负责画；这里只做一件宿主才有的事：**把 worker 写下的
 * 「今天」交给右栏**。
 *
 * 通道很简单，故意不做数据库：worker 把当天的事写成结构化数据，右栏问
 * `GET /dsh-daily/api/today?date=…` 拿回来渲染。没有文件就是空数组，不是错误。
 *
 * 两条链路并存（2026-11-15 深夜，主人「先两条链路保留一下」）：
 * 1. **结构化（主路）**：`$DSH_HOME/today/<YYYY-MM-DD>.json`，形如
 *    `{"cards":[{"title":"…","body":"…","nodes":[…]}]}`。`nodes` 可选，是一棵
 *    genui spec 节点数组（左栏那套渲染器直接画）；日期不进卡里——它由文件名与右栏的
 *    分区头承担。宿主只校验这棵树的大小与形状，不替 worker 排版。
 * 2. **整页 HTML（旧路，未删）**：`$DSH_HOME/today/<YYYY-MM-DD>.html`，原样下发，
 *    右栏在 `FREE_HTML_UI=true` 时塞进沙箱 iframe。两条路的文件可以同时存在，
 *    响应里两个字段都带上，切换只动右栏那个常量。
 *
 * 历史：扫 `today/` 里所有 `<日期>.json`，只留比今天早、且真有卡的日期，倒序
 * 最多 `HISTORY_LIMIT` 天。没卡的日子整块不出现，右栏也就不画那个分区头。
 *
 * 2026-11-23 起多一条链路：**个人助手**（`job.js` + `sources.js`）。它按配置定时
 * 扫六路只读数据源，写 `$DSH_HOME/daily/<日期>.json`；同一份响应里的 `brief`
 * 字段把它交给右栏。`today/` 仍只归 worker 写，两个目录不互相覆盖。
 *
 * 2026-11-26 起多一条只读月视图：`GET /days?month=YYYY-MM` 把 `today/` 与 `daily/`
 * 两个目录里该月的日子折成逐日计数与存在性（不带正文），给月历点标记用；选中某日
 * 仍走 `/today?date=`。
 *
 * 路由与校验照 `dsh-superagent-reset` 的既有写法：只认本机 host、非 GET 要求同源、
 * 再过一道 `connection.requestRejection`。
 * @module dsh-daily
 */

import { addIgnored, createJob, startDailyJob, localDate, readBrief, readConfig, readIgnoredEntries, removeIgnored, writeConfig } from './job.js'
import { readInbox, removeInbox } from './inbox.js'
import { runBriefingWorker } from './briefing-worker.js'
import { createDailyAgentRunner } from './agent-briefing.js'
import { fetchNewsPage } from './news-fetch.js'
import { observeDesktop } from './desktop-source.js'
import { observeConversation } from './conversation-source.js'
import { listDiary, readDiary as readDailyDiary } from './diary.js'
import { activeProfile, applyFactAction, readFacts, readFactsFeedback, readProfile, writeProfile } from './facts.js'
import { collect } from './sources.js'
import { createBackgroundSearch } from './background-search.js'
import { MAX_BODY_BYTES as BOARD_MAX_BODY_BYTES, readBoard, saveBoard } from './board.js'
import { bindBoardTool } from './board-tool.js'

/** Cordis 插件名。 */
export const name = 'dsh-daily'

/** 浏览器半身由 bundle 的 client 半边装载；宿主这里不等任何服务。 */
export const inject = []

/** 路由前缀。客户端与它写死同一个常量。 */
const API_PREFIX = '/dsh-daily/api'

/** today 围栏的文件目录（相对 `$DSH_HOME`）。 */
const TODAY_DIR = 'today'

/** 单页上限：超过就拒，别让一个 10 MB 的页面把右栏拖死。 */
const MAX_BYTES = 512 * 1024

/** 历史最多往回带这么多天：只为封顶一次请求的体积与目录 IO，不是产品上限。 */
const HISTORY_LIMIT = 14

/** 一天最多这么多张卡；标题与正文各自截断（与 genui 字符串限额同档）。 */
const MAX_CARDS = 50
const MAX_TITLE = 200
const MAX_BODY = 2000
/** 一张卡的 `nodes` 是 genui spec：节点数、嵌套层数、单串长度都封顶。 */
const MAX_NODES = 40
const MAX_NODE_DEPTH = 6

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/
/** 月视图只认 `YYYY-MM`：月份本身也是路径前缀，先正则卡住再拼目录。 */
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/

function send(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

function failure(res, status, message) {
  send(res, status, { ok: false, message })
}

function allowedHost(host) {
  const value = String(host ?? '').toLowerCase()
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(value)
}

function sameOrigin(req) {
  if (req.headers.origin === undefined) return true
  try {
    return new URL(req.headers.origin).host.toLowerCase() === String(req.headers.host).toLowerCase()
  } catch {
    return false
  }
}

function home() {
  const value = process.env.DSH_HOME
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * 读一个「大小有上限的普通文件」：不存在、不是文件、太大都是 null。
 * 两条链路共用这一道，别让一个坏文件把请求拖住。
 */
async function readSmall(file) {
  const { readFile, stat } = await import('node:fs/promises')
  try {
    const info = await stat(file)
    if (!info.isFile() || info.size > MAX_BYTES) return null
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

/**
 * 读请求体（只给 PUT/POST 用）。上限 64 KB：配置是一张小表，多出来的都不是配置。
 * 测试里的假请求没有流接口，直接给空串——调用方按「空 body」处理。
 * @param {object} req Node 请求。
 * @param {number} [limit] 字节上限。
 * @returns {Promise<string>}
 */
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    if (typeof req.on !== 'function') {
      resolve('')
      return
    }
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('请求体太大'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/**
 * 面板上的只读记忆块：卡片条数、最近一次 recap、自动召回开关。
 * 三处都是别的插件的文件——**只读、不写、拿不到就 null**，不猜默认值。
 * @param {string} root `$DSH_HOME`。
 */
async function memorySummary(root) {
  const { join } = await import('node:path')
  const summary = { cards: null, cardUpdatedAt: null, lastRecapAt: null, recallInjectionEnabled: null }
  const card = await readSmall(join(root, 'memory', 'data', 'memory-card.json'))
  if (card !== null) {
    try {
      const parsed = JSON.parse(card)
      summary.cards = Array.isArray(parsed?.records) ? parsed.records.length : null
      summary.cardUpdatedAt = typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null
    } catch {
      /* 坏的记忆卡不该让面板打不开。 */
    }
  }
  const recaps = await readSmall(join(root, 'actmem-recap', 'recaps.jsonl'))
  if (recaps !== null) {
    const lines = recaps.split(/\r?\n/).filter((line) => line.trim() !== '')
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      try {
        const entry = JSON.parse(lines[index])
        if (typeof entry?.at === 'string') {
          summary.lastRecapAt = entry.at
          break
        }
      } catch {
        /* 最后一两行可能是写一半的，往前找。 */
      }
    }
  }
  const mempalace = await readSmall(join(root, 'mempalace', 'config.json'))
  if (mempalace !== null) {
    try {
      const parsed = JSON.parse(mempalace)
      if (typeof parsed?.recallInjectionEnabled === 'boolean') summary.recallInjectionEnabled = parsed.recallInjectionEnabled
    } catch {
      /* 同上：读不到就 null，别替它编一个默认值。 */
    }
  }
  return summary
}

/**
 * `nodes` 的结构校验：必须是数组；带 `type` 的节点总数 ≤ `MAX_NODES`；节点
 * 嵌套 ≤ `MAX_NODE_DEPTH` 层（`nodes` 里的节点算第 1 层）；树里任意字符串
 * ≤ `MAX_BODY` 字。未知节点类型不在这里拦——渲染器会丢它、兄弟照常。
 *
 * 这里只守「整页不能炸」这条线：任何一条超限，整张卡丢掉，别的卡不受影响。
 * @param {unknown[]} nodes 已确认是数组的 `nodes`。
 * @returns {boolean} 这棵树能不能交给右栏。
 */
function nodesFit(nodes) {
  let count = 0
  let fit = true
  const walk = (value, depth) => {
    if (!fit) return
    if (typeof value === 'string') {
      if (value.length > MAX_BODY) fit = false
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth)
      return
    }
    if (value === null || typeof value !== 'object') return
    const isNode = typeof value.type === 'string'
    if (isNode) {
      count += 1
      if (count > MAX_NODES || depth > MAX_NODE_DEPTH) {
        fit = false
        return
      }
    }
    for (const key of Object.keys(value)) walk(value[key], depth + (isNode ? 1 : 0))
  }
  for (const node of nodes) walk(node, 1)
  return fit
}

/**
 * 把一份 `{"cards":[{"title","body","nodes"}]}` 洗成能交给右栏的数组。
 *
 * 坏 JSON、不是对象、`cards` 不是数组 —— 一律当「没有卡」，不是故障；单张卡
 * 缺标题、或既没有正文也没有内容节点，只丢它自己。`nodes` 不是数组、或超过
 * 节点/层数/单串上限时，整张卡丢掉（`nodesFit`）——宁可少一张卡，也不让一棵
 * 坏树把整页拖死。日期不在这里：它由文件名与右栏的分区头承担。
 * @param {string} text 文件正文。
 * @returns {{title: string, body?: string, nodes?: unknown[]}[]}
 */
function parseCards(text) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return []
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return []
  const rows = Array.isArray(parsed.cards) ? parsed.cards : []
  const cards = []
  for (const row of rows.slice(0, MAX_CARDS)) {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) continue
    const title = typeof row.title === 'string' ? row.title.trim() : ''
    const body = typeof row.body === 'string' ? row.body.trim() : ''
    if (title === '') continue
    let nodes
    if (row.nodes !== undefined) {
      if (!Array.isArray(row.nodes) || !nodesFit(row.nodes)) continue
      if (row.nodes.length > 0) nodes = row.nodes
    }
    if (body === '' && nodes === undefined) continue /* 没有内容可画：半张卡不画 */
    const card = { title: title.slice(0, MAX_TITLE) }
    if (body !== '') card.body = body.slice(0, MAX_BODY)
    if (nodes !== undefined) card.nodes = nodes
    if (typeof row.url === 'string' && /^https?:\/\//i.test(row.url)) card.url = row.url.slice(0, 600)
    cards.push(card)
  }
  return cards
}

/**
 * 读某天的结构化卡。
 * @returns 卡片数组；没有文件、坏 JSON、坏形状都是空数组。
 */
async function readCards(root, date) {
  if (!DATE.test(date)) return []
  const { join, basename } = await import('node:path')
  const text = await readSmall(join(root, TODAY_DIR, basename(date) + '.json'))
  return text === null ? [] : parseCards(text)
}

/**
 * 读某一分区的卡（today/<date>.<channel>.json）。present 区分「文件在但 0 张」与「没跑过」。
 * @returns {{present: boolean, cards: object[]}}
 */
async function readDiary(root, date) {
  const exact = await readDailyDiary(root, date)
  if (exact !== null) return exact
  /* 晨间 digest 写的是「昨天」：今天还没有日记时按最近一篇展示。 */
  const latest = await listDiary(root, 30)
  return latest[0] ?? null
}

/** 从 user/message 或 assistant/message 的 event.data 提取纯文本。 */
function extractMessageText(body) {
  const candidates = [body?.content, body?.message?.content]
  for (const content of candidates) {
    let text = ''
    if (Array.isArray(content)) {
      text = content
        .filter(block => block !== null && typeof block === 'object'
          && (block.type === 'text' || block.kind === 'text') && typeof (block.text ?? block.content) === 'string')
        .map(block => block.text ?? block.content).join('').trim()
    } else if (typeof content === 'string') {
      text = content.trim()
    }
    if (text !== '') return text
  }
  return ''
}

/** 指定日期的用户对话摘录（带上一句上下文），只取真人说的话；读不到就空。 */
export async function recentConversationsForDate(scope, targetDate, timeZone) {
  try {
    const query = scope.get('sessionQuery')
    if (!query || typeof query.listSessions !== 'function' || typeof query.readSession !== 'function') return []
    const sessions = await query.listSessions()
    const items = []
    for (const record of (Array.isArray(sessions) ? sessions : []).slice(0, 80)) {
      /* sessionQuery 的 SessionRecord 是 { header, live, persisted }：id 在 header 里，
         没有 lastActivityAt（那是会话控制器 summary 的字段）。不要再用 record.id。 */
      const header = record?.header
      const id = header?.id
      if (
        typeof id !== 'string'
        || header?.origin === 'subagent'
        || header?.origin === 'worker'
        || header?.origin === 'dream'
        || id.startsWith('worker-')
        || id.startsWith('dream-')
        || header?.agentPreset === 'dsh-daily-deputy'
      ) continue
      let data
      try { data = await query.readSession(id) } catch { continue }
      const events = data?.events ?? []
      let prevContext = ''
      for (const event of (Array.isArray(events) ? events : [])) {
        const type = event?.type
        if (type !== 'user/message' && type !== 'assistant/message') continue
        const body = event?.data ?? {}
        /* 只留真人说的话：系统注入（runtime-context / time-context / skill-catalog /
           agent-instructions）和审批回执也写成 user/message，混进来会污染日报。 */
        if (type === 'user/message') {
          const sourceKind = typeof body?.source?.kind === 'string' ? body.source.kind : ''
          if (sourceKind !== '' && sourceKind !== 'user') continue
        }
        const text = extractMessageText(body)
        if (type === 'user/message') {
          const stamp = Number(event?.time)
          if (Number.isFinite(stamp) && localDate(stamp, timeZone) === targetDate && text !== '') {
            items.push({
              text: text.slice(0, 400),
              ...(prevContext !== '' ? { context: prevContext.slice(0, 200) } : {}),
            })
            if (items.length >= 80) break
          }
        }
        if (text !== '') prevContext = text.slice(0, 200)
      }
      if (items.length >= 80) break
    }
    return items
  } catch {
    return []
  }
}

/** 昨天的用户对话（只取 user/message 正文，去重音/工具输出），供日报总结；读不到就空。 */
export async function recentConversations(scope, started, timeZone) {
  const target = localDate(started - 86_400_000, timeZone)
  const items = await recentConversationsForDate(scope, target, timeZone)
  return items.map(item => item.text)
}

async function readSectionCards(root, date, channel) {
  if (!DATE.test(date)) return { present: false, cards: [] }
  const { join, basename } = await import('node:path')
  const text = await readSmall(join(root, TODAY_DIR, basename(date) + '.' + channel + '.json'))
  if (text === null) return { present: false, cards: [] }
  return { present: true, cards: parseCards(text) }
}

/**
 * 某天之前最近一期已保存的分区（新闻 / 想了解）。
 * 只认 `today/<日期>.<channel>.json`：先按日期倒序找文件，再按既有读取路径解析；
 * 文件在但 0 张也算一期，不跳到更早去拼内容。
 * @returns {{date: string, cards: object[]}|null}
 */
async function readPreviousSection(root, date, channel) {
  if (!DATE.test(date) || (channel !== 'news' && channel !== 'learn')) return null
  const { readdir } = await import('node:fs/promises')
  const { join } = await import('node:path')
  let names
  try {
    names = await readdir(join(root, TODAY_DIR))
  } catch {
    return null
  }
  const suffix = '.' + channel + '.json'
  const days = []
  for (const name of names) {
    if (!name.endsWith(suffix)) continue
    const day = name.slice(0, -suffix.length)
    if (!DATE.test(day) || day >= date) continue
    days.push(day)
  }
  days.sort((left, right) => (left < right ? 1 : -1))
  for (const day of days) {
    const section = await readSectionCards(root, day, channel)
    if (section.present) return { date: day, cards: section.cards }
  }
  return null
}

/**
 * 读某天的整页 HTML（旧链路）。只认 `today/<date>.html`：日期先用正则卡住，
 * 再 `basename` 兜一次，路径穿不出去。
 * @returns 文件内容；文件不存在或读不了返回 null。
 */
async function readToday(root, date) {
  if (!DATE.test(date)) return null
  const { join, basename } = await import('node:path')
  return await readSmall(join(root, TODAY_DIR, basename(date) + '.html'))
}

/**
 * 历史：扫 `today/` 里的 `<日期>.json`，只留比今天早、且真有卡的日期。
 * 日期是零填充的，字符串比较就是日历序；倒序取前 `HISTORY_LIMIT` 天。
 * @param {string} today 今天的 `YYYY-MM-DD`，它自己不算历史。
 */
async function listHistory(root, today) {
  const { readdir } = await import('node:fs/promises')
  const { join } = await import('node:path')
  let names
  try {
    names = await readdir(join(root, TODAY_DIR))
  } catch {
    return []
  }
  const days = []
  for (const name of names) {
    const match = DAY_FILE.exec(name)
    if (match === null || match[1] >= today) continue
    days.push(match[1])
  }
  days.sort((left, right) => (left < right ? 1 : -1))
  const history = []
  for (const date of days) {
    if (history.length >= HISTORY_LIMIT) break
    const cards = await readCards(root, date)
    if (cards.length > 0) history.push({ date, cards })
  }
  return history
}

/**
 * 月视图：`today/` 与 `daily/` 两个目录里该月的日期，逐日只给计数与存在性。
 *
 * 一个日期出现在任一侧就算一天（有卡没简报、有简报没卡都是真实的一天）。
 * `brief` 是「那天有没有能交给右栏的产物」，不是「有没有文件」——坏文件洗不出来
 * 就是 false，和 `/today` 的 brief 是同一把尺子。正文一律不出去：月视图只画点，
 * 要看内容走 `/today?date=`。
 * @param {string} month `YYYY-MM`，调用方已用 `MONTH` 卡过。
 * @returns {Promise<{date: string, cards: number, attention: number, digest: number, brief: boolean, warn: number}[]>}
 */
async function listDays(root, month) {
  const { readdir } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const prefix = month + '-'
  const dates = new Set()
  for (const dir of [TODAY_DIR, 'daily']) {
    let names
    try {
      names = await readdir(join(root, dir))
    } catch {
      continue /* 目录还没有：那个目录这一个月就是空，不是错误。 */
    }
    for (const name of names) {
      const match = DAY_FILE.exec(name)
      if (match === null || !match[1].startsWith(prefix)) continue
      dates.add(match[1])
    }
  }
  /* 零填充日期串排序就是日历序；一天两个小文件并发读，一个月最多三十来天。 */
  return await Promise.all([...dates].sort().map(async (date) => {
    const [cards, brief] = await Promise.all([readCards(root, date), readBrief(root, date)])
    return {
      date,
      cards: cards.length,
      attention: brief?.attention.length ?? 0,
      digest: brief?.digest.length ?? 0,
      brief: brief !== null,
      warn: brief?.warnings.length ?? 0,
    }
  }))
}

/**
 * 挂上「今天的界面」接口与个人助手作业。
 * @param ctx - Cordis 上下文。
 */
export function apply(ctx) {
  const logger = ctx.logger('daily')
  ctx.inject(['webServer', 'connection'], scope => {
    /* 看板工具挂在 webServer 这条注入之下：宿主对外仍然只有 webServer / connection 两个依赖，
       工具本身只额外要一个 agents；没有 agents（最小假件、别的 harness）就不挂，不炸装配。 */
    scope.inject?.(['agents'], agentScope => {
      agentScope.effect(() => {
        const registration = bindBoardTool({ ctx: agentScope, agents: agentScope.get('agents'), root: home })
        logger.info(`工作看板工具已挂到 ${registration.bound()} 个会话`)
        return () => registration.dispose()
      }, 'daily: work board tool')
    })
    const server = scope.get('webServer')
    /* 作业只读六源、只写自己的两个目录；origin 用来向宿主自己问 person 工单。 */
    const search = createBackgroundSearch(scope)
    const collectConversations = (started, timeZone) => recentConversations(scope, started, timeZone)
    /* 固定管线：只在 agent 基础设施不可用时退回（抓取 → 抽正文 → 模型翻译 → 编辑 → 她的简报）。 */
    const legacyWorker = async input => runBriefingWorker({
      ...input, search,
      /* 新闻正文优先复用宿主的网页抓取服务（代理、凭据与 URL 校验都留在 DSH 里）；
         宿主抓不到（跨源跳转 apex→www 会被拒等）时 fetchNewsPage 会直连兜底一次。 */
      fetchPage: (url, signal) => fetchNewsPage(url, signal, { web: scope.get('web') }),
      conversations: await collectConversations(input.started, input.timeZone),
      /* 旧 user-insight 已移除：只保留配置里的显式主题。 */
      insight: () => null,
      selection: scope.get('agentDefaultModel')?.currentSelection?.(),
      stream: request => scope.get('llm').stream(request),
    })
    /* 2026-12-17 起：每日简报由 Superagent 主会话派出的子 agent 来跑；主编还可以再派
       自己的子 agent（最多两层）。完成后 Subagent 的 settlement 消息自动回到主会话。 */
    const dailyAgents = createDailyAgentRunner({
      scope, root: home, logger,
      conversations: collectConversations,
      fallback: legacyWorker,
    })
    scope.effect?.(() => () => { void dailyAgents.dispose() }, 'daily: news agent preset')
    const stopAgentCreated = scope.on?.('agent/created', ({ agent }) => dailyAgents.bindAgent(agent))
    if (typeof stopAgentCreated === 'function') {
      scope.effect?.(() => stopAgentCreated, 'daily: news agent publish tool')
    }
    const job = createJob({
      root: () => home(),
      sources: { collect },
      worker: dailyAgents.worker,
      /* 2026-12-21：「需要注意」由可复用的无痕副手（dailyDeputy / worker-daily-deputy）统一接管；
         未挂载副手时由 createJob 静默退回零模型规则扫描，不再走冗余的 attentionWorker。 */
      deputy: () => scope.get('dailyDeputy'),
      origin: () => {
        try {
          return typeof server?.getOrigin === 'function' ? server.getOrigin() : null
        } catch {
          return null
        }
      },
      log: (message) => logger.info(message),
      warn: (message) => logger.warn(message),
    })
    startDailyJob(ctx, { async tick() {
      const root = home()
      await job.tick()
      if (root) {
        const now = Date.now()
        let timeZone = 'Asia/Shanghai'
        try {
          const { config } = await readConfig(root)
          timeZone = config.timeZone
          await observeDesktop({ root, now, timeZone })
        } catch (error) {
          logger.warn('桌面观察入 inbox 失败：' + String(error?.message ?? error))
        }
        /* 2026-12-19：把最近的日记（昨天对话摘要）与昨天真人的对话摘录送进 inbox，
           副手才有提炼用户偏好的素材（只搬素材，不调模型）。 */
        try {
          await observeConversation({
            root, now, timeZone,
            loadConversations: (targetDate) => recentConversationsForDate(scope, targetDate, timeZone),
          })
        } catch (error) {
          logger.warn('对话素材入 inbox 失败：' + String(error?.message ?? error))
        }
      }
    } })

    scope.effect(() => server.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: async (req, res) => {
        if (!allowedHost(req.headers.host)) return failure(res, 403, '只接受本机访问')
        if (req.method !== 'GET' && !sameOrigin(req)) return failure(res, 403, '跨站请求被拒绝')

        const connection = scope.get('connection')
        const rejection = typeof connection?.requestRejection === 'function' ? connection.requestRejection(req) : undefined
        if (rejection !== undefined && rejection !== null && rejection !== false) {
          return failure(res, typeof rejection === 'number' ? rejection : 403, '会话未通过验证')
        }

        const root = home()
        if (root === null) return failure(res, 503, 'DSH_HOME 未设置，找不到 today 目录')

        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        try {
          if (url.pathname === `${API_PREFIX}/today` && req.method === 'GET') {
            const date = String(url.searchParams.get('date') ?? '')
            if (!DATE.test(date)) return failure(res, 400, 'date 要写成 YYYY-MM-DD')
            /* 三个都在同一天目录里读，互不阻塞；没有内容就是空，不当成错误刷日志。 */
            const [cards, news, learn, diary, html, history, brief, status, configInfo] = await Promise.all([
              readCards(root, date),
              readSectionCards(root, date, 'news'),
              readSectionCards(root, date, 'learn'),
              readDiary(root, date),
              readToday(root, date),
              listHistory(root, date),
              readBrief(root, date),
              job.status(),
              readConfig(root),
            ])
            const config = configInfo.config
            const digestDate = status.digest?.lastDigestAt
              ? localDate(status.digest.lastDigestAt, config.timeZone)
              : null
            const lastDigest = digestDate && digestDate < date && !brief?.digestRanAt
              ? await readBrief(root, digestDate) : null
            const digest = lastDigest?.digestRanAt
              ? { digest: lastDigest.digest, digestRanAt: lastDigest.digestRanAt }
              : {}
            /* 今天这期还没写时，把更早最近一期一起交给右栏；右栏只在「今天」用。
               路由不判断客户端本地日期，只做「缺这一天的分区 → 找上一期」这一件事。 */
            const [previousNews, previousLearn] = await Promise.all([
              news.present ? null : readPreviousSection(root, date, 'news'),
              learn.present ? null : readPreviousSection(root, date, 'learn'),
            ])
            send(res, 200, {
              ok: true, date, cards, news: news.cards, learn: learn.cards, diary,
              channels: { brief: cards.length, news: news.cards.length, learn: learn.cards.length },
              sections: { news: { present: news.present, count: news.cards.length }, learn: { present: learn.present, count: learn.cards.length } },
              html, history,
              fallback: { news: previousNews, learn: previousLearn },
              schedule: {
                running: status.digest?.running === true,
                nextAt: typeof status.digest?.nextAt === 'string' ? status.digest.nextAt : null,
                at: config.digest.at,
                days: config.digest.days,
                timeZone: config.timeZone,
                enabled: config.enabled === true,
                paused: status.digest?.paused === true,
              },
              brief: brief || lastDigest || status.digest?.lastError
                ? { ...brief, ...digest, digestError: status.digest?.attemptDate === date ? status.digest.lastError : null }
                : null,
            })
            return
          }

          if (url.pathname === `${API_PREFIX}/days` && req.method === 'GET') {
            const month = String(url.searchParams.get('month') ?? '')
            if (!MONTH.test(month)) return failure(res, 400, 'month 要写成 YYYY-MM')
            send(res, 200, { ok: true, month, days: await listDays(root, month) })
            return
          }

          if (url.pathname === `${API_PREFIX}/config` && req.method === 'GET') {
            const { config, problems, present } = await readConfig(root)
            send(res, 200, { ok: true, config, problems, present })
            return
          }

          if (url.pathname === `${API_PREFIX}/config` && req.method === 'PUT') {
            let parsed
            try {
              parsed = JSON.parse(await readBody(req))
            } catch (error) {
              return failure(res, 400, `配置不是合法 JSON：${error?.message ?? error}`)
            }
            const saved = await writeConfig(root, parsed)
            if (!saved.ok) return send(res, 400, { ok: false, problems: saved.problems, config: saved.config })
            logger.info('个人助手配置已保存，下次扫描生效')
            send(res, 200, { ok: true, config: saved.config, problems: [] })
            return
          }

          if (url.pathname === `${API_PREFIX}/status` && req.method === 'GET') {
            const [status, memory] = await Promise.all([job.status(), memorySummary(root)])
            send(res, 200, { ok: true, status, memory })
            return
          }

          if (url.pathname === API_PREFIX + '/diary' && req.method === 'GET') {
            const last = Number(url.searchParams.get('last') ?? 30)
            const entries = await listDiary(root, Number.isFinite(last) ? last : 30)
            send(res, 200, { ok: true, entries })
            return
          }

          if (url.pathname === API_PREFIX + '/facts' && req.method === 'GET') {
            const facts = await readFacts(root)
            const feedback = await readFactsFeedback(root)
            send(res, 200, { ok: true, facts, feedback })
            return
          }

          if (url.pathname === API_PREFIX + '/facts' && req.method === 'POST') {
            let body
            try { body = JSON.parse(await readBody(req)) }
            catch { return failure(res, 400, '请求体不是合法 JSON') }
            let result
            try { result = await applyFactAction(root, { action: body?.action, id: body?.id }) }
            catch (error) { return failure(res, 400, String(error?.message ?? error)) }
            if (result.ok !== true) return failure(res, 404, '事实已不存在')
            return send(res, 200, result)
          }

          if (url.pathname === API_PREFIX + '/profile' && req.method === 'GET') {
            const profile = await readProfile(root)
            const { active, expired } = activeProfile(profile)
            send(res, 200, { ok: true, profile, active, expired })
            return
          }

          if (url.pathname === API_PREFIX + '/profile' && req.method === 'PUT') {
            let parsed
            try {
              parsed = JSON.parse(await readBody(req))
            } catch (error) {
              return failure(res, 400, `画像不是合法 JSON：${error?.message ?? error}`)
            }
            const saved = await writeProfile(root, parsed)
            if (!saved.ok) return send(res, 400, { ok: false, problems: saved.problems })
            logger.info('用户画像已保存，下次每日新闻与需要注意会使用')
            send(res, 200, { ok: true, profile: saved.profile, active: saved.active, expired: saved.expired })
            return
          }

          if (url.pathname === API_PREFIX + '/inbox' && req.method === 'GET') {
            const date = String(url.searchParams.get('date') ?? '')
            if (date !== '' && !DATE.test(date)) return failure(res, 400, 'date 要写成 YYYY-MM-DD')
            const inbox = await readInbox(root, date === '' ? undefined : date)
            send(res, 200, { ok: true, ...inbox })
            return
          }

          if (url.pathname === API_PREFIX + '/inbox' && req.method === 'POST') {
            let body
            try { body = JSON.parse(await readBody(req)) }
            catch { return failure(res, 400, '请求体不是合法 JSON') }
            const date = String(body?.date ?? '')
            if (!DATE.test(date)) return failure(res, 400, 'date 要写成 YYYY-MM-DD')
            if (typeof body?.id !== 'string' && typeof body?.ref !== 'string') return failure(res, 400, '要指定 id 或 ref')
            const removed = await removeInbox(root, {
              date, id: body.id, ref: body.ref,
              reason: typeof body.reason === 'string' ? body.reason : 'processed',
            })
            send(res, 200, { ok: true, ...removed })
            return
          }

          if (url.pathname === API_PREFIX + '/ignore' && req.method === 'POST') {
            let body
            try { body = JSON.parse(await readBody(req)) }
            catch { return failure(res, 400, '请求体不是合法 JSON') }
            const key = body?.key
            if (typeof key !== 'string' || key.trim() === '' || key.length > 160) return failure(res, 400, '无效的条目编号')
            try {
              const added = await addIgnored(root, key, {
                title: typeof body?.title === 'string' ? body.title : '',
                body: typeof body?.body === 'string' ? body.body : '',
                sourceType: typeof body?.sourceType === 'string' ? body.sourceType : '',
              })
              if (!added) return failure(res, 500, '忽略清单没写成')
            } catch {
              return failure(res, 500, '忽略清单没写成')
            }
            return send(res, 200, { ok: true })
          }

          /* 「已忽略」入口：列出被忽略的条目（带标题/正文快照；旧清单从最近产物里找回），供恢复用。 */
          if (url.pathname === API_PREFIX + '/ignored' && req.method === 'GET') {
            try {
              return send(res, 200, { ok: true, items: await readIgnoredEntries(root) })
            } catch {
              return failure(res, 500, '忽略清单读不到')
            }
          }

          /* 从忽略清单里恢复一条：删 key 后 Today 的下一轮读取就会重新显示它。 */
          if (url.pathname === API_PREFIX + '/unignore' && req.method === 'POST') {
            let body
            try { body = JSON.parse(await readBody(req)) }
            catch { return failure(res, 400, '请求体不是合法 JSON') }
            const key = body?.key
            if (typeof key !== 'string' || key.trim() === '' || key.length > 160) return failure(res, 400, '无效的条目编号')
            let removed = false
            try { removed = await removeIgnored(root, key) } catch { return failure(res, 500, '忽略清单没写成') }
            return send(res, 200, { ok: true, removed })
          }

          if (url.pathname === API_PREFIX + '/run' && req.method === 'POST') {
            let kind = 'scan'
            const body = await readBody(req)
            if (body.trim() !== '') {
              try {
                const parsed = JSON.parse(body)
                if (typeof parsed?.kind === 'string') kind = parsed.kind
              } catch {
                return failure(res, 400, '请求体不是合法 JSON')
              }
            }
            if (kind === 'digest') {
              /* 2026-12-17 起：手动点「生成简报」不再等 worker 跑完——一句话回「已派给 agent」，
                 digest 在后台跑，完成后子 agent 的结算消息会自动回到主会话，由主会话告诉用户。 */
              /* 没有兴趣主题也照常派给 agent：worker 会拉 Hacker News 热榜兜底，不再用
                 no-topics 把无主题挡在门外（2026-12-18）。 */
              const current = await job.status()
              if (current.digest?.running === true) {
                return send(res, 200, { ok: true, dispatched: true, running: true, message: '每日简报已经在生成中，完成后主会话会通知你。' })
              }
              void job.digest({ force: true }).then((result) => {
                if (result?.ok !== true) logger.warn('手动生成简报没跑成：' + String(result?.message ?? result?.skipped ?? '未知原因'))
              }).catch((error) => logger.warn('手动生成简报失败：' + String(error?.message ?? error)))
              return send(res, 200, { ok: true, dispatched: true, message: '已派给 agent，完成后主会话会通知你。' })
            }
            if (kind !== 'scan') return failure(res, 400, `不认识的 kind：${kind}`)
            /* 2026-12-18 起：需要注意 也由 agent 挑，scan 可能要几十秒；手动「梳理一次」先回一句，
               结果落盘后页面刷新能看到。 */
            const scanStatus = await job.status()
            if (scanStatus.running === true) {
              return send(res, 200, { ok: true, dispatched: true, running: true, message: '上一轮梳理还在跑，稍等一会儿再点。' })
            }
            void job.scan({ force: true, trigger: 'manual' }).then((result) => {
              if (result?.ok !== true) logger.warn('手动梳理没跑成：' + String(result?.skipped ?? '未知原因'))
            }).catch((error) => logger.warn('手动梳理失败：' + String(error?.message ?? error)))
            return send(res, 200, { ok: true, dispatched: true, message: '已派给 agent，整理好后会显示在「需要注意」。' })
          }

          if (url.pathname === `${API_PREFIX}/boards` && req.method === 'GET') {
            const goalId = String(url.searchParams.get('goalId') ?? '')
            const read = await readBoard(root, goalId)
            if (read.ok !== true) {
              return send(res, read.code === 'invalid_input' ? 400 : 503, read)
            }
            return send(res, 200, { ok: true, board: read.board, persisted: read.persisted })
          }

          if (url.pathname === `${API_PREFIX}/boards` && req.method === 'POST') {
            let parsed
            try {
              parsed = JSON.parse(await readBody(req, BOARD_MAX_BODY_BYTES))
            } catch (error) {
              return send(res, 400, {
                ok: false, code: 'invalid_input',
                message: `看板请求体读不了：${error?.message ?? String(error)}`,
              })
            }
            const saved = await saveBoard(root, parsed)
            if (saved.ok !== true) {
              const status = saved.code === 'version_conflict' ? 409 : saved.code === 'dependency_missing' ? 503 : 400
              return send(res, status, saved)
            }
            return send(res, 200, { ok: true, board: saved.board, created: saved.created })
          }

          failure(res, 404, '没有这个操作')
        } catch (error) {
          logger.warn(`daily api failed: ${error?.message ?? error}`)
          failure(res, 500, String(error?.message ?? error))
        }
      },
    }), 'daily: today api')
  })
}

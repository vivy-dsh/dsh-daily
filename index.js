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

import { createJob, startDailyJob, localDate, readBrief, readConfig, writeConfig } from './job.js'
import { runBriefingWorker } from './briefing-worker.js'
import { createUserInsight, editUserInsight, readUserInsight } from './user-insight.js'
import { bindUserInsightTool } from './user-insight-tool.js'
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
    const job = createJob({
      root: () => home(),
      sources: { collect },
      hasPersonalSources: () => typeof scope.get('googleBriefing')?.availability === 'function',
      worker: input => runBriefingWorker({
        ...input, search, google: scope.get('googleBriefing'),
        /* 只读偏好投影的输入：有效洞察与被否定的观察（同一份文件）。 */
        insight: () => readUserInsight(home()),
        selection: scope.get('agentDefaultModel')?.currentSelection?.(),
        stream: request => scope.get('llm').stream(request),
      }),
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
    const insight = createUserInsight({
      root: () => home(), readConfig,
      ready: () => scope.get('laputaOnboarding')?.ready?.() ?? true,
      workspaces: () => scope.get('workspaceRegistry')?.list?.() ?? [],
      google: () => scope.get('googleUserInsight'),
      edit: (evidence, signal) => editUserInsight(evidence, signal,
        scope.get('agentDefaultModel')?.currentSelection?.(), request => scope.get('llm').stream(request)),
    })
    let insightTool
    scope.inject?.(['agents', 'orchestrator'], toolScope => {
      toolScope.effect(() => {
        const runtime = toolScope.get('orchestrator')
        const registration = bindUserInsightTool({
          ctx: toolScope, agents: toolScope.get('agents'), masterId: () => runtime.masterId,
          async permitted() {
            const root = home()
            if (!root) return false
            const { config } = await readConfig(root)
            return config.enabled && config.userInsight.allowMainSession
          },
          async run(callerSignal) {
            const result = await insight.tick({ manual: true, callerSignal })
            return result.ok ? { ...result, observations: (await insight.status())?.items ?? [] } : result
          },
        })
        insightTool = registration
        return () => { if (insightTool === registration) insightTool = undefined; registration.dispose() }
      }, 'daily: Superagent main insight tool')
    })
    startDailyJob(ctx, { async tick() {
      await Promise.all([job.tick(), insight.tick()])
    } })
    scope.effect(() => () => insight.cancel(), 'daily: user insight cancellation')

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
            const [cards, html, history, brief, status] = await Promise.all([
              readCards(root, date),
              readToday(root, date),
              listHistory(root, date),
              readBrief(root, date),
              job.status(),
            ])
            const digestDate = status.digest?.lastDigestAt
              ? localDate(status.digest.lastDigestAt, (await readConfig(root)).config.timeZone)
              : null
            const lastDigest = digestDate && digestDate < date && !brief?.digestRanAt
              ? await readBrief(root, digestDate) : null
            const digest = lastDigest?.digestRanAt
              ? { digest: lastDigest.digest, digestRanAt: lastDigest.digestRanAt }
              : {}
            send(res, 200, { ok: true, date, cards, html, history,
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
            const saved = await insight.configure(() => writeConfig(root, parsed))
            if (!saved.ok) return send(res, 400, { ok: false, problems: saved.problems, config: saved.config })
            logger.info('个人助手配置已保存，下次扫描生效')
            await insightTool?.refresh().catch(() => logger.warn('了解用户工具暂时无法更新'))
            void insight.tick()
            send(res, 200, { ok: true, config: saved.config, problems: [] })
            return
          }

          if (url.pathname === `${API_PREFIX}/status` && req.method === 'GET') {
            const [status, memory, userInsight] = await Promise.all([job.status(), memorySummary(root), insight.status()])
            send(res, 200, { ok: true, status: { ...status, userInsight: {
              ...userInsight, mainSessionToolVisible: insightTool?.visible() ?? false,
            } }, memory })
            return
          }

          if (url.pathname === API_PREFIX + '/user-insight/dismiss' && req.method === 'POST') {
            let id
            try { id = JSON.parse(await readBody(req))?.id }
            catch { return failure(res, 400, '请求体不是合法 JSON') }
            if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return failure(res, 400, '无效的观察编号')
            if (!await insight.dismiss(id)) return failure(res, 404, '观察已不存在')
            return send(res, 200, { ok: true })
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
              const result = await job.digest({ force: true })
              if (!result.ok) {
                const message = result.message ?? (result.skipped === 'no-topics' ? '请先连接 Google 或保存兴趣主题' : '暂时无法生成简报')
                return send(res, 200, { ok: false, skipped: result.skipped, message })
              }
              return send(res, 200, {
                ok: true, digest: result.brief.digest.length,
                attention: result.brief.workerAttention?.length ?? 0, warnings: result.brief.workerWarnings?.length ?? 0,
              })
            }
            if (kind !== 'scan') return failure(res, 400, `不认识的 kind：${kind}`)
            const result = await job.scan({ force: true, trigger: 'manual' })
            if (result.ok !== true) return send(res, 200, { ok: false, skipped: result.skipped ?? 'unknown' })
            send(res, 200, {
              ok: true,
              ranAt: result.brief.ranAt,
              attention: result.brief.attention.length,
              warnings: result.brief.warnings.length,
            })
            return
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

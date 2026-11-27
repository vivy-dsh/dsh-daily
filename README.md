# dsh-daily

DIVA 的「日常」工作台，外加一个跑在后台的「个人助手」。

- 左栏连接 Superagent 主会话；右栏是 Today、工作、任务、悄悄话四个页签。
- 「个人助手」是 VIVY工具 里的第二个入口：面板管配置，后台按间隔只读扫六路数据源，把「需要注意的事」写进 `$DSH_HOME/daily/<YYYY-MM-DD>.json`，Today 页最上面读它。
- 一期不调模型：没有摘要、没有「想了解」。面板上的每日简报设置先存着，二期才接。

插件使用宿主的 React 与 ModuleLoader，不需要单独构建。

## 当前行为

- 左栏显示主会话消息、发送输入并显示工具过程；「新建聊天」只折叠当前历史，不创建另一条模型会话。真正初始化主会话由独立插件 `dsh-superagent-reset` 负责。
- 消息里的 `dsh-ui` 围栏使用本地 genui 子集渲染，其余文字支持 Markdown。`FREE_HTML_UI=false`，自由 HTML 围栏保留为文字。
- Today 从 `$DSH_HOME/today/<YYYY-MM-DD>.json` 读取卡片，并按日期展示历史；无数据时显示空态。
- Today 最上面是「需要注意」「想了解」两区，数据来自个人助手产物；三态分明：没跑过 / 跑了没东西 / 跑挂了。
- 任务页目前没有真实任务数据源，显示空态；悄悄话保留占位内容。不会提供演示天气、推荐或虚构任务。
- 页面里的 genui 子集用于展示；卡片按钮没有调用宿主动作的通道。

## 前端样式与页签

- 整套视觉由 `.dl` 根上的 CSS 变量驱动，token 定义在 `client.js:135`：暖纸底（`--dl-canvas/--dl-paper`）+ 赤陶强调（`--dl-accent: #c96442`），正文标尺 `--dl-fs-body: 14.5px`，行高 1.62。
- 深色不另写一套主题，用 `body[data-ds-dark-theme] .dl{…}`（`client.js:636`）覆写同一组变量。
- 页面组件类：`.dl-btn--accent/--secondary/--ghost/--danger/--compact`、`.dl-kbd`、`.dl-switch`、`.dl-sec`、`.dl-tab-count`、`.dl-dialog` 家族、`.dl-toasts` 家族。内部组件 `Dialog`/`ToastHost`/`pushToast`/`Segmented`（`client.js:677-744`）已定义，尚无调用点。
- 右栏页签按 `TABS`（`client.js:4774-4779`）渲染为四个：Today、工作、任务、悄悄话。
- 宽度 ≤680 时 `.dl-app[data-pane]` 切单栏：`chat` 只显示左栏、`ctx` 只显示右栏（`client.js:627-629`）。

## 今日卡文件

```json
{
  "cards": [
    {
      "title": "工作结果",
      "body": "已完成的变化与验证。",
      "nodes": [{ "type": "badge", "label": "已验证" }]
    }
  ]
}
```

卡片需要标题，可带正文或 `nodes`。旧的标题加正文格式继续有效。`nodes` 最多 40 个节点、6 层，每个字符串最多 2000 字符；不合规的树会使整张卡被丢弃。未知节点类型交给渲染器处理。

宿主同时保留旧的 `.html` 读取接口，但自由 HTML 开关关闭时不会把整页 HTML 渲成 iframe。JSON 是当前主路径。

## 个人助手

### 文件

| 路径 | 谁写 | 内容 |
| --- | --- | --- |
| `$DSH_HOME/daily/config.json` | 面板（`PUT /dsh-daily/api/config`） | 开关、时区、扫描间隔、六路源开关、简报设置、失败阈值、保留天数、仓库根 |
| `$DSH_HOME/daily/state.json` | 作业 | 上次扫描时刻、连续失败次数、是否暂停、上次错误 |
| `$DSH_HOME/daily/<日期>.json` | 作业 | 当天产物：`{ranAt, attention[], digest[], warnings[], error?}` |
| `$DSH_HOME/today/<日期>.json` | 别的 worker | 今日卡，本插件只读；个人助手不碰它 |

产物只留白名单字段，`title` 截 120、`why` 截 240、`evidence` 截 200；attention 最多 40 条，warnings 最多 12 条，digest 一期恒为空。ticket 的 `prompt` 与 TODOLIST 的 `Scope` 永不进产物。

### 六路只读数据源

| 类型 | 读什么 | 读不到时 |
| --- | --- | --- |
| `todolist` | `TODOLIST.md` 的 `## NOW` 块，未完成粗体条目 | 目录里没有这个文件 → 一条 warning |
| `tickets` | `GET /orchestrator/api/tickets?state=person&limit=100` | 非 200 或连不上 → warning，不当 0 条 |
| `proposals` | `evolution/evolution.db` 里每个提案的最新版本，`proposed`/`validated` | 库没建 → 「提案库还没建（没跑过 Dream）」 |
| `schedules` | `storages/schedule.json`，`active` 且 48 小时内到期 | 文件缺/空 → warning |
| `todos` | `storages/session_projcache/sessions/*.json` 里 `in_progress` 的会话待办 | 读不了的会话计数进 warning |
| `goals` | 同上，`active`/`paused`/`blocked` 的会话目标（默认关） | 同上 |

所有源都是只读；不写别人的状态，不递归扫 `.artifacts`。

### 失败语义

- 扫描成功：`consecutiveFailures` 归零，`paused` 归 false。
- 扫描失败：记一次，`lastError` 写原因；连续 3 次（可配 1–10）后 `paused=true`，定时 tick 只回 `skipped: 'paused'`，**不重试**。
- 面板上的「立即扫描一次」是明示动作：绕过「关着」与「暂停」，但不绕过单飞（上一轮没跑完就回 `busy`）。
- 定时 tick 每分钟问一次「到点没有」，到点才真扫；启动时先跑一次。

### HTTP（都挂在 `/dsh-daily/api` 前缀，同源/本地校验沿用 Today 那套）

| 方法与路径 | 作用 |
| --- | --- |
| `GET /today?date=YYYY-MM-DD` | 今日卡 + 历史 + `brief`（个人助手产物，可能为 `null`） |
| `GET /days?month=YYYY-MM` | 只读月视图：`{ok, month, days:[{date, cards, attention, digest, brief, warn}]}` |
| `GET /config` | `{ok, config, problems, present}` |
| `PUT /config` | 校验后原子落盘；越界回 400 + `problems`，一个字节都不写 |
| `GET /status` | `{ok, status, memory}`；`memory` 只读（记忆卡条数、上次 recap、自动召回开关） |
| `POST /run` | `{kind:'scan'}` 立刻扫一次；`{kind:'digest'}` 一期回 501 |

`/days`（`index.js:469-474`，实现 `index.js:327-357`）只有计数与存在性，不出正文：日期取自 `today/` 与 `daily/` 两个目录里的 `<YYYY-MM-DD>.json`，目录不存在就当那个月没日子；`cards` 是卡片张数，`attention`/`digest`/`warn` 是个人助手产物里对应数组的长度，`brief` 是「那天洗得出产物」的布尔值。要看内容仍走 `/today?date=`。`month` 不匹配 `YYYY-MM` 回 400；其他非法路径回 404。守卫与 503/500 沿用外层 handler，与该前缀下其他路由一致。右栏月历还没消费这条路由（`client.js` 里暂无 `/days` 调用）。

宿主路由改动要重启才生效：没重启的进程对新路径回 404（`没有这个操作`）；此时客户端只能继续用 `/today`。

配置保存后下一次 tick 生效，不用重启；改代码才要重启。

## 接线与文件

在 diva-dsh 中，本插件是独立 Git 子模块，`scripts/lib/component-setup.mjs` 已登记包名。停服后运行 `npm run setup:components` 注册，再启动宿主；genui 的工具与教学来自第三方包，首次安装还需运行 `npm run setup:third-party`。

| 文件 | 用途 |
| --- | --- |
| `index.js` | 宿主路由：今日卡/历史、月视图、配置、状态、立刻扫 |
| `job.js` | 个人助手作业层：配置校验、状态、到点判定、产物读写、保留期清理、定时器 |
| `sources.js` | 六路只读扫描与产物条目（severity/证据行号/截断） |
| `client.js` | 工作台、消息显示、Markdown 与 genui 子集渲染、个人助手面板 |
| `cordis.patch.yml` | bundle 注册 |
| `VENDORED-genui.md` | genui 来源、版权、MIT 许可全文与同步说明 |

客户端改动需要刷新页面，宿主路由改动需要重启。genui 子集的许可与来源说明必须随源码分发。

## 验证

在 diva-dsh 根目录运行：

```powershell
node --test --test-isolation=none tests/daily-client.test.mjs tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs
```

`--test-isolation=none` 是给本机沙箱用的（子进程 spawn 被拒），普通机器直接 `node --test ...` 即可。这些用例覆盖渲染、卡片校验、旧格式兼容、配置校验与原子写、到点判定、失败暂停、六路源的读不到语义与路由边界。

仍未由自动化覆盖、需要运行期验收的：真实宿主重启后左栏分组是否把「个人助手」放进 VIVY工具、面板在 1280/680 窄窗下的排版、以及 worker 自动产出链路。


### 后台搜索与 DeepSeek 登录

每日简报使用现有搜索设置和 DSH 原生搜索提供器，并显式通过 deepseekAccount.resolveToken(实际端点) 复用登录账号；不依赖存活聊天会话，也不复制账号 token 到配置。账号不为该端点提供凭据时，仍遵循原生 API Key 认证和错误处理。源码启动器通过 DIVA_DSH_SEARCH_MESSAGES_MODULE / DIVA_DSH_SEARCH_API_MODULE 指向现有构建模块；支持包解析的部署可直接使用 DSH 包。

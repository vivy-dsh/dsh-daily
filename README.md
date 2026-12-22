# dsh-daily

DIVA 的「日常」工作台，外加一个跑在后台的「个人助手」。

- 左栏连接 Superagent 主会话；右栏是 Today、工作、生活、关于她四个页签（2026-12-10 信息架构：任务整页压成窄栏搬进「关于她」，悄悄话只剩指路；2026-12-11 生活页接上目标 / 持久化 / 待办，2026-12-22 补提醒，日记按天分卡）。
- 「个人助手」是 VIVY工具 里的第二个入口：面板管配置，也管悄悄话（消息流、依据、接受/忽略、写作规则、最近处理）；后台按间隔只读扫四类数据源（tickets / proposals / schedules / goals），把「需要注意的事」写进 `$DSH_HOME/daily/<YYYY-MM-DD>.json`，Today 页最上面读它。
- 一期不调模型：没有摘要、没有「想了解」。面板上的每日简报设置先存着，二期才接。

插件使用宿主的 React 与 ModuleLoader，不需要单独构建。

## 开发者模式

2026-12-17 起，`<html data-diva-developer-mode="off">` 不再让日常隐藏「工作」页签或
「关于她 › 任务」栏，也不过滤 Today 的工作类 attention 与 `domain: work` 待办；宿主
`job.js` 的 `scan` 照常采集 tickets / proposals / schedules / goals。开关只保留
项目指引闸门，设计见 [`docs/companion-developer-mode.md`](../../docs/companion-developer-mode.md)。

## 当前行为

- 左栏显示主会话消息、发送输入并显示工具过程；「新建聊天」只折叠当前历史，不创建另一条模型会话。真正初始化主会话由独立插件 `dsh-superagent-reset` 负责。
- 消息里的 `dsh-ui` 围栏使用本地 genui 子集渲染，其余文字支持 Markdown。`FREE_HTML_UI=false`，自由 HTML 围栏保留为文字。
- Today 从 `$DSH_HOME/today/<YYYY-MM-DD>.json` 读取卡片，并按日期展示历史；无数据时显示空态。
- 日期条可前后翻日；月历（「日程概括与历史回溯」）能按月、按年前后翻阅任意年月（`‹‹ ‹ 月份 › ››`，相邻月的灰格也可点），选中某日就把它提升成 Today 的当前日期；「更早的记录」只带最近 14 天，展开后另有一行「翻月历看更早的日期」。
- Today 最上面是「需要注意」「想了解」两区，数据来自个人助手产物；三态分明：没跑过 / 跑了没东西 / 跑挂了。
- 关于她 › 任务接个人助手宿主半边（`/dsh-assistant/api/state` 的 `schedules`，详见[关于她：任务与为你推荐](#关于她任务与为你推荐)）；没有数据时是安静空态。不会提供演示天气、推荐或虚构任务。
- 关于她 › 悄悄话 2026-12-10 起只剩一句指路：内容整页在「个人助手」（详见[悄悄话搬到个人助手](#悄悄话搬到个人助手2026-12-10)）；日记读 `$DSH_HOME/daily/diary/<日期>.json`，最近 30 天按日期倒序，一天一张卡、日期写在卡头。
- 生活页 2026-12-11 实装，2026-12-22 补提醒：想法列表（生活目标 + 「其他想法」）→ 想法详情「持久化 / 待办 / 提醒」三段；数据走 `/dsh-assistant/api/state` 的 goals / persists / todos / schedules，按 `domain: 'life'` 分组，不另开一套存储。提醒段只读列出挂在该目标下的 `kind:'reminder'` 安排，增删改仍在「关于她 › 任务」。
- 工作页是「每个目标一块看板」：顶部胶囊切目标（epic），看板默认四列「待办 / 进行中 / 持久化 / 已完成」（story），支持看板 / 卡片两种视图、添加分区、加/改/移/删卡片、从页面新建目标；聊天里也能用 `daily_board` 工具做同一套动作。看板文件只存布局（`$DSH_HOME/daily/boards/<goalId>.json`），卡片在个人助手的待办 / 持久化库里，与目标引擎分开（详见[工作页与看板](#工作页与看板)）。
- 2026-12-22 起按目标域分页：工作页只显示 `domain:'work'`（或旧记录无 domain）的目标，生活页只显示 life；任务详情的「关联目标」按目标域跳到工作页或生活页。生活目标的提醒挂在该目标下，在生活页想法详情只读列出（管理仍在任务页）。
- 2026-12-12 起工作页按项目管：卡片带 `lane`（要你 / 待批 / agent 自己办）、`priority`（高 / 普通 / 低）、`dueAt`；卡面直接画徽章，编辑器能改三样。Today「需要注意」最多展开 6 条待办（其余留在工作页并照实报数），审批项的「同意开工」转 doing + agent，不把卡标成做完；工作页卡片另有「放下这条」（dismiss，档案保留）与「删除卡片」两条不同的路。
- 2026-12-13 起工作页的排版：卡片编辑器进**遮罩层独立卡片**（不再挤在 230px 列里，点遮罩/Esc/× 回原卡）；左栏对话与右栏台账之间**可拖 7px 分隔条**（双击回 50/50，比例存 `dl.split.ratio`，≤760 单列隐藏）；看板字号整体收小一档；底部**横向滚动条常驻**，看板高度固定在台账内，列区自己纵向滚。
- 2026-12-13 起左栏的对话**不再丢字**：草稿按会话 id 存本地（`dsh-daily/draft/<sessionId>`，20k 字上限），发送成功才删；切面板、刷新、宿主重启之后回到输入框，并有一行「上一条没发出去的话放回来了，接着写就行」。认到的主会话钉在 `dsh-daily/master`：会话列表按最近活动重排、或磁盘上那条同名的旧 orchestrator 冒出来时，左栏不会被换到另一条会话上。主面板选择记在当前标签页的 `sessionStorage['dsh-daily/panel']`（`daily` / `assistant`，切去会话页或别的面板就删）：刷新 / 热重载 / 宿主重启把主面板退回会话页后，只有当前确实停在会话页且记忆还在时才接回上次的「日常」或「个人助手」；已经选了别的会话或面板就不抢。热重载卸下自己面板造成的空档不算主人离开，仍会接回。旧的设备级 `localStorage['dsh-daily/panel']` 不再读取，升级后在当前标签页第一次加载从 DSH 默认（会话页）开始。
- 页面里的 genui 子集用于展示；卡片按钮只把一句话填进左栏输入框（`dlUiPick`），不调用宿主动作。

## 关于她：任务与为你推荐

**2026-12-10 起整页压成窄栏，挂在「关于她 › 任务」这一栏**（原来独立占一个页签）。宽版路径没删，`TasksView` 用 `compact` 开关切壳：栏头带计数、工具键收成一排，列表 / 详情仍靠 `hidden` 就地切换（不弹浮层），窄栏额外把 `.kv` 改单列、详情收内边距。

任务卡把一条安排画成一张卡，四块分开摆：

| 块 | 内容 | 来源 |
| --- | --- | --- |
| 状态 | 已安排 / 已暂停 / 已取消 / 已完成 / 已错过 / 未知状态 | 宿主 `state`（缺时按契约 §9 从 `status`+`nextRunAt`+`missedSlot` 派生） |
| 执行时间 | 下次执行、上次执行（含结果）、计划（每天 09:00 / 每周一·三 / cron …）、类型 · 时区 | `nextRunAt`、`lastRun`、`rule`、`kind`、`timeZone` |
| 描述 | 安排自己的 `instruction`（2 行截断，全文在详情） | `instruction` |
| 管理 | 立即运行、暂停/恢复、删除（两步确认）、详情 | 动作矩阵见下 |

动作矩阵（`scheduleActionsOf`，页面不发明按钮）：`scheduled` → 立即运行（仅 `routine`/`autonomous`）、暂停、取消、改期（仅 `at`，在详情）、删除；`paused` → 恢复、取消、删除；`missed` → 立即运行（仅派工链）、删除；`cancelled`/`succeeded`/未知 → 删除。取消与改期留在详情。

- **立即运行**（`POST /dsh-assistant/api/schedules {action:'runNow', id, expectedVersion}`）：宿主把当前 `nextRunAt` 那一个槽位立刻派工一次，回包是**结算之后**的记录；提示按投递证据说（已派工 / 没送出去 + 原因 / 重复）。一次性安排跑完即完成；周期安排的下一次按规则重算。**提醒类（`reminder`）没有这个键**：DSH 原生投递是单一路径，详情里写明原因。
- **删除**是彻底移除（取消才是停用留档）；列表和详情都是两步确认。
- **为你推荐**在任务列表下面：7 条静态提示词（`RECOMMENDATIONS`，加/删改数组即可），点一下只把提示词交给 `deliverUiPick` 填进左栏输入框并聚焦，**不发送、不触发任何任务**；窄栏会自动切回「对话」栏。读不到 `/state` 时它照常显示（不依赖任务数据）。搬进窄栏后它收进列尾一个默认折叠的「为你推荐 · 7 条」小节，点开才是同一批按钮。

「立即运行」要宿主 `dsh-assistant` 一起更新（重启才生效）；只改客户端时按钮会收到 400/404，按失败显示。

## 工作页与看板

- 每个目标（epic）一块看板。**2026-12-11 起两件事分开**：看板文件只存**布局**（列与顺序，`GET /dsh-daily/api/boards?goalId=…`），**卡片活在个人助手的待办 / 持久化库里**（`GET /dsh-assistant/api/state` 的 `todos` / `persists`），页面自己把条目投影到列上。
- 四列默认「待办 / 进行中 / 持久化 / 已完成」（`col_todo/col_doing/col_persistent/col_done`）。目标的 `active/paused/done/blocked` 仍由目标引擎管，不跟着列变；把卡片拖进「已完成」**不会**完成目标，完成目标仍要在「目标详情」里逐条勾满成功条件。
- 归列规则（宿主 `board-tool.js` 与页面 `client.js` 各一份，改一处要同时改另一处）：条目带 `column` 且这列还在就认它，否则按状态落默认列（`done`→已完成、`doing`→进行中、其余→待办）；**持久化一律进「持久化」列**。看板没有「持久化」分区时，页脚照实写「有 N 条长期条目没处放」，不假装它们不存在。
- 「＋ 添加分区」追加自定义列（`kind: custom`）；可重命名；空的自定义列可删除，非空列与最后一列拒绝删除。上限 12 列。
- 「＋ 新目标」弹窗收「目标（原话）」+「完成条件（一行一条）」；至少一条条件（契约 §5），创建后自动选中新目标的看板。目标本身仍落 `$DSH_HOME/assistant/goals.json`；聊天里的 `daily_board goal_create` 走同一条 `assistantWork.upsert`。
- 卡片形状两样：待办是「标题 + 可选备注（≤1000 字）」，持久化是「标题 + 到点要它做什么」（`instruction`，必填——它要自己醒，得知道醒来做什么）。拖拽与「← 移列 / 移列 →」两条路都能挪待办，键盘/触屏不依赖拖放；**持久化不挪列**（拖拽同样关掉），卡面除「长期」外按库状态标「进行中 / 已暂停」，编辑器副标题同步显示状态（paused 的卡仍留在看板，closed 才隐藏）。编辑器底栏有按状态切换的「暂停 / 恢复」（active ↔ paused，走 `/persists` 的 `pause` / `resume` 动作；立即生效，未保存的标题 / 指令不丢）；要收起来用「收起这条」。
- 列在窄面板里放不下时，列区左右各有一枚常显滚动把手；看板底部常驻一句「卡片进『已完成』只代表这张卡做完；目标完成仍要在『目标详情』里逐条勾满成功条件」。
- 保存是整板 CAS：`POST /dsh-daily/api/boards {goalId, expectedVersion, columns}`，body 里的 `columns` **只带列的身份**（`{id,title,kind,cards:[]}`）；撞版本回 409，页面提示后重读。看板读不到时摆失败块 + 重试，不摆空四列。
- 工作页不再展示「工单 / 执行 · 回执」占位：单目标的最近运行与关联安排在「目标详情」里。
- 看板头右侧可在「看板 / 卡片」间切换：卡片视图把分区重排成「持久化 → 进行中 → 自定义 → 待办 → 已完成」，卡片纵向排成大卡；待办与已完成可按列收起，其余分区常驻。视图偏好存 `localStorage['dl.work.view']`，收起状态按列 id 存 `dl.work.fold.<columnId>`；切视图只换排版，不动数据，「← 移列 / 移列 →」按当前视图里看到的顺序走。

### 工具面：`daily_board`（主会话在聊天里改看板）

- 一个工具、十一个动作：`list`（目标 + 各看板概况，拿 `goalId` 用）、`read`（含列与条目 id / lane / priority / dueAt / version）、`focus`（项目经理视图：需要你 / agent 可推进 / 放久了 / 48 小时内到期四组 + 计数）、`goal_create`（原话 + 成功条件，返回 `goalId`，不需要 `goalId`）、`card_add` / `card_update` / `card_move` / `card_remove`、`column_add` / `column_rename` / `column_remove`。
- `focus` 只读：先看「需要你」和「agent 可推进」，再决定把哪几条的 `lane` 调到 attention / approval；排序是优先级 → 到期 → 最近更新。
- `card_add` / `card_update` 能写 `lane` / `priority` / `dueAt`（`null` 清空）；`card_move` 可只给 `status`（open / doing / done）。这是 agent 做「轻重缓急」判断的写入口；没有它，读回来的卡片只剩标题。
- `goal_create` 走个人助手的 `assistantWork.upsert`：目标仍由目标引擎写 `$DSH_HOME/assistant/goals.json`，工具不直接碰；返回 `goalId` 后再用 `card_add` 往那块看板放卡。
- **卡片动作写的是待办库，不是看板文件**（2026-12-11）：`card_add/card_update/card_move/card_remove` 转发给 `assistantTodo`，新卡默认 `lane:'agent'`（不打扰主人；要进 Today 得另用 `assistant_todo` 给 `attention`）。`read` 回包同时带 `board`（列）与 `items`（待办 / 持久化的投影）。
- `column` 写分区 id（`col_doing`）或标题（「进行中」）都认；`position` 从 1 开始，省略就追加。
- 分区动作与卡片动作走两条路：`column_*` 走 `mutateBoard`（同一把文件锁里读-改-写），`card_*` 走待办服务自己的写队列；两边不会互相覆盖。删分区前会先查待办库：列里还有内容就拒绝，不让「删了列、里面那几条也跟着消失」。
- 规则仍是看板那套：12 列、标题长度上限、最后一列不可删、坏看板文件明确报错不覆盖。
- **只挂用户可见的顶层会话**（无 `parentSession` / `origin:'subagent'` / `delegationDepth`）：子代理与委派工人拿不到。
- 工具改完页面不会自己刷新：让用户切一下目标或硬刷新工作页才看得到；新增/删除分区与卡片都走同一条写路径。
- 工具不碰 `GoalRecord`、不建目标、不写记忆与人格；新建目标仍走「＋ 新目标」或 `POST /dsh-assistant/api/goals`。

## 悄悄话搬到个人助手（2026-12-10）

主人原话：「将悄悄话里面的配置项移动到 VIVY工具‑>个人助手版块。原来的悄悄话保留，清空留作他用。」

- **搬的是挂载点，不是代码**：`WhisperView`（`client.js` 里那一个组件）现在由 `AssistantPage` 挂载，位置在「总览」之后、「了解用户」之前。数据、路由（`GET/POST /dsh-assistant/api/whispers`）、`assistantWhisper` 服务、`$DSH_HOME/assistant/whispers.json` 里的记录全部原样，没有迁移。
- **日常这边（2026-12-10 第二轮）**：`TABS` 里已经没有 `whisper` 键，页签也撤了；「关于她 › 悄悄话」只剩一句指路（`ABOUT_WHISPER_TEXT`），不挂 `WhisperView`、不再请求 `/whispers`、不再画未决徽标（`pendingWhispers` 与 `onPending` 一起退役）。
- **个人助手这边**：三个分支都挂（正在读配置 / 读不到配置 / 正常）——悄悄话只依赖 `dsh-assistant`，不该因为 `dsh-daily` 的 config 读不到就消失。`追溯` 跟着进来（`TracePanel` 由本页渲染），`接受 / 忽略一次 / 永久忽略` 仍是原来那套幂等键与原地二选一。
- **CSS 只收两条**：`.dl-assist .stage-bar`（读成一张卡）与 `.dl-assist .pane`（不接管滚动、不叠内边距）；`.wh / .ev-list / .rule-list` 那套母版样式一行没改。
- 纯客户端改动：**Ctrl+F5 即生效，不需要重启宿主**。

## 关于她 / 生活（2026-12-10）

主人原话：「将悄悄话版块和任务版块移出，新建一个版块：关于她。她首先是一个头像，然后名字…名字和头像下方是三段式布局：悄悄话，任务，日记。新建一个版块，排工作的后面：生活。生活的逻辑就是任务卡排列，分为持久化和待办两个版块。没有目标，保持简单一些。这些现在功能没有都可以做纯UI占位。」补：「关于她版块可以做一个默认头像占位，比如说笑脸」。拍板：任务完整搬入（压成窄版）/ 生活摆骨架占位卡。

同日 10:4x 主人再改排布：「三个板块并排有问题，应该有一个选择框位于 diva 头像和名字下方，切换哪个版块就切换到哪里。」于是三列栅格退役，改成头像与名字下面一排选择器、同一位置只开一栏；默认栏拍板为「任务」。

- **页签**：Today / 工作 / 生活 / 关于她。任务与悄悄话不再各占页签；工作页「打开任务页」现在跳到「关于她」并对准那条安排。
- **关于她**：`.about-hero` 是一条独立档案带——80px 圆形头像位（内联 SVG 笑脸，`role="img"` `aria-label="默认头像：笑脸"`）+ 名字 `Diva`，名字下面一排选择器（`.segmented.about-switch`，三项固定 **悄悄话 → 任务 → 日记**），下方一条发丝线与内容隔开。下面 `.about-body` 同一位置只开一栏：三块常驻、非当前块 `hidden`（切栏不重建组件，任务不重跑读取）；默认开「任务」（`ABOUT_DEFAULT`，三栏里唯一有真数据的那栏）。`data-about` 是栏的稳定钩子，`about-tab-*` ↔ `about-col-*` 是 tablist / tabpanel 的配对。
  - 悄悄话：没有数据源，虚线卡里一个「占位」徽标 + 一句真话（`ABOUT_WHISPER_TEXT`），不取数、不编内容。
  - 日记：读 `$DSH_HOME/daily/diary/<日期>.json`（最近 30 天，日期倒序）**一天一张卡**：卡头是当天日期，正文只属于那一天；正文里重复的 `[日期]` 前缀剥掉。没有日记时是「还没有日记。」空态。
  - 任务：真数据，`TasksView compact`，见上一节。窄栏里整张卡就是详情入口，不再单独占一行「详情」键；删除键靠右、常态就是危险色。
  - 从工作页点任务卡「详情」跳进来时带着 `focus.tab === 'task'`，`AboutView` 自己把选择器切到「任务」——不然会落在看不见详情的那一栏。
- **生活**：`LifeView`，两级——想法列表（`domain: 'life'` 的目标 + 「其他想法」兜底分组，点一条进详情）→ 详情里 `.sec-group` 三段，顺序固定 **持久化 → 待办 → 提醒**。持久化行写策略一句话、下次唤醒（没有排期就写「未排期」）、上次运行；待办行可「勾掉」（POST `complete`，不删档案）；提醒行写规则、下次运行与状态（只读）。生活条目挂到不存在或非生活目标下时归「其他想法」，不消失。数据走 `/dsh-assistant/api/state`，读取中与读不到各有自己的脸。
- **没接的**（历史任务编号 DV-UI-037，见 `docs/TODOLIST.md`）：悄悄话栏内容、头像 / 名字从 Laputa 人格读。生活三段已接真实数据（DV-LIFE-001/002 + 2026-12-22 提醒）；active 的持久化会建 routine 安排并回写 `scheduleId` / `nextWakeAt`，排不上写 `scheduleError`，页面照实显示。
- 纯客户端改动（2026-12-10 那一轮）：**Ctrl+F5 即生效，不需要重启宿主**。2026-12-22 这轮同时改了宿主（`GoalRecord` / 工具）与客户端，需要重启宿主 + Ctrl+F5。

## 前端样式与页签

- 整套视觉由 `.dl` 根上的 CSS 变量驱动，token 定义在 `client.js` 的 `APP_CSS` 顶部：`--dl-*` 与母版那套 `--bg/--surface/--accent…` 一起桥接到宿主的 `--dsw-alias-*`（亮色与深色各一套，兜底值就是 diva 的取值），正文标尺 `--dl-fs-body: 14.5px`，行高 1.62。diva 皮肤下设一层专属：品牌字（`--diva-letter` + `--diva-gradient`）、画布水彩（`--diva-watercolor`）、大表面的手绘边（`--diva-wobble-card` / `--diva-rule-soft` / `--diva-lede`）。换皮肤时这一层整层不生效，退回通用外观。设计与映射表见 `docs/daily-skin-alignment.md`。
- 深色不另写一套主题，用 `body[data-ds-dark-theme] .dl{…}`（`client.js:636`）覆写同一组变量。
- 页面组件类：`.dl-btn--accent/--secondary/--ghost/--danger/--compact`、`.dl-kbd`、`.dl-switch`、`.dl-sec`、`.dl-tab-count`、`.dl-dialog` 家族、`.dl-toasts` 家族。内部组件 `Dialog`/`ToastHost`/`pushToast`/`Segmented`（`client.js:677-744`）已定义，尚无调用点。
- 右栏页签按 `TABS`（`client.js` 里四个键）渲染为四个：Today、工作、生活、关于她；生活与关于她里的悄悄话是占位（`ABOUT_*_TEXT`），日记读 `daily/diary`；关于她是「头像 + 名字 + 一排选择器」，一次只开一栏、默认「任务」，里面的任务是 `TasksView compact`，取数走 `/dsh-assistant/api/state`。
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

## 每日新闻（2026-12-16 起显示文章正文）

2026-12-16 主人确认：每日新闻卡要显示**文章正文本身**（标题、来源/作者/日期、正文段落/小标题/列表/引用），不是「来源 + 标题 + 一句摘要 + 推荐理由」。2026-12-17 起常规由下一节的「每日简报 agent」跑；这一节仍是卡片规则与固定管线的兜底。

- 数据文件仍是 `$DSH_HOME/today/<日期>.news.json`，每张卡仍是 `title + body + nodes`（可带 `url`）；旧卡继续按旧样子渲染。
- 流程：搜索/去重 → `job.js` 把 7 天内已推过的 storyKey 交给 worker（`seenNews`，这些 story 连抓取与翻译都跳过）→ worker 对剩下的 story 调宿主 `ctx.web.fetch` 抓原文（失败时 `news-fetch.js` 再直连兜底一次，跨源跳转 apex→www 这类宿主不跟的也能抓到）→ `article.js` 抽正文（优先 `<article>`，其次 `<main>`、`<body>`；保留段落、`h2`–`h6`、列表项、引用，去掉导航/页眉页脚/脚本/表单；读 `og:site_name`、`author`、`article:published_time` 等元信息）→ 不是中文时用 worker 现有的模型路线逐块译成中文 → 生成 genui 卡。
- 新卡节点：`📰 每日新闻` badge + `原文 ↗` 链接、`h2` 标题、`站点 · 作者 · 日期` 小字、正文块；连续 `li` 合成一个 `list`。有正文时不再画「这条讲什么」「为什么值得看」两个 callout。卡片底部的「问问她」由客户端统一加。
- 没有正文的卡（抓取或抽取失败）：只画 badge + 原文链接 + 标题 + `来源 · 热度` 小字 + 「原文正文没抓到，点「原文 ↗」看全文。」，多来源合并时再附来源表；**不再退回「这条讲什么 / 为什么值得看」摘要卡**。
- 预算：抽取时最多 30 块 / 6000 字；落卡前再按 30 块 / 8000 字裁，单串 ≤2000 字，总节点 ≤40；被裁切时卡底多一行「正文较长，以上为节选；全文见原文链接。」。
- 失败：抓不到/抽不出正文 → 只保留标题、来源与原文链接（如上）；翻译失败 → 保留原文正文；两种情况都只影响各自那张卡，warnings 分别记「新闻正文 · N 条原文抓取失败，已只保留标题和原文链接」与「新闻正文 · N 条原文翻译失败，已显示原文」。
- 抓取先走宿主 `web` 服务（由 profile 的 web fetch 提供器决定），失败才由插件直连兜底；直连不读凭据、只跟 http(s) 与 HTML/文本类型。所以改完**必须重启宿主**，只刷新页面不够。
- 今天已经显示过的旧卡不会原地变成正文：7 天去重里已有的 story 不会被重新抓取；要立刻看新卡，清掉 `daily/news/seen.json` 里对应的 key 再点「生成简报」，或者等下一批新 story。
- Today 的「每日新闻」与「想了解」共用一套状态：今天自己的分区文件优先；今天还没有写时，`/today` 另带 `fallback`（更早最近一期，有日期）给右栏先垫着，栏内标「今天还没更新，先看 X 的…」，不冒充今天；今天连上一期都没有时写「今天还没有更新。」。只有 `schedule.running`（宿主 `job.status().digest.running`）为真才显示「正在生成中…」、计数「生成中」；今天这一栏始终给出 `schedule.nextAt`（下一次自动生成时间，由 `nextDigestAt` 算；没开 / 暂停 / 已跑过当天分别显示关闭、暂停或下一次）；停在 Today（且日期是今天）时前端按它排自动拉取：真在生成中每 15 秒问一次，等下一次自动更新则到点后 5 秒问一次，别的页签 / 历史日期 / 关闭或暂停都不打扰。当天生成失败（`digest-state.lastError` 经 `/today` 的 `brief.digestError` 传入）→ 显示失败原因并提示点「生成简报」，计数「失败」；有文件但 0 条 → 「今天没有值得看的新闻」/「桌面上还没有可了解的东西」，计数「0」；历史日期不拿上一期垫、不报下一次更新时间，没有文件仍写「这一天没有新闻记录」/「这一天没有想了解记录」，计数「—」，不写「未接入」「还没有新闻抓取通道」「推荐通道还没接上」。

## 个性化画像与副手全链路（2026-12-20 起，v0.2.0 更新）

- **单一复用无痕副手会话（`worker-daily-deputy` / `dsh-daily-deputy`）**：内置 `compaction-basic` 自动压缩，不带 Laputa 人格、不注入 ActMem/MemPalace、不写记忆卡，也不被 `recentConversationsForDate` 对话采集回灌（排除 `subagent`/`worker`/`dream`、`worker-*`/`dream-*` 及 `agentPreset === 'dsh-daily-deputy'`）。
- **统一接管「需要注意」**：副手服务（`dailyDeputy`）统一处理「需要注意」筛选（含未来 `email`/`mail`/`calendar` 等外部消息经 `inbox` 直达 `daily/<date>.json` / `today` 视图 `attention` 分区，通过 `writeBriefAttention` 单分区串行写不覆盖 `digest`）。
- **`dsh-daily` 精简职责**：`index.js` 移除冗余的第二套 `attentionWorker` `llm.stream` 接线（改传 `deputy: () => scope.get('dailyDeputy')`），仅保留纯采集 + 每日简报 + 未挂载副手时的静默零模型规则兜底。
- **`daily/facts.json` 三层结构**：
  - `facts[]`：副手沉淀的观察底座（每条带 `id`、`statement`、`evidence[]`）；
  - `profile`：结构化用户画像（`who`、`role`、`industry`、`currentInterests[]`、`longTermInterests[]`、`avoid[]`），逐字段/逐项带 `source: 'user' | 'deputy'`；用户编辑后的字段或移除的 `deputy` 项记录在 `daily/facts-feedback.json` 的 `profileDismissed` 里，副手不再覆盖或重新塞回；
  - `summary`：副手生成的给人类看的第一人称随笔（保留 `\n\n` 多段落），仅用于展示，不直接拼进新闻提示词。
- **画像接口**：`GET /dsh-daily/api/profile` 返回 `{ ok, profile, active, expired }`；`PUT /dsh-daily/api/profile` 校验后原子写回（非法回 400 + `problems`），沿用本机 host / 同源 / `connection.requestRejection` 校验。
- **副手配套开关**：`dsh-daily-watch` 提供 `POST /dsh-daily-watch/api/refresh-essay` 手动刷新随笔；配置 `deepen.preReadDesktop`（默认关闭）控制是否在桌面候选分类前预读文本（摘录不落盘）。

## 每日简报 agent（2026-12-17 起）

2026-12-17 主人定：**每日新闻、推荐、她的简报、想了解 全部改由一个 agent 来跑**，不再是固定 worker 管线；层级是 Superagent 主会话 → 每日简报子 agent（主编，depth 1）→ 它再按需派自己的子 agent（depth 2）；完成后自动通知主会话，由主会话告诉用户。

- 触发不变：定时（08:30）与 `POST /run {kind:'digest'}` 都走 `job.digest()`。手动点在 `index.js` 的 `/run` 里**立刻**回 `{ok:true, dispatched:true, message:'已派给 agent，完成后主会话会通知你。'}`（已在跑则回「每日简报已经在生成中…」），digest 在后台跑。
- 派活：`agent-briefing.js` 的 `createDailyAgentRunner` 用 `findMainAgent()` 找 `orchestrator-*` 且没有 `parentSession` 的主会话（live 的找不到时退回 `orchestrator.masterId`）作 parent，调 `ctx.subagents.startActivation({ provider:'spawn', parent: 主会话, agentPreset:'dsh-daily-news', delivery:'parent', maxDepth:2, prompt })`。
- preset：`DAILY_NEWS_PRESET`（首次派活时 `agentPresets.register` 注册，惰性、失败可重试）只含 `tool-web`（检索+抓取）、`tool-subagent`（provider spawn、agentPreset 仍是 `dsh-daily-news`、maxDepth 2）、时间上下文与压缩；**没有 shell、写文件、问用户工具**。
- 交回：子 agent 用 `daily_publish` 工具一次交回 `{ news, digest, learn, diary }`。这个工具在 `agent/created` 时按 `agentPreset==='dsh-daily-news'` 且 `delegationDepth===1` 只绑给主编；内容写到 `$DSH_HOME/daily/briefing/<childId>.json`。worker 在 activation 结束后读回，`buildAgentNewsCards` / `buildAgentLearnCards` 折成今天的数据文件（genui 节点仍由插件生成，UI 契约不变）。没有正文的新闻会被丢掉，不会退回「这条讲什么 / 为什么值得看」摘要卡。
- 通知：activation 用 `delivery:'parent'`，子 agent 结束时 Subagent 服务会自动把结算消息（含子 agent 最后一句总结）投回主会话并唤醒它；prompt 约定主编最后用一两句中文总结「今天生成了什么」。
- 兜底：找不到主会话 / `subagents` 不可用 / preset 注册失败时，退回原来的 `runBriefingWorker` 固定管线，并在 warnings 里加一条「每日简报 agent · …本次退回固定管线」。
- 测试：`tests/daily-agent-briefing.test.mjs` 17 例（含下面的「需要注意」agent）；`tests/daily-today.test.mjs` 的 `/run` digest / scan 用例改为等后台落盘；client 的 scan 识别 `dispatched` 并显示「已派给 agent…」。

## 需要注意 agent（2026-12-18 起）

2026-12-18 主人定：「需要注意」也改由 agent 来跑（之前是 `job.scan()` 的规则扫描 + Today 页面从待办库按 lane/逾期自己投影）。

- 候选收集不变：`job.scan()` 仍用 `sources.collect()` 只读扫 tickets / proposals / schedules / goals，并读 `$DSH_HOME/assistant/todos.json` 里 open/doing 且 lane 是 attention / approval 或已逾期的待办（key `todo:<id>`，source.type `assistantTodos`，最多 20 条）。
- 派活：`agent-briefing.js` 的 `attentionWorker` 用主会话作 parent、`agentPreset:'dsh-daily-attention'`、`delivery:'caller'`（不唤醒主会话）派「需要注意编辑」子 agent；preset 只有人设 + 时间上下文，没有 web / 子代理 / shell 工具。
- 交回：子 agent 用 `daily_publish_attention` 工具交 `{items:[{ref, why, severity}]}`（ref 只能是候选的 key）；只绑给该 preset 且 delegationDepth===1 的编辑。宿主 `buildAttentionItems` 把 why/severity 合回候选（未知 ref 丢弃），写入 `today/<日期>.json` 的 `attention`。内容落 `$DSH_HOME/daily/briefing/attention-<childId>.json`。
- 失败兜底：agent 不可用 / 注册失败 / 没交回时，`job.scan()` 用这次规则扫描的 `collected.items` 写 attention，并在 warnings 里加「需要注意 agent · …本轮退回规则扫描」。
- 手动「梳理一次」（`POST /run {kind:'scan'}`）：先回 `{ok:true, dispatched:true, message:'已派给 agent，整理好后会显示在「需要注意」。'}`（已在跑则回 running），scan 在后台跑；结果落盘后刷新页面能看到。
- Today 页面：`brief.attention` 里 `sourceType==='assistantTodos'` 的条目不在普通「需要注意」行里重复出现，而是用来挑「总体待办」行（仍是原来的待办行样式：问问她 / 忽略）；页面不再按 lane/逾期规则自己挑待办。工作页不变。
- 测试：`tests/daily-agent-briefing.test.mjs` 新增 8 例（normalize / buildAttentionItems / prompt / publish 工具 / 待办候选 / worker / 无主会话 / preset）；`daily-job` 的 scan 行为不变（无 attentionWorker 时规则扫描）；`daily-today` 的 scan 例改为等后台落盘。

## 个人助手

### 文件

| 路径 | 谁写 | 内容 |
| --- | --- | --- |
| `$DSH_HOME/daily/config.json` | 面板（`PUT /dsh-daily/api/config`） | 开关、时区、扫描间隔、四类源开关、简报设置、失败阈值、保留天数、仓库根 |
| `$DSH_HOME/daily/state.json` | 作业 | 上次扫描时刻、连续失败次数、是否暂停、上次错误 |
| `$DSH_HOME/daily/<日期>.json` | 作业 | 当天产物：`{ranAt, attention[], digest[], warnings[], error?}` |
| `$DSH_HOME/daily/boards/<goalId>.json` | 工作页（`POST /dsh-daily/api/boards`） | 一块看板：只有列（`cards` 恒为空数组），schema 2（读 1 与 2，写 2）；每次保存 `version +1` |
| `$DSH_HOME/today/<日期>.json` | 别的 worker | 今日卡，本插件只读；个人助手不碰它 |

产物只留白名单字段，`title` 截 120、`why` 截 240、`evidence` 截 200；attention 最多 40 条，warnings 最多 12 条，digest 一期恒为空。ticket 的 `prompt` 永不进产物（TODOLIST 数据源已于 2026-12-15 摘除）。

### 四类只读数据源

现行 `SOURCE_TYPES` 为 `tickets`、`proposals`、`schedules`、`goals`（`job.js`）。`todolist` 与 `todos` 数据源已于 2026-12-15 从 attention 摘除；旧 `TODOLIST.md` 已迁入 `docs/TODOLIST.md` 仅作历史参考。

| 类型 | 读什么 | 读不到时 |
| --- | --- | --- |
| `tickets` | `GET /orchestrator/api/tickets?state=person&limit=100` | 非 200 或连不上 → warning，不当 0 条 |
| `proposals` | `evolution/evolution.db` 里每个提案的最新版本，`proposed`/`validated` | 库没建 → 「提案库还没建（没跑过 Dream）」 |
| `schedules` | `storages/schedule.json`，`active` 且 48 小时内到期 | 文件缺/空 → warning |
| `goals` | 会话投影里 `active`/`paused`/`blocked` 的会话目标（默认关） | 读不了计数进 warning |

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
| `GET /boards?goalId=goal_…` | 一块看板；没有文件时给种子（`persisted:false`），不写盘 |
| `POST /boards` | 整板保存（CAS）：`{goalId, expectedVersion, columns}`；400/409/503 |
| `POST /run` | `{kind:'scan'}` 立刻扫一次；`{kind:'digest'}` 一期回 501 |

`/days`（`index.js:469-474`，实现 `index.js:327-357`）只有计数与存在性，不出正文：日期取自 `today/` 与 `daily/` 两个目录里的 `<YYYY-MM-DD>.json`，目录不存在就当那个月没日子；`cards` 是卡片张数，`attention`/`digest`/`warn` 是个人助手产物里对应数组的长度，`brief` 是「那天洗得出产物」的布尔值。要看内容仍走 `/today?date=`。`month` 不匹配 `YYYY-MM` 回 400；其他非法路径回 404。守卫与 503/500 沿用外层 handler，与该前缀下其他路由一致。右栏月历就消费这条路由：打开时取当前月，翻月/翻年或点相邻月格子都按新月份重取一次（客户端纯改动，硬刷新即生效）。

宿主路由改动要重启才生效：没重启的进程对新路径回 404（`没有这个操作`）；此时客户端只能继续用 `/today`。

配置保存后下一次 tick 生效，不用重启；改代码才要重启。

## 接线与文件

在 diva-dsh 中，本插件是独立 Git 子模块，`scripts/lib/component-setup.mjs` 已登记包名。停服后运行 `npm run setup:components` 注册，再启动宿主；genui 的工具与教学来自第三方包，首次安装还需运行 `npm run setup:third-party`。

| 文件 | 用途 |
| --- | --- |
| `index.js` | 宿主路由：今日卡/历史、月视图、配置、状态、工作看板、立刻扫 |
| `job.js` | 个人助手作业层：配置校验、状态、到点判定、产物读写、保留期清理、定时器 |
| `briefing-worker.js` | 搜索与偏好投影、每日新闻正文抓取/翻译、模型改写、日记与观察 |
| `article.js` | 每日新闻正文抽取：HTML / Markdown → 卡片块 + 站点/作者/日期；纯函数、不联网 |
| `board.js` | 工作看板存储：四列种子、白名单校验、按目标一文件、整板 CAS、读-改-写（`mutateBoard`）；存的是布局，不是卡片 |
| `board-tool.js` | `daily_board` 工具面：动作 → 列数组的纯命令、目标/看板概况、只绑顶层会话 |
| `sources.js` | 只读扫描与产物条目（severity/证据行号/截断；现行启用四类源） |
| `client.js` | 工作台、消息显示、Markdown 与 genui 子集渲染、个人助手面板、工作看板 |
| `cordis.patch.yml` | bundle 注册 |
| `VENDORED-genui.md` | genui 来源、版权、MIT 许可全文与同步说明 |

客户端改动需要刷新页面，宿主路由改动需要重启。genui 子集的许可与来源说明必须随源码分发。

## 验证

在 diva-dsh 根目录运行：

```powershell
node --test --test-isolation=none tests/daily-client.test.mjs tests/daily-article.test.mjs tests/daily-board.test.mjs tests/daily-board-tool.test.mjs tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs tests/daily-briefing-worker.test.mjs tests/daily-sections.test.mjs
```

`--test-isolation=none` 是给本机沙箱用的（子进程 spawn 被拒），普通机器直接 `node --test ...` 即可。这些用例覆盖渲染、卡片校验、旧格式兼容、新闻正文抽取/翻译/失败退回、配置校验与原子写、到点判定、失败暂停、数据源的读不到语义与路由边界。

仍未由自动化覆盖、需要运行期验收的：真实宿主重启后左栏分组是否把「个人助手」放进 VIVY工具、面板在 1280/680 窄窗下的排版、以及 worker 自动产出链路。


### 后台搜索与 DeepSeek 登录

每日简报使用现有搜索设置和 DSH 原生搜索提供器，并显式通过 deepseekAccount.resolveToken(实际端点) 复用登录账号；不依赖存活聊天会话，也不复制账号 token 到配置。账号不为该端点提供凭据时，仍遵循原生 API Key 认证和错误处理。源码启动器通过 DIVA_DSH_SEARCH_MESSAGES_MODULE / DIVA_DSH_SEARCH_API_MODULE 指向现有构建模块；支持包解析的部署可直接使用 DSH 包。

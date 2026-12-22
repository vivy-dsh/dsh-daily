/**
 * dsh-daily —— 「日常」页面插件（浏览器半身）。
 *
 * 视觉与条目最初照着 Open Design 的 OpenToday 工作台原型（index.html + assets/app.js）
 * 抄：左边是对话栏，右边是上下文面板。**但分块按主人 2026-11-14 17:44 的方案**，不是原型
 * 那四页；2026-12-10 改成 Today / 工作 / 生活 / 关于她 四页。Today 走 genui spec 渲染；
 * 工作 / 生活 / 关于她（任务与悄悄话占位都在后者里）是「个人助手」的数据页，走宿主
 * `/dsh-assistant/api/*`。
 * 外观跟主 diva 皮肤走：`--dl-*` 与母版那套 `--bg/--surface/…` 都桥接到宿主的
 * `--dsw-alias-*`（亮/深各一套，兜底即 diva 取值），diva 皮肤下再加一层品牌字、
 * 水彩画布与大表面的手绘边；换皮肤退回通用外观。设计与映射表见
 * `docs/daily-skin-alignment.md`。字标仍是小写 diva.。
 *
 * 只有界面：切换标签只活在组件 state 里。右栏只读本插件的产物，不碰真正的任务。
 *
 * 左栏是接 Superagent 主会话的微信式聊天，手写 DOM；右栏的 Today 页
 * 由 genui `dsh-ui` spec 渲染：spec 数据在本文件上半部（`EMPTY_TODAY`），
 * 渲染器是本文件里 vendored 的一小份
 * genui 子集（`validateSpec` + `renderSpec`，19 种节点）。来源、裁剪范围与魔改点见
 * VENDORED-genui.md。
 *
 * 任务页是例外：它是「个人助手」数据页的第一页（2026-12-10 起压成窄版挂进「关于她」），
 * 数据来自宿主半边 `dsh-assistant` 的 `/dsh-assistant/api/*`，不摆 spec 假卡。接入格式见
 * 下方「任务页：/dsh-assistant/api 的接入格式」一段，E4/E5/E6 三页照它加。
 *
 * 左侧栏入口在 `sidebar.panellist` 注册：id `daily`、order -5（在「插件」之上）。
 * 它必须在 VIVY 的分组之外，这一条由 dsh-vivy-studio 的 sidebar-core.js 白名单保证。
 */

window.__ModuleLoader__.load({
  /* 必须是包名。名字对不上时宿主毫无异样，只会在控制台留一句
     `loaded without registering`，用户看到的现象就是左栏没有这一栏。 */
  id: 'dsh-daily',
  factory: (require) => {
    const React = require('react');

    const inject = ['slots'];

/* ── 图标：一支描边的笔，24 格，currentColor ──────────────────────────────── */

const ico = (children, size) => React.createElement('svg', {
  viewBox: '0 0 24 24',
  width: size || 16,
  height: size || 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
  focusable: 'false',
}, children);

const p = (d) => React.createElement('path', { key: 'p' + d.length + d.slice(0, 6), d, fill: 'none' });
const c = (cx, cy, r, filled) => React.createElement('circle', {
  key: 'c' + cx + '-' + cy + '-' + r,
  cx, cy, r,
  fill: filled ? 'currentColor' : 'none',
  stroke: filled ? 'none' : undefined,
});

const ICON = {
  spark: () => ico([p('M12 4.5 13.6 9l4.4 1.6-4.4 1.6L12 16.6 10.4 12.2 6 10.6 10.4 9Z'), p('M18.5 4v2.4'), p('M17.3 5.2h2.4')]),
  mail: () => ico([p('M3.6 7.2h16.8v9.6H3.6z'), p('m3.6 8.2 8.4 5.4 8.4-5.4')]),
  calendar: () => ico([p('M4.4 6.4h15.2v13.2H4.4z'), p('M4.4 10.4h15.2'), p('M8.6 4.2v4'), p('M15.4 4.2v4')]),
  folder: () => ico([p('M3.8 7.2h6l2 2.2h8.4v9.4H3.8z')]),
  chat: () => ico([p('M20 12.6c0 3.3-3.6 6-8 6-.9 0-1.8-.1-2.6-.3L5 20l1.1-3.1A5.6 5.6 0 0 1 4 12.6c0-3.3 3.6-6 8-6s8 2.7 8 6Z')]),
  globe: () => ico([c(12, 12, 8.2), p('M3.8 12h16.4'), p('M12 3.8c2.4 2.2 3.6 5 3.6 8.2s-1.2 6-3.6 8.2c-2.4-2.2-3.6-5-3.6-8.2S9.6 6 12 3.8Z')]),
  monitor: () => ico([p('M3.6 5.4h16.8v10.2H3.6z'), p('M9 19.4h6'), p('M12 15.6v3.8')]),
  lock: () => ico([p('M6.4 10.8h11.2v8.4H6.4z'), p('M9.2 10.8V8.2a2.8 2.8 0 0 1 5.6 0v2.6')]),
  plus: () => ico([p('M12 5.4v13.2'), p('M5.4 12h13.2')]),
  chevron: () => ico([p('m9.6 6.6 5.4 5.4-5.4 5.4')]),
  more: () => ico([c(6, 12, 1.2, true), c(12, 12, 1.2, true), c(18, 12, 1.2, true)]),
  send: () => ico([p('M12 18.6V6'), p('m6.4 11.2 5.6-5.6 5.6 5.6')]),
  check: () => ico([p('m5.4 12.4 4.2 4.2L18.6 7.6')]),
  clock: () => ico([c(12, 12, 8), p('M12 7.8V12l3 1.8')]),
  moon: () => ico([p('M20 14.4A8.2 8.2 0 1 1 9.6 4 6.6 6.6 0 0 0 20 14.4Z')]),
  sun: () => ico([c(12, 12, 4.2), p('M12 3.4v2.4'), p('M12 18.2v2.4'), p('M3.4 12h2.4'), p('M18.2 12h2.4'), p('M5.9 5.9l1.7 1.7'), p('M16.4 16.4l1.7 1.7'), p('M18.1 5.9l-1.7 1.7'), p('M7.6 16.4l-1.7 1.7')]),
  pulse: () => ico([p('M3.4 12.4h3.4l2.2-5.2 3 10 2.4-6 1.8 3h4.4')]),
  steps: () => ico([p('M13.6 8.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'), p('M11.2 20c-1.4-1.6-1.6-3.6-.4-5.2l1.6-2.2-3 1.2'), p('M16.4 13.6a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4Z'), p('M15.2 20c1.2-1.4 1.6-3 1-4.6')]),
  heart: () => ico([p('M12 19.6S4.6 15.4 4.6 10.6a4 4 0 0 1 7.4-2 4 4 0 0 1 7.4 2c0 4.8-7.4 9-7.4 9Z')]),
  pin: () => ico([p('M12 20s5.6-5 5.6-9.2a5.6 5.6 0 1 0-11.2 0C6.4 15 12 20 12 20Z'), c(12, 10.8, 2.1)]),
  target: () => ico([c(12, 12, 8), c(12, 12, 3.6)]),
  file: () => ico([p('M6.4 4.4h7.2l4 4v11.2H6.4z'), p('M13.6 4.4v4h4')]),
};

/* ── 内容：全部照抄原型 ──────────────────────────────────────────────────── */

/* 左栏只留「她的话 / 你的话」，所以这一段文案不再有假对话、假清单、假邮件。 */
const CHAT = {
  brand: 'diva',
  placeholder: '和她说点什么…',
  send: '发送',
  stop: '停止',
  retry: '重试',
  typing: '正在输入…',
  noSession: '还没有接上 Superagent 主会话',
  noSessionHint: '主会话起来之后这一栏会自动接上，也可以点重试再找一次。',
  attachFailed: '接不上 Superagent 主会话',
  sendFailed: '发送失败：',
  firstWords: '说第一句话吧。',
  newChat: '新建聊天',
  newChatHint: '从这里重新开始看：上面的收起来，会话还是同一条。',
  foldMore: (count) => '展开更早的 ' + count + ' 条',
  foldLess: '收起',
  fresh: '新的一段，从这句话开始。',
  draftRestored: '上一条没发出去的话放回来了，接着写就行。',
  at: '在线',
  busy: '处理中',
  offline: '未接上',
};

/* ── 右栏内容：genui `dsh-ui` spec ──────────────────────────────────────────

   右栏不再手写卡片 DOM：每一块内容都是一份 spec（`{ title?, gap?, items }`），
   交给本文件下半部 vendored 的渲染器（`renderSpec`）画。文案仍然逐行照抄原型。

   下面几个小工厂只是把 spec 写短一点，产出仍然是普通的 GenuiSpec / GenuiNode。
   验证期那几张示例卡与四条演示任务已经删除（2026-11-15）；没有数据源时右栏给
   安静的空态，不再摆假内容。 */

const t = (content, size, extra) => ({ type: 'text', content, size: size || 'body', ...extra });
const badge = (label, tone) => ({ type: 'badge', label, tone });
const card = (items, extra) => ({ type: 'card', items, ...extra });
const row = (items, extra) => ({ type: 'row', items, ...extra });
const spacer = { type: 'spacer' };

/* ── 样式：Lumen 式的工作台 ───────────────────────────────────────────────── */

/* APP_CSS：手写胶水层。母版没有的东西才写在这里，每条选择器都必须以 `.dl` 开头；
   母版的视觉规则在 SKIN_CSS（生成物，禁止手改）。 */
const APP_CSS = `
/* ── 纸墨 → 轻商务：Lumen Studio 式的工作台 ─────────────────────────────────

   参考 oil-ui-pro 作品库里的 Lumen Studio（设计工作室运营台）：暖白灰画布、
   纯白卡片、细发丝线、软投影、珊瑚色强调，字重只分 400/500/600/650，
   数字用等宽对齐。整个页面是一张浅灰工作台，对话栏和右栏卡片浮在上面。

   保留可读性与状态语义：小字最低 11.5px，正文 14.5px，行高 1.6 以上；
   颜色仍是同一套语义（成功/警告/危险/强调），不靠色相区分状态。 */
.dl{--dl-canvas:var(--dsw-alias-bg-base,#fffdfa);--dl-paper:var(--dsw-alias-bg-layer-1,#ffffff);--dl-paper-pure:var(--dsw-alias-bg-overlay,#ffffff);--dl-paper-2:var(--dsw-alias-bg-layer-2,#fbf6f1);--dl-paper-3:var(--dsw-alias-bg-layer-3,#f6f0ea);--dl-ink:var(--dsw-alias-label-primary,#241c16);--dl-ink-2:var(--dsw-alias-label-secondary,#6f6055);--dl-ink-3:var(--dsw-alias-label-tertiary,#8d7c70);--dl-ink-hover:var(--dsw-alias-label-primary-dimmed,#332821);--dl-rule:var(--dsw-alias-border-l1,rgba(45,32,25,.08));--dl-rule-soft:var(--dsw-alias-border-l2,rgba(45,32,25,.13));--dl-rule-strong:var(--dsw-alias-border-l3,rgba(45,32,25,.18));--dl-lede:color-mix(in oklab,var(--dsw-alias-label-primary,#241c16) 10%,transparent);--dl-accent:var(--dsw-alias-brand-primary,#ea5560);--dl-accent-on:var(--dsw-alias-label-primary-foreground,#ffffff);--dl-accent-ink:var(--dsw-alias-brand-text,#cf3f63);--dl-accent-wash:var(--dsw-alias-interactive-bg-hover-accent,rgba(255,111,97,.1));--dl-accent-line:var(--dsw-alias-state-business-tertiary,rgba(255,111,97,.14));--dl-me:var(--dsw-specific-bubble,#fdeef1);--dl-me-line:var(--dsw-specific-bubble-highlight,#fbdde3);--dl-ok:color-mix(in oklab,var(--dsw-alias-state-success-primary,#2f9e6b) 72%,var(--dsw-alias-label-primary,#241c16));--dl-ok-bg:var(--dsw-alias-state-success-tertiary,#e2f4ea);--dl-ok-line:color-mix(in oklab,var(--dsw-alias-state-success-primary,#2f9e6b) 28%,transparent);--dl-warn:color-mix(in oklab,var(--dsw-alias-state-warn-label,#a8681a) 84%,var(--dsw-alias-label-primary,#241c16));--dl-warn-bg:var(--dsw-alias-state-warn-tertiary,#f8ecd8);--dl-warn-line:color-mix(in oklab,var(--dsw-alias-state-warn-primary,#c98318) 24%,transparent);--dl-danger:color-mix(in oklab,var(--dsw-alias-state-error-primary,#d94a4a) 84%,var(--dsw-alias-label-primary,#241c16));--dl-danger-bg:color-mix(in oklab,var(--dsw-alias-state-error-primary,#d94a4a) 8%,transparent);--dl-danger-line:color-mix(in oklab,var(--dsw-alias-state-error-primary,#d94a4a) 18%,transparent);--dl-violet:var(--dsw-alias-brand-text,#cf3f63);--dl-violet-bg:color-mix(in oklab,var(--dsw-alias-brand-primary,#ea5560) 8%,transparent);--dl-violet-line:color-mix(in oklab,var(--dsw-alias-brand-primary,#ea5560) 20%,transparent);--dl-focus:var(--dsw-alias-brand-primary,#ea5560);--dl-grad:linear-gradient(135deg,var(--dsw-alias-brand-primary,#ea5560) 0%,var(--dsw-alias-brand-text,#cf3f63) 100%);--dl-brand:var(--dl-accent);--dl-r:16px;--dl-r-sm:12px;--dl-r-xs:8px;--dl-sp-1:4px;--dl-sp-2:8px;--dl-sp-3:12px;--dl-sp-4:16px;--dl-sp-5:20px;--dl-sp-6:24px;--dl-shadow:0 1px 2px color-mix(in oklab,var(--dsw-alias-label-primary,#141413) 4%,transparent),0 12px 28px -22px color-mix(in oklab,var(--dsw-alias-label-primary,#141413) 22%,transparent);--dl-shadow-sm:0 1px 2px color-mix(in oklab,var(--dsw-alias-label-primary,#141413) 5%,transparent);--dl-shadow-hover:0 2px 6px color-mix(in oklab,var(--dsw-alias-label-primary,#141413) 5%,transparent),0 18px 40px -26px color-mix(in oklab,var(--dsw-alias-label-primary,#141413) 26%,transparent);--dl-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--dl-fs-caption:11.5px;--dl-fs-small:13px;--dl-fs-body:14.5px;--dl-fs-h3:15px;--dl-fs-h2:17px;--dl-fs-h1:24px;--dl-fs-display:28px;height:100%;min-height:0;display:flex;flex-direction:column;background-color:var(--dl-canvas);background-image:var(--diva-watercolor,none);color:var(--dl-ink);font-size:var(--dl-fs-body);line-height:1.62;text-wrap:pretty;position:relative}
.dl *,.dl *::before,.dl *::after{box-sizing:border-box}
/* AD7 / R9：断点归属从视口挪到容器。.dl 是查询容器（inline-size 只让宽度可查询，
   不动高度与布局算法）；皮肤里 960/639 两处视口断点已在生成器里改写成
   640/480 的 @container。副作用：容器查询只认后代，作用在 .dl 自己身上的
   规则必须在生成器里退回 @media（见 report.containerSelf）。 */
.dl{container-type: inline-size;container-name: daily}

/* 左：对话栏 */
.dl-chat{display:flex;flex-direction:column;min-height:0;background:var(--dl-paper);border:1px solid var(--dl-rule);border-radius:var(--dl-r);box-shadow:var(--dl-shadow);overflow:hidden}
.dl-chat-head{flex:none;display:flex;align-items:center;gap:12px;padding:16px 20px 12px}
.dl-wordmark{display:inline-flex;align-items:baseline;gap:1px;font-family:Georgia,"Palatino Linotype","Noto Serif SC","Songti SC",serif;font-size:24px;font-weight:400;line-height:1;letter-spacing:-.045em;color:var(--dl-ink);white-space:nowrap}
.dl-wordmark-dot{color:var(--dl-accent);font-size:1em;line-height:1;letter-spacing:0}
.dl-thread-pill{display:inline-flex;align-items:center;gap:6px;margin-left:auto;padding:5px 11px;border:1px solid var(--dl-ok-line);border-radius:999px;background:var(--dl-ok-bg);color:var(--dl-ok);font:inherit;font-size:12px;font-weight:600;cursor:default}
.dl-thread-pill i{width:6px;height:6px;border-radius:50%;background:var(--dl-ok);box-shadow:0 0 0 3px rgb(23 128 63/.16)}
.dl-thread-pill[data-live="off"]{border-color:var(--dl-warn-line);background:var(--dl-warn-bg);color:var(--dl-warn)}
.dl-thread-pill[data-live="off"] i{background:var(--dl-warn);box-shadow:0 0 0 3px rgb(122 92 5/.16)}
.dl-head-actions{display:flex;align-items:center;gap:8px}
.dl-thread{flex:1;min-height:0;overflow:auto;padding:8px 20px 10px;scrollbar-width:thin;scrollbar-color:var(--dl-rule-strong) transparent}
.dl-thread::-webkit-scrollbar,.dl-ctx-scroll::-webkit-scrollbar{width:10px}
.dl-thread::-webkit-scrollbar-thumb,.dl-ctx-scroll::-webkit-scrollbar-thumb{background:var(--dl-rule-strong);border-radius:99px;border:3px solid transparent;background-clip:padding-box}
.dl-thread::-webkit-scrollbar-thumb:hover,.dl-ctx-scroll::-webkit-scrollbar-thumb:hover{background:var(--dl-rule-strong);background-clip:padding-box}
.dl-thread::-webkit-scrollbar-track,.dl-ctx-scroll::-webkit-scrollbar-track{background:transparent}
.dl-msg{display:flex;margin-bottom:14px}
.dl-msg--me{justify-content:flex-end}
.dl-bubble{max-width:86%;min-width:0;padding:10px 14px;border-radius:16px 16px 16px 6px;background:var(--dl-paper-2);border:1px solid var(--dl-rule-soft);font-size:15px;line-height:1.68;color:var(--dl-ink)}
.dl-bubble p{margin:0;white-space:pre-wrap;word-break:break-word}
.dl-bubble p+p{margin-top:10px}
.dl-msg--me .dl-bubble{background:var(--dl-me);border-color:var(--dl-me-line);border-radius:16px 16px 6px 16px}
.dl-msg--ui .dl-bubble{flex:1 1 auto;max-width:100%}
/* 她写的界面：沙箱 iframe。边框与卡片同一套语言，高度由内容回报。 */
.dl-ui{margin:10px 0}
.dl-ui:first-child{margin-top:0}
.dl-ui:last-child{margin-bottom:0}
.dl-ui-frame{display:block;width:100%;border:1px solid var(--dl-rule);border-radius:var(--dl-r-sm);background:var(--dl-paper)}
/* 右栏 Today：母版骨架的胶水。结构、间距、层次都在母版里，这里只补母版没有的三处。 */
/* 读盘骨架：每组两条 .crow.is-skel，读完由结构自己退场，不冒充「今天没内容」。 */
.dl .crow.is-skel{grid-template-columns:20px minmax(0,1fr) 96px;pointer-events:none}
.dl .crow.is-skel > *{height:12px;border-radius:6px;background:linear-gradient(90deg,var(--border),var(--surface-warm),var(--border));background-size:200% 100%;animation:dl-skel 1.6s ease-in-out infinite}
@keyframes dl-skel{0%{background-position:100% 0}100%{background-position:-100% 0}}
/* 简报时间线：正文/依据这类小字另起一行，worker 写的 genui 节点跟在标题下面。 */
.dl .tl .mut{display:block;margin-top:2px;color:var(--muted);font-size:var(--text-xs);line-height:1.55}
.dl .tl .dl-g-root{margin-top:var(--space-2)}
.dl .crow-title .mut{margin-left:6px;color:var(--muted);font-size:var(--text-xs);font-weight:400}
/* 整块说明（缺的源、上次梳理失败）直接排在 .panel 里，不套一层卡片。 */
.dl .panel > .row-why{padding:var(--space-3) var(--space-4);border-top:1px solid var(--border)}
.dl .panel > .badge{margin:var(--space-4) var(--space-4) 0;width:fit-content}
/* 母版把全局 [hidden] 收窄成 .dl[hidden] 了，自带 display 的块要自己让开（否则回溯条藏不住）。 */
.dl .history-banner[hidden]{display:none}
.dl .dl-btn{appearance:none;cursor:pointer;font:inherit;font-size:13px;font-weight:600;padding:6px 14px;border-radius:var(--dl-r-xs);border:1px solid var(--dl-ink);background:var(--dl-ink);color:var(--dl-accent-on);box-shadow:none;transition:transform 120ms ease,background 120ms ease,color 120ms ease}
.dl .dl-btn:hover{background:var(--dl-ink-hover);border-color:var(--dl-ink-hover)}
.dl .dl-btn:active{transform:translateY(1px)}
/* ghost = 静音文字键：底色与描边都退掉，只留字（母版 .btn--ghost 同一套）。
   这一族在文件后面另有完整定义，这里不再重复一份带底带边的版本。 */
.dl-composer{flex:none;padding:10px 20px 16px}
.dl-composer-pill{display:flex;align-items:flex-end;gap:8px;padding:8px 8px 8px 14px;border-radius:14px;background:var(--dl-paper);border:1px solid var(--dl-rule);box-shadow:var(--dl-shadow-sm)}
/* 聚焦指示由 .dl .composer-box:focus-within 那套 token（focus-border / focus-ring）
   承担，textarea 自己不再画 outline；.dl-composer-pill 这一族是历史样式，
   当前界面不渲染它，无需在这里另加一份聚焦规则。 */
.dl-input{flex:1;min-width:0;border:0;background:transparent;font:inherit;font-size:14px;color:var(--dl-ink);outline:none;padding:5px 0 3px}
.dl-input::placeholder{color:var(--dl-ink-3)}
.dl-send{flex:none;width:30px;height:30px;border-radius:9px;border:0;background:var(--dl-ink);color:var(--dl-accent-on);display:grid;place-items:center;cursor:pointer}
.dl-send:hover{background:var(--dl-ink-hover)}

/* 右：上下文栏 */
.dl-ctx{display:flex;flex-direction:column;min-height:0}
.dl-ctx-head{flex:none;display:flex;align-items:center;gap:8px;padding:4px 2px 12px}
.dl-tabs{display:flex;gap:2px;padding:3px;border-radius:10px;background:var(--dl-paper-3);border:1px solid var(--dl-rule-soft)}
.dl-tab{appearance:none;border:0;background:transparent;font:inherit;font-size:13px;font-weight:550;color:var(--dl-ink-2);padding:5px 14px;border-radius:8px;cursor:pointer;transition:background 140ms ease,color 140ms ease,box-shadow 140ms ease}
.dl-tab:hover{color:var(--dl-ink);background:rgb(20 20 19/.04)}
.dl-tab[data-active="true"]{background:var(--dl-paper);color:var(--dl-ink);box-shadow:var(--dl-shadow-sm);font-weight:650}
.dl-tab-count{margin-left:5px;padding:0 4px;border-radius:999px;background:var(--dl-paper-3);color:var(--dl-ink-2);font-size:var(--dl-fs-caption);font-variant-numeric:tabular-nums}
.dl-tab[data-active="true"] .dl-tab-count{background:var(--dl-accent-wash);color:var(--dl-accent-ink)}
.dl-ctx-scroll{flex:1;min-height:0;overflow:auto;padding:2px 2px 22px;scrollbar-width:thin;scrollbar-color:var(--dl-rule-strong) transparent}

/* 右栏：genui dsh-ui spec 渲染（.dl-g-*，vendored 子集）
   颜色/圆角/阴影全部取上面的 --dl-* token，不新造配色、不引外部字体。 */
.dl-g-root{display:flex;flex-direction:column;gap:12px;min-width:0}
.dl-g-text{font-size:var(--dl-fs-body);color:var(--dl-ink);min-width:0;word-break:break-word}
.dl-g-text--display{font-size:var(--dl-fs-display);line-height:1.2;font-weight:650;letter-spacing:-.03em}
.dl-g-text--h1{font-size:var(--dl-fs-h1);line-height:1.25;font-weight:650;letter-spacing:-.02em}
.dl-g-text--h2{font-size:var(--dl-fs-h2);line-height:1.4;font-weight:600}
.dl-g-text--h3{font-size:var(--dl-fs-h3);line-height:1.45;font-weight:600}
.dl-g-text--body{font-size:var(--dl-fs-body)}
.dl-g-text--muted{font-size:13px;color:var(--dl-ink-2)}
.dl-g-text--caption{font-size:var(--dl-fs-caption);color:var(--dl-ink-3);letter-spacing:.02em}
.dl-g-text[data-tone="muted"]{color:var(--dl-ink-3)}
.dl-g-text[data-tone="danger"]{color:var(--dl-danger)}
.dl-g-text[data-tone="success"]{color:var(--dl-ok)}
.dl-g-text[data-tone="warning"]{color:var(--dl-warn)}
.dl-g-text[data-tone="info"]{color:var(--dl-ink-2)}
.dl-g-text--center{text-align:center}
.dl-g-text--right{text-align:right}
.dl-g-mono{font-family:var(--dl-mono);font-size:.94em}
.dl-g-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;margin-right:6px;vertical-align:-2px;color:currentColor}
.dl-g-card{display:flex;flex-direction:column;gap:12px;min-width:0;background:var(--dl-paper);border:1px solid var(--dl-rule);border-radius:var(--dl-r-sm);box-shadow:var(--dl-shadow-sm);padding:16px 17px}
.dl-g-card--flat{background:var(--dl-paper-2);box-shadow:none}
.dl-g-card[data-tone="info"]{background:var(--dl-paper-2);border-color:var(--dl-rule)}
.dl-g-card[data-tone="success"]{background:var(--dl-ok-bg);border-color:var(--dl-ok-line)}
.dl-g-card[data-tone="warning"]{background:var(--dl-warn-bg);border-color:var(--dl-warn-line)}
.dl-g-card[data-tone="danger"]{background:var(--dl-danger-bg);border-color:var(--dl-danger-line)}
.dl-g-card-eyebrow{font-size:var(--dl-fs-caption);font-weight:600;letter-spacing:.08em;color:var(--dl-ink-3)}
.dl-g-card-title{font-size:15px;font-weight:650;line-height:1.42;letter-spacing:-.01em}
.dl-g-row{display:flex;align-items:center;gap:8px;min-width:0}
.dl-g-row--wrap{flex-wrap:wrap}
.dl-g-row--center{justify-content:center}
.dl-g-row--end{justify-content:flex-end}
.dl-g-row--between{justify-content:space-between}
.dl-g-col{display:flex;flex-direction:column;gap:6px;min-width:0}
.dl-g-grid{display:grid;grid-template-columns:repeat(var(--dl-g-cols,2),minmax(0,1fr));gap:10px}
.dl-g-grid-span{min-width:0}
.dl-g-spacer{flex:1 1 auto;min-width:0;min-height:0}
.dl-g-badge{flex:none;display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:6px;font-size:var(--dl-fs-caption);font-weight:600;letter-spacing:.01em;background:var(--dl-paper-3);color:var(--dl-ink-2);border:1px solid var(--dl-rule)}
.dl-g-badge::before{content:'';width:4px;height:4px;border-radius:50%;background:currentColor}
.dl-g-badge[data-tone="accent"]{background:var(--dl-accent-wash);color:var(--dl-accent-ink);border-color:var(--dl-accent-line)}
.dl-g-badge[data-tone="warn"]{background:var(--dl-warn-bg);color:var(--dl-warn);border-color:var(--dl-warn-line)}
.dl-g-badge[data-tone="success"]{background:var(--dl-ok-bg);color:var(--dl-ok);border-color:var(--dl-ok-line)}
.dl-g-card > .dl-g-badge{align-self:flex-start}
.dl-g-badge[data-tone="danger"]{background:var(--dl-danger-bg);color:var(--dl-danger);border-color:var(--dl-danger-line)}
.dl-g-stat{display:flex;align-items:center;gap:10px;min-width:0;padding:11px 12px;border-radius:var(--dl-r-xs);background:var(--dl-paper-2);border:1px solid var(--dl-rule-soft)}
.dl-g-stat-body{display:flex;flex-direction:column;min-width:0;flex:1}
.dl-g-stat-label{font-size:var(--dl-fs-caption);color:var(--dl-ink-3);letter-spacing:.02em}
.dl-g-stat-value{font-size:15px;font-weight:650;line-height:1.35;font-variant-numeric:tabular-nums}
.dl-g-stat--hero{border:0;background:transparent;padding:0;gap:12px}
.dl-g-stat--hero .dl-g-stat-value{font-size:32px;line-height:1.1;letter-spacing:-.03em}
.dl-g-stat-delta{font-size:var(--dl-fs-caption);color:var(--dl-ink-3);font-variant-numeric:tabular-nums}
.dl-g-stat-delta[data-dir="up"]{color:var(--dl-ok)}
.dl-g-stat-delta[data-dir="down"]{color:var(--dl-danger)}
.dl-g-spark{flex:none;width:72px;height:24px;color:var(--dl-accent);overflow:visible}
.dl-g-hero{display:flex;flex-direction:column;gap:4px;padding:16px;border-radius:var(--dl-r-sm);background:var(--dl-paper-2);border:1px solid var(--dl-rule-soft)}
.dl-g-hero[data-tone="success"]{background:var(--dl-ok-bg)}
.dl-g-hero[data-tone="warning"]{background:var(--dl-warn-bg)}
.dl-g-hero[data-tone="danger"]{background:var(--dl-danger-bg)}
.dl-g-hero-label{font-size:var(--dl-fs-caption);letter-spacing:.06em;color:var(--dl-ink-3)}
.dl-g-hero-value{font-size:32px;line-height:1.1;font-weight:650;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.dl-g-hero-title{font-size:15px;font-weight:650}
.dl-g-hero-subtitle{font-size:13px;color:var(--dl-ink-2)}
.dl-g-progress{display:flex;flex-direction:column;gap:6px;min-width:0}
.dl-g-progress-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--dl-ink-2)}
.dl-g-track{position:relative;height:6px;border-radius:99px;background:var(--dl-rule-soft);overflow:hidden}
.dl-g-fill{position:absolute;inset:0 auto 0 0;border-radius:99px;background:var(--dl-accent)}
.dl-g-target{position:absolute;top:0;bottom:0;width:2px;background:var(--dl-ink-2)}
.dl-g-ring{display:flex;align-items:center;gap:12px}
.dl-g-ring-track{stroke:var(--dl-rule-soft)}
.dl-g-ring-fill{stroke:var(--dl-accent)}
.dl-g-ring-value{font-size:16px;font-weight:650;fill:var(--dl-ink)}
.dl-g-divider{border:0;border-top:1px solid var(--dl-rule-soft);margin:4px 0}
.dl-g-divider--labeled{display:flex;align-items:center;gap:10px;border-top:0;font-size:var(--dl-fs-caption);color:var(--dl-ink-3)}
.dl-g-divider--labeled::before,.dl-g-divider--labeled::after{content:'';height:1px;flex:1;background:var(--dl-rule)}
.dl-g-list{display:flex;flex-direction:column;min-width:0}
.dl-g-li{display:flex;align-items:flex-start;gap:9px;min-width:0;padding:9px 0;border-top:1px solid var(--dl-rule-soft);font-size:14px}
.dl-g-li:first-child{border-top:0;padding-top:0}
.dl-g-li:last-child{padding-bottom:0}
.dl-g-li-body{flex:1;min-width:0}
.dl-g-li-title{font-size:14px;font-weight:600}
.dl-g-li-desc{font-size:12px;color:var(--dl-ink-3)}
.dl-g-kv{display:flex;flex-direction:column;gap:5px;min-width:0}
.dl-g-kv-row{display:flex;align-items:baseline;gap:8px;font-size:13px}
.dl-g-kv-key{flex:none;min-width:40px;font-size:12px;color:var(--dl-ink-3)}
.dl-g-kv-value{min-width:0;font-weight:600;color:var(--dl-ink)}
.dl-g-callout{display:flex;flex-direction:column;gap:4px;padding:12px 13px;border-radius:var(--dl-r-xs);background:var(--dl-paper-2);border:1px solid var(--dl-rule-soft)}
.dl-g-callout[data-tone="success"]{background:var(--dl-ok-bg);border-color:var(--dl-ok-line)}
.dl-g-callout[data-tone="warning"]{background:var(--dl-warn-bg);border-color:var(--dl-warn-line)}
.dl-g-callout[data-tone="error"]{background:var(--dl-danger-bg);border-color:var(--dl-danger-line)}
.dl-g-callout-title{font-size:14px;font-weight:650}
.dl-g-callout-body{margin:0;font-size:13px;color:var(--dl-ink-2)}
.dl-g-image{display:flex;flex-direction:column;gap:5px;margin:0;min-width:0}
.dl-g-image-img{display:block;width:100%;height:auto;max-height:240px;object-fit:cover;border-radius:var(--dl-r-xs);border:1px solid var(--dl-rule-soft);background:var(--dl-paper-2)}
.dl-g-image-label{font-size:var(--dl-fs-caption);color:var(--dl-ink-3)}
.dl-g-image-caption{font-size:var(--dl-fs-caption);color:var(--dl-ink-3)}
.dl-g-avatar{flex:none;width:28px;height:28px;border-radius:50%;color:var(--dl-accent-on);font-size:12px;font-weight:650;display:grid;place-items:center;letter-spacing:.02em}
.dl-g-btn{display:inline-flex;align-items:center;gap:5px}
.dl-g-btn--full{width:100%;justify-content:center}
.dl-g-btn--small{font-size:12px;padding:4px 10px}
.dl-g-btn[data-tone="success"]{background:var(--dl-ok);border-color:var(--dl-ok)}
.dl-g-btn[data-tone="danger"]{background:var(--dl-danger);border-color:var(--dl-danger)}
.dl-g-btn .dl-g-icon{margin-right:0}
.dl-g-switch-row{display:flex;align-items:center;gap:8px}
.dl-g-switch{flex:none;width:36px;height:20px;border-radius:99px;border:1px solid transparent;background:var(--dl-rule-strong);position:relative;cursor:pointer;padding:0}
.dl-g-switch::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dl-paper-pure);box-shadow:0 1px 2px rgb(20 20 19/.2);transition:transform 140ms ease}
.dl-g-switch[data-on="true"]{background:var(--dl-accent)}
.dl-g-switch[data-on="true"]::after{transform:translateX(16px)}
.dl-g-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.dl-g-seg-wrap{display:flex;align-items:center;gap:8px;min-width:0}
.dl-g-seg-label{flex:none;font-size:12px;color:var(--dl-ink-3)}
.dl-g-seg{display:inline-flex;gap:2px;padding:3px;border-radius:10px;background:var(--dl-paper-3);border:1px solid var(--dl-rule-soft)}
.dl-g-seg-opt{appearance:none;border:0;background:transparent;font:inherit;font-size:13px;font-weight:550;color:var(--dl-ink-2);padding:5px 14px;border-radius:8px;cursor:pointer;transition:background 140ms ease,color 140ms ease,box-shadow 140ms ease}
.dl-g-seg-opt[data-active="true"]{background:var(--dl-paper);color:var(--dl-ink);box-shadow:var(--dl-shadow-sm);font-weight:650}
.dl-note{text-align:center;font-size:11.5px;color:var(--dl-ink-3);margin:16px 0 0}
.dl-empty{padding:32px 16px;text-align:center;font-size:13px;color:var(--dl-ink-2);background:var(--dl-paper);border:1px solid var(--dl-rule-soft);border-radius:var(--dl-r-sm);box-shadow:var(--dl-shadow-sm)}

/* 左栏：接真会话之后新增的几处（其余气泡与卡片样式沿用上面） */
.dl-input--area{resize:none;line-height:1.6;max-height:110px;overflow:auto;font-family:inherit}
.dl-bubble--pending{opacity:.6}
/* 「正在输入」的三个点搬到母版块了（搜 bub--typing）：聊天挂的是母版类名，
   老世代的 .dl-typing 从来没匹配上过，留着只会让人以为那边还在生效。 */
.dl-empty--chat{margin:10px 0;text-align:left;padding:20px 18px}
.dl-empty b{display:block;font-size:15px;font-weight:650;color:var(--dl-ink);margin-bottom:5px}
.dl-empty p{display:block;margin:0 0 10px;font-size:13px;line-height:1.65;word-break:break-word}
.dl .dl-empty .dl-btn{font-size:13px}
.dl-msg-error{margin:2px 2px 10px;font-size:13px;line-height:1.55;color:var(--dl-danger);word-break:break-word}
.dl-fold{display:flex;justify-content:center;margin:6px 0 14px}
.dl-fold-btn{appearance:none;cursor:pointer;font:inherit;font-size:11.5px;font-weight:600;color:var(--dl-ink-2);background:var(--dl-paper);border:1px solid var(--dl-rule);border-radius:999px;padding:4px 12px}
.dl-fold-btn:hover{color:var(--dl-ink);border-color:var(--dl-rule-strong)}
.dl .dl-btn:disabled{opacity:.4;cursor:not-allowed;filter:none;transform:none}
.dl-send:disabled{background:var(--dl-rule-strong);color:var(--dl-accent-on);cursor:not-allowed}
.dl :focus-visible{outline:2px solid var(--dl-focus);outline-offset:2px;border-radius:6px}
/* 左栏气泡里的 Markdown：和 genui 卡同一套纸面，不引第三方样式。 */
.dl-md{min-width:0}
.dl-md>:first-child{margin-top:0}
.dl-md>:last-child{margin-bottom:0}
.dl-md p{margin:0}
.dl-md p+p{margin-top:9px}
.dl-md h1,.dl-md h2,.dl-md h3,.dl-md h4,.dl-md h5,.dl-md h6{margin:14px 0 7px;line-height:1.35;font-weight:650;letter-spacing:-.01em;color:var(--dl-ink)}
.dl-md h1{font-size:19.5px}
.dl-md h2{font-size:18px}
.dl-md h3{font-size:16px}
.dl-md h4{font-size:15px}
.dl-md h5,.dl-md h6{font-size:14px;color:var(--dl-ink-2)}
.dl-md ul,.dl-md ol{margin:8px 0;padding-left:20px}
.dl-md li{margin:4px 0}
.dl-md li::marker{color:var(--dl-ink-3)}
.dl-md li>p{margin:0}
.dl-md li ul,.dl-md li ol{margin:4px 0}
.dl-md blockquote{margin:10px 0;padding:2px 0 2px 12px;border-left:3px solid var(--dl-rule-strong);color:var(--dl-ink-2)}
.dl-md blockquote>:first-child{margin-top:0}
.dl-md blockquote>:last-child{margin-bottom:0}
.dl-md code{font-family:var(--dl-mono);font-size:.92em;background:var(--dl-paper-3);border:1px solid var(--dl-rule-soft);border-radius:5px;padding:1px 5px}
.dl-md pre{margin:10px 0;padding:11px 13px;background:var(--dl-paper-2);border:1px solid var(--dl-rule);border-radius:10px;overflow:auto;line-height:1.55}
.dl-md pre code{background:transparent;border:0;padding:0;font-size:13px;white-space:pre;word-break:normal}
.dl-md a{color:var(--dl-accent-ink);text-decoration:underline;text-underline-offset:3px}
.dl-md a:hover{color:var(--dl-ink)}
.dl-md hr{border:0;border-top:1px solid var(--dl-rule);margin:12px 0}
.dl-md strong{font-weight:650}
.dl-md em{font-style:italic}
.dl-md del{color:var(--dl-ink-3)}
.dl-md-table{min-width:0;overflow-x:auto;margin:10px 0}
.dl-md table{width:100%;border-collapse:collapse;font-size:13px}
.dl-md th{padding:6px 8px;text-align:left;font-size:11.5px;font-weight:600;letter-spacing:.02em;color:var(--dl-ink-3);border-bottom:1px solid var(--dl-rule)}
.dl-md td{padding:7px 8px;border-bottom:1px solid var(--dl-rule-soft);vertical-align:top;word-break:break-word}
.dl-md tr:last-child td{border-bottom:0}

/* 左栏 dsh-ui spec：表格/图表/步骤/时间线/代码/链接。气泡里的卡不再叠一层重边框：
   气泡自己是浅灰纸，里面的卡用白底细线，只做一层轻内衬。 */
.dl-spec{display:flex;flex-direction:column;min-width:0}
.dl-spec .dl-g-card{background:var(--dl-paper);border-color:var(--dl-rule-soft);box-shadow:none;padding:14px 15px}
.dl-g-root-title{font-size:15px;font-weight:650;letter-spacing:-.01em}
.dl-g-table{width:100%;border-collapse:collapse;font-size:13px}
.dl-g-table th{text-align:left;font-size:var(--dl-fs-caption);font-weight:600;letter-spacing:.04em;color:var(--dl-ink-3);padding:6px 8px;border-bottom:1px solid var(--dl-rule)}
.dl-g-table td{padding:7px 8px;border-bottom:1px solid var(--dl-rule-soft);vertical-align:top;word-break:break-word}
.dl-g-table tr:last-child td{border-bottom:0}
.dl-g-table--num{text-align:right;font-variant-numeric:tabular-nums}
.dl-g-chart{display:flex;flex-direction:column;gap:6px;min-width:0}
.dl-g-chart-row{display:flex;align-items:center;gap:8px;font-size:12px;min-width:0}
.dl-g-chart-label{flex:none;width:64px;color:var(--dl-ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dl-g-chart-track{flex:1;min-width:0;height:8px;border-radius:99px;background:var(--dl-rule-soft);overflow:hidden}
.dl-g-chart-fill{display:block;height:100%;border-radius:99px;background:var(--dl-accent)}
.dl-g-chart-value{flex:none;font-weight:600;font-variant-numeric:tabular-nums;color:var(--dl-ink)}
.dl-g-chart-svg{width:100%;height:64px;color:var(--dl-accent)}
.dl-g-chart-legend{font-size:11.5px;color:var(--dl-ink-3)}
.dl-g-chart--donut{flex-direction:row;align-items:center;gap:12px}
.dl-g-chart-donut{flex:none;width:68px;height:68px;color:var(--dl-accent)}
.dl-g-chart-donut-track{stroke:var(--dl-rule-soft);stroke-opacity:1}
.dl-g-chart-key{display:flex;flex-direction:column;gap:3px;font-size:12px;min-width:0;flex:1}
.dl-g-chart-key-row{display:flex;align-items:center;gap:5px;min-width:0}
.dl-g-chart-dot{flex:none;width:7px;height:7px;border-radius:50%;background:currentColor;color:var(--dl-accent)}
.dl-g-chart-key-row b{margin-left:auto;font-variant-numeric:tabular-nums}
.dl-g-steps{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;counter-reset:dlstep}
.dl-g-step{position:relative;padding-left:24px;font-size:13px;counter-increment:dlstep}
.dl-g-step::before{content:counter(dlstep);position:absolute;left:0;top:1px;width:17px;height:17px;border-radius:50%;display:grid;place-items:center;font-size:11.5px;font-weight:650;background:var(--dl-paper-3);color:var(--dl-ink-2)}
.dl-g-step--now::before{background:var(--dl-accent);color:var(--dl-accent-on)}
.dl-g-step-title{font-weight:600}
.dl-g-step-desc{display:block;font-size:12px;color:var(--dl-ink-3)}
.dl-g-timeline{display:flex;flex-direction:column;gap:8px;min-width:0}
.dl-g-tl{display:flex;gap:9px;min-width:0;font-size:13px}
.dl-g-tl-time{flex:none;width:54px;font-size:11.5px;color:var(--dl-ink-3);font-variant-numeric:tabular-nums}
.dl-g-tl-body{display:flex;flex-direction:column;min-width:0}
.dl-g-tl-title{font-weight:600}
.dl-g-tl-desc{font-size:12px;color:var(--dl-ink-3)}
.dl-g-code{margin:0;padding:10px 12px;border-radius:8px;background:var(--dl-paper-2);border:1px solid var(--dl-rule-soft);font-family:var(--dl-mono);font-size:13px;line-height:1.55;overflow-x:auto;white-space:pre-wrap;word-break:break-word}
.dl-g-link{color:var(--dl-accent-ink);text-decoration:underline;text-underline-offset:3px}

/* 个人助手：一整页配置（main 槽位）。与右栏卡片同一套纸墨 token，只多表单控件。 */
.dl-assist{height:100%;min-height:0;overflow:auto;padding:var(--dl-sp-5);background:var(--dl-canvas);color:var(--dl-ink);font-family:inherit;font-size:var(--dl-fs-body);line-height:1.65}
.dl-assist-inner{max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:18px}
/* 母版的 .panel 自己不留内边距（内容行 .crow 各自带）。这一页的子项没有自带内边距，
   所以在这里给面板补一圈内衬与行距，否则第一行会贴在边框上。 */
.dl-assist .panel{padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.dl-assist-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:2px 2px 0}
/* 页标题走母版的显示字体与字号：节标题是 .sec h2（25px 衬线），页标题不能再矮一头。 */
.dl-assist-title{font-family:var(--font-display);font-size:var(--text-2xl);font-weight:500;letter-spacing:var(--tracking-display);line-height:var(--leading-tight)}
.dl-assist-sub{font-size:13px;color:var(--dl-ink-2)}
.dl-assist-pill{margin-left:auto;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;border:1px solid var(--dl-ok-line);background:var(--dl-ok-bg);color:var(--dl-ok);font-size:12px;font-weight:600}
.dl-assist-pill[data-tone="warn"]{border-color:var(--dl-warn-line);background:var(--dl-warn-bg);color:var(--dl-warn)}
.dl-assist-pill[data-tone="muted"]{border-color:var(--dl-rule);background:var(--dl-paper-3);color:var(--dl-ink-3)}
.dl-assist-pill[data-tone="danger"]{border-color:var(--dl-danger-line);background:var(--dl-danger-bg);color:var(--dl-danger)}
.dl-assist-pill::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}
.dl-assist-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
.dl-assist-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.dl-assist-field>span{font-size:12px;letter-spacing:.02em;color:var(--dl-ink-2)}
.dl-assist-field input,.dl-assist-field select,.dl-assist-field textarea{appearance:none;width:100%;font:inherit;font-size:13px;padding:7px 9px;color:var(--dl-ink);background:var(--dl-paper-2);border:1px solid var(--dl-rule);border-radius:8px;box-shadow:none}
.dl-assist-field input:focus,.dl-assist-field select:focus,.dl-assist-field textarea:focus{outline:2px solid var(--dl-accent-wash);outline-offset:1px;border-color:var(--dl-accent-line)}
.dl-assist-field input:disabled,.dl-assist-field select:disabled,.dl-assist-field textarea:disabled{opacity:.55}
.dl-assist-field textarea{min-height:78px;resize:vertical;line-height:1.6}
.dl-assist-checks{display:flex;flex-direction:column;gap:7px}
.dl-assist-check{display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer}
.dl-assist-check input{margin:3px 0 0;accent-color:var(--dl-accent)}
.dl-assist-check small{margin-left:auto;font-size:11.5px;color:var(--dl-ink-2);white-space:nowrap}
.dl-assist-hint{margin:0;font-size:12px;color:var(--dl-ink-2)}
.dl-assist-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dl-assist-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dl-assist-msg{font-size:13px;color:var(--dl-ink-2)}
.dl-assist-msg[data-tone="ok"]{color:var(--dl-ok)}
.dl-assist-msg[data-tone="warn"]{color:var(--dl-warn)}
.dl-assist-msg[data-tone="bad"]{color:var(--dl-danger)}
.dl-assist-problems{margin:0;padding-left:18px;font-size:13px;color:var(--dl-danger)}
.dl-assist-mem{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.dl-assist-mem>div{display:flex;flex-direction:column;gap:2px;padding:8px 10px;background:var(--dl-paper-2);border:1px solid var(--dl-rule-soft);border-radius:var(--dl-r-xs)}
.dl-assist-mem b{font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}
.dl-assist-mem span{font-size:11.5px;color:var(--dl-ink-2)}
/* 动作失败条：任何一页把「刚才那一下没成」落在原处时都用它（.dl-assist-msg[data-tone]）。
   页面级三张脸（读取中 / 读不到 / 空）从 S5 起由母版 paneBody 提供，这里不再留一套。 */
.dl-assist-msg{margin:0}
/* 悄悄话 2026-12-10 从日常数据页搬进这一列：只把它的两个外壳收进设置页的画法——
   工具条读成一张卡，内层 .pane 不再自带内边距与滚动（外层 .dl-assist 已经在滚）。
   组件本身与 .wh / .ev-list / .rule-list 那套母版样式一行没改，换位置不改样子。 */
.dl-assist .stage-bar{padding:12px 14px;background:var(--dl-paper);border:1px solid var(--dl-rule-soft);border-radius:var(--dl-r-xs)}
.dl-assist .pane{padding:0;overflow:visible}
/* 个人助手 · 任务页的卡片胶水（S6 起改用任务卡，表格已退场）：
   母版 .det-card 由皮肤块提供，这里只补真数据带来的四件事——已到期的行内小旗、
   互跳命中的整卡高亮、只读目标落点、只读的「她做过的」勾。 */
.dl .row-flag{display:block;margin-top:2px;font-size:11.5px;color:var(--dl-warn)}
/* 元信息行里的目标落点：按文字链接画，不抢状态徽标的重量。 */
.dl .det-meta .linkish{appearance:none;border:0;background:none;padding:0;font:inherit;color:var(--dl-accent-ink);text-decoration:underline;text-underline-offset:2px;cursor:pointer}
/* 「她做过的」是只读历史：同一套 .conds 形状，但不给可点的假象。 */
.dl .det-card .conds .cond-btn{cursor:default}
.dl .det-card .conds .cond-btn:hover .cond-text{color:var(--dl-ink)}
.dl .det-card .task-done .cond-box{background:var(--dl-accent);border-color:var(--dl-accent);color:var(--dl-accent-on)}
/* 工作页详情：母版 det-card。成功条件复用母版的 rule-list，但它的序号圈会和
   勾选框撞位，所以卡片里让开序号；mut 只在 tl 与 crow-title 里有样式，
   详情里的说明句在这里补一条同形的。 */
.dl .det-card .rule-list{padding:0;gap:0}
.dl .det-card .rule-list li{padding-left:0}
.dl .det-card .rule-list li::before{display:none}
.dl .det-card .rule-list li + li{border-top:1px solid var(--dl-rule-soft)}
.dl .det-card .mut{margin:0;font-size:12px;line-height:1.6;color:var(--dl-ink-3)}
.dl .det-card .mut--warn{color:var(--dl-warn)}
/* 动作失败的条：贴着动作段，用危险色，code 与原因照原文。 */
.dl .det-note{margin:0;font-size:12px;line-height:1.6;color:var(--dl-danger)}
/* 卡住的原因在元信息行里，比其余元信息重一档。 */
.dl .det-blocked{color:var(--dl-danger)}
/* 推进表单：一行输入 + 记下/取消，窄屏折成一列（见页面断点块）。 */
.dl .det-advance{display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap}
.dl .det-advance .dl-assist-field{flex:1;min-width:180px}

/* ── 工作页看板（Trello 式列 + 卡片）──────────────────────────────────────
   结构：目标切换条 → 看板头卡 → 横向滚动的列区。视觉只取 .dl 现有 token：
   暖纸列底、纯白卡片、细发丝线、软投影；列宽 230，窄容器 200。
   拖拽是增强：卡片编辑器里另有「分区」下拉，键盘与触屏不依赖拖放。 */
.dl .wk-head-wrap{display:block;min-width:0}
.dl .wk-head-wrap .stage-meta strong{font-size:14px;font-weight:650;letter-spacing:0}
/* 目标下拉：和 .wk-field select 同一套纸底细线，不在工具条里裸奔。
   目标切换收在阶段条里（2026-12-20），不再单独占一条通栏；长名字截断。 */
.dl .wk-goal-select{display:flex;align-items:center;gap:8px;min-width:0;max-width:min(300px,100%);font-size:11.5px;color:var(--dl-ink-2)}
.dl .wk-goal-select > span{flex:none;letter-spacing:.04em}
.dl .wk-goal-select select{
  appearance:none;-webkit-appearance:none;
  min-width:0;width:clamp(150px,20vw,230px);max-width:100%;
  padding:6px 30px 6px 10px;
  color:var(--dl-ink);background-color:var(--dl-paper);
  background-image:linear-gradient(45deg,transparent 50%,var(--dl-ink-3) 50%),linear-gradient(135deg,var(--dl-ink-3) 50%,transparent 50%);
  background-position:calc(100% - 14px) calc(50% - 2px),calc(100% - 9px) calc(50% - 2px);
  background-size:5px 5px,5px 5px;background-repeat:no-repeat;
  border:1px solid var(--dl-rule);border-radius:var(--dl-r-xs);
  font:inherit;font-size:12.5px;line-height:1.4;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;cursor:pointer;
}
.dl .wk-goal-select select:hover{border-color:var(--dl-rule-strong)}
.dl .wk-goal-select select:focus-visible{outline:2px solid var(--dl-accent-wash);outline-offset:1px;border-color:var(--dl-accent-line)}
.dl .wk-board-tab{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:240px;padding:5px 11px;border:1px solid var(--dl-rule);border-radius:999px;background:var(--dl-paper);color:var(--dl-ink-2);font:inherit;font-size:12px;font-weight:550;white-space:nowrap;cursor:pointer}
.dl .wk-board-tab:hover{background:var(--dl-paper-2);color:var(--dl-ink)}
.dl .wk-board-tab[aria-selected="true"]{border-color:var(--dl-accent-line);background:var(--dl-accent-wash);color:var(--dl-accent-ink);font-weight:650}
.dl .wk-board-tab:focus-visible{outline:2px solid var(--dl-accent-line);outline-offset:1px}
.dl .wk-tab-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.dl .wk-tab-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dl-ink-3)}
.dl .wk-tab-dot[data-tone="ok"]{background:var(--dl-ok)}
.dl .wk-tab-dot[data-tone="warn"]{background:var(--dl-warn)}
.dl .wk-tab-dot[data-tone="danger"]{background:var(--dl-danger)}
.dl .wk-stack{max-width:none;height:100%;min-height:0;display:flex;flex-direction:column;gap:16px}
.dl .wk-board-area{display:flex;flex:1;flex-direction:column;gap:8px;min-width:0;min-height:0}
.dl .wk-board-area--cards{overflow-y:auto}
.dl .wk-scroll-wrap{position:relative;display:flex;flex:1;min-width:0;min-height:0}
.dl .wk-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 14px;background:var(--dl-paper);border:1px solid var(--dl-rule);border-radius:var(--dl-r-sm);box-shadow:var(--dl-shadow-sm)}
.dl .wk-head-main{display:flex;flex:1 1 240px;flex-direction:column;gap:6px;min-width:0}
.dl .wk-title{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:0;font-size:14px;line-height:1.55;font-weight:650;color:var(--dl-ink);overflow-wrap:anywhere}
.dl .wk-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--dl-ink-2);font-variant-numeric:tabular-nums}
.dl .wk-sum{font-variant-numeric:tabular-nums}
.dl .wk-sum--warn{color:var(--dl-warn);font-weight:600}
.dl .wk-sum--danger{color:var(--dl-danger);font-weight:600}
.dl .wk-head-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:1 1 auto}
/* 视图切换推到动作行右端：左侧是目标级动作（详情 / 推进），右侧是看板怎么摆。 */
.dl .wk-head-actions .wk-view{margin-left:auto}
.dl .wk-scroll{display:flex;align-items:flex-start;gap:12px;min-height:0;height:100%;padding:2px 2px 8px;overflow-x:scroll;overflow-y:auto;overscroll-behavior-x:contain;scrollbar-gutter:stable}
/* 下方的横向滚动条常驻：轨道一直画出来，不靠浏览器悬浮时才出现。 */
.dl .wk-scroll::-webkit-scrollbar{height:11px}
.dl .wk-scroll::-webkit-scrollbar-thumb{background:var(--dl-ink-3);border-radius:99px;border:3px solid var(--dl-paper-2);background-clip:padding-box}
.dl .wk-scroll::-webkit-scrollbar-track{background:var(--dl-paper-2);border-radius:99px}
.dl .wk-board-area{display:flex;flex-direction:column;gap:8px;min-width:0}
.dl .wk-scroll-wrap{position:relative;min-width:0}
/* 看板工具条：分区数 + 左右滚动（可点的静止入口）+ 添加分区，放在列区上方，
   不靠悬停才出现的细滚动条，也不把「添加分区」藏到最后一列后面。 */
.dl .wk-board-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px;padding:0 2px}
.dl .wk-board-meta{font-size:11.5px;color:var(--dl-ink-3);font-variant-numeric:tabular-nums}
.dl .wk-board-tools{display:flex;align-items:center;gap:4px}
.dl .wk-nav-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:1px solid var(--dl-rule);border-radius:8px;background:var(--dl-paper);color:var(--dl-ink-2);cursor:pointer}
.dl .wk-nav-btn:hover:not(:disabled){background:var(--dl-paper-2);color:var(--dl-ink);border-color:var(--dl-rule-strong)}
.dl .wk-nav-btn:focus-visible{outline:2px solid var(--dl-accent-line);outline-offset:1px}
.dl .wk-nav-btn:disabled{opacity:.35;cursor:default}
.dl .wk-foot{margin:0;font-size:11.5px;line-height:1.6;color:var(--dl-ink-2)}
.dl .wk-col{flex:1 0 210px;max-width:340px;display:flex;flex-direction:column;gap:8px;min-width:0;padding:10px;background:var(--dl-paper-2);border:1px solid var(--dl-rule);border-radius:var(--dl-r-sm)}
.dl .wk-col.is-drop{border-color:var(--dl-accent-line);box-shadow:inset 0 0 0 2px var(--dl-accent-wash)}
.dl .wk-col.is-skel{min-height:150px;border-style:dashed}
.dl .wk-col-head{display:flex;align-items:center;gap:6px;min-width:0}
.dl .wk-col-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--dl-ink-3)}
.dl .wk-col-dot[data-kind="doing"]{background:var(--dl-accent)}
.dl .wk-col-dot[data-kind="persistent"]{background:var(--dl-violet)}
.dl .wk-col-dot[data-kind="done"]{background:var(--dl-ok)}
.dl .wk-col-title-wrap{display:flex;flex:1;flex-direction:column;gap:1px;min-width:0}
/* 标题与计数成一组（「待办 7」），右侧只留「编辑」；计数不再和编辑按钮粘成「7 编辑」。 */
.dl .wk-col-title-row{display:flex;align-items:baseline;gap:5px;min-width:0}
.dl .wk-col-title{flex:0 1 auto;min-width:0;margin:0;font-size:12.5px;font-weight:650;line-height:1.4;color:var(--dl-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dl .wk-col-sub{font-size:11.5px;line-height:1.35;color:var(--dl-ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dl .wk-col-count{flex:none;font-size:var(--text-xs);color:var(--dl-ink-3);font-variant-numeric:tabular-nums}
.dl .wk-col-actions{display:flex;flex:none;align-items:center;gap:2px}
.dl .wk-col-edit-btn{padding:0 8px}
.dl .wk-col-input{flex:1;min-width:0;padding:4px 6px;color:var(--dl-ink);background:var(--dl-paper-pure);border:1px solid var(--dl-accent-line);border-radius:6px;font:inherit;font-size:13px;font-weight:650}
.dl .wk-col-edit{display:flex;flex-direction:column;gap:6px;padding:8px;background:var(--dl-paper-pure);border:1px solid var(--dl-rule);border-radius:var(--dl-r-xs)}
.dl .wk-cards{display:flex;flex-direction:column;gap:6px;min-width:0}
.dl .wk-card{display:flex;flex-direction:column;gap:3px;min-width:0;padding:7px 8px;background:var(--dl-paper-pure);border:1px solid var(--dl-rule-soft);border-radius:var(--dl-r-xs);box-shadow:var(--dl-shadow-sm);cursor:grab;user-select:none}
.dl .wk-card:hover{border-color:var(--dl-rule-strong)}
.dl .wk-card:focus-visible{outline:2px solid var(--dl-accent-line);outline-offset:1px}
.dl .wk-card.is-dragging{opacity:.55}
.dl .wk-card.is-editing{gap:7px;cursor:default;user-select:text}
.dl .wk-card-title{font-size:12.5px;line-height:1.5;color:var(--dl-ink);overflow-wrap:anywhere}
.dl .wk-card-badges{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.dl .wk-card-badge{padding:1px 6px}
.dl .wk-card-note{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:11.5px;line-height:1.55;color:var(--dl-ink-2);overflow-wrap:anywhere}
/* 卡片编辑弹窗的字段（2026-12-20）：标签 13px / 输入 13.5px（原 11.5px 太小）；
   优先级 / 谁看 / 到期 用两列网格，不再三列硬挤。 */
.dl .wk-field{display:flex;flex-direction:column;gap:5px;min-width:0;font-size:13px;line-height:1.5;color:var(--dl-ink-2)}
.dl .wk-field-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px}
.dl .wk-field-row .wk-field{flex:none}
.dl .wk-field input,.dl .wk-field textarea,.dl .wk-field select{appearance:none;width:100%;padding:7px 9px;color:var(--dl-ink);background:var(--dl-paper);border:1px solid var(--dl-rule);border-radius:8px;font:inherit;font-size:13.5px;line-height:1.5;resize:vertical}
.dl .wk-field textarea{min-height:76px}
.dl .wk-field input:focus,.dl .wk-field textarea:focus,.dl .wk-field select:focus{outline:2px solid var(--dl-accent-wash);outline-offset:1px;border-color:var(--dl-accent-line)}
.dl .wk-edit-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dl .wk-danger-text{color:var(--dl-danger)}
.dl .wk-confirm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 10px;background:var(--dl-danger-bg);border:1px solid var(--dl-danger-line);border-radius:var(--dl-r-xs)}
.dl .wk-confirm-text{flex:1;min-width:0;font-size:12.5px;line-height:1.5;color:var(--dl-danger);overflow-wrap:anywhere}
.dl .wk-error{margin:0;font-size:11.5px;line-height:1.5;color:var(--dl-danger)}
.dl .wk-error--board{padding:8px 10px;background:var(--dl-danger-bg);border:1px solid var(--dl-danger-line);border-radius:var(--dl-r-xs)}
.dl .wk-add{appearance:none;display:flex;align-items:center;justify-content:center;gap:5px;width:100%;padding:6px 8px;border:1px dashed var(--dl-rule-strong);border-radius:var(--dl-r-xs);background:transparent;color:var(--dl-ink-2);font:inherit;font-size:12px;cursor:pointer}
.dl .wk-add:hover:not(:disabled){background:var(--dl-paper-pure);color:var(--dl-ink);border-color:var(--dl-accent-line)}
.dl .wk-add:disabled{opacity:.5;cursor:default}
.dl .wk-add-form{display:flex;flex-direction:column;gap:6px}
.dl .wk-card-input{width:100%;padding:6px 8px;color:var(--dl-ink);background:var(--dl-paper-pure);border:1px solid var(--dl-rule);border-radius:6px;font:inherit;font-size:12.5px}
.dl .wk-card-input:focus{outline:2px solid var(--dl-accent-wash);outline-offset:1px;border-color:var(--dl-accent-line)}
.dl .wk-add-col{flex:0 0 200px;display:flex;align-items:center;justify-content:center;gap:6px;min-height:72px;padding:10px;border:1px dashed var(--dl-rule-strong);border-radius:var(--dl-r-sm);background:transparent;color:var(--dl-ink-2);font:inherit;font-size:12.5px;cursor:pointer}
.dl .wk-add-col:hover:not(:disabled){background:var(--dl-paper-2);color:var(--dl-ink);border-color:var(--dl-accent-line)}
.dl .wk-add-col:disabled{cursor:default;opacity:.55}
.dl .wk-add-col.is-full{align-items:center;color:var(--dl-ink-3);font-size:12px}
.dl .wk-add-col-form{flex:0 0 200px;display:flex;flex-direction:column;gap:6px;padding:10px;background:var(--dl-paper-2);border:1px solid var(--dl-accent-line);border-radius:var(--dl-r-sm)}
.dl .wk-skeleton{display:flex;gap:12px;min-height:150px}
.dl .wk-skel-line{display:block;height:10px;border-radius:6px;background:linear-gradient(90deg,var(--dl-rule),var(--dl-paper),var(--dl-rule));background-size:200% 100%;animation:dl-skel 1.6s ease-in-out infinite}
.dl .wk-skel-line:nth-child(2){width:78%}
.dl .wk-skel-line:nth-child(3){width:56%}
.dl .wk-empty-cta{display:flex;justify-content:center;padding-top:2px}
.dl .wk-form{display:flex;flex-direction:column;gap:12px}
/* 视图切换：看板（横向 Trello 列）/ 卡片（纵向大卡）。
   卡片视图把分区重排成「持久化 → 进行中 → 自定义 → 待办 → 已完成」，
   待办与已完成可收起；看板视图保持宿主给的列顺序。 */
.dl .wk-view{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--dl-rule);border-radius:8px;background:var(--dl-paper-3)}
.dl .wk-view-opt{appearance:none;border:0;background:transparent;padding:3px 9px;border-radius:6px;font:inherit;font-size:11.5px;line-height:1.45;font-weight:550;color:var(--dl-ink-2);cursor:pointer}
.dl .wk-view-opt:hover{color:var(--dl-ink)}
.dl .wk-view-opt[aria-pressed="true"]{background:var(--dl-paper-pure);color:var(--dl-ink);font-weight:650;box-shadow:var(--dl-shadow-sm)}
.dl .wk-view-opt:focus-visible{outline:2px solid var(--dl-accent-line);outline-offset:1px}
.dl .wk-card-list{display:flex;flex-direction:column;gap:12px;min-width:0}
.dl .wk-col--cards{flex:none;width:100%;max-width:none;gap:9px;padding:12px 14px;background:var(--dl-paper);border-radius:var(--dl-r-sm)}
.dl .wk-col--cards .wk-col-title{font-size:14px;white-space:normal;overflow:visible}
.dl .wk-col--cards .wk-cards{gap:8px}
.dl .wk-card--lg{padding:12px 14px;gap:5px;border-radius:var(--dl-r-sm)}
.dl .wk-card--lg .wk-card-title{font-size:14px;font-weight:600;line-height:1.5}
.dl .wk-card--lg .wk-card-note{-webkit-line-clamp:3;font-size:12px}
/* 卡片编辑浮层：遮罩层里的独立卡，不再挤在 230px 的列里。 */
.dl .wk-dialog-body{display:flex;flex-direction:column;gap:12px;min-height:0;padding:16px 20px 18px;overflow-y:auto}
.dl .wk-card-editor{display:flex;flex-direction:column;gap:12px;min-width:0}
.dl .wk-editor-sub{margin:0;font-size:12.5px;line-height:1.5;color:var(--dl-ink-3);overflow-wrap:anywhere}
.dl .wk-field .wk-editor-title-input{font-size:15px;font-weight:600;padding:9px 11px}
/* 编辑卡片底栏：钉在弹窗底部（不随正文滚走）；动作顺序 保存/取消 → 问问 Diva → 删除。 */
.dl .wk-edit-foot{display:grid;gap:10px;width:100%;min-width:0}
.dl .wk-edit-foot .wk-edit-actions{width:100%;gap:8px}
.dl .wk-edit-foot .wk-edit-danger{margin-left:auto}
.dl .wk-col-toggle{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--dl-ink-3);cursor:pointer}
.dl .wk-col-toggle:hover{background:var(--dl-paper-3);color:var(--dl-ink)}
.dl .wk-col-toggle:focus-visible{outline:2px solid var(--dl-accent-line);outline-offset:1px}
.dl .wk-col-toggle svg{transition:transform 140ms ease}
.dl .wk-col-toggle[aria-expanded="false"] svg{transform:rotate(-90deg)}
.dl .wk-card-list > .wk-add-col,.dl .wk-card-list > .wk-add-col-form{flex:none;width:100%;min-height:48px}
.dl .wk-col-body{display:flex;flex-direction:column;gap:8px;min-width:0}
.dl .wk-col-body[hidden]{display:none}
.dl .wk-skeleton--cards{flex-direction:column}
.dl .wk-skeleton--cards .wk-col{flex:1 0 auto;width:auto;min-height:96px}
/* 空表单的「创建目标」必须看得出不能按：皮肤的 button:disabled 只降到 0.68，珊瑚底仍像可点。 */
.dl .wk-create:disabled{opacity:.45;filter:saturate(.25);cursor:not-allowed}
/* 个人助手 · 悄悄话页：母版 .wh / .ev-list / .wh-result 由皮肤块提供（S7 起整页换母版，
   旧的 .dl-whisper-* 一套已退场）。只补一处：皮肤里 .dl .ev-list{display:grid} 会把
   hidden 属性盖掉，依据键的 aria-expanded 与这块的显隐就不同步了。 */
.dl .ev-list[hidden]{display:none}
/* 页签容器：四个 stage 常驻，非当前页只靠 hidden 让开。
   SKIN_CSS 里 .dl .stage{display:grid} 与 .dl [hidden]{display:none} 同权重、写在后面，
   会把 hidden 盖掉，所以这里抬一格权重。 */
.dl .stage[hidden]{display:none}
/* 工作页两个 pane-stack 也自带 display:grid，同一个原因要自己让开。 */
.dl .pane-stack[hidden]{display:none}
/* 任务页的空态整块常驻、靠 hidden 让开，皮肤里 .dl .empty-state{display:grid} 同样会盖掉它——
   不补这一条，有 6 行数据时「当前筛选下没有任务」还挂在页面上（假空态）。 */
.dl .empty-state[hidden]{display:none}
/* 个人助手 · 追溯页：节点、断点、上游、下游。链的顺序由宿主给，页面不重排。 */
.dl-trace{display:flex;flex-direction:column;gap:11px;min-width:0}
.dl-trace-h{margin:0;font-size:12px;font-weight:600;color:var(--dl-ink-3);letter-spacing:.02em}
.dl-trace-node{display:flex;flex-direction:column;gap:5px;padding:11px 12px;background:var(--dl-paper);border:1px solid var(--dl-rule);border-radius:var(--dl-r-sm);box-shadow:var(--dl-shadow-sm)}
.dl-trace-node-head,.dl-trace-ref-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.dl-trace-node-label,.dl-trace-ref-label{flex:1;min-width:0;font-size:14px;font-weight:600;line-height:1.5}
.dl-trace-pill{margin-left:0}
.dl-trace-ref-kind{flex:none;padding:2px 7px;border-radius:var(--dl-r-sm);background:var(--dl-paper-3);border:1px solid var(--dl-rule);font-size:11.5px;font-weight:600;color:var(--dl-ink-2)}
.dl-trace-ref-meta{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--dl-ink-3);font-variant-numeric:tabular-nums}
.dl-trace-section{display:flex;flex-direction:column;gap:6px}
.dl-trace-list{display:flex;flex-direction:column;gap:5px;margin:0;padding:0;list-style:none}
.dl-trace-ref{display:flex;flex-direction:column;gap:4px;padding:9px 10px;background:var(--dl-paper-3);border-left:2px solid var(--dl-rule-strong);border-radius:0 var(--dl-r-sm) var(--dl-r-sm) 0}
.dl-trace-degraded{display:flex;flex-direction:column;gap:5px;padding:10px 12px;border:1px solid var(--dl-warn-line);background:var(--dl-warn-bg);border-radius:var(--dl-r-sm);font-size:13px;line-height:1.6}
.dl-trace-degraded b{color:var(--dl-warn)}
.dl-trace-missing{display:flex;flex-direction:column;gap:3px;margin:0;padding:0;list-style:none;font-size:12px}
.dl-trace-missing-row{display:flex;gap:8px;flex-wrap:wrap;align-items:baseline}
.dl-trace-actions{display:flex;gap:6px}
.dl-trace-retry{padding:3px 9px;font-size:11.5px}
/* ── 窄容器：紧凑排版（容器 ≤640）─────────────────────────────────────────
   两栏→单栏不在这里做：那是皮肤的活（960 已由 scope-css.mjs 映到容器 760，
   见文件头那条记录——680 宽容器在 640 阈值下仍是两栏、右栏只剩 270px）。
   这里只补母版没有的胶水，选择器必须落在运行时真的会渲染的类上
   （.desk/.chat/.ledger/.pane/.task-card/.sec 这一套；.dl-app/.dl-chat 之类是历史 CSS，不许再写）。
   容器名 daily 就用在这里：皮肤里转换出来的两条是无名 @container（按最近容器匹配），
   这一条点名 daily，等于声明「窄宽胶水只认 .dl 这个面板」。 */
@container daily (max-width: 640px){
/* 任务卡：窄容器里左右留白收一档，按钮照常折行。 */
.dl .task-card{ padding: var(--space-3); }
/* 分区头：标题与计数换行，计数不悬在右端外面。 */
.dl .sec{flex-wrap:wrap}
.dl .sec-count{margin-left:0}
/* 对话框：窄面板里按容器宽贴边。
   基规则 .dl dialog.claude-dialog 是 (0,2,1) 且写在 2100 行以后，同特异性又更早写的规则会输，
   所以这里带 [open]（(0,3,1)），胜负不再由源码顺序决定。宽度用 cqw 跟随 .dl 面板：
   dialog 的百分比基准是初始包含块，modal 在宽窗口 + 窄面板时会宽出面板。
   modal 下的实际基准未在真宿主量过，S11 真面板验一次。 */
.dl dialog.claude-dialog[open]{width:calc(100cqw - 16px);max-height:calc(100dvh - 16px)}
.dl dialog.claude-dialog.claude-dialog--wide[open]{width:calc(100cqw - 16px)}
/* 个人助手：两栏网格收成一栏，字段行竖排。 */
.dl .dl-assist{padding:12px}
.dl .dl-assist-grid{grid-template-columns:minmax(0,1fr)}
.dl .dl-assist-mem{grid-template-columns:minmax(0,1fr)}
.dl .det-advance{flex-direction:column;align-items:stretch}
.dl .det-advance .dl-assist-field{min-width:0}
/* 工作看板：窄容器里列收一档、工具条留白收一档，横向滚动照旧。 */
.dl .wk-head-wrap .stage-bar{padding-inline:12px}
.dl .wk-col{flex-basis:190px}
.dl .wk-add-col,.dl .wk-add-col-form{flex-basis:176px}
/* 编辑卡片：窄面板里字段两列收成一列，底栏按钮照常折行（删除键不再顶到最右）。 */
.dl .wk-field-row{grid-template-columns:minmax(0,1fr)}
.dl .wk-edit-foot .wk-edit-actions{gap:6px}
.dl .wk-edit-foot .wk-edit-danger{margin-left:0}
/* 卡片网格收成一列。 */
.dl .dl-g-grid{--dl-g-cols:1}
}
@media (prefers-reduced-motion:reduce){.dl-tab, .dl .dl-btn, .dl-g-switch, .dl-g-seg-opt{transition:none}.dl .wk-col-toggle svg{transition:none}.dl .crow.is-skel > *{animation:none;background:var(--border)}}

/* ── 控件补全：按钮四变体 / 徽标五态 / 键帽 / 开关 / 可折叠分区头 ──────────
   .dl-btn 仍是"实心主行动"（墨色底），新增 accent（赤陶）、secondary（纸底描边）、
   ghost（无底）、compact（小号）。徽标沿用 .dl-g-badge，补 ok / plain 两态。 */
.dl .dl-btn--accent{background:var(--dl-accent);border-color:var(--dl-accent);color:var(--dl-accent-on)}
.dl .dl-btn--accent:hover{background:color-mix(in oklab,var(--dl-accent),black 10%);border-color:color-mix(in oklab,var(--dl-accent),black 10%)}
.dl .dl-btn--secondary{background:var(--dl-paper);border-color:var(--dl-rule);color:var(--dl-ink);box-shadow:var(--dl-shadow-sm)}
.dl .dl-btn--secondary:hover{background:var(--dl-paper-2);border-color:var(--dl-rule-strong);color:var(--dl-ink)}
.dl .dl-btn--ghost{background:transparent;border-color:transparent;color:var(--dl-ink-2);box-shadow:none}
.dl .dl-btn--ghost:hover{background:var(--dl-paper-3);color:var(--dl-ink);border-color:transparent}
.dl .dl-btn--danger{background:var(--dl-danger);border-color:var(--dl-danger);color:var(--dl-accent-on)}
.dl .dl-btn--danger:hover{background:color-mix(in oklab,var(--dl-danger),black 12%);border-color:color-mix(in oklab,var(--dl-danger),black 12%)}
.dl .dl-btn--compact{padding:3px 9px;font-size:var(--dl-fs-caption);border-radius:6px}
.dl-g-badge[data-tone="ok"]{background:var(--dl-ok-bg);color:var(--dl-ok);border-color:var(--dl-ok-line)}
.dl-g-badge[data-tone="plain"]{background:var(--dl-paper-3);color:var(--dl-ink-2);border-color:var(--dl-rule)}
.dl-kbd{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:5px;border:1px solid var(--dl-rule-strong);border-bottom-width:2px;background:var(--dl-paper-2);font-family:var(--dl-mono);font-size:var(--dl-fs-caption);line-height:1;color:var(--dl-ink-2)}
.dl-switch{appearance:none;flex:none;width:34px;height:19px;border-radius:99px;border:1px solid var(--dl-rule-strong);background:var(--dl-paper-3);position:relative;cursor:pointer;padding:0;transition:background 140ms ease,border-color 140ms ease}
.dl-switch::after{content:'';position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:var(--dl-paper-pure);box-shadow:0 1px 2px rgb(20 20 19/.18);transition:transform 140ms ease}
.dl-switch[data-on="true"]{background:var(--dl-accent);border-color:var(--dl-accent)}
.dl-switch[data-on="true"]::after{transform:translateX(15px)}
.dl-sec{display:flex;flex-direction:column;gap:10px;margin:2px 0 0;min-width:0}
.dl-sec-head{display:flex;align-items:center;gap:8px;min-width:0}
.dl-sec-title{flex:none;font-size:var(--dl-fs-small);font-weight:650;letter-spacing:.01em;color:var(--dl-ink)}
.dl-sec-count{flex:none;font-size:var(--dl-fs-caption);color:var(--dl-ink-3);font-variant-numeric:tabular-nums}
.dl-sec-rule{flex:1;min-width:8px;height:1px;background:var(--dl-rule)}
.dl-sec-body{display:flex;flex-direction:column;gap:12px;min-width:0}
/* 工单区（WorkView 的 dl-sec-body > dl-note）要左对齐说明文，不是居中小灰字。 */
.dl-sec-body .dl-note{text-align:left;margin:0;font-size:13px;color:var(--dl-ink-2);line-height:1.6}

/* ── 浮层：壳用母版的 .claude-dialog + .dlg-shell（皮肤里已带 .dl 作用域），
   结构见 DailyDialog；这里不再另写一套底与入场动画。 ── */

/* ── toast：一次最多三条，说完就走 ── */
.dl-toasts{position:absolute;left:50%;bottom:78px;transform:translateX(-50%);z-index:60;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none}
.dl-toast{pointer-events:auto;display:flex;align-items:center;gap:8px;max-width:min(560px,calc(100vw - 32px));padding:8px 14px;border-radius:999px;border:1px solid var(--dl-rule);background:var(--dl-paper);color:var(--dl-ink);font-size:var(--dl-fs-small);box-shadow:0 12px 32px -18px rgb(20 20 19/.32);animation:dl-toast-in 160ms ease-out}
.dl-toast[data-tone="ok"]{border-color:var(--dl-ok-line);background:var(--dl-ok-bg)}
.dl-toast[data-tone="warn"]{border-color:var(--dl-warn-line);background:var(--dl-warn-bg)}
.dl-toast[data-tone="bad"]{border-color:var(--dl-danger-line);background:var(--dl-danger-bg);color:var(--dl-danger)}
.dl-toast-dot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor}
@keyframes dl-toast-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

/* ⌘K 面板：母版把 .cmd-input-wrap 与 .cmd-list 直接塞进 .dlg-shell（四子节点），
   那会让 minmax(0,1fr) 那一行落在输入条上、把输入条撑高。这里加一层 .cmd-body
   把两段收成「输入条 auto + 列表占满」，DOM 只多一个透明盒子，外观照母版。 */
.dl .cmd-body{display:grid;grid-template-rows:auto minmax(0,1fr);min-height:0}
/* 图例「推荐」用中性点：绿是母版「有简报」的意思，一个颜色只准对应一个意思。 */
.dl .cal-dot--plain{background:var(--muted)}
@media (prefers-reduced-motion:reduce){.dl-toast{animation:none}}

/* ── 深色：只跟外壳的 body 属性，不嗅探系统偏好（否则会和外壳打架） ── */
body[data-ds-dark-theme] .dl{--dl-canvas:var(--dsw-alias-bg-base,#141413);--dl-paper:var(--dsw-alias-bg-layer-1,#1e1e1c);--dl-paper-pure:var(--dsw-alias-bg-overlay,#252523);--dl-paper-2:var(--dsw-alias-bg-layer-2,#252523);--dl-paper-3:var(--dsw-alias-bg-layer-3,#30302e);--dl-ink:var(--dsw-alias-label-primary,#faf9f5);--dl-ink-2:var(--dsw-alias-label-secondary,#e8e6dc);--dl-ink-3:var(--dsw-alias-label-tertiary,#b0aea5);--dl-ink-hover:var(--dsw-alias-label-primary,#ffffff);--dl-rule:var(--dsw-alias-border-l1,#2c2c2a);--dl-rule-soft:var(--dsw-alias-border-l2,#30302e);--dl-rule-strong:var(--dsw-alias-border-l3,#42423e);--dl-lede:color-mix(in oklab,var(--dsw-alias-label-primary,#faf9f5) 8%,transparent);--dl-accent:var(--dsw-alias-brand-primary,#d97757);--dl-accent-on:var(--dsw-alias-label-primary-foreground,#141413);--dl-accent-ink:var(--dsw-alias-brand-text,#e59377);--dl-accent-wash:var(--dsw-alias-interactive-bg-hover-accent,rgba(255,111,97,.16));--dl-accent-line:var(--dsw-alias-state-business-tertiary,rgba(255,111,97,.22));--dl-me:var(--dsw-specific-bubble,#33241f);--dl-me-line:var(--dsw-specific-bubble-highlight,#4a322a);--dl-ok:color-mix(in oklab,var(--dsw-alias-state-success-primary,#2f9e6b) 72%,var(--dsw-alias-label-primary,#faf9f5));--dl-ok-bg:var(--dsw-alias-state-success-tertiary,#1c3226);--dl-ok-line:color-mix(in oklab,var(--dsw-alias-state-success-primary,#2f9e6b) 40%,transparent);--dl-warn:color-mix(in oklab,var(--dsw-alias-state-warn-label,#a8681a) 84%,var(--dsw-alias-label-primary,#faf9f5));--dl-warn-bg:var(--dsw-alias-state-warn-tertiary,#3a3018);--dl-warn-line:color-mix(in oklab,var(--dsw-alias-state-warn-primary,#c98318) 34%,transparent);--dl-danger:color-mix(in oklab,var(--dsw-alias-state-error-primary,#d94a4a) 84%,var(--dsw-alias-label-primary,#faf9f5));--dl-danger-bg:color-mix(in oklab,var(--dsw-alias-state-error-primary,#d94a4a) 18%,transparent);--dl-danger-line:color-mix(in oklab,var(--dsw-alias-state-error-primary,#d94a4a) 32%,transparent);--dl-violet:var(--dsw-alias-brand-text,#e59377);--dl-violet-bg:color-mix(in oklab,var(--dsw-alias-brand-primary,#d97757) 16%,transparent);--dl-violet-line:color-mix(in oklab,var(--dsw-alias-brand-primary,#d97757) 30%,transparent);--dl-focus:var(--dsw-alias-brand-primary,#d97757);--dl-shadow:none;--dl-shadow-sm:none;--dl-shadow-hover:none}
body[data-ds-dark-theme] .dl .crow.is-skel > *{background:linear-gradient(90deg,#2a2a28,#34342f,#2a2a28);background-size:200% 100%}

/* ── 皮肤桥：母版那套 --bg/--surface/… 也接到宿主 token ─────────────────────
   上面那组是 .dl 自己的 --dl-*；这组是 SKIN_CSS（母版生成物，禁止手改）读的
   --bg/--surface/--fg/--accent…。面板只读 --dsw-*，不重定义；没有 token 的
   环境（预览页、无皮肤的宿主）落到 diva 的兜底值。深色块同理，兜底给深色值。 */
.dl{--bg:var(--dsw-alias-bg-base,#fffdfa);--surface:var(--dsw-alias-bg-layer-1,#ffffff);--surface-warm:var(--dsw-alias-bg-layer-2,#fbf6f1);--surface-pure:var(--dsw-alias-bg-overlay,#ffffff);--fg:var(--dsw-alias-label-primary,#241c16);--fg-2:var(--dsw-alias-label-primary-dimmed,#332821);--muted:var(--dsw-alias-label-secondary,#6f6055);--meta:var(--dsw-alias-label-tertiary,#8d7c70);--border:var(--dsw-alias-border-l1,rgba(45,32,25,.08));--border-soft:var(--dsw-alias-border-l2,rgba(45,32,25,.13));--ring-warm:var(--dsw-alias-border-l2,rgba(45,32,25,.13));--ring-deep:var(--dsw-alias-border-l3,rgba(45,32,25,.18));--accent:var(--dsw-alias-brand-primary,#ea5560);--accent-on:var(--dsw-alias-label-primary-foreground,#ffffff);--success:var(--dsw-alias-state-success-primary,#2f9e6b);--warn:var(--dsw-alias-state-warn-primary,#c98318);--danger:var(--dsw-alias-state-error-primary,#d94a4a);--scrim:var(--dsw-alias-bg-mask-1,rgba(45,32,25,.3));--font-display:var(--dsw-font-family,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Segoe UI",system-ui,sans-serif);--font-body:var(--dsw-font-family,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Segoe UI",system-ui,sans-serif);--focus-border:var(--dsw-alias-brand-primary,#ea5560);--focus-ring:0 0 0 3px color-mix(in oklab,var(--dsw-alias-brand-primary,#ea5560) 35%,transparent);--elev-raised:0 4px 24px color-mix(in oklab,var(--dsw-alias-label-primary,#141413) 5%,transparent);--danger-ink:color-mix(in oklab,var(--danger) 78%,var(--fg))}
body[data-ds-dark-theme] .dl{--bg:var(--dsw-alias-bg-base,#141413);--surface:var(--dsw-alias-bg-layer-1,#1e1e1c);--surface-warm:var(--dsw-alias-bg-layer-2,#252523);--surface-pure:var(--dsw-alias-bg-overlay,#252523);--fg:var(--dsw-alias-label-primary,#faf9f5);--fg-2:var(--dsw-alias-label-primary-dimmed,#e8e6dc);--muted:var(--dsw-alias-label-secondary,#b0aea5);--meta:var(--dsw-alias-label-tertiary,#9c9a91);--border:var(--dsw-alias-border-l1,#2c2c2a);--border-soft:var(--dsw-alias-border-l2,#30302e);--ring-warm:var(--dsw-alias-border-l2,#42423e);--ring-deep:var(--dsw-alias-border-l3,#52524d);--accent:var(--dsw-alias-brand-primary,#d97757);--accent-on:var(--dsw-alias-label-primary-foreground,#141413);--scrim:var(--dsw-alias-bg-mask-1,rgba(45,32,25,.48));--focus-border:var(--dsw-alias-brand-primary,#d97757);--focus-ring:0 0 0 3px color-mix(in oklab,var(--dsw-alias-brand-primary,#d97757) 35%,transparent)}

/* ── diva 皮肤专属：品牌字、水彩画布、大表面手绘 ────────────────────────────
   只在 diva 下生效；换皮肤整层不生效，退回上面的通用外观。值读皮肤自己的
   --diva-*（theme.css 定义在同一属性下），带同值兜底。控件、徽章、页签、表格
   保持原尺寸与圆角，只把「纸」和「大表面」画成手绘的。 */
html[data-dsh-skin="diva"] .dl .brand-mark{font-family:"Kaiti SC","STKaiti","KaiTi","楷体","Hannotate SC","Diva Lettering",Georgia,serif;background-image:var(--diva-gradient,linear-gradient(135deg,var(--dl-accent),var(--dl-accent-ink)));-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:var(--dl-accent)}
html[data-dsh-skin="diva"] .dl .brand-mark-dot{-webkit-text-fill-color:transparent}
html[data-dsh-skin="diva"] .dl .app-shell{background-image:var(--diva-watercolor,none)}
html[data-dsh-skin="diva"] .dl .chat,html[data-dsh-skin="diva"] .dl .ledger,html[data-dsh-skin="diva"] .dl .chat-head,html[data-dsh-skin="diva"] .dl .tabs,html[data-dsh-skin="diva"] .dl .mobile-bar{background-color:transparent}
/* 手绘边只落在「她」的气泡上。原来这条写的是 .bub，把「我」的气泡也刷成了白卡，
   两边一样白，谁在说话就只剩左右位置可认——皮肤层不该覆盖「我的」那一侧。 */
html[data-dsh-skin="diva"] .dl .msg:not(.msg--me) .bub{background:var(--dl-paper);box-shadow:0 0 0 1px var(--diva-rule-soft,rgba(120,86,62,.22));border-radius:15px 17px 14px 16px}
html[data-dsh-skin="diva"] .dl dialog.claude-dialog{border-color:var(--diva-rule-soft,rgba(120,86,62,.22));border-radius:var(--diva-wobble-card,22px 26px 20px 25px);box-shadow:0 0 0 1px var(--diva-rule-soft,rgba(120,86,62,.22)),2px 3px 0 -1px var(--diva-lede,rgba(90,62,44,.16))}
html[data-dsh-skin="diva"] .dl .panel,html[data-dsh-skin="diva"] .dl .history-banner{border-color:var(--diva-rule-soft,rgba(120,86,62,.22));border-radius:14px 16px 13px 15px;box-shadow:1px 2px 0 var(--diva-lede,rgba(90,62,44,.16))}
html[data-dsh-skin="diva"] .dl .composer-box{background:var(--dl-paper);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#ea5560) 16%,transparent);border-radius:18px;box-shadow:var(--dl-shadow-sm)}
html[data-dsh-skin="diva"] .dl .composer-box:focus-within{border-color:var(--focus-border);box-shadow:var(--focus-ring)}

/* ── A厨：换下来那套纸墨赤陶面板的「风格」 ───────────────────────────────────
   配色由皮肤 token 给（画布、卡片、赤陶、发丝线都回到旧值）；这里只把排版
   补回来：分区标题回到衬线、二级控件的奶油底回到 layer-3。只有 A厨 下生效。 */
html[data-dsh-skin="a-chu"] .dl{--font-display:"Georgia","Palatino Linotype","Times New Roman","Noto Serif SC","Songti SC",serif;--surface-warm:var(--dsw-alias-bg-layer-3,#e8e6dc)}
body[data-ds-dark-theme] .dl-switch::after,body[data-ds-dark-theme] .dl-g-switch::after{background:var(--dl-ink-2)}
body[data-ds-dark-theme] .dl-toast{box-shadow:0 12px 32px -18px rgb(0 0 0/.55)}
/* 深色补漏（Task 3 的七处核对里，四处是浅色硬编码的兜底；只用母版 167-199 已定义的 token）*/
body[data-ds-dark-theme] .dl tbody tr:nth-child(even){background:var(--dl-paper-2)}
body[data-ds-dark-theme] .dl .dlg-foot{background:var(--dl-paper);border-top-color:var(--dl-rule)}
body[data-ds-dark-theme] .dl .cal-cell.is-out{background:transparent;opacity:.35}
body[data-ds-dark-theme] .dl iframe{background:var(--dl-paper);border-color:var(--dl-rule)}
/* 表单控件交还给浏览器画：不给 color-scheme，深色下下拉箭头与滚动条仍是浅色 */
body[data-ds-dark-theme] .dl input,body[data-ds-dark-theme] .dl textarea,body[data-ds-dark-theme] .dl select{color-scheme:dark}




`;
/* PORTED-SKIN:BEGIN 由 docs/design/diva-daily-ui/scope-css.mjs 生成，禁止手改 */
const SKIN_CSS = `
/* 由 scope-css.mjs 从 daily-workbench-v1.html 生成，勿手改。
   母版样式表 54512 字节，385 条规则，深色改写 1 处，作用域 .dl。
   视口断点 960/639 已迁成容器断点 760/480（AD7；960 由 640 上调，见文件头）；容器是 .dl 自己。 */
/* OD-LAYOUT-PRIMITIVES v1 — structure only: display, flex/grid, overflow, wrapping, ratio, geometry.
   Put this @layer first; product CSS outside the layer wins ordinary layout rules.
   Native hidden and closed-dialog states take precedence over component display rules. */@layer od-layout{
.dl[hidden]:not([hidden="until-found" i]){ display: none !important; }
.dl dialog:not([open]){ display: none !important; }
.dl:where(.od-stack,.od-row,.od-row-top,.od-cluster,.od-grid,.od-field,.od-stat,.od-cell,.od-tile) > :where(*){ min-width: 0; }
/* containers */.dl .od-stack{ display: flex; flex-direction: column; gap: var(--od-gap, 8px); }
.dl .od-row{ display: flex; align-items: center; gap: var(--od-gap, 8px); }
.dl .od-row-top{ display: flex; align-items: flex-start; gap: var(--od-gap, 8px); }
.dl .od-cluster{ display: flex; flex-wrap: wrap; align-items: center; gap: var(--od-gap, 8px); }
.dl .od-fill{ flex: 1 1 0; min-width: 0; }
.dl .od-fixed{ flex: none; }
.dl .od-grid{ display: grid; gap: var(--od-gap, 12px); grid-template-columns: repeat(var(--od-cols, 3), minmax(0, 1fr)); }
/* stacked information: each piece is its own line — never sibling inline spans */.dl .od-stat,
.dl .od-field,
.dl .od-cell{ display: grid; gap: var(--od-gap, 2px); }
.dl:where(.od-stat,.od-field,.od-cell) > :where(*){ display: block; }
.dl .od-tile{ display: grid; grid-template-rows: auto 1fr; }
.dl:where(.od-tile) > :where(*){ display: block; }
/* media keeps its intrinsic ratio by default */.dl .od-media{ display: block; width: 100%; height: auto; aspect-ratio: var(--od-ratio, auto); }
.dl .od-media-cover{ object-fit: cover; }
/* functional inline SVG icons opt into bounded geometry; content SVGs keep their own */.dl .od-icon{ display: inline-block; inline-size: var(--od-icon-size, 1em); block-size: var(--od-icon-size, 1em); flex: none; }
/* data text only — authored copy is rewritten to its budget instead */.dl .od-truncate{ display: block; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.dl .od-clamp-2,
.dl .od-clamp-3{ display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.dl .od-clamp-2{ -webkit-line-clamp: 2; }
.dl .od-clamp-3{ -webkit-line-clamp: 3; }
.dl .od-lines-2{ min-height: calc(2 * 1.4em); }
.dl .od-nowrap{ white-space: nowrap; }
.dl .od-keep{ word-break: keep-all; overflow-wrap: anywhere; }
/* screen skeleton (optional) */.dl .od-screen{ display: grid; grid-template-rows: auto minmax(0, 1fr) auto; height: 100%; }
.dl .od-scroll{ overflow-y: auto; overscroll-behavior: contain; min-height: 0; }
/* horizontal rail */.dl .od-rail{ display: flex; gap: var(--od-gap, 8px); overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none;
             padding-inline: var(--od-rail-pad, 16px); scroll-padding-inline: var(--od-rail-pad, 16px); }
.dl .od-rail::-webkit-scrollbar{ display: none; }
.dl:where(.od-rail) > :where(*){ flex: none; scroll-snap-align: start; }
.dl:where(.od-rail) > :where(:last-child){ margin-inline-end: var(--od-rail-pad, 16px); }
.dl .od-spacer{ flex: none; visibility: hidden; pointer-events: none; }
.dl .od-touch{ min-width: 44px; min-height: 44px; }
}
.dl [hidden]:where(:not([hidden="until-found" i])){ display: none; }
/* /OD-LAYOUT-PRIMITIVES v1 *//* ── Claude (Anthropic) Design System — tokens.css ─────────── */.dl{
  /* Surface (3 warm paper tiers) */
  --bg: #f5f4ed;
  --surface: #faf9f5;
  --surface-warm: #e8e6dc;

  /* Foreground ramp (4 warm-neutral tiers) */
  --fg: #141413;
  --fg-2: #3d3d3a;
  --muted: #5e5d59;
  --meta: #87867f;

  /* Border (2 cream-tinted tiers) */
  --border: #f0eee6;
  --border-soft: #e8e6dc;

  /* Accent (Terracotta Brand) */
  --accent: #c96442;
  --accent-on: #faf9f5;
  --accent-hover: color-mix(in oklab, var(--accent), black 10%);
  --accent-active: color-mix(in oklab, var(--accent), black 16%);

  /* Semantic */
  --success: #17a34a;
  --warn: #eab308;
  --danger: #b53333;

  /* Derived accessible surface tints & ink roles */
  --ring-warm: #d1cfc5;
  --ring-deep: #c2c0b6;
  --accent-ink: color-mix(in oklab, var(--accent), black 18%);
  --accent-soft: color-mix(in oklab, var(--accent) 11%, var(--surface));
  --success-soft: color-mix(in oklab, var(--success) 11%, var(--surface));
  --success-ink: color-mix(in oklab, var(--success), black 34%);
  --warn-soft: color-mix(in oklab, var(--warn) 16%, var(--surface));
  --warn-ink: color-mix(in oklab, var(--warn), black 52%);
  --danger-soft: color-mix(in oklab, var(--danger) 10%, var(--surface));
  --danger-ink: var(--danger);
  --surface-pure: #ffffff;
  --scrim: rgba(20, 20, 19, 0.44);

  /* Typography */
  --font-display: "Anthropic Serif", Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif;
  --font-body: "Anthropic Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Arial", system-ui, -apple-system, sans-serif;
  --font-mono: "Anthropic Mono", ui-monospace, "JetBrains Mono", Menlo, monospace;

  /* Scale */
  --text-xs: 12px;
  --text-sm: 14px;
  --text-base: 16px;
  --text-lg: 20px;
  --text-xl: 25px;
  --text-2xl: 32px;
  --text-3xl: 52px;
  --text-4xl: 64px;

  --leading-body: 1.6;
  --leading-tight: 1.15;
  --tracking-display: 0em;

  /* Spacing (8px base unit) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-12: 48px;

  --section-y-desktop: 96px;
  --section-y-tablet: 64px;
  --section-y-phone: 48px;

  /* Radii (Claude soft warmth) */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-pill: 9999px;

  /* Elevation */
  --elev-flat: none;
  --elev-ring: 0 0 0 1px var(--border-soft);
  --elev-raised: rgba(0, 0, 0, 0.05) 0px 4px 24px;

  /* Focus ring — Focus Blue (#3898ec), sole cool color for accessibility */
  --focus-ring: 0 0 0 3px rgba(56, 152, 236, 0.35);
  --focus-border: #3898ec;

  /* Motion */
  --motion-fast: 150ms;
  --motion-base: 200ms;
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);

  /* Layout */
  --container-max: 1200px;
  --container-gutter-desktop: 24px;
  --container-gutter-tablet: 16px;
  --container-gutter-phone: 12px;
}
/* Warm charcoal dark mode (from DESIGN.md) */body[data-ds-dark-theme] .dl{
  --bg: #141413;
  --surface: #1e1e1c;
  --surface-warm: #30302e;
  --surface-pure: #252523;

  --fg: #faf9f5;
  --fg-2: #e8e6dc;
  --muted: #b0aea5;
  --meta: #9c9a91;

  --border: #2c2c2a;
  --border-soft: #30302e;
  --ring-warm: #42423e;
  --ring-deep: #52524d;

  --accent: #d97757;
  --accent-on: #141413;
  --accent-hover: color-mix(in oklab, var(--accent), white 10%);
  --accent-active: color-mix(in oklab, var(--accent), white 18%);
  --accent-ink: #e59377;
  --accent-soft: color-mix(in oklab, var(--accent) 18%, var(--surface));

  --success-soft: color-mix(in oklab, var(--success) 20%, var(--surface));
  --success-ink: #6ee79b;
  --warn-soft: color-mix(in oklab, var(--warn) 20%, var(--surface));
  --warn-ink: #f5d15b;
  --danger-soft: color-mix(in oklab, var(--danger) 22%, var(--surface));
  --danger-ink: #f08e8e;
  --scrim: rgba(10, 10, 9, 0.68);
  --elev-raised: rgba(0, 0, 0, 0.28) 0px 4px 24px;
}
@media (prefers-reduced-motion: reduce){
.dl{
    --motion-fast: 0ms;
    --motion-base: 0ms;
  }
}
/* ── Base Reset & Editorial Typography ─────────────────────── */.dl *,
.dl *::before,
.dl *::after{ box-sizing: border-box; }
.dl,
.dl{ height: 100%; margin: 0; }
.dl{
  background: var(--bg);
  color: var(--fg);
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: var(--leading-body);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.dl button,
.dl input,
.dl textarea,
.dl select{ font: inherit; color: inherit; }
.dl button{ cursor: pointer; }
.dl button:disabled{ cursor: not-allowed; opacity: 0.68; }
.dl h1,
.dl h2,
.dl h3,
.dl h4,
.dl p{ margin: 0; }
.dl h1,
.dl h2,
.dl h3{
  font-family: var(--font-display);
  font-weight: 500;
  line-height: var(--leading-tight);
  letter-spacing: var(--tracking-display);
}
.dl:focus-visible{ outline: none; box-shadow: var(--focus-ring); }
.dl .sprite{ position: absolute; width: 0; height: 0; overflow: hidden; }
.dl .tnum{ font-variant-numeric: tabular-nums; }
.dl .mono{ font-family: var(--font-mono); font-size: 0.9em; }
/* ── App Shell: 50% / 50% Balanced Split ───────────────────── */.dl .app-shell{
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  height: 100vh;
  height: 100dvh;
  background: var(--bg);
}
.dl .mobile-bar{
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  background: var(--surface);
  border-bottom: 1px solid var(--border-soft);
}
.dl .segmented{
  display: inline-grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: var(--radius-md);
  background: var(--surface-warm);
  box-shadow: inset 0 0 0 1px var(--border-soft);
}
.dl .segmented button{
  min-height: 30px;
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted);
  font-size: var(--text-sm);
  font-weight: 500;
  white-space: nowrap;
  transition: background-color var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);
}
.dl .segmented button[aria-pressed="true"],
.dl .segmented.about-switch button[aria-selected="true"]{
  background: var(--surface);
  color: var(--fg);
  box-shadow: 0 0 0 1px var(--ring-warm), var(--elev-raised);
}
.dl .desk{
  display: grid;
  grid-template-columns: minmax(0, var(--dl-chat-ratio, 50%)) 7px minmax(0, 1fr);
  min-height: 0;
  height: 100%;
}
.dl .desk > .chat{ border-right: 0; }
.dl .desk.is-resizing{ cursor: col-resize; user-select: none; }
/* 左右分栏拉伸条：7px 的可拖区域，细线在中间；双击恢复 50/50。 */
.dl .splitter{
  position: relative;
  z-index: 3;
  min-width: 7px;
  cursor: col-resize;
  touch-action: none;
  background: var(--bg);
  outline: none;
}
.dl .splitter::before{
  position: absolute;
  top: 0;
  bottom: 0;
  left: 3px;
  width: 1px;
  background: var(--border-soft);
  content: "";
}
.dl .splitter:hover::before,.dl .splitter.is-active::before,.dl .splitter:focus-visible::before{
  left: 2px;
  width: 3px;
  background: var(--accent);
}
.dl .splitter:focus-visible{ box-shadow: inset 0 0 0 1px var(--accent-line); }
/* ── Shared Claude Controls ────────────────────────────────── */.dl .btn{
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 34px;
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--fg-2);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  transition: background-color var(--motion-fast) var(--ease-standard),
              box-shadow var(--motion-fast) var(--ease-standard),
              color var(--motion-fast) var(--ease-standard),
              transform var(--motion-fast) var(--ease-standard);
}
.dl .btn:active:not(:disabled){ transform: translateY(1px); }
.dl .btn:focus-visible{ outline: none; box-shadow: var(--focus-ring); }
.dl .btn--compact{ min-height: 30px; padding: 0 var(--space-3); font-size: var(--text-xs); gap: 6px; border-radius: var(--radius-sm); }
.dl .btn--primary{
  background: var(--accent);
  color: var(--accent-on);
  border-radius: var(--radius-md);
  box-shadow: 0 0 0 1px var(--accent);
}
.dl .btn--primary.btn--compact{ border-radius: var(--radius-sm); }
.dl .btn--primary:hover:not(:disabled){ background: var(--accent-hover); box-shadow: 0 0 0 1px var(--accent-hover); }
.dl .btn--primary:active:not(:disabled){ background: var(--accent-active); }
.dl .btn--secondary{
  background: var(--surface-warm);
  color: var(--fg-2);
  box-shadow: 0 0 0 1px var(--ring-warm);
}
.dl .btn--secondary:hover:not(:disabled){
  background: color-mix(in oklab, var(--surface-warm), var(--fg) 5%);
  box-shadow: 0 0 0 1px var(--ring-deep);
}
.dl .btn--ivory{
  background: var(--surface-pure);
  color: var(--fg);
  box-shadow: 0 0 0 1px var(--border-soft);
}
.dl .btn--ivory:hover:not(:disabled){
  background: var(--surface-warm);
  box-shadow: 0 0 0 1px var(--ring-warm);
}
.dl .btn--ghost{ color: var(--muted); }
.dl .btn--ghost:hover:not(:disabled){ background: var(--surface-warm); color: var(--fg); }
.dl .btn--danger{
  background: var(--danger);
  color: var(--accent-on);
  box-shadow: 0 0 0 1px var(--danger);
}
.dl .btn--danger:hover:not(:disabled){ opacity: 0.92; }
.dl .btn[aria-pressed="true"]{
  background: var(--accent-soft);
  color: var(--accent-ink);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--accent) 45%, transparent);
}
.dl .btn-loading::before{
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: var(--radius-pill);
  animation: claude-spin var(--motion-base) linear infinite;
  content: "";
}
@keyframes claude-spin{ to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce){
.dl .btn-loading::before{ animation: none; border-right-color: currentColor; }
}
.dl .badge{
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--surface-warm);
  color: var(--fg-2);
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
}
.dl .badge::before{
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--muted);
  content: "";
  flex: none;
}
.dl .badge--ok{ background: var(--success-soft); color: var(--success-ink); }
.dl .badge--ok::before{ background: var(--success); }
.dl .badge--warn{ background: var(--warn-soft); color: var(--warn-ink); }
.dl .badge--warn::before{ background: var(--warn); }
.dl .badge--accent{ background: var(--accent-soft); color: var(--accent-ink); }
.dl .badge--accent::before{ background: var(--accent); }
.dl .badge--danger{ background: var(--danger-soft); color: var(--danger-ink); }
.dl .badge--danger::before{ background: var(--danger); }
.dl .badge--plain::before{ display: none; }
.dl .panel{
  overflow: hidden;
  border-radius: var(--radius-md);
  background: var(--surface);
  border: 1px solid var(--border-soft);
  box-shadow: var(--elev-raised);
}
.dl .panel-header{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border);
}
.dl .panel-sub{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  background: var(--bg);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  color: var(--muted);
  font-size: var(--text-xs);
  font-weight: 500;
}
.dl .panel-sub:first-child{ border-top: 0; }
.dl kbd{
  font-family: var(--font-mono);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid var(--ring-warm);
  background: var(--surface-warm);
  color: var(--fg-2);
}
/* ── Left Pane (50%): Conversation ─────────────────────────── */.dl .chat{
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  background: var(--surface);
  border-right: 1px solid var(--border-soft);
}
/* 页头只留字标 + 状态 + 两枚动作。左右留白取 20px，和消息列、输入条同一条竖线；
   高度仍和右栏页签同为 56px，两栏顶边不歪。 */
.dl .chat-head{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 56px;
  padding: var(--space-2) var(--space-5);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
.dl .brand-wrap{
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.dl .brand-heart-box{
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  flex: none;
}
.dl .brand-heart-box::before{
  content: "";
  position: absolute;
  inset: -4px;
  border-radius: var(--radius-pill);
  background: radial-gradient(circle, color-mix(in oklab, var(--accent) 42%, transparent) 0%, transparent 72%);
  pointer-events: none;
  will-change: transform, opacity;
  animation: diva-heart-aura 1.35s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
.dl .brand-heart{
  position: relative;
  display: block;
  width: 26px;
  height: 26px;
  flex: none;
  transform-origin: 50% 52%;
  will-change: transform, filter;
  animation: diva-heartbeat 1.35s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
@keyframes diva-heartbeat{
  0%, 100% {
    transform: scale(0.94);
    filter: drop-shadow(0 1px 2px rgba(131, 49, 24, 0.18));
  }
  14% {
    transform: scale(1.24) translateY(-0.5px);
    filter: drop-shadow(0 4px 8px rgba(201, 100, 66, 0.38));
  }
  26% {
    transform: scale(0.96);
    filter: drop-shadow(0 1px 2px rgba(131, 49, 24, 0.18));
  }
  38% {
    transform: scale(1.15) translateY(-0.5px);
    filter: drop-shadow(0 3px 6px rgba(201, 100, 66, 0.28));
  }
  58% {
    transform: scale(0.94);
    filter: drop-shadow(0 1px 2px rgba(131, 49, 24, 0.18));
  }
}
@keyframes diva-heart-aura{
  0%, 100% { transform: scale(0.75); opacity: 0.15; }
  14% { transform: scale(1.38); opacity: 0.85; }
  26% { transform: scale(0.88); opacity: 0.24; }
  38% { transform: scale(1.22); opacity: 0.62; }
  58% { transform: scale(0.75); opacity: 0.15; }
}
@keyframes diva-heartbeat-gentle{
  0%, 100% { transform: scale(0.95); }
  22% { transform: scale(1.14); }
  42% { transform: scale(0.97); }
  58% { transform: scale(1.08); }
  78% { transform: scale(0.95); }
}
@media (prefers-reduced-motion: reduce){
.dl .brand-heart{
    animation: diva-heartbeat-gentle 2.2s ease-in-out infinite;
  }
.dl .brand-heart-box::before{
    animation: none;
    opacity: 0.25;
  }
}
.dl .brand-mark{
  font-family: var(--font-display);
  font-size: 21px;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--fg);
  line-height: 1;
}
.dl .brand-mark-dot{ color: var(--accent); }
.dl .brand-sub{
  font-size: var(--text-xs);
  color: var(--muted);
  padding-left: var(--space-2);
  border-left: 1px solid var(--border-soft);
}
.dl .chat-head-end{
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
/* 状态是「她还在不在」，不是一条判定：一个点加两个字，别用徽章的重量。 */
.dl .chat-status{
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--muted);
}
.dl .chat-status::before{
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.dl .chat-status--ok{ color: var(--success-ink); }
.dl .chat-status--warn{ color: var(--warn-ink); }
.dl .thread{
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-4) var(--space-5);
}
.dl .thread-inner{
  max-width: 65ch;
  margin-inline: auto;
  display: grid;
  gap: var(--space-3);
}
/* 一个人连着说两句时贴紧，换人说话才多留 6px：间距本身就成了「谁在说」。 */
.dl .msg + .msg--me,
.dl .msg--me + .msg{ margin-top: 6px; }
.dl .fold-btn{
  display: inline-flex;
  align-items: center;
  gap: 6px;
  justify-self: start;
  padding: 6px var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--border-soft);
  color: var(--muted);
  font-size: var(--text-xs);
  font-weight: 500;
  transition: background-color var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);
}
.dl .fold-btn:hover{ background: var(--surface-warm); color: var(--fg); }
.dl .fold-btn[aria-expanded="true"] .od-icon{ transform: rotate(180deg); }
.dl .stamp{
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin: var(--space-2) 0 0;
  color: var(--muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}
.dl .stamp::before,
.dl .stamp::after{
  content: "";
  flex: 1;
  height: 1px;
  background: var(--border);
}
.dl .msg{
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}
.dl .msg--me{ align-items: flex-end; }
/* 气泡：14px / 1.7。14px 的中文行高给 1.7 才不挤；四角一样圆的盒子读起来是卡片，
   不是一句话——左下/右下留一个 4px 的角当「嘴」，方向就是说话的人。 */
.dl .bub{
  max-width: 88%;
  padding: 10px 14px;
  border-radius: 14px 14px 14px 4px;
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--border-soft);
  color: var(--fg);
  font-size: var(--text-sm);
  line-height: 1.7;
  overflow-wrap: anywhere;
}
/* 我的气泡读皮肤的品牌色：品牌色压 14% 在同色底上，换皮肤跟着换，也不至于
   像一块贴上去的色卡。深色下同一个公式落在深底上，不会翻成一片亮粉。 */
.dl .msg--me .bub{
  background: color-mix(in oklab, var(--accent) 14%, var(--surface));
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--accent) 26%, transparent);
  color: var(--fg);
  border-radius: 14px 14px 4px 14px;
}
.dl .bub--wide{ width: 100%; max-width: 100%; }
/* 正文里的小标题跟着 14px 走：19.5px 的 h1 塞进窄栏会把一句话读成两块。 */
.dl .bub .dl-md :is(h1, h2, h3, h4, h5, h6){ font-size: 15px; }
/* 她还在跑：聊天在 snapshot.running 时往流里挂一个 .msg > .bub.bub--typing，
   三个空的 <i> 就是这里画的点。气泡沿用 .bub 的纸面与描边（皮肤改 .bub 时
   这段跟着走，不用为亮色 / 深色各写一份），所以这里只管点本身。
   2026-12-10 修：这三条原来只写在老世代的 .dl-typing 上，类名对不上，气泡就只
   剩内边距和描边——一个什么都没有的白框。 */
.dl .bub--typing{
  display: flex;
  align-items: center;
  gap: 5px;
}
.dl .bub--typing i{
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted);
  animation: dl-typing 1.15s infinite ease-in-out;
}
.dl .bub--typing i:nth-child(2){ animation-delay: .16s; }
.dl .bub--typing i:nth-child(3){ animation-delay: .32s; }
@keyframes dl-typing{
  0%, 60%, 100%{ opacity: .22; transform: translateY(0); }
  30%{ opacity: 1; transform: translateY(-3px); }
}
/* 关了动效就留三个常亮的点：状态还在，只是不呼吸。 */
@media (prefers-reduced-motion: reduce){
  .dl .bub--typing i{ animation: none; opacity: .55; }
}
/* Bidirectional context pills inside chat */.dl .msg-links{
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: var(--space-1);
}
.dl .ctx-pill{
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--ring-warm);
  color: var(--fg-2);
  font-size: var(--text-xs);
  font-weight: 500;
  transition: background-color var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);
}
.dl .ctx-pill:hover{
  background: var(--accent-soft);
  color: var(--accent-ink);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--accent) 40%, transparent);
}
.dl .chat-summary-card{
  margin-top: var(--space-3);
  background: var(--surface);
}
.dl .uit{
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}
.dl .uit th{
  padding: var(--space-2) var(--space-4);
  text-align: left;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--muted);
  background: var(--bg);
  border-bottom: 1px solid var(--border-soft);
  white-space: nowrap;
}
.dl .uit td{
  padding: var(--space-2) var(--space-4);
  border-top: 1px solid var(--border);
  font-variant-numeric: tabular-nums;
}
.dl .uit td.mut{ color: var(--muted); }
.dl .uit th:last-child,
.dl .uit td:last-child{ text-align: right; white-space: nowrap; }
.dl .uit tbody tr{ cursor: pointer; transition: background-color var(--motion-fast) var(--ease-standard); }
.dl .uit tbody tr:hover td{ background: var(--surface-warm); }
.dl .uit tfoot td{
  padding: var(--space-2) var(--space-4);
  background: var(--bg);
  border-top: 1px solid var(--border-soft);
  color: var(--muted);
  font-size: var(--text-xs);
  text-align: left;
}
/* 她的简报两段：昨天的事 / 今天为什么盯这些 */
.dl .brief-two{ padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--border-soft); display: grid; gap: 4px; }
.dl .brief-two:last-of-type{ border-bottom: 0; }
.dl .brief-two-title{ margin: 0; font-size: var(--text-xs); font-weight: 650; color: var(--muted); letter-spacing: .04em; }
.dl .brief-two .row-why{ margin: 0; }
.dl .brief-why-list{ margin: 0; padding-left: 1.1em; display: grid; gap: 2px; font-size: var(--text-sm); }
.dl .brief-why-list b{ font-weight: 550; }
/* 她的简报：只读的日记小作文，版心收窄、行距放大 */
.dl .brief-essay{ display: block; max-width: 64ch; margin: 0 auto; padding: var(--space-5) var(--space-4) var(--space-6); color: var(--fg); font-size: 15px; line-height: 1.9; letter-spacing: .01em; }
.dl .brief-essay > p{ margin: 0 0 var(--space-4); overflow-wrap: anywhere; }
.dl .brief-essay > p:last-child{ margin-bottom: 0; }
.dl .brief-essay-meta{ margin: 0 0 var(--space-3); color: var(--muted); font-size: var(--text-xs); letter-spacing: .06em; font-variant-numeric: tabular-nums; }
.dl .brief-essay > p + p{ text-indent: 2em; }
/* 每日新闻：完整文章卡（不是需要注意的行） */
.dl .news-card{display:grid;gap:8px;padding:var(--space-4);background:var(--dl-paper);border:1px solid var(--dl-rule);border-radius:var(--dl-r-sm);box-shadow:var(--dl-shadow-sm)}
.dl .news-card + .news-card{margin-top:10px}
.dl .news-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--dl-ink-3)}
.dl .news-card-src{color:var(--dl-accent-ink);text-decoration:none;font-weight:550}
.dl .news-card-src:hover{text-decoration:underline;text-underline-offset:3px}
.dl .news-card-title{margin:0;font-size:var(--text-h3,15px);line-height:1.5;font-weight:650;color:var(--dl-ink);overflow-wrap:anywhere}
.dl .news-card-summary{margin:0;color:var(--dl-ink-2);font-size:var(--text-sm);line-height:1.65}
.dl .news-card-spec{display:grid;gap:8px;min-width:0}
.dl .news-card-foot{display:flex;justify-content:flex-end;border-top:1px solid var(--dl-rule-soft);padding-top:8px}
.dl .news-card[data-rich="true"]{padding:0;background:transparent;border:0;box-shadow:none;display:grid;gap:6px}
.dl .news-card[data-rich="true"] .news-card-foot{border-top:0;padding-top:2px}
.dl .news-card[data-rich="true"] .dl-g-card{box-shadow:none}
/* 今日新闻/想了解还没落盘：一句「生成中…」+ 小转圈，不以空态冒充「今天没有」。 */
.dl .news-generating,
.dl .learn-generating{
  display:flex;align-items:center;justify-content:center;gap:8px;
  padding:var(--space-8) var(--space-4);
  color:var(--muted);font-size:var(--text-sm);
}
.dl .news-generating::before,
.dl .learn-generating::before{
  width:13px;height:13px;flex:none;content:"";
  border:2px solid currentColor;border-right-color:transparent;border-radius:var(--radius-pill);
  animation:claude-spin 1s linear infinite;
}
@media (prefers-reduced-motion:reduce){
  .dl .news-generating::before,
  .dl .learn-generating::before{animation:none;border-right-color:currentColor}
}
/* 看板卡：子待办进度与清单 */
.dl .wk-card-progress{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--dl-ink-3);font-variant-numeric:tabular-nums}
.dl .wk-progress-track{display:inline-block;width:64px;height:4px;border-radius:99px;background:var(--dl-rule);overflow:hidden}
.dl .wk-progress-fill{display:block;height:100%;border-radius:inherit;background:var(--dl-accent)}
.dl .wk-subtasks{margin-top:2px;font-size:11.5px;color:var(--dl-ink-2)}
.dl .wk-subtasks > summary{display:inline-flex;align-items:center;gap:4px;cursor:pointer;list-style:none;color:var(--dl-ink-3);font-size:11.5px;line-height:1.5}
.dl .wk-subtasks > summary::-webkit-details-marker{display:none}
.dl .wk-subtasks > summary::before{content:'▸';display:inline-block;font-size:10px;line-height:1;transition:transform 140ms ease}
.dl .wk-subtasks[open] > summary::before{transform:rotate(90deg)}
.dl .wk-subtasks ul{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:5px}
.dl .wk-subtask{display:grid;gap:2px;min-width:0}
.dl .wk-subtask-check{display:flex;align-items:flex-start;gap:6px;min-width:0;cursor:pointer}
.dl .wk-subtask-check input{flex:none;margin:2px 0 0;accent-color:var(--dl-accent)}
.dl .wk-subtask-title{min-width:0;overflow-wrap:anywhere}
.dl .wk-subtask.is-done .wk-subtask-title{text-decoration:line-through;color:var(--dl-ink-3)}
.dl .wk-subtask-note{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;padding-left:20px;color:var(--dl-ink-3);font-size:11.5px;line-height:1.5}
/* 子待办编辑区（2026-12-20）：单独成块（纸底细框）不与备注混在一起；复选框与行对齐，字体跟正文一致。 */
.dl .wk-subtasks-edit{display:grid;gap:10px;padding:12px;border:1px solid var(--dl-rule);border-radius:var(--dl-r-xs);background:var(--dl-paper-2)}
.dl .wk-subtasks-title{font-size:13px;font-weight:600;line-height:1.5;color:var(--dl-ink)}
.dl .wk-subtask-edit{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:start}
.dl .wk-subtask-edit > input[type="checkbox"]{margin-top:8px}
.dl .wk-subtask-note-edit{grid-column:2 / 4;min-width:0}
.dl .wk-subtask-note-edit > summary{cursor:pointer;font-size:12px;color:var(--dl-ink-3)}
.dl .wk-subtask-edit textarea{width:100%;min-height:44px;margin-top:4px}
.dl .wk-subtasks-edit .wk-subtask-add{justify-self:start}
/* Composer + Quick Prompts */.dl .composer{
  padding: var(--space-3) var(--space-5) var(--space-4);
  background: var(--surface);
  border-top: 1px solid var(--border);
}
.dl .composer-inner{
  max-width: 65ch;
  margin-inline: auto;
  display: grid;
  gap: var(--space-2);
}
/* 草稿是找回来的，不是新写的：一行小字说清，别让人以为是自己打的。 */
.dl .composer-note{
  margin: 0;
  padding: 0 4px;
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 1.5;
}
.dl .quick-prompts{
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dl .prompt-chip{
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--border-soft);
  color: var(--fg-2);
  font-size: var(--text-xs);
  font-weight: 500;
  transition: background-color var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);
}
.dl .prompt-chip:hover{
  background: var(--surface-warm);
  box-shadow: 0 0 0 1px var(--ring-warm);
  color: var(--fg);
}
.dl .composer-box{
  display: flex;
  align-items: flex-end;
  gap: var(--space-2);
  padding: 8px 8px 8px 14px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
  transition: border-color var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard), background-color var(--motion-fast) var(--ease-standard);
}
.dl .composer-box:hover{
  border-color: var(--border-strong, var(--border));
  box-shadow: var(--shadow-sm);
}
.dl .composer-box:focus-within{
  border-color: var(--focus-border);
  box-shadow: var(--focus-ring);
}
.dl .composer-box textarea{
  flex: 1;
  min-height: 26px;
  max-height: 132px;
  padding: 7px 2px;
  border: 0;
  background: transparent;
  resize: none;
  font-size: var(--text-md, var(--text-sm));
  line-height: 1.65;
  letter-spacing: .01em;
}
.dl .composer-box textarea:focus{ outline: none; box-shadow: none; }
.dl .composer-box textarea::placeholder{ color: var(--muted); opacity: 1; }
/* 发送键跟着输入条一起呼吸：尺寸/圆角/对齐与 textarea 同节奏，不改按钮类名与文字。 */
.dl .composer-box .btn{
  min-height: 34px;
  padding: 0 var(--space-3);
  border-radius: 12px;
  align-self: flex-end;
  margin-bottom: 1px;
}
/* ── Right Pane (50%): Assistant Ledger ────────────────────── */.dl .ledger{
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: var(--bg);
}
.dl .tabs{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 56px;
  padding: 0 var(--space-6);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
  scrollbar-width: none;
}
.dl .tabs::-webkit-scrollbar{ display: none; }
.dl .tab{
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 56px;
  padding: 0 var(--space-2);
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: var(--text-sm);
  font-weight: 500;
  white-space: nowrap;
  flex: none;
  transition: color var(--motion-fast) var(--ease-standard);
}
.dl .tab:hover{ color: var(--fg); }
.dl .tab[aria-selected="true"]{ color: var(--fg); font-weight: 600; }
.dl .tab[aria-selected="true"]::after{
  content: "";
  position: absolute;
  left: var(--space-1);
  right: var(--space-1);
  bottom: 0;
  height: 2px;
  background: var(--accent);
  border-radius: 2px 2px 0 0;
}
.dl .tab-cnt{
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: var(--text-xs);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.dl .tabs-end{
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex: none;
}
.dl .stages{ min-height: 0; display: grid; }
.dl .stage{
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}
.dl .stage-bar{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-3) var(--space-6);
  background: var(--surface);
  border-bottom: 1px solid var(--border-soft);
}
.dl .stage-meta{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .stage-meta strong{ color: var(--fg); font-weight: 600; }
.dl .stage-actions{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  /* 换行到第二行时也靠右，不贴着左边掉下来。 */
  margin-left: auto;
}
/* Google-Calendar style date trigger group */.dl .date-nav{
  display: inline-flex;
  align-items: center;
  border-radius: var(--radius-sm);
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--ring-warm);
  padding: 2px;
  gap: 2px;
}
.dl .date-step-btn{
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--fg-2);
  transition: background-color var(--motion-fast) var(--ease-standard);
}
.dl .date-step-btn:hover:not(:disabled){ background: var(--surface-warm); color: var(--fg); }
.dl .date-picker-btn{
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 var(--space-2);
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--fg);
  font-size: var(--text-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  transition: background-color var(--motion-fast) var(--ease-standard);
}
.dl .date-picker-btn:hover{ background: var(--surface-warm); }
.dl .date-picker-btn .od-icon{ color: var(--accent-ink); }
.dl .history-banner{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--accent-soft);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--accent) 28%, transparent);
  color: var(--fg);
  font-size: var(--text-sm);
}
.dl .pane{
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-5) var(--space-6) var(--space-8);
}
.dl .pane-stack{
  max-width: 720px;
  margin-inline: auto;
  display: grid;
  gap: var(--space-6);
}
/* ── Shared Meta Text & Daily News Section ─────────────────── */.dl .source-strip-title{
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--fg);
}
.dl .source-strip-meta{
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .news-toolbar{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}
.dl .news-filters{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.dl .news-filter-btn{
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px var(--space-2);
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--muted);
  font-size: var(--text-xs);
  font-weight: 500;
  transition: background-color var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard);
}
.dl .news-filter-btn:hover{
  background: var(--surface-warm);
  color: var(--fg);
}
.dl .news-filter-btn[aria-pressed="true"]{
  background: var(--accent-soft);
  color: var(--accent-ink);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--accent) 36%, transparent);
}
.dl .news-item{
  padding: var(--space-4);
  display: grid;
  gap: 8px;
  transition: background-color var(--motion-fast) var(--ease-standard);
}
.dl .news-item + .news-item{ border-top: 1px solid var(--border); }
.dl .news-item.is-read .news-title{ color: var(--fg-2); }
.dl .news-item.is-read .news-summary{ color: var(--meta); }
.dl .news-meta{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .news-unread-dot{
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--accent);
  flex: none;
}
.dl .news-title{
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
  line-height: 1.35;
  color: var(--fg);
}
.dl .news-title:hover{
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.dl .news-summary{
  font-size: var(--text-sm);
  color: var(--muted);
  line-height: 1.6;
}
.dl .news-foot{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: 2px;
}
.dl .news-rel{
  font-size: var(--text-xs);
  color: var(--meta);
}
.dl .news-rel b{ color: var(--fg-2); font-weight: 500; }
.dl .news-actions{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.dl .alert-banner{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--warn-soft);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--warn) 38%, transparent);
  font-size: var(--text-xs);
  color: var(--warn-ink);
}
.dl .alert-banner-msg{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}
/* ── Section Headers & Cards ───────────────────────────────── */.dl .sec-group{ display: grid; gap: var(--space-2); }
.dl .sec{
  position: relative;
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  padding-inline: 2px;
}
.dl .sec h2{
  font-family: var(--font-display);
  font-size: var(--text-xl);
  font-weight: 500;
  color: var(--fg);
}
.dl .sec-count{
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .sec-end{ margin-left: auto; display: flex; align-items: center; gap: 4px; }
/* 源告警徽章：小圆感叹号，明细只在点开后出现的浮层里（定位以 .sec 为锚，窄栏不横向溢出）。 */
.dl .sec-warn{ display: inline-flex; align-items: center; }
.dl .sec-warn-btn{
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--warn-soft);
  color: var(--warn-ink);
  cursor: pointer;
}
.dl .sec-warn-btn:hover{ box-shadow: inset 0 0 0 1px var(--warn); }
.dl .sec-warn-pop{
  position: absolute;
  top: calc(100% + var(--space-1));
  right: 0;
  z-index: 20;
  width: min(340px, 100%);
  max-height: 60vh;
  overflow: auto;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-pure);
  box-shadow: var(--elev-raised);
  color: var(--fg-2);
  font-size: var(--text-sm);
  line-height: 1.55;
  white-space: normal;
}
.dl .sec-warn-title{ margin: 0 0 var(--space-2); color: var(--fg); font-weight: 600; }
.dl .sec-warn-list{ display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.dl .sec-warn-list li{ overflow-wrap: anywhere; }
.dl .sec-warn-source{ color: var(--fg); font-weight: 600; }
.dl .tog-btn{
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted);
}
.dl .tog-btn:hover{ background: var(--surface-warm); color: var(--fg); }
.dl .tog-btn[aria-expanded="false"] .od-icon{ transform: rotate(-90deg); }
/* Attention / Action Rows */.dl .row{
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: start;
  padding: var(--space-4);
}
.dl .row + .row{ border-top: 1px solid var(--border); }
.dl .row--lead{
  background: var(--accent-soft);
  box-shadow: inset 3px 0 0 0 var(--accent);
}
.dl .ico-tile{
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--border-soft);
  color: var(--fg-2);
}
.dl .row--lead .ico-tile{
  background: var(--surface);
  color: var(--accent-ink);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--accent) 28%, transparent);
}
.dl .row-main{ min-width: 0; display: grid; gap: 5px; }
.dl .row-top{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.dl .row-title{
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--fg);
}
.dl .row-why{
  font-size: var(--text-sm);
  color: var(--muted);
  line-height: 1.55;
}
.dl .row-meta{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .row-end{
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-2);
}
.dl .row-due{
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dl .row-due strong{ color: var(--fg); font-weight: 600; margin-left: 4px; }
.dl .row-end-btns{
  display: flex;
  align-items: center;
  gap: 6px;
}
/* 已忽略：Today「需要注意」里的可展开入口（恢复用），不抢主位；只用现有 token。 */
.dl .ignored-group{ margin-top: var(--space-3); border-top: 1px solid var(--border); }
.dl .ignored-group > summary{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  cursor: pointer;
  list-style: none;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--muted);
}
.dl .ignored-group > summary::-webkit-details-marker{ display: none; }
.dl .ignored-group > summary::after{ content: '▾'; margin-left: auto; color: var(--muted); }
.dl .ignored-group[open] > summary::after{ content: '▴'; }
.dl .ignored-group[open] > summary{ border-bottom: 1px solid var(--border-soft); }
.dl .ignored-group .ignored-row{
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border-soft);
}
.dl .ignored-group .ignored-row:first-of-type{ border-top: 0; }
.dl .ignored-main{ min-width: 0; flex: 1; display: grid; gap: 3px; }
.dl .ignored-title{ font-size: var(--text-sm); line-height: 1.5; color: var(--fg-2); overflow-wrap: anywhere; }
.dl .sub-toggle{
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border: 0;
  border-top: 1px solid var(--border);
  background: var(--bg);
  color: var(--muted);
  font-size: var(--text-xs);
  font-weight: 500;
  text-align: left;
}
.dl .sub-toggle:hover{ background: var(--surface-warm); color: var(--fg); }
.dl .sub-toggle-left{ display: flex; align-items: center; gap: 6px; }
.dl .sub-toggle[aria-expanded="true"] .od-icon{ transform: rotate(180deg); }
.dl .crow{
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border);
}
.dl .crow:first-child{ border-top: 0; }
.dl .crow .od-icon{ color: var(--muted); }
.dl .crow-title{
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dl .crow-meta{
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dl .crow-meta--strong{ color: var(--fg); font-weight: 600; }
/* 她注意到的事实：独立于通用 .crow 的纵向行，标题可换行，不再套 20px 图标列。 */
.dl .watch-list{ display: grid; min-width: 0; }
.dl .watch-row{
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border);
}
.dl .watch-row:first-child{ border-top: 0; }
.dl .watch-head{ display: flex; align-items: flex-start; gap: var(--space-3); min-width: 0; }
.dl .watch-head > .badge{ flex: none; margin-top: 1px; }
.dl .watch-title{
  min-width: 0;
  margin: 0;
  color: var(--fg);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.55;
  white-space: normal;
  overflow-wrap: anywhere;
}
.dl .watch-source{ margin: 0; color: var(--muted); font-size: var(--text-xs); line-height: 1.5; overflow-wrap: anywhere; }
.dl .watch-reason{ margin: 0; color: var(--fg); font-size: var(--text-sm); line-height: 1.6; overflow-wrap: anywhere; }
.dl .watch-meta{ margin: 0; color: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
/* 原始观察只在默认折叠的调试区里；主视图只放整理后的 fact 变化。 */
.dl .watch-debug{
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border);
}
.dl .watch-debug > summary{
  cursor: pointer;
  list-style: none;
  color: var(--muted);
  font-size: var(--text-xs);
}
.dl .watch-debug > summary::-webkit-details-marker{ display: none; }
.dl .watch-debug > summary::before{ content: '▸'; margin-right: 6px; }
.dl .watch-debug[open] > summary::before{ content: '▾'; }
.dl .watch-debug .watch-list{ margin-top: var(--space-2); }

/* Brief Card */.dl .brief-head{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .brief-head strong{ color: var(--fg); font-size: var(--text-sm); font-weight: 600; }
.dl .brief-tag{ margin-left: auto; color: var(--accent-ink); font-weight: 500; }
.dl .brief-body{ padding: var(--space-5) var(--space-4); display: grid; gap: var(--space-3); }
.dl .brief-body h3{
  font-family: var(--font-display);
  font-size: 21px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--fg);
}
.dl .brief-body p{ font-size: var(--text-base); color: var(--fg-2); line-height: var(--leading-body); }
.dl .tl{
  list-style: none;
  margin: var(--space-1) 0 0;
  padding: 0;
  border-top: 1px solid var(--border);
}
.dl .tl li{
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  gap: var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--border);
  font-size: var(--text-sm);
  color: var(--fg-2);
}
.dl .tl li:last-child{ border-bottom: 0; }
.dl .tl time{ font-variant-numeric: tabular-nums; color: var(--muted); font-size: var(--text-xs); padding-top: 2px; }
.dl .tl b{ font-weight: 600; color: var(--fg); margin-right: 4px; }
.dl .hist-list{ border-top: 1px solid var(--border); background: var(--bg); }
.dl .hist-row{
  width: 100%;
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-3) var(--space-4);
  border: 0;
  background: transparent;
  font-size: var(--text-sm);
  color: var(--fg-2);
  text-align: left;
}
.dl .hist-row + .hist-row{ border-top: 1px solid var(--border); }
.dl .hist-row:hover{ background: var(--surface-warm); }
.dl .hist-date{ font-variant-numeric: tabular-nums; color: var(--muted); font-size: var(--text-xs); }
/* 列表到底的出口：14 天之外的日子不在这里铺，去月历翻。 */
.dl .hist-more{
  display: flex;
  justify-content: flex-end;
  padding: var(--space-2) var(--space-4);
  border-top: 1px solid var(--border);
}
/* Insights */.dl .insight{ padding: var(--space-4); display: grid; gap: 6px; }
.dl .insight + .insight{ border-top: 1px solid var(--border); }
.dl .insight-link{
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--fg);
}
.dl .insight-link:hover{ color: var(--accent-ink); text-decoration: underline; text-underline-offset: 3px; }
.dl .insight p{ font-size: var(--text-sm); color: var(--muted); line-height: 1.55; }
.dl .insight-why{ font-size: var(--text-xs); color: var(--muted); }
.dl .insight-why b{ color: var(--fg-2); font-weight: 500; }
/* ── Work & Task Stage (Single Column + Progress + Inline Check + Drill-down) */.dl .item-btn{
  width: 100%;
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-4);
  border: 0;
  background: transparent;
  text-align: left;
  transition: background-color var(--motion-fast) var(--ease-standard);
}
.dl .item-btn + .item-btn{ border-top: 1px solid var(--border); }
.dl .item-btn:hover{ background: var(--surface-warm); }
.dl .item-btn-main{ min-width: 0; display: grid; gap: 4px; }
.dl .item-btn-title{
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dl .item-btn-sub{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .item-btn-end{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dl .prog-wrap{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: 2px;
}
.dl .prog-track{
  flex: 1;
  max-width: 140px;
  height: 5px;
  border-radius: var(--radius-pill);
  background: var(--surface-warm);
  overflow: hidden;
}
.dl .prog-fill{
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--accent);
  transition: width var(--motion-base) var(--ease-standard);
}
/* Task Cards: 一条安排一张卡——状态、执行时间（下次 / 上次 / 计划）、描述、管理
   分开摆；整卡可点开详情。 */
.dl .task-list{ list-style: none; margin: 0; padding: 0; display: grid; }
.dl .task-card{
  display: grid;
  gap: 6px;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border);
  cursor: pointer;
  transition: background-color var(--motion-fast) var(--ease-standard);
}
.dl .task-card:first-child{ border-top: 0; }
.dl .task-card:hover{ background: var(--surface-warm); }
.dl .task-card:focus-visible{ outline: 2px solid var(--dl-accent-line); outline-offset: -2px; }
.dl .task-card.is-focus{ box-shadow: inset 0 0 0 2px var(--dl-accent-wash); }
.dl .task-card-head{ display: flex; align-items: baseline; gap: var(--space-2); }
.dl .task-card-head .task-row-btn{ flex: 1; min-width: 0; }
.dl .task-card-head .badge{ flex: none; }
.dl .task-card-head .row-flag{ flex: none; margin: 0; align-self: center; }
.dl .task-facts{
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--space-4);
  margin: 0;
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}
.dl .task-facts > div{ display: inline-flex; align-items: baseline; gap: 6px; min-width: 0; max-width: 100%; }
.dl .task-facts dt{ flex: none; color: var(--muted); }
.dl .task-facts dd{ margin: 0; min-width: 0; color: var(--fg-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dl .task-desc{
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--dl-ink-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.dl .task-actions{ display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
/* 为你推荐：只把一句提示词填进输入框，不是任务。 */
.dl .reco-grid{
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(224px, 1fr));
  gap: var(--space-2);
  padding: var(--space-3);
}
.dl .reco{
  display: grid;
  gap: 3px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-sm);
  background: var(--bg);
  text-align: left;
  transition: background-color var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard);
}
.dl .reco:hover{ border-color: var(--dl-accent-line); background: var(--dl-accent-wash); }
.dl .reco:focus-visible{ outline: 2px solid var(--dl-accent-line); outline-offset: 2px; }
.dl .reco-title{ font-size: var(--text-sm); font-weight: 600; color: var(--fg); }
.dl .reco-desc{ font-size: var(--text-xs); line-height: 1.5; color: var(--muted); }
/* 没有输入框通道时推荐项只是说明文字：不给可点的假象。 */
.dl .reco[data-disabled="true"]{ cursor: default; }
.dl .reco[data-disabled="true"]:hover{ border-color: var(--border-soft); background: var(--bg); }
.dl .task-row-btn{
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  font-weight: 500;
  color: var(--fg);
}
/* ── 关于她 / 生活（2026-12-10）─────────────────────────────────────────────
   关于她：头像 + 名字 + 一排选择器，下面同一位置只开一栏（悄悄话 / 任务 / 日记）。
   任务是真数据，整页压成窄栏；另外两栏没有数据源，用虚线占位卡说真话。
   生活：持久化 + 待办两段，任务卡排列，先摆骨架占位卡（静态灰条，不放假数据）。
   只加类，颜色全读上一层 token。 */
.dl .about-stack{ gap: var(--space-4); }
.dl .about-hero{
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: var(--space-3) 0 var(--space-4);
  border-bottom: 1px solid var(--border-soft);
  text-align: center;
}
.dl .about-avatar{
  display: grid;
  place-items: center;
  width: 80px;
  height: 80px;
  border-radius: 50%;
  border: 1px solid var(--dl-accent-line);
  background: var(--dl-accent-wash);
  color: var(--dl-accent-ink);
  box-shadow: var(--dl-shadow-sm);
}
.dl .about-avatar svg{ display: block; }
.dl .about-name{
  margin: 2px 0 0;
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 600;
  line-height: 1.15;
  color: var(--fg);
}
/* 那一排选择器：复用窄栏「对话 / 台账」的 segmented，只把两列换成三列，
   选中态从 aria-pressed 换成页签的 aria-selected（下面那条规则一起管）。
   同页的切换控件长一个样，不另造一套观感。 */
.dl .segmented.about-switch{
  /* 栏数跟 ABOUT_SECTIONS 走：不再写死 repeat(3)。列由内容撑开，
     窄栏放不下时横向滚动，不折到第二行。 */
  grid-template-columns: none;
  grid-auto-flow: column;
  grid-auto-columns: auto;
  max-width: 100%;
  overflow-x: auto;
  margin-top: var(--space-1);
}
.dl .segmented.about-switch button{ white-space: nowrap; }
.dl .segmented.about-switch button:hover{ color: var(--fg); }
/* 一次只开一栏：三块同位置叠放，非当前块 hidden（切栏不重建组件、任务不重跑读取）。
   about-col 自带 display，母版把全局 [hidden] 收窄成 .dl[hidden]，这里自己让开。 */
.dl .about-body{ display: grid; gap: var(--space-4); min-width: 0; }
.dl .about-col{ min-width: 0; display: grid; gap: var(--space-2); align-content: start; }
.dl .about-col[hidden]{ display: none; }
.dl .about-col .sec{ flex-wrap: wrap; }
.dl .about-col .sec h2{ font-size: 20px; }
.dl .about-card{
  display: grid;
  gap: var(--space-2);
  justify-items: start;
  padding: var(--space-3);
  border-style: dashed;
  border-color: var(--dl-rule-strong);
  background: transparent;
  box-shadow: none;
}
.dl .about-note{ margin: 0; font-size: var(--text-xs); line-height: 1.65; color: var(--muted); }
/* 日记按天分卡：一天一张，卡头写当天日期，正文只在当天的卡里。 */
.dl .about-diary-list{ display: grid; gap: var(--space-3); min-width: 0; }
.dl .about-diary-card{
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-3) var(--space-4);
  border-color: var(--dl-rule-strong);
  background: var(--dl-paper);
  box-shadow: var(--dl-shadow-sm);
}
.dl .about-diary-date{
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: .04em;
  color: var(--dl-ink-2);
  font-variant-numeric: tabular-nums;
}
.dl .about-diary-text{ display: grid; gap: var(--space-2); min-width: 0; }
.dl .about-diary-text p{ margin: 0; font-size: var(--text-sm); line-height: 1.75; color: var(--dl-ink); overflow-wrap: anywhere; }
.dl .about-diary-text p + p{ text-indent: 2em; }
/* 我所了解：描述在前，事实一条一张卡片（不再折进 details，也不要虚线占位框）。 */
.dl .about-facts{ display: grid; gap: var(--space-3); min-width: 0; }
.dl .about-facts-intro{
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--dl-ink);
  overflow-wrap: anywhere;
}
.dl .about-fact-list{ display: grid; gap: var(--space-2); min-width: 0; }
.dl .about-fact{
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4) var(--space-2);
  border-color: var(--dl-rule-strong);
  background: var(--dl-paper);
  box-shadow: var(--dl-shadow-sm);
  overflow-wrap: anywhere;
}
.dl .about-fact-text{ margin: 0; font-size: var(--text-sm); line-height: 1.65; color: var(--dl-ink); }
.dl .about-fact-foot{ display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); min-width: 0; }
.dl .about-fact-source{ min-width: 0; font-size: 11.5px; line-height: 1.5; color: var(--dl-ink-3); overflow-wrap: anywhere; }
.dl .about-fact-actions{ display: flex; flex-wrap: wrap; gap: 2px; margin-left: auto; }
.dl .about-essay-card{ display: grid; gap: var(--space-2); min-width: 0; }
.dl .about-essay-head{ display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.dl .about-section-title{ margin: 0; font-size: var(--text-xs); font-weight: 600; color: var(--dl-ink-2); }
.dl .about-essay-body{ display: grid; gap: var(--space-2); min-width: 0; }
.dl .about-profile{ display: grid; gap: var(--space-2); padding: var(--space-3); border-color: var(--dl-rule-strong); background: var(--dl-paper); box-shadow: var(--dl-shadow-sm); min-width: 0; }
.dl .about-profile-summary{ display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); cursor: pointer; list-style: none; user-select: none; min-width: 0; }
.dl .about-profile-summary::-webkit-details-marker{ display: none; }
.dl .about-profile-meta{ min-width: 0; font-size: 11.5px; color: var(--dl-ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dl .about-profile-body{ display: grid; gap: var(--space-2); margin-top: var(--space-2); padding-top: var(--space-2); border-top: 1px solid var(--dl-rule); min-width: 0; }
.dl .about-profile-chips{ display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.dl .about-profile-chip{ display: inline-flex; align-items: center; gap: 4px; font-size: 11px; line-height: 1.4; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--dl-rule-strong); background: var(--dl-paper); color: var(--dl-ink-2); }
.dl .about-profile-chip-x{ appearance: none; border: 0; background: transparent; padding: 0 2px; margin: 0; font-size: 12px; line-height: 1; color: var(--dl-ink-3); cursor: pointer; }
.dl .about-profile-chip-x:hover{ color: var(--dl-danger); }
.dl .about-profile-grid{ display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: var(--space-2); }
.dl .about-profile-field{ display: grid; gap: 4px; min-width: 0; }
.dl .about-profile-label{ display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--dl-ink-2); }
.dl .about-profile-tag{ font-size: 10.5px; line-height: 1.3; padding: 1px 6px; border-radius: 999px; background: var(--dl-accent-wash); color: var(--dl-accent-ink); }
.dl .about-profile-field input, .dl .about-profile-field textarea{ width: 100%; box-sizing: border-box; font-size: var(--text-xs); color: var(--dl-ink); background: var(--dl-paper); border: 1px solid var(--dl-rule-strong); border-radius: var(--dl-r-xs); padding: 6px 8px; }
.dl .about-profile-hint{ margin: 0; font-size: 11px; color: var(--dl-ink-3); }
.dl .about-profile-actions{ display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
.dl .about-profile-alert{ font-size: 11.5px; line-height: 1.5; padding: 6px 8px; border-radius: var(--dl-r-xs); border: 1px solid var(--dl-danger); color: var(--dl-danger); background: var(--dl-danger-bg); }
.dl .about-profile-ok{ font-size: 11.5px; color: var(--dl-ink-2); }
/* 任务列：列表 / 详情两栈都在栏内，不接管滚动，也不套整页的 720 列宽。 */
.dl .about-task-body{ min-width: 0; display: grid; gap: var(--space-3); }
.dl .about-task-body .pane-stack{ max-width: none; gap: var(--space-3); }
.dl .about-task-head{ display: grid; gap: 6px; }
.dl .about-task-tools{ display: flex; flex-wrap: wrap; gap: 4px; }
.dl .about-task-tools .btn{ padding-inline: 9px; }
/* 刷新是动作，不是第三个筛选项：靠右站。 */
.dl .about-task-tools #btn-task-refresh{ margin-left: auto; }
.dl .about-task-body .task-card{ padding: var(--space-2) var(--space-3); }
.dl .about-task-body .task-facts{ display: grid; gap: 2px; }
.dl .about-task-body .task-facts > div{
  display: grid;
  grid-template-columns: 4.4em minmax(0, 1fr);
  gap: 4px;
}
.dl .about-task-body .task-facts dd{ white-space: normal; overflow-wrap: anywhere; }
.dl .about-task-body .task-actions{ gap: 4px; }
/* 删除是危险动作：窄栏里靠右站、常态就用危险色（确认态整键变红，不再叠色）。 */
.dl .about-task-body .task-actions .task-remove{ margin-left: auto; }
.dl .about-task-body .task-actions .task-remove:not([data-remove-armed]){ color: var(--dl-danger); }
/* 读不到 / 空态在窄栏里收一档：三列栅格换成图标 + 正文，尾部按钮另起一行。 */
.dl .about-task-body .row{ grid-template-columns: 24px minmax(0, 1fr); gap: var(--space-2); padding: var(--space-3); }
.dl .about-task-body .row-end{ grid-column: 1 / -1; }
.dl .about-task-body .row-title{ font-size: 15px; }
.dl .about-task-body .empty-state{ padding: var(--space-5) var(--space-2); }
/* 详情：kv 在窄栏改成单列，标题降一档；表单照常可填。 */
.dl .about-task-body .det-card{ padding: var(--space-3); gap: var(--space-4); }
.dl .about-task-body .det-top{ gap: 6px; }
.dl .about-task-body .det-title{ font-size: 18px; }
.dl .about-task-body .kv{ grid-template-columns: minmax(0, 1fr); gap: 2px; }
.dl .about-task-body .kv dt{ padding-top: var(--space-2); }
/* 为你推荐：窄栏里收进一个可展开的小节，默认折叠。 */
.dl .about-reco{
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-md);
  background: var(--surface);
  overflow: hidden;
}
.dl .about-reco > summary{
  cursor: pointer;
  padding: var(--space-2) var(--space-3);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--fg-2);
  list-style: none;
}
.dl .about-reco > summary::-webkit-details-marker{ display: none; }
.dl .about-reco > summary::after{ content: '▾'; float: right; color: var(--muted); }
.dl .about-reco[open] > summary::after{ content: '▴'; }
.dl .about-reco .reco-grid{ grid-template-columns: minmax(0, 1fr); padding: var(--space-2); }
.dl .about-reco .source-strip-meta{ padding: 0 var(--space-3) var(--space-3); }
/* 生活（DV-LIFE-002）：想法列表 → 想法详情（持久化 / 待办两段）。真实的卡用实线，
   想法卡整块可点；持久化与待办条目只读，动作在行上的键里。 */
.dl .life-stack{ gap: var(--space-8); }
.dl .life-stack .sec h2{ font-size: 20px; }
.dl .life-list{ list-style: none; margin: 0; padding: var(--space-3); display: grid; gap: var(--space-2); }
.dl .life-card{
  display: grid;
  justify-items: start;
  gap: 6px;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--dl-rule-strong);
  border-radius: var(--radius-sm);
}
.dl .life-card[data-dl="life-idea"]{ cursor: pointer; width: 100%; }
.dl .life-card[data-dl="life-idea"]:hover{ border-color: var(--dl-ink-3); }
.dl .life-card.is-placeholder{ border-style: dashed; pointer-events: none; }
.dl .life-row{ display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); width: 100%; }
.dl .life-title{ font-size: 15px; font-weight: 600; color: var(--dl-ink); }
.dl .life-note{ margin: 0; font-size: 13px; line-height: 1.6; color: var(--dl-ink-3); }
.dl .life-meta{ display: flex; flex-wrap: wrap; gap: var(--space-3); font-size: 12px; color: var(--dl-ink-3); }
.dl .life-detail-head{ display: flex; align-items: center; gap: var(--space-3); }
.dl .life-skel{ display: block; height: 10px; border-radius: 999px; background: var(--dl-paper-3); }
.dl .life-skel-title{ width: 42%; height: 12px; }
.dl .life-skel-note{ width: 68%; }
/* 深色下这两层容器线本来就淡：占位框再提一档，位置不变。 */
body[data-ds-dark-theme] .dl .about-card,
body[data-ds-dark-theme] .dl .life-card.is-placeholder{
  border-color: color-mix(in oklab, var(--dl-rule-strong) 55%, var(--dl-ink-3));
}
/* Drill-down detail panel */.dl .det-card{ padding: var(--space-6); display: grid; gap: var(--space-5); }
.dl .det-top{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border);
}
.dl .det-title{
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--fg);
}
/* 目标详情底部的删除区：破坏性动作从看板头部挪进详情，单独隔开。 */
.dl .det-danger{display:flex;flex-direction:column;gap:8px;padding-top:var(--space-4);border-top:1px solid var(--border)}
.dl .det-meta{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.dl .det-sec-title{
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--fg);
  margin-bottom: var(--space-2);
}
.dl .conds{ list-style: none; margin: 0; padding: 0; }
.dl .conds li{ border-bottom: 1px solid var(--border); }
.dl .conds li:last-child{ border-bottom: 0; }
.dl .cond-btn{
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border: 0;
  background: transparent;
  text-align: left;
  font-size: var(--text-sm);
  color: var(--fg);
}
.dl .cond-btn:hover .cond-text{ color: var(--accent-ink); }
.dl .cond-box{
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 2px;
  border-radius: 6px;
  border: 1px solid var(--ring-deep);
  background: var(--surface);
  display: grid;
  place-items: center;
  color: var(--accent-on);
}
.dl .cond-btn[aria-checked="true"] .cond-box{
  background: var(--accent);
  border-color: var(--accent);
}
.dl .cond-btn[aria-checked="true"] .cond-text{ color: var(--muted); }
.dl .kv{
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  gap: var(--space-2) var(--space-3);
  margin: 0;
  font-size: var(--text-sm);
}
.dl .kv dt{ color: var(--muted); font-size: var(--text-xs); padding-top: 2px; }
.dl .kv dd{ margin: 0; color: var(--fg); overflow-wrap: anywhere; }
.dl .quote{
  padding: var(--space-3) var(--space-4);
  background: var(--bg);
  box-shadow: inset 3px 0 0 0 var(--accent), 0 0 0 1px var(--border);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--fg-2);
}
.dl .quote time{
  display: block;
  margin-top: var(--space-1);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
/* ── Whispers ──────────────────────────────────────────────── */.dl .wh{ padding: var(--space-4); display: grid; gap: var(--space-2); }
.dl .wh + .wh{ border-top: 1px solid var(--border); }
.dl .wh-top{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
}
.dl .wh-top time{ margin-left: auto; font-variant-numeric: tabular-nums; }
.dl .wh h3{
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--fg);
}
.dl .wh p{ font-size: var(--text-sm); color: var(--muted); line-height: 1.55; }
.dl .wh-act{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-1);
}
.dl .wh-act .gap{ flex: 1; }
.dl .ev-list{
  margin-top: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--border);
  display: grid;
  gap: var(--space-2);
}
.dl .ev-item{
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: var(--space-2);
  font-size: var(--text-xs);
}
.dl .ev-item .k{ color: var(--muted); font-weight: 500; }
.dl .ev-item .v{ color: var(--fg); }
.dl .wh-result{
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: 500;
  background: var(--success-soft);
  color: var(--success-ink);
}
.dl .wh-result[data-tone="warn"]{ background: var(--warn-soft); color: var(--warn-ink); }
.dl .wh-result[data-tone="mute"]{ background: var(--surface-warm); color: var(--muted); }
.dl .rule-list{
  list-style: none;
  margin: 0;
  padding: var(--space-4);
  counter-reset: r;
  display: grid;
  gap: var(--space-2);
}
.dl .rule-list li{
  position: relative;
  padding-left: 28px;
  font-size: var(--text-sm);
  color: var(--fg-2);
  counter-increment: r;
}
.dl .rule-list li::before{
  content: counter(r);
  position: absolute;
  left: 0;
  top: 3px;
  width: 19px;
  height: 19px;
  border-radius: 6px;
  background: var(--surface-warm);
  box-shadow: 0 0 0 1px var(--ring-warm);
  font-size: var(--text-xs);
  line-height: 19px;
  text-align: center;
  color: var(--fg);
  font-variant-numeric: tabular-nums;
}
.dl .empty-state{
  padding: var(--space-8) var(--space-4);
  text-align: center;
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  color: var(--muted);
  font-size: var(--text-sm);
}
/* ── Native Dialogs (Claude Warm Paper Modals) ─────────────── */.dl dialog.claude-dialog{
  width: min(580px, calc(100vw - 24px));
  max-height: calc(100vh - 32px);
  padding: 0;
  border: 0;
  border-radius: var(--radius-lg);
  /* 遮罩层里的纸面必须是不透明的：surface 是半透明层，会透出后面的看板。 */
  background: var(--bg);
  color: var(--fg);
  box-shadow: 0 0 0 1px var(--border-soft), var(--elev-raised);
  overflow: hidden;
}
.dl dialog.claude-dialog.claude-dialog--wide{
  width: min(980px, calc(100vw - 24px));
}
.dl dialog.claude-dialog::backdrop{ background: var(--scrim); }
.dl .dlg-shell{ display: grid; grid-template-rows: auto minmax(0, 1fr) auto; max-height: calc(100vh - 32px); }
.dl .dlg-head{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--border);
}
.dl .dlg-head h2{
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 500;
}
.dl .dlg-head-actions{ display: flex; align-items: center; gap: var(--space-2); }
.dl .dlg-body{
  padding: var(--space-5);
  overflow-y: auto;
  display: grid;
  gap: var(--space-4);
}
.dl .dlg-foot{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-5);
  border-top: 1px solid var(--border);
  background: var(--bg);
}
.dl .dlg-foot-end{ display: flex; align-items: center; gap: var(--space-2); margin-left: auto; }
.dl .cfg-row{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--border);
}
.dl .cfg-row:last-child{ border-bottom: 0; }
.dl .cfg-row-info{ display: grid; gap: 2px; min-width: 0; }
.dl .cfg-row-title{ font-size: var(--text-sm); font-weight: 600; color: var(--fg); }
.dl .cfg-row-desc{ font-size: var(--text-xs); color: var(--muted); }
.dl .switch{
  position: relative;
  width: 38px;
  height: 22px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--ring-deep);
  padding: 2px;
  flex: none;
  transition: background-color var(--motion-fast) var(--ease-standard);
}
.dl .switch[aria-checked="true"]{ background: var(--accent); }
.dl .switch-thumb{
  display: block;
  width: 18px;
  height: 18px;
  border-radius: var(--radius-pill);
  background: var(--surface);
  transition: transform var(--motion-fast) var(--ease-standard);
}
.dl .switch[aria-checked="true"] .switch-thumb{ transform: translateX(16px); }
/* ── Google Calendar-style Monthly Overview Modal ──────────── */.dl .cal-layout{
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(260px, 1fr);
  min-height: 0;
  overflow: hidden;
}
.dl .cal-main{
  padding: var(--space-4) var(--space-5);
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: var(--space-3);
  overflow-y: auto;
  border-right: 1px solid var(--border);
}
.dl .cal-toolbar{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.dl .cal-month-title{
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  color: var(--fg);
  font-variant-numeric: tabular-nums;
}
/* 月份是一组控件：‹‹ ‹ 标题 › ››。按钮尺寸与日期条的 .date-step-btn 同档，
   标题留住一个月的宽度，翻月时箭头不左右跳。 */
.dl .cal-nav{
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.dl .cal-nav .cal-month-title{
  min-width: 8.2em;
  text-align: center;
}
.dl .cal-step-btn{
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--fg-2);
  transition: background-color var(--motion-fast) var(--ease-standard);
}
.dl .cal-step-btn:hover:not(:disabled){ background: var(--surface-warm); color: var(--fg); }
.dl .cal-step-btn:focus-visible{ outline: none; box-shadow: var(--focus-ring); }
.dl .cal-legend{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  font-size: var(--text-xs);
  color: var(--muted);
}
.dl .cal-legend-item{ display: inline-flex; align-items: center; gap: 5px; }
.dl .cal-dot{
  width: 7px;
  height: 7px;
  border-radius: var(--radius-pill);
  background: var(--accent);
}
.dl .cal-dot--ok{ background: var(--success); }
.dl .cal-dot--warn{ background: var(--warn); }
.dl .cal-weekdays{
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.dl .cal-weekdays span{
  text-align: center;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--muted);
  padding-bottom: 2px;
}
.dl .cal-grid{
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 5px;
}
.dl .cal-cell{
  min-height: 88px;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--border);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  text-align: left;
  transition: background-color var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard);
}
.dl .cal-cell:hover{
  background: var(--surface-warm);
  box-shadow: 0 0 0 1px var(--ring-warm);
}
.dl .cal-cell.is-out{
  background: transparent;
  box-shadow: none;
  opacity: 0.45;
  cursor: default;
}
.dl .cal-cell.is-selected{
  background: var(--surface);
  box-shadow: 0 0 0 2px var(--accent);
}
.dl .cal-cell-top{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.dl .cal-num{
  width: 22px;
  height: 22px;
  border-radius: var(--radius-pill);
  display: grid;
  place-items: center;
  font-size: var(--text-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--fg-2);
}
.dl .cal-cell.is-today .cal-num{
  background: var(--accent);
  color: var(--accent-on);
}
.dl .cal-brief-mark{
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--success);
  flex: none;
}
.dl .cal-pills{
  display: grid;
  gap: 3px;
  min-width: 0;
}
.dl .cal-pill{
  padding: 2px 5px;
  border-radius: 4px;
  font-size: 11px;
  line-height: 1.25;
  font-weight: 500;
  background: var(--surface);
  color: var(--fg);
  box-shadow: inset 2px 0 0 0 var(--muted);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dl .cal-pill--accent{
  background: var(--accent-soft);
  color: var(--accent-ink);
  box-shadow: inset 2px 0 0 0 var(--accent);
}
.dl .cal-pill--warn{
  background: var(--warn-soft);
  color: var(--warn-ink);
  box-shadow: inset 2px 0 0 0 var(--warn);
}
.dl .cal-pill--ok{
  background: var(--success-soft);
  color: var(--success-ink);
  box-shadow: inset 2px 0 0 0 var(--success);
}
.dl .cal-cell-foot{
  margin-top: auto;
  font-size: 10px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dl .cal-inspector{
  padding: var(--space-5);
  background: var(--bg);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  overflow-y: auto;
}
.dl .cal-insp-head{
  display: grid;
  gap: var(--space-1);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-soft);
}
.dl .cal-insp-date{
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  color: var(--fg);
}
.dl .cal-insp-summary{
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--border-soft);
  font-size: var(--text-sm);
  color: var(--fg-2);
  line-height: 1.55;
}
.dl .cal-insp-list{
  display: grid;
  gap: 6px;
}
.dl .cal-insp-item{
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  gap: var(--space-2);
  padding: 6px var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--border);
  font-size: var(--text-xs);
}
.dl .cal-insp-item time{ color: var(--muted); font-variant-numeric: tabular-nums; font-weight: 500; }
.dl .cal-insp-item span{ color: var(--fg); font-weight: 500; }
.dl .cal-insp-foot{
  margin-top: auto;
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-soft);
  display: grid;
  gap: var(--space-2);
}
/* ── Global Quick Jump (Cmd/Ctrl+K) ────────────────────────── */.dl .cmd-input-wrap{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border);
  background: var(--bg);
}
.dl .cmd-input-wrap input{
  flex: 1;
  border: 0;
  background: transparent;
  font-size: var(--text-base);
  color: var(--fg);
  outline: none;
}
.dl .cmd-input-wrap input:focus{ box-shadow: none; }
.dl .cmd-list{
  max-height: 360px;
  overflow-y: auto;
  padding: var(--space-2);
  display: grid;
  gap: 2px;
}
.dl .cmd-item{
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: left;
  font-size: var(--text-sm);
  color: var(--fg);
}
.dl .cmd-item:hover,
.dl .cmd-item.is-active{
  background: var(--surface-warm);
}
.dl .cmd-item-left{
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}
.dl .cmd-item-title{
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.dl .cmd-item-kind{
  font-size: var(--text-xs);
  color: var(--muted);
  white-space: nowrap;
}
/* ── Toast Notification ────────────────────────────────────── */.dl .toast{
  position: fixed;
  right: var(--space-5);
  bottom: var(--space-5);
  z-index: 40;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--fg);
  color: var(--surface);
  font-size: var(--text-sm);
  font-weight: 500;
  box-shadow: var(--elev-raised);
}
/* ── Responsive Breakpoints (960 / 639 / 375) ─────────────── */@container (max-width: 760px){
.dl .app-shell{ grid-template-rows: auto minmax(0, 1fr); }
.dl .mobile-bar{ display: flex; }
.dl .desk{ grid-template-columns: minmax(0, 1fr); }
.dl .splitter{ display: none; }
.dl .desk[data-mobile-pane="chat"] .ledger{ display: none; }
.dl .desk[data-mobile-pane="ledger"] .chat{ display: none; }
.dl .chat{ border-right: 0; }
.dl .chat-head{
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    gap: var(--space-2);
    flex-wrap: wrap;
  }
.dl .chat-head .brand-wrap{ display: none; }
.dl .chat-head .fold-btn{
    min-height: 30px;
    padding: 0 var(--space-3);
    white-space: nowrap;
  }
.dl .cal-layout{ grid-template-columns: 1fr; overflow-y: auto; }
.dl .cal-main{ border-right: 0; border-bottom: 1px solid var(--border); overflow-y: visible; }
.dl .cal-inspector{ overflow-y: visible; }
}
@container (max-width: 480px){
.dl .chat-head,
.dl .stage-bar,
.dl .tabs{ padding-inline: var(--space-3); }
.dl .thread,
.dl .pane,
.dl .composer{ padding-inline: var(--space-3); }
.dl .row{ grid-template-columns: 36px minmax(0, 1fr); }
.dl .row-end{
    grid-column: 2;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    margin-top: var(--space-1);
  }
.dl .news-foot{ flex-direction: column; align-items: flex-start; }
.dl .cal-cell{ min-height: 62px; padding: 4px; }
.dl .cal-pill{ font-size: 10px; padding: 1px 3px; }
}
`;
/* PORTED-SKIN:END */

const CSS = SKIN_CSS + APP_CSS;

/* ── 共享的 React 句柄（每处组件都用这一个，避免节外生枝） ────────────── */

function useReact() {
  /* 工厂里拿到的那个 react；每个组件只用这里的，避免节外生枝。 */
  return React;
}

/* ── 开发者模式镜像（宿主状态由 dsh-superagent-reset 写在这里） ─────────────
   其它客户端按 `<html data-diva-developer-mode="on|off">` 判断；属性缺失=关。
   没有 documentElement 的纯函数/测试环境按开发者模式开处理，避免把测试里
   的旧界面期待全部翻成陪伴态。 */
const WORK_ATTENTION_TYPES = new Set(['todolist', 'tickets', 'proposals', 'schedules', 'todos', 'goals']);
function developerModeOff() {
  /* 2026-12-17 owner decision: this flag only keeps the project-instruction
     guard; it no longer hides daily UI or work attention. */
  return false;
}
function useDeveloperModeOff() {
  const { useState, useEffect } = useReact();
  const [off, setOff] = useState(developerModeOff());
  useEffect(() => {
    if (typeof document === 'undefined' || !document.documentElement) return undefined;
    if (typeof MutationObserver === 'undefined') return undefined;
    const read = () => setOff(developerModeOff());
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-diva-developer-mode'] });
    read();
    return () => observer.disconnect();
  }, []);
  return off;
}
function visibleTabsFor() {
  return TABS;
}
function visibleAboutSectionsFor() {
  return ABOUT_SECTIONS;
}
function isWorkAttention(item) {
  return WORK_ATTENTION_TYPES.has(item?.source?.type);
}

/* ── W1 浮层两件：DailyDialog / Toast（+ 母版 `.segmented` 样式，无对应组件） ──
   母版里四个弹窗（日期、月历、⌘K、配置）共用一层底：原生 <dialog> + showModal，
   Esc 关闭、点遮罩关闭、关掉后焦点回到触发元素。壳与样式都照母版（`.claude-dialog` /
   `.dlg-shell`），`DailyDialog` 只用它为三个浮层兜同一份头/体/脚。
   Toast 用模块级队列：一屏最多三条，pushToast() 随时可调，不用层层传 provider。
   注：`Segmented` 组件 S8 已删，窄宽切换直接用母版 `.segmented` 类名，别再找那个函数。 */

const toastListeners = new Set();
const toastQueue = [];
let toastSeq = 0;

function emitToasts() {
  const snapshot = toastQueue.slice();
  for (const listener of toastListeners) listener(snapshot);
}

function dismissToast(id) {
  const index = toastQueue.findIndex((item) => item.id === id);
  if (index >= 0) toastQueue.splice(index, 1);
  emitToasts();
}

/* tone: plain | ok | warn | bad。文本为空就什么也不做，不弹空气。 */
function pushToast(text, tone = 'plain', ttlMs = 3400) {
  if (typeof text !== 'string' || text.trim() === '') return '';
  const item = {
    id: `t${++toastSeq}`,
    text: text.trim(),
    tone: ['ok', 'warn', 'bad'].includes(tone) ? tone : 'plain',
  };
  toastQueue.push(item);
  while (toastQueue.length > 3) toastQueue.shift();
  emitToasts();
  if (typeof setTimeout === 'function') setTimeout(() => dismissToast(item.id), ttlMs);
  return item.id;
}

function ToastHost() {
  const { useState, useEffect } = useReact();
  const [items, setItems] = useState(toastQueue.slice());
  useEffect(() => {
    toastListeners.add(setItems);
    return () => { toastListeners.delete(setItems); };
  }, []);
  if (items.length === 0) return null;
  return createEl('div', { className: 'dl-toasts', role: 'status', 'aria-live': 'polite' },
    items.map((item) => createEl('div', { key: item.id, className: 'dl-toast', 'data-tone': item.tone },
      createEl('i', { className: 'dl-toast-dot' }),
      createEl('span', null, item.text))));
}

/* 母版的对话框壳：`dialog.claude-dialog > div.dlg-shell > header.dlg-head + 主体 + [footer]`。
   三个浮层（月历 / ⌘K / 追溯）共用这一层，别各写一套头脚；样式全在皮肤里（`.dl .claude-dialog`
   与 `.dl .dlg-*`），这里一个内联样式都不写。

   原生 dialog 的开关只认属性；没有 showModal 的内核（老 WebView / jsdom）退化成 open 属性，
   行为一样是显示，只是少了模态层——测试宿主连 `showModal` 都没有，所以这层守卫不能丢。

   `open` 由父组件给：关着也留壳（`.dlg-shell` + 头行在，内容不画），这样三个浮层可以恒挂
   在 `.dl` 内、只在需要时才有内容；`data-open` 是唯一真相，`<dialog>` 的 `open` 属性由 effect 同步。 */
function DailyDialog(props) {
  const { useEffect, useRef } = useReact();
  const {
    id, title, wide, open, onClose, headActions, children, foot, bodyClass, nodeProbe,
  } = props;
  const ref = useRef(null);
  const returnTo = useRef(null);
  const shown = open === true;
  useEffect(() => {
    /* 真宿主取 ref.current；nodeProbe 是测试用的注入点——假 React 不挂 ref，
       没有它，下面三条焦点路径在测试里等于没跑过（删了也全绿）。 */
    const node = nodeProbe !== undefined && nodeProbe !== null ? nodeProbe : ref.current;
    if (!node) return undefined;
    if (shown && node.open !== true) {
      returnTo.current = typeof document !== 'undefined' && document.activeElement !== undefined
        ? document.activeElement
        : null;
      if (typeof node.showModal === 'function') node.showModal();
      else node.setAttribute('open', '');
      /* showModal 之后焦点在「第一个可聚焦元素」（通常是关闭键）；带 `[data-autofocus]`
         的主体（⌘K 的输入框）在这里把焦点接过去，晚一步再抢就来不及了。 */
      const auto = typeof node.querySelector === 'function' ? node.querySelector('[data-autofocus]') : null;
      if (auto !== null && typeof auto.focus === 'function') auto.focus();
    } else if (!shown && node.open === true) {
      if (typeof node.close === 'function') node.close();
      else node.removeAttribute('open');
      const back = returnTo.current;
      returnTo.current = null;
      if (back !== null && back !== undefined && typeof back.focus === 'function') back.focus();
    }
    return undefined;
  }, [shown]);
  /* 关掉也可能走「父组件直接卸载」（按需挂载的追溯面板）：卸载时补一次焦点归还，
     与 `close()` 路径看到的是同一个结果——焦点回到开它的那个控件。 */
  useEffect(() => () => {
    const back = returnTo.current;
    returnTo.current = null;
    if (back !== null && back !== undefined && typeof back.focus === 'function') back.focus();
  }, []);
  const cancel = (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof onClose === 'function') onClose();
  };
  const close = () => { if (typeof onClose === 'function') onClose(); };
  const closeKey = createEl('button', {
    type: 'button',
    className: 'btn btn--ghost btn--compact',
    'data-close-dialog': id,
    'aria-label': '关闭',
    onClick: close,
  }, icon('i-close', 15));
  /* 主体：默认套 `.dlg-body`（母版给普通弹窗用）；`bodyClass: null` 表示自己带布局
     （月历的 `.cal-layout`、⌘K 的输入条 + 列表），别再包一层。 */
  const body = !shown
    ? null
    : bodyClass === null
      ? children
      : createEl('div', { className: bodyClass === undefined ? 'dlg-body' : bodyClass }, children);
  return createEl('dialog', {
    ref,
    id,
    className: wide === true ? 'claude-dialog claude-dialog--wide' : 'claude-dialog',
    'data-dl': 'dialog',
    'data-open': String(shown),
    'aria-labelledby': id + '-title',
    onCancel: cancel,
    /* 点遮罩关闭：只有点在 <dialog> 自己身上（外面那圈）才算，点在内容里不算。 */
    onMouseDown: (event) => {
      const node = nodeProbe !== undefined && nodeProbe !== null ? nodeProbe : ref.current;
      if (event && node !== null && node !== undefined && event.target === node) close();
    },
  },
  createEl('div', { className: 'dlg-shell' },
    createEl('header', { className: 'dlg-head' },
      createEl('h2', { id: id + '-title' }, title),
      createEl('div', { className: 'dlg-head-actions' },
        headActions === undefined || headActions === null ? null : headActions,
        closeKey)),
    body,
    foot === undefined || foot === null
      ? null
      : createEl('footer', { className: 'dlg-foot' }, foot)));
}


/* ── genui `dsh-ui` spec：vendored 子集 ──────────────────────────────────────

   来源：https://github.com/omdsh-dev/dsh-genui
   commit：33576039f27a4f62eb60d4307902ee65252eded6（v0.16.0）
   许可：MIT，Copyright (c) 2026 dsh-external（全文见 VENDORED-genui.md）
   上游文件：src/client/spec.ts、src/client/genui-runtime/limits.ts、
            src/client/guard.ts、src/client/blocks/render-node.tsx、basic.tsx 等。

   这是从上面几份里裁出来的最小渲染器：保留右栏与左栏用到的 26 种节点，样式换成
   本文件 CSS 里的 `.dl-g-*`（只用 --dl-* token），用 createElement 直接写 DOM。
   没有相对模块解析、没有构建步骤，所以只能整段住在这个文件里。

   与上游的差异（魔改点，逐条也写在 VENDORED-genui.md 里）：
   - 只有 19 种类型，未知名只丢自己、兄弟照常渲染；没有 alias 归一化、没有
     computed、没有 when/enableWhen 条件、没有表格/图表/表单控件的深度校验；
   - validateSpec 重写：深度 ≤ 8、节点 ≤ 200、字符串 ≤ 2000、按类型逐字段清洗
     （数字夹区间、数组成员数截断、未知类型剔除），不重排、不改写内容；
   - 交互节点没有回调语义：switch / segmented-control / button 多一个 `name` 字段，
     由插件按名字传 handlers；上游是把它们交给 onAction 回路；
   - `icon` 字段（text / stat / button / list 项）认的是本文件的 ICON 表，画成内联
     SVG；上游 icon 是图标名或字形，不是同一套；
   - progress.value 按上游渲染器当 0–100 的百分比处理（render-node.tsx 里就是这么
     夹的），到 100 封顶；
   - 没有 handler 的按钮仍然可点（原型里的按钮本来就没有动作），上游会渲染 disabled；
   - image 不本地缓存失败态、不设参考策略之外的东西；没有音频/视频。

   左栏新增（2026-11-15 深夜，`dsh-ui` 围栏进日常左栏）：table / chart（bars|line|donut，
   只画 data 单序列）/ steps / timeline / code / json / link。这七个之外的节点（表单控件、
   tabs/accordion、echart/plot/mermaid/svg/diagram/scene3d、audio/video、image-group/compare、
   diff、file-tree、blocks、arrow、icon、entity-card、copy/popover/quiz/choices、carousel）
   仍然不进这一档：清洗阶段整节点丢掉（兄弟照常），整条围栏一个能画的都不剩时降级成原文。 */

const createEl = React.createElement;

const GENUI_LIMITS = {
  maxDepth: 8,
  maxNodes: 200,
  maxString: 2000,
  maxGridCols: 12,
  maxListItems: 50,
  maxKeyValuePairs: 24,
  maxOptions: 50,
  maxTableColumns: 12,
  maxTableRows: 50,
  maxChartPoints: 60,
  maxCode: 4000,
};

const GENUI_TEXT_SIZES = ['display', 'h1', 'h2', 'h3', 'body', 'muted', 'caption'];
const GENUI_TEXT_TONES = ['danger', 'success', 'warning', 'info', 'muted'];
const GENUI_TEXT_ALIGNS = ['left', 'center', 'right'];
const GENUI_CARD_TONES = ['info', 'success', 'warning', 'danger'];
const GENUI_BADGE_TONES = ['success', 'warn', 'danger', 'accent'];
const GENUI_CALLOUT_TONES = ['info', 'success', 'warning', 'error'];
const GENUI_HERO_TONES = ['accent', 'success', 'warning', 'danger'];
const GENUI_BUTTON_TONES = ['primary', 'danger', 'success', 'ghost'];
const GENUI_ROW_JUSTIFY = ['start', 'center', 'end', 'between'];
const GENUI_TABLE_CELL_TYPES = ['text', 'num', 'delta', 'bar', 'ring', 'spark', 'badge', 'index', 'group'];
const GENUI_CHART_KINDS = ['bars', 'line', 'donut'];

/* 模型常把竖排容器写成 `stack`（上游 60 种里没有它，更像 col）。
   有标题时当 card（标题要留住），没有标题时当 col（gap 保住）；
   不因为一个外层名字不认识，就把整条围栏退回原文。 */
const GENUI_TYPE_ALIASES = { stack: 'col' };

function resolveGenuiType(value) {
  const rawType = value.type;
  if (typeof rawType !== 'string') return rawType;
  if (rawType === 'stack') {
    return typeof value.title === 'string' && value.title.trim() !== '' ? 'card' : 'col';
  }
  return Object.hasOwn(GENUI_TYPE_ALIASES, rawType) ? GENUI_TYPE_ALIASES[rawType] : rawType;
}
/* 头像底色：沿用页面里已有的几支色（徽章/日程行那几档），不新造配色。 */
const GENUI_AVATAR_TONES = ['#3f6fa8', '#3f7d5a', '#a4732f', '#8c76ba', '#c47460', '#6f6055'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const field = (key, value) => (value === undefined ? {} : { [key]: value });
const text = (value, cap) => {
  if (typeof value !== 'string') return undefined;
  const limit = cap === undefined ? GENUI_LIMITS.maxString : cap;
  return value.length > limit ? value.slice(0, limit) : value;
};
const pickOne = (value, allowed) => (typeof value === 'string' && allowed.indexOf(value) !== -1 ? value : undefined);
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const ranged = (value, low, high) => {
  const num = number(value);
  return num === undefined ? undefined : Math.min(high, Math.max(low, num));
};
const hexColor = (value) => (typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value) ? value : undefined);
/* 只放行 http(s)、相对路径与 data:image；别的（javascript: 之类）整节点丢掉。 */
const mediaSrc = (value) => {
  const src = text(value);
  if (src === undefined || src === '') return undefined;
  return /^(https?:\/\/|data:image\/|\.{0,2}\/)/i.test(src) ? src : undefined;
};
/* stat.spark：2–60 个有限数字，否则整段丢掉。 */
function sparkValues(value) {
  if (!Array.isArray(value)) return undefined;
  const out = [];
  for (const raw of value.slice(0, 60)) {
    const num = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(num)) return undefined;
    out.push(num);
  }
  return out.length >= 2 ? out : undefined;
}

/* 逐类型清洗。返回 null 表示这个节点坏掉了——调用方只丢它自己，
   兄弟节点继续走。字段名与上游 spec.ts 一致（见 VENDORED-genui.md）。 */
const GENUI_NODE_REPAIR = {
  text(value) {
    const content = text(value.content) !== undefined ? text(value.content) : text(value.text);
    if (content === undefined) return null;
    return {
      type: 'text',
      content,
      ...field('size', pickOne(value.size, GENUI_TEXT_SIZES)),
      ...field('tone', pickOne(value.tone, GENUI_TEXT_TONES)),
      ...field('align', pickOne(value.align, GENUI_TEXT_ALIGNS)),
      ...field('mono', value.mono === true ? true : undefined),
      ...field('center', value.center === true ? true : undefined),
      ...field('icon', text(value.icon, 40)),
    };
  },
  badge(value) {
    const label = text(value.label);
    if (label === undefined) return null;
    return {
      type: 'badge',
      label,
      ...field('tone', pickOne(value.tone, GENUI_BADGE_TONES)),
      ...field('icon', text(value.icon, 40)),
    };
  },
  stat(value) {
    const label = text(value.label);
    const content = text(value.value);
    if (label === undefined || content === undefined) return null;
    return {
      type: 'stat',
      label,
      value: content,
      ...field('delta', text(value.delta)),
      ...field('spark', sparkValues(value.spark)),
      ...field('size', value.size === 'hero' ? 'hero' : undefined),
      ...field('icon', text(value.icon, 40)),
    };
  },
  hero(value) {
    const title = text(value.title);
    if (title === undefined) return null;
    return {
      type: 'hero',
      title,
      ...field('subtitle', text(value.subtitle)),
      ...field('value', text(value.value)),
      ...field('label', text(value.label)),
      ...field('delta', text(value.delta)),
      ...field('spark', sparkValues(value.spark)),
      ...field('tone', pickOne(value.tone, GENUI_HERO_TONES)),
    };
  },
  progress(value) {
    const amount = ranged(value.value, 0, 100);
    if (amount === undefined) return null;
    return {
      type: 'progress',
      value: amount,
      ...field('label', text(value.label)),
      ...field('valueLabel', text(value.valueLabel)),
      ...field('variant', value.variant === 'ring' ? 'ring' : undefined),
      ...field('target', ranged(value.target, 0, 100)),
    };
  },
  divider(value) {
    return { type: 'divider', ...field('label', text(value.label)) };
  },
  list(value, depth, budget) {
    if (!Array.isArray(value.items)) return null;
    const items = [];
    for (const raw of value.items.slice(0, GENUI_LIMITS.maxListItems)) {
      if (typeof raw === 'string') {
        const line = text(raw);
        if (line !== undefined) items.push(line);
        continue;
      }
      if (!isObject(raw)) continue;
      if (typeof raw.type === 'string') {
        const node = cleanSpecNode(raw, depth + 1, budget);
        if (node !== null) items.push(node);
        continue;
      }
      const title = text(raw.title);
      if (title === undefined) continue;
      items.push({ title, ...field('desc', text(raw.desc)), ...field('icon', text(raw.icon, 40)) });
    }
    if (items.length === 0) return null;
    return { type: 'list', items };
  },
  keyvalue(value) {
    if (!Array.isArray(value.pairs)) return null;
    const pairs = [];
    for (const raw of value.pairs.slice(0, GENUI_LIMITS.maxKeyValuePairs)) {
      if (!isObject(raw)) continue;
      const key = text(raw.key);
      const content = text(raw.value);
      if (key === undefined || content === undefined) continue;
      pairs.push({ key, value: content });
    }
    if (pairs.length === 0) return null;
    return { type: 'keyvalue', pairs };
  },
  callout(value) {
    const content = text(value.content);
    if (content === undefined) return null;
    return {
      type: 'callout',
      content,
      ...field('tone', pickOne(value.tone, GENUI_CALLOUT_TONES)),
      ...field('title', text(value.title)),
    };
  },
  image(value) {
    const src = mediaSrc(value.src);
    if (src === undefined) return null;
    return { type: 'image', src, ...field('alt', text(value.alt)), ...field('caption', text(value.caption)) };
  },
  avatar(value) {
    const name = text(value.name, 80);
    if (name === undefined) return null;
    return { type: 'avatar', name, ...field('color', hexColor(value.color)) };
  },
  button(value) {
    const label = text(value.label);
    if (label === undefined) return null;
    return {
      type: 'button',
      label,
      ...field('tone', pickOne(value.tone, GENUI_BUTTON_TONES)),
      ...field('full', value.full === true ? true : undefined),
      ...field('small', value.small === true ? true : undefined),
      ...field('icon', text(value.icon, 40)),
      ...field('name', text(value.name, 80)),
    };
  },
  switch(value) {
    const label = text(value.label);
    if (label === undefined) return null;
    return {
      type: 'switch',
      label,
      ...field('checked', value.checked === true ? true : undefined),
      ...field('name', text(value.name, 80)),
    };
  },
  'segmented-control': function segmentedControl(value) {
    if (!Array.isArray(value.options)) return null;
    const options = [];
    for (const raw of value.options.slice(0, GENUI_LIMITS.maxOptions)) {
      const option = text(raw, 120);
      if (option !== undefined) options.push(option);
    }
    if (options.length === 0) return null;
    return {
      type: 'segmented-control',
      options,
      ...field('label', text(value.label)),
      ...field('value', typeof value.value === 'string' && options.indexOf(value.value) !== -1 ? value.value : undefined),
      ...field('name', text(value.name, 80)),
    };
  },
  spacer() {
    return { type: 'spacer' };
  },
  card(value, depth, budget) {
    const items = cleanSpecChildren(value.items, depth, budget);
    if (items.length === 0) return null;
    return {
      type: 'card',
      items,
      ...field('title', text(value.title)),
      ...field('eyebrow', text(value.eyebrow)),
      ...field('tone', pickOne(value.tone, GENUI_CARD_TONES)),
      ...field('accent', hexColor(value.accent)),
      ...field('flat', value.flat === true ? true : undefined),
    };
  },
  col(value, depth, budget) {
    const items = cleanSpecChildren(value.items, depth, budget);
    if (items.length === 0) return null;
    return {
      type: 'col',
      items,
      ...field('gap', ranged(value.gap, 0, 40)),
      ...field('width', ranged(value.width, 1, 100)),
    };
  },
  row(value, depth, budget) {
    const items = cleanSpecChildren(value.items, depth, budget);
    if (items.length === 0) return null;
    return {
      type: 'row',
      items,
      ...field('wrap', value.wrap === true ? true : undefined),
      ...field('spacer', value.spacer === true ? true : undefined),
      ...field('justify', pickOne(value.justify, GENUI_ROW_JUSTIFY)),
    };
  },
  grid(value, depth, budget) {
    const items = cleanSpecChildren(value.items, depth, budget);
    if (items.length === 0) return null;
    const cols = Math.floor(ranged(value.cols, 1, GENUI_LIMITS.maxGridCols) === undefined
      ? 2 : ranged(value.cols, 1, GENUI_LIMITS.maxGridCols));
    return { type: 'grid', cols, items };
  },
  table(value) {
    if (!Array.isArray(value.columns) || !Array.isArray(value.rows)) return null;
    const columns = [];
    for (const raw of value.columns.slice(0, GENUI_LIMITS.maxTableColumns)) {
      const column = text(raw, 120);
      if (column !== undefined) columns.push(column);
    }
    if (columns.length === 0) return null;
    const rows = [];
    for (const raw of value.rows.slice(0, GENUI_LIMITS.maxTableRows)) {
      if (!Array.isArray(raw)) continue;
      const cells = [];
      for (const cell of raw.slice(0, columns.length)) {
        if (typeof cell === 'number' && Number.isFinite(cell)) {
          cells.push(String(cell));
          continue;
        }
        const line = text(cell);
        cells.push(line === undefined ? '' : line);
      }
      if (cells.length === 0) continue;
      rows.push(cells);
    }
    if (rows.length === 0) return null;
    const types = Array.isArray(value.types)
      ? value.types.slice(0, columns.length).map((raw) => pickOne(raw, GENUI_TABLE_CELL_TYPES))
      : [];
    return {
      type: 'table',
      columns,
      rows,
      ...field('types', types.some((type) => type !== undefined) ? types : undefined),
      ...field('wrap', value.wrap === true ? true : undefined),
    };
  },
  chart(value) {
    if (!Array.isArray(value.data)) return null;
    const data = [];
    for (const raw of value.data.slice(0, GENUI_LIMITS.maxChartPoints)) {
      if (!isObject(raw)) continue;
      const label = text(raw.label, 80);
      const amount = number(raw.value);
      if (label === undefined || amount === undefined) continue;
      data.push({ label, value: amount, ...field('color', hexColor(raw.color)) });
    }
    /* 只有 series 的多序列图（bars/line 分组、堆叠）暂不支持：整节点丢掉，
       外层（整条围栏一个能画的节点都不剩时）降级成原文。 */
    if (data.length === 0) return null;
    return {
      type: 'chart',
      kind: pickOne(value.kind, GENUI_CHART_KINDS) === undefined ? 'bars' : value.kind,
      data,
      ...field('horizontal', value.horizontal === true ? true : undefined),
    };
  },
  steps(value) {
    if (!Array.isArray(value.steps)) return null;
    const steps = [];
    for (const raw of value.steps.slice(0, GENUI_LIMITS.maxListItems)) {
      if (!isObject(raw)) continue;
      const title = text(raw.title);
      if (title === undefined) continue;
      steps.push({ title, ...field('desc', text(raw.desc)) });
    }
    if (steps.length === 0) return null;
    return { type: 'steps', steps, ...field('current', ranged(value.current, 0, steps.length - 1)) };
  },
  timeline(value) {
    if (!Array.isArray(value.items)) return null;
    const items = [];
    for (const raw of value.items.slice(0, GENUI_LIMITS.maxListItems)) {
      if (!isObject(raw)) continue;
      const title = text(raw.title);
      if (title === undefined) continue;
      items.push({ title, ...field('desc', text(raw.desc)), ...field('time', text(raw.time, 80)) });
    }
    if (items.length === 0) return null;
    return { type: 'timeline', items };
  },
  code(value) {
    const content = text(value.code, GENUI_LIMITS.maxCode);
    if (content === undefined || content === '') return null;
    return { type: 'code', code: content, ...field('lang', text(value.lang, 40)) };
  },
  json(value) {
    if (value.value === undefined) return null;
    let dump;
    try {
      dump = JSON.stringify(value.value, null, 2);
    } catch {
      return null;
    }
    if (typeof dump !== 'string' || dump === '') return null;
    return { type: 'json', text: text(dump, GENUI_LIMITS.maxCode) };
  },
  link(value) {
    const label = text(value.label);
    if (label === undefined) return null;
    /* 只放行 http(s) 与 mailto：别的协议当纯文字，不做成可点的东西。 */
    const raw = typeof value.href === 'string' ? value.href.trim() : '';
    const href = /^(https?:\/\/|mailto:)/i.test(raw) ? raw.slice(0, GENUI_LIMITS.maxString) : undefined;
    return { type: 'link', label, ...field('href', href) };
  },
};

/** 清洗一个节点；未知名、坏字段、超深、超预算都只返回 null（丢自己）。 */
function cleanSpecNode(value, depth, budget) {
  if (depth > GENUI_LIMITS.maxDepth) return null;
  if (!isObject(value)) return null;
  const type = resolveGenuiType(value);
  if (typeof type !== 'string' || GENUI_NODE_REPAIR[type] === undefined) return null;
  if (budget.left <= 0) return null; /* 节点预算见底：后面的兄弟整段省略 */
  budget.left -= 1;
  const node = GENUI_NODE_REPAIR[type](value, depth, budget);
  if (node === null) return null;
  const span = ranged(value.span, 1, GENUI_LIMITS.maxGridCols);
  if (span !== undefined && span >= 2) node.span = Math.floor(span);
  return node;
}

function cleanSpecChildren(items, depth, budget) {
  const out = [];
  if (!Array.isArray(items)) return out;
  for (const item of items) {
    const node = cleanSpecNode(item, depth + 1, budget);
    if (node !== null) out.push(node);
  }
  return out;
}

/**
 * spec → 清洗后的 spec：根是 `{ title?, gap?, items }`。
 *
 * 右栏渲染前先过这一道（renderSpec 内部也会过）：深度 ≤ 8、节点 ≤ 200、
 * 字符串 ≤ 2000、非法/未知类型剔除、数字夹回区间、数组按成员上限截断。
 * 坏节点只丢自己，兄弟照常留下。
 */
function validateSpec(spec) {
  const budget = { left: GENUI_LIMITS.maxNodes };
  if (!isObject(spec)) return { items: [] };
  const clean = { items: cleanSpecChildren(spec.items, 0, budget) };
  const title = text(spec.title);
  if (title !== undefined && title !== '') clean.title = title;
  const gap = ranged(spec.gap, 0, 40);
  if (gap !== undefined) clean.gap = gap;
  return clean;
}

/* ── 渲染：spec → React 元素 ───────────────────────────────────────────── */

function specIcon(name, size) {
  const draw = typeof name === 'string' ? ICON[name] : undefined;
  if (typeof draw !== 'function') return null;
  return createEl('span', { key: 'icon', className: 'dl-g-icon', 'aria-hidden': 'true' }, draw(size));
}

/* 极简 sparkline：一条折线，颜色取 currentColor（见 .dl-g-spark）。 */
function specSpark(values) {
  const width = 96;
  const height = 24;
  const pad = 2;
  const min = Math.min.apply(null, values);
  const max = Math.max.apply(null, values);
  const span = (max - min) || 1;
  const step = values.length <= 1 ? 0 : (width - pad * 2) / (values.length - 1);
  const points = values.map((value, index) => [
    (pad + index * step).toFixed(1),
    (height - pad - ((value - min) / span) * (height - pad * 2)).toFixed(1),
  ].join(',')).join(' ');
  return createEl('svg', {
    key: 'spark',
    className: 'dl-g-spark',
    viewBox: '0 0 ' + width + ' ' + height,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
  }, createEl('polyline', {
    points,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinejoin: 'round',
    strokeLinecap: 'round',
    vectorEffect: 'non-scaling-stroke',
  }));
}

/* ── 图表：只画 data 单序列（多序列 series / echart 在清洗时就丢掉整节点） ────
   bars 画横向条（窄气泡里读数最稳），line 画折线，donut 画环形；
   都不联网、不引引擎，只用 SVG/div 与 --dl-* token。 */
function specChart(node, key) {
  if (node.kind === 'donut') return specDonut(node, key);
  if (node.kind === 'line') return specLine(node, key);
  const max = node.data.reduce((top, point) => Math.max(top, Math.abs(point.value)), 0) || 1;
  return createEl('div', { key, className: 'dl-g-chart dl-g-chart--bars' },
    node.data.map((point, index) => createEl('div', { key: index, className: 'dl-g-chart-row' },
      createEl('span', { className: 'dl-g-chart-label' }, point.label),
      createEl('span', { className: 'dl-g-chart-track' },
        createEl('span', {
          className: 'dl-g-chart-fill',
          style: {
            width: Math.max(2, Math.round((Math.abs(point.value) / max) * 100)) + '%',
            ...(point.color === undefined ? {} : { background: point.color }),
          },
        })),
      createEl('span', { className: 'dl-g-chart-value' }, String(point.value)))));
}

function specLine(node, key) {
  const width = 260;
  const height = 64;
  const pad = 4;
  const values = node.data.map((point) => point.value);
  const min = Math.min.apply(null, values);
  const max = Math.max.apply(null, values);
  const span = (max - min) || 1;
  const step = values.length <= 1 ? 0 : (width - pad * 2) / (values.length - 1);
  const points = values.map((value, index) => [
    (pad + index * step).toFixed(1),
    (height - pad - ((value - min) / span) * (height - pad * 2)).toFixed(1),
  ].join(',')).join(' ');
  return createEl('div', { key, className: 'dl-g-chart dl-g-chart--line' },
    createEl('svg', {
      className: 'dl-g-chart-svg',
      viewBox: '0 0 ' + width + ' ' + height,
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
      focusable: 'false',
    }, createEl('polyline', {
      points,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinejoin: 'round',
      strokeLinecap: 'round',
      vectorEffect: 'non-scaling-stroke',
    })),
    createEl('span', { className: 'dl-g-chart-legend' },
      node.data.map((point) => point.label).join(' · ')));
}

function specDonut(node, key) {
  const total = node.data.reduce((sum, point) => sum + Math.max(0, point.value), 0) || 1;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const slices = node.data.map((point, index) => {
    const length = (Math.max(0, point.value) / total) * circumference;
    const slice = createEl('circle', {
      key: index,
      cx: 34,
      cy: 34,
      r: radius,
      fill: 'none',
      strokeWidth: 12,
      stroke: point.color === undefined ? 'currentColor' : point.color,
      strokeOpacity: String(Math.max(0.36, 1 - index * 0.16)),
      strokeDasharray: length.toFixed(2) + ' ' + (circumference - length).toFixed(2),
      strokeDashoffset: (-offset).toFixed(2),
      transform: 'rotate(-90 34 34)',
    });
    offset += length;
    return slice;
  });
  return createEl('div', { key, className: 'dl-g-chart dl-g-chart--donut' },
    createEl('svg', { className: 'dl-g-chart-donut', viewBox: '0 0 68 68', 'aria-hidden': 'true', focusable: 'false' },
      createEl('circle', { cx: 34, cy: 34, r: radius, fill: 'none', strokeWidth: 12, className: 'dl-g-chart-donut-track' }),
      slices),
    createEl('div', { className: 'dl-g-chart-key' },
      node.data.map((point, index) => createEl('span', { key: index, className: 'dl-g-chart-key-row' },
        createEl('i', {
          className: 'dl-g-chart-dot',
          style: point.color === undefined ? undefined : { background: point.color },
        }),
        point.label,
        createEl('b', null, String(point.value))))));
}

const specTextClass = (node) => 'dl-g-text dl-g-text--' + (node.size === undefined ? 'body' : node.size)
  + (node.align === undefined ? (node.center === true ? ' dl-g-text--center' : '') : ' dl-g-text--' + node.align)
  + (node.mono === true ? ' dl-g-mono' : '');

/**
 * 渲染一个（已清洗的）节点。未知类型返回 null：坏节点只丢自己。
 *
 * handlers 是可选的回调表，按 spec 里的 `name` 找：
 * `{ switch(name, next, node), segmented(name, value, node), button(name, node) }`。
 */
function renderSpecNode(node, key, handlers, depth) {
  if (node === null || typeof node !== 'object') return null;
  if (depth > GENUI_LIMITS.maxDepth) return null;
  const book = handlers === null || typeof handlers !== 'object' ? {} : handlers;
  const kids = (items) => items.map((child, index) => renderSpecNode(child, index, book, depth + 1));

  switch (node.type) {
    case 'text':
      return createEl('div', { key, className: specTextClass(node), 'data-tone': node.tone },
        specIcon(node.icon, 13), node.content);
    case 'badge':
      return createEl('span', { key, className: 'dl-g-badge', 'data-tone': node.tone },
        specIcon(node.icon, 11), node.label);
    case 'stat':
      return createEl('div', {
        key,
        className: 'dl-g-stat' + (node.size === 'hero' ? ' dl-g-stat--hero' : ''),
      },
      specIcon(node.icon, node.size === 'hero' ? 22 : 16),
      createEl('div', { className: 'dl-g-stat-body' },
        createEl('span', { className: 'dl-g-stat-label' }, node.label),
        createEl('span', { className: 'dl-g-stat-value' }, node.value),
        node.delta === undefined ? null : createEl('span', {
          className: 'dl-g-stat-delta',
          'data-dir': node.delta.charAt(0) === '-' ? 'down' : 'up',
        }, node.delta)),
      node.spark === undefined ? null : specSpark(node.spark));
    case 'hero':
      return createEl('div', { key, className: 'dl-g-hero', 'data-tone': node.tone === undefined ? 'accent' : node.tone },
        node.label === undefined ? null : createEl('span', { className: 'dl-g-hero-label' }, node.label),
        node.value === undefined ? null : createEl('span', { className: 'dl-g-hero-value' }, node.value),
        node.title === undefined ? null : createEl('span', { className: 'dl-g-hero-title' }, node.title),
        node.subtitle === undefined ? null : createEl('span', { className: 'dl-g-hero-subtitle' }, node.subtitle),
        node.delta === undefined ? null : createEl('span', {
          className: 'dl-g-stat-delta',
          'data-dir': node.delta.charAt(0) === '-' ? 'down' : 'up',
        }, node.delta),
        node.spark === undefined ? null : specSpark(node.spark));
    case 'progress': {
      const amount = Math.max(0, Math.min(100, node.value));
      const label = node.label === undefined ? node.valueLabel : node.label;
      if (node.variant === 'ring') {
        const size = 92;
        const radius = 34;
        const circumference = 2 * Math.PI * radius;
        return createEl('div', {
          key,
          className: 'dl-g-ring',
          role: 'progressbar',
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': amount,
          'aria-label': label,
        },
        createEl('svg', { width: size, height: size, viewBox: '0 0 ' + size + ' ' + size, 'aria-hidden': 'true' },
          createEl('circle', {
            cx: size / 2, cy: size / 2, r: radius, fill: 'none', strokeWidth: 9, className: 'dl-g-ring-track',
          }),
          createEl('circle', {
            cx: size / 2,
            cy: size / 2,
            r: radius,
            fill: 'none',
            strokeWidth: 9,
            strokeLinecap: 'round',
            className: 'dl-g-ring-fill',
            strokeDasharray: ((amount / 100) * circumference) + ' ' + circumference,
            transform: 'rotate(-90 ' + (size / 2) + ' ' + (size / 2) + ')',
          }),
          createEl('text', {
            x: size / 2, y: (size / 2) + 5, textAnchor: 'middle', className: 'dl-g-ring-value',
          }, amount + '%')));
      }
      return createEl('div', {
        key,
        className: 'dl-g-progress',
        role: 'progressbar',
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': amount,
        'aria-label': label,
      },
      node.label === undefined && node.valueLabel === undefined
        ? null
        : createEl('div', { className: 'dl-g-progress-row' },
          createEl('span', null, node.label === undefined ? '' : node.label),
          node.valueLabel === undefined ? null : createEl('span', null, node.valueLabel)),
      createEl('div', { className: 'dl-g-track' },
        createEl('div', { className: 'dl-g-fill', style: { width: amount + '%' } }),
        node.target === undefined ? null : createEl('span', {
          className: 'dl-g-target',
          style: { left: node.target + '%' },
        })));
    }
    case 'divider':
      return node.label === undefined
        ? createEl('hr', { key, className: 'dl-g-divider' })
        : createEl('div', { key, className: 'dl-g-divider dl-g-divider--labeled' },
          createEl('span', null, node.label));
    case 'list':
      return createEl('div', { key, className: 'dl-g-list' },
        node.items.map((item, index) => {
          if (typeof item === 'string') {
            return createEl('div', { key: index, className: 'dl-g-li' },
              createEl('div', { className: 'dl-g-li-title' }, item));
          }
          if (item.type !== undefined) {
            return createEl('div', { key: index, className: 'dl-g-li' },
              renderSpecNode(item, 'li' + index, book, depth + 1));
          }
          return createEl('div', { key: index, className: 'dl-g-li' },
            specIcon(item.icon, 14),
            createEl('div', { className: 'dl-g-li-body' },
              createEl('div', { className: 'dl-g-li-title' }, item.title),
              item.desc === undefined ? null : createEl('div', { className: 'dl-g-li-desc' }, item.desc)));
        }));
    case 'keyvalue':
      return createEl('div', { key, className: 'dl-g-kv' },
        node.pairs.map((pair, index) => createEl('div', { key: index, className: 'dl-g-kv-row' },
          createEl('span', { className: 'dl-g-kv-key' }, pair.key),
          createEl('span', { className: 'dl-g-kv-value' }, pair.value))));
    case 'callout':
      return createEl('div', {
        key,
        className: 'dl-g-callout',
        'data-tone': node.tone === undefined ? 'info' : node.tone,
      },
      node.title === undefined ? null : createEl('b', { className: 'dl-g-callout-title' }, node.title),
      createEl('p', { className: 'dl-g-callout-body' }, node.content));
    case 'image':
      return createEl('figure', { key, className: 'dl-g-image' },
        node.alt === undefined ? null : createEl('figcaption', { className: 'dl-g-image-label' }, node.alt),
        createEl('img', {
          className: 'dl-g-image-img',
          src: node.src,
          alt: node.alt === undefined ? '' : node.alt,
          loading: 'lazy',
          decoding: 'async',
          referrerPolicy: 'no-referrer',
        }),
        node.caption === undefined ? null : createEl('figcaption', { className: 'dl-g-image-caption' }, node.caption));
    case 'avatar':
      return createEl('div', {
        key,
        className: 'dl-g-avatar',
        style: { background: node.color === undefined ? avatarColor(node.name) : node.color },
      }, node.name.slice(0, 1).toUpperCase());
    case 'button': {
      const onPress = node.name !== undefined && typeof book.button === 'function' ? book.button : null;
      return createEl('button', {
        key,
        type: 'button',
        className: 'dl-btn dl-g-btn'
          + (node.tone === 'ghost' ? ' dl-btn--ghost' : '')
          + (node.full === true ? ' dl-g-btn--full' : '')
          + (node.small === true ? ' dl-g-btn--small' : ''),
        'data-tone': node.tone === undefined ? 'primary' : node.tone,
        onClick: onPress === null ? undefined : () => onPress(node.name, node),
      }, specIcon(node.icon, 13), node.label);
    }
    case 'switch': {
      const onToggle = node.name !== undefined && typeof book.switch === 'function' ? book.switch : null;
      const on = node.checked === true;
      return createEl('div', { key, className: 'dl-g-switch-row' },
        createEl('span', { className: 'dl-g-sr-only' }, node.label),
        createEl('button', {
          type: 'button',
          className: 'dl-g-switch',
          role: 'switch',
          'aria-checked': String(on),
          'aria-label': node.label,
          'data-on': String(on),
          onClick: onToggle === null ? undefined : () => onToggle(node.name, !on, node),
        }));
    }
    case 'segmented-control': {
      const onPick = node.name !== undefined && typeof book.segmented === 'function' ? book.segmented : null;
      return createEl('div', { key, className: 'dl-g-seg-wrap' },
        node.label === undefined ? null : createEl('span', { className: 'dl-g-seg-label' }, node.label),
        createEl('div', { className: 'dl-g-seg', role: 'radiogroup', 'aria-label': node.label === undefined ? '筛选' : node.label },
          node.options.map((option, index) => createEl('button', {
            key: index,
            type: 'button',
            role: 'radio',
            className: 'dl-g-seg-opt',
            'aria-checked': String(node.value === option),
            'data-active': String(node.value === option),
            onClick: onPick === null ? undefined : () => onPick(node.name, option, node),
          }, option))));
    }
    case 'spacer':
      return createEl('div', { key, className: 'dl-g-spacer' });
    case 'card':
      return createEl('section', {
        key,
        className: 'dl-g-card' + (node.flat === true ? ' dl-g-card--flat' : ''),
        'data-tone': node.tone,
        style: node.accent === undefined ? undefined : { borderColor: node.accent },
      },
      node.eyebrow === undefined ? null : createEl('div', { className: 'dl-g-card-eyebrow' }, node.eyebrow),
      node.title === undefined ? null : createEl('div', { className: 'dl-g-card-title' }, node.title),
      kids(node.items));
    case 'row':
      return createEl('div', {
        key,
        className: 'dl-g-row'
          + (node.wrap === true ? ' dl-g-row--wrap' : '')
          + (node.justify === undefined ? '' : ' dl-g-row--' + node.justify),
      },
      kids(node.items),
      node.spacer === true ? createEl('div', { key: 'spacer', className: 'dl-g-spacer' }) : null);
    case 'col':
      return createEl('div', {
        key,
        className: 'dl-g-col',
        style: node.gap === undefined && node.width === undefined ? undefined : {
          ...(node.gap === undefined ? {} : { gap: node.gap + 'px' }),
          ...(node.width === undefined ? {} : { flex: '0 1 ' + node.width + '%' }),
        },
      }, kids(node.items));
    case 'grid':
      return createEl('div', {
        key,
        className: 'dl-g-grid',
        style: { '--dl-g-cols': String(node.cols) },
      },
      node.items.map((child, index) => {
        const span = child.span === undefined ? 1 : Math.max(1, Math.min(GENUI_LIMITS.maxGridCols, child.span));
        const element = renderSpecNode(child, 'cell' + index, book, depth + 1);
        return span > 1
          ? createEl('div', { key: index, className: 'dl-g-grid-span', style: { gridColumn: 'span ' + span } }, element)
          : element;
      }));
    case 'table': {
      const cellClass = (index) => 'dl-g-table-cell'
        + (node.types !== undefined && (node.types[index] === 'num' || node.types[index] === 'delta')
          ? ' dl-g-table--num' : '');
      return createEl('table', { key, className: 'dl-g-table' },
        createEl('thead', null, createEl('tr', null,
          node.columns.map((column, index) => createEl('th', { key: index, className: cellClass(index) }, column)))),
        createEl('tbody', null, node.rows.map((row, rowIndex) => createEl('tr', { key: rowIndex },
          node.columns.map((_, cellIndex) => createEl('td', {
            key: cellIndex,
            className: cellClass(cellIndex),
          }, row[cellIndex] === undefined ? '' : row[cellIndex]))))));
    }
    case 'chart':
      return specChart(node, key);
    case 'steps':
      return createEl('ol', { key, className: 'dl-g-steps' },
        node.steps.map((step, index) => createEl('li', {
          key: index,
          className: 'dl-g-step' + (node.current === index ? ' dl-g-step--now' : ''),
        },
        createEl('b', { className: 'dl-g-step-title' }, step.title),
        step.desc === undefined ? null : createEl('span', { className: 'dl-g-step-desc' }, step.desc))));
    case 'timeline':
      return createEl('div', { key, className: 'dl-g-timeline' },
        node.items.map((item, index) => createEl('div', { key: index, className: 'dl-g-tl' },
          createEl('span', { className: 'dl-g-tl-time' }, item.time === undefined ? '' : item.time),
          createEl('div', { className: 'dl-g-tl-body' },
            createEl('b', { className: 'dl-g-tl-title' }, item.title),
            item.desc === undefined ? null : createEl('span', { className: 'dl-g-tl-desc' }, item.desc)))));
    case 'code':
      return createEl('pre', { key, className: 'dl-g-code', 'data-lang': node.lang },
        createEl('code', null, node.code));
    case 'json':
      return createEl('pre', { key, className: 'dl-g-code dl-g-code--json' },
        createEl('code', null, node.text));
    case 'link':
      return node.href === undefined
        ? createEl('span', { key, className: 'dl-g-link' }, node.label)
        : createEl('a', {
          key,
          className: 'dl-g-link',
          href: node.href,
          target: '_blank',
          rel: 'noreferrer noopener',
        }, node.label);
    default:
      return null;
  }
}

/**
 * spec → React 元素：根是一列（`.dl-g-root`），`gap` 落在内联 style 上。
 * 渲染前先 `validateSpec`；坏节点/未知类型只丢自己，兄弟继续渲染。
 */
function renderSpec(spec, handlers, key) {
  const clean = validateSpec(spec);
  const props = { className: 'dl-g-root' };
  if (key !== undefined) props.key = key;
  if (clean.gap !== undefined) props.style = { gap: clean.gap + 'px' };
  const children = clean.items.map((node, index) => renderSpecNode(node, index, handlers, 0));
  /* 根标题（spec.title）：右栏那几份 spec 没有 title，行为不变；左栏的 `dsh-ui` 围栏常带它。 */
  if (clean.title !== undefined) {
    children.unshift(createEl('div', { key: 'title', className: 'dl-g-root-title' }, clean.title));
  }
  return createEl('div', props, children);
}

/* 头像底色：名字 hash 到已有的那几档色，同一个名字永远同色。 */
function avatarColor(name) {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = ((hash * 31) + name.charCodeAt(index)) >>> 0;
  return GENUI_AVATAR_TONES[hash % GENUI_AVATAR_TONES.length];
}

/* ── 会话：接 superagent 的主编排会话 ───────────────────────────────────── */

/* 主会话是 superagent 启动时 ensure 出来的那一个：id 是 `orchestrator-<stateDir 的
   hash>`（superagent/src/app/runtime.ts:104），标题被改成 `dsh-superagent
   orchestrator`（同文件 :210）。这里按这两个特征认它；认不到就空态 + 重试，
   不新建会话——新建出来的是另一条，接不上主编排。 */
const MAIN_SESSION_PREFIX = 'orchestrator-';
const MAIN_SESSION_TITLE = 'dsh-superagent orchestrator';
/* 一屏放不下的旧消息不渲染；已加载的窗口本身不截断（更早的留给 loadOlder）。 */
const MAX_BUBBLES = 200;

/* `apply()` 里从 ctx 拿到的 sessions 服务。整个插件只有一个页面实例。 */
let sessions = null;
const sessionWaiters = new Set();
/* apply 时记下的客户端 ctx：服务可能是后 provide 的，重试时要能再取一次。 */
let hostCtx = null;

function publishSessions(service) {
  /* 只换到手的：还没 provide 时不要把已经连上的拆掉（重绘会重跑 apply）。 */
  if (!service || sessions === service) return;
  sessions = service;
  for (const notify of sessionWaiters) notify();
}

/** 再取一次 sessions 服务；还没 provide 就返回 null。 */
function pickupSessions() {
  if (hostCtx === null || typeof hostCtx.get !== 'function') return null;
  return hostCtx.get('sessions') || null;
}

/* 服务还没到时也得有东西可订阅，否则 hooks 会变成条件调用。 */
const NULL_SOURCE = { getSnapshot: () => null, subscribe: () => () => {} };
const EMPTY_WINDOW = { entries: [], hasMore: false, revision: 0, change: { kind: 'replace', entries: [] } };
const EMPTY_WINDOW_SOURCE = { getSnapshot: () => EMPTY_WINDOW, subscribe: () => () => {} };
const EMPTY_SNAPSHOT = { pendingSubmissions: [], running: false, openState: 'cold', blank: false, removed: false };
const EMPTY_SNAPSHOT_SOURCE = { getSnapshot: () => EMPTY_SNAPSHOT, subscribe: () => () => {} };

/* 认主会话：id 前缀优先，其次标题（标题被改过也能认回来）。 */
function isMainSession(id, row) {
  if (typeof id === 'string' && id.indexOf(MAIN_SESSION_PREFIX) === 0) return true;
  const title = (row && (row.title || row.displayTitle)) || '';
  return title.toLowerCase().indexOf(MAIN_SESSION_TITLE) !== -1;
}

function mainSessionId(state) {
  if (!state || !Array.isArray(state.ids)) return undefined;
  const rows = state.byId || {};
  /* 钉住的那条还在就用它：列表顺序跟着最近活动变，认主不该跟着抖。 */
  const pinned = readMasterSession();
  if (pinned !== null) {
    if (state.ids.indexOf(pinned) !== -1) return pinned;
    writeMasterSession(null); /* 被删 / 归档了，重新认一次 */
  }
  const found = state.ids.find((id) => isMainSession(id, rows[id]));
  if (found !== undefined) writeMasterSession(found);
  return found;
}

/* 订阅一个 ObservableSnapshot：subscribe/getSnapshot 必须绑在 source 上调用，
   解构出来直接传会丢 this。 */
function useSource(source) {
  const { useCallback, useSyncExternalStore } = useReact();
  const subscribe = useCallback((notify) => source.subscribe(notify), [source]);
  const read = useCallback(() => source.getSnapshot(), [source]);
  return useSyncExternalStore(subscribe, read);
}

/* 取文本块。两类事件的判别字段不同：喂进来的消息用 `type`（ui-chat/MessageItem.tsx:30），
   助手消息用 `kind`（ui-chat/conversation-nodes/assistant.ts:61）。只收文本——
   工具调用与思考过程在这里就没有进过界面。 */
function textBlocks(content) {
  if (!Array.isArray(content)) return '';
  const lines = [];
  for (const block of content) {
    if (!block) continue;
    if ((block.kind === 'text' || block.type === 'text') && typeof block.text === 'string' && block.text.trim() !== '') {
      lines.push(block.text);
    }
  }
  return lines.join('\n');
}

/* ── Markdown：气泡正文 ─────────────────────────────────────────────────────

   只做聊天里常见的 Markdown：标题、段落、列表（可嵌套）、引用、代码块、表格、
   分隔线；行内粗体、斜体、删除线、行内代码、链接。全部用 React 元素拼，
   不写 innerHTML——原始 HTML 当文字；链接只放行 http(s)/mailto。
   和围栏的顺序：`dsh-ui` / `html` 围栏先切段，剩下的文字才走这里。 */

const MD_FENCE = /^\s*(```+|~~~+)\s*([A-Za-z0-9_+-]*)\s*$/;
const MD_HEADING = /^(#{1,6})\s+(.*)$/;
const MD_HR = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const MD_QUOTE = /^\s*>\s?/;
const MD_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

function mdIndent(line) {
  return /^\s*/.exec(line)[0].length;
}

/* 只做 http(s) / mailto；别的协议（javascript:、data:）当普通文字。 */
function mdHref(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return /^(https?:\/\/|mailto:)/i.test(value) ? value : null;
}

function mdInline(text, prefix) {
  const source = typeof text === 'string' ? text : '';
  const nodes = [];
  let buffer = '';
  let i = 0;
  const flush = () => {
    if (buffer !== '') { nodes.push(buffer); buffer = ''; }
  };
  const push = (node) => { flush(); nodes.push(node); };
  while (i < source.length) {
    const rest = source.slice(i);
    const next = source[i + 1] || '';
    if (rest[0] === '`') {
      const end = source.indexOf('`', i + 1);
      if (end > i + 1) {
        push(createEl('code', { key: prefix + '-c' + nodes.length }, source.slice(i + 1, end)));
        i = end + 1;
        continue;
      }
    }
    if (rest.startsWith('**') || rest.startsWith('__')) {
      const mark = rest.slice(0, 2);
      const end = source.indexOf(mark, i + 2);
      if (end > i + 2) {
        push(createEl('strong', { key: prefix + '-b' + nodes.length }, mdInline(source.slice(i + 2, end), prefix + 'b' + nodes.length)));
        i = end + 2;
        continue;
      }
    }
    if (rest.startsWith('~~')) {
      const end = source.indexOf('~~', i + 2);
      if (end > i + 2) {
        push(createEl('del', { key: prefix + '-d' + nodes.length }, mdInline(source.slice(i + 2, end), prefix + 'd' + nodes.length)));
        i = end + 2;
        continue;
      }
    }
    if (rest[0] === '*' || rest[0] === '_') {
      const mark = rest[0];
      const before = i === 0 ? ' ' : source[i - 1];
      const atWordEdge = !/[A-Za-z0-9]/.test(before) && next !== '' && !/\s/.test(next);
      const end = source.indexOf(mark, i + 1);
      if (atWordEdge && end > i + 1) {
        push(createEl('em', { key: prefix + '-i' + nodes.length }, mdInline(source.slice(i + 1, end), prefix + 'i' + nodes.length)));
        i = end + 1;
        continue;
      }
    }
    if (rest[0] === '[') {
      const match = /^\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(rest);
      if (match) {
        const href = mdHref(match[2]);
        push(href === null
          ? match[0]
          : createEl('a', { key: prefix + '-a' + nodes.length, href, target: '_blank', rel: 'noreferrer noopener' }, mdInline(match[1], prefix + 'a' + nodes.length)));
        i += match[0].length;
        continue;
      }
    }
    buffer += source[i];
    i += 1;
  }
  flush();
  return nodes;
}

function mdSplitRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function mdTableAt(lines, index) {
  if (index + 1 >= lines.length) return null;
  if (!lines[index].includes('|') || !lines[index + 1].includes('|')) return null;
  const header = mdSplitRow(lines[index]);
  const align = mdSplitRow(lines[index + 1]);
  if (header.length === 0 || align.length !== header.length) return null;
  if (!align.every((cell) => /^:?-{3,}:?$/.test(cell))) return null;
  const rows = [];
  let i = index + 2;
  while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
    rows.push(mdSplitRow(lines[i]));
    i += 1;
  }
  return { header, align, rows, next: i };
}

function mdAlign(cell) {
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  return left && right ? 'center' : right ? 'right' : undefined;
}

function mdTable(block, prefix) {
  const head = createEl('tr', null, block.header.map((cell, index) => createEl('th', {
    key: prefix + 'h' + index,
    style: { textAlign: mdAlign(block.align[index]) },
  }, mdInline(cell, prefix + 'h' + index))));
  const body = block.rows.length === 0 ? null : createEl('tbody', null, block.rows.map((row, rowIndex) => createEl('tr', { key: prefix + 'r' + rowIndex },
    block.header.map((_, cellIndex) => createEl('td', {
      key: prefix + 'c' + rowIndex + '-' + cellIndex,
      style: { textAlign: mdAlign(block.align[cellIndex]) },
    }, mdInline(row[cellIndex] || '', prefix + 'c' + rowIndex + '-' + cellIndex))))));
  return createEl('div', { key: prefix + '-table', className: 'dl-md-table' },
    createEl('table', null, createEl('thead', null, head), body));
}

/* 段落里的单换行按聊天习惯保留成 <br>，不按 CommonMark 的软换行处理。 */
function mdParagraph(lines, prefix) {
  const nodes = [];
  lines.forEach((line, index) => {
    if (line.trim() === '') return;
    if (nodes.length > 0) nodes.push(createEl('br', { key: prefix + '-br' + index }));
    nodes.push(mdInline(line, prefix + '-l' + index));
  });
  return nodes;
}

function mdListAt(lines, start, prefix) {
  const first = MD_ITEM.exec(lines[start]);
  const base = first[1].length;
  const ordered = /^\d/.test(first[2]);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const match = MD_ITEM.exec(lines[i]);
    if (match === null) {
      if (items.length > 0 && lines[i].trim() !== '' && mdIndent(lines[i]) > base) {
        items[items.length - 1].lines.push(lines[i].trim());
        i += 1;
        continue;
      }
      break;
    }
    const indent = match[1].length;
    if (indent < base) break;
    if (indent > base) {
      const nested = mdListAt(lines, i, prefix + 'n' + items.length);
      if (items.length === 0) items.push({ lines: [], nested: [] });
      items[items.length - 1].nested.push(nested.node);
      i = nested.next;
      continue;
    }
    if (/^\d/.test(match[2]) !== ordered) break;
    const item = { lines: [match[3]], nested: [] };
    items.push(item);
    i += 1;
    while (i < lines.length && lines[i].trim() !== '' && MD_ITEM.test(lines[i]) === false && mdIndent(lines[i]) > base) {
      item.lines.push(lines[i].trim());
      i += 1;
    }
  }
  const tag = ordered ? 'ol' : 'ul';
  return {
    node: createEl(tag, { key: prefix + '-list' }, items.map((item, index) => createEl('li', { key: prefix + '-li' + index },
      mdParagraph(item.lines, prefix + '-li' + index), item.nested))),
    next: i,
  };
}

function mdBlockStart(lines, index) {
  const line = lines[index];
  return MD_FENCE.test(line) || MD_HEADING.test(line) || MD_HR.test(line)
    || MD_QUOTE.test(line) || MD_ITEM.test(line) || mdTableAt(lines, index) !== null;
}

function mdBlocks(text, prefix) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i += 1; continue; }
    const fence = MD_FENCE.exec(line);
    if (fence) {
      const close = new RegExp('^\\s*' + fence[1][0] + '{3,}\\s*$');
      const code = [];
      i += 1;
      while (i < lines.length && close.test(lines[i]) === false) { code.push(lines[i]); i += 1; }
      if (i < lines.length) i += 1;
      blocks.push(createEl('pre', { key: prefix + '-pre' + blocks.length },
        createEl('code', { className: fence[2] ? 'language-' + fence[2] : undefined }, code.join('\n'))));
      continue;
    }
    const heading = MD_HEADING.exec(line);
    if (heading) {
      const level = heading[1].length;
      blocks.push(createEl('h' + level, { key: prefix + '-h' + blocks.length }, mdInline(heading[2], prefix + '-h' + blocks.length)));
      i += 1;
      continue;
    }
    if (MD_HR.test(line)) {
      blocks.push(createEl('hr', { key: prefix + '-hr' + blocks.length }));
      i += 1;
      continue;
    }
    if (MD_QUOTE.test(line)) {
      const inner = [];
      while (i < lines.length && MD_QUOTE.test(lines[i])) {
        inner.push(lines[i].replace(MD_QUOTE, ''));
        i += 1;
      }
      blocks.push(createEl('blockquote', { key: prefix + '-q' + blocks.length }, mdBlocks(inner.join('\n'), prefix + '-q' + blocks.length)));
      continue;
    }
    const table = mdTableAt(lines, i);
    if (table !== null) {
      blocks.push(mdTable(table, prefix + '-t' + blocks.length));
      i = table.next;
      continue;
    }
    if (MD_ITEM.test(line)) {
      const list = mdListAt(lines, i, prefix + '-u' + blocks.length);
      blocks.push(list.node);
      i = list.next;
      continue;
    }
    const paragraph = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() !== '' && mdBlockStart(lines, i) === false) {
      paragraph.push(lines[i]);
      i += 1;
    }
    blocks.push(createEl('p', { key: prefix + '-p' + blocks.length }, mdParagraph(paragraph, prefix + '-p' + blocks.length)));
  }
  return blocks;
}

function renderMarkdown(text, prefix) {
  const blocks = mdBlocks(text, prefix || 'md');
  if (blocks.length === 0) return null;
  return createEl('div', { className: 'dl-md', 'data-markdown': '1' }, blocks);
}

/* ── 自由 UI：她写 ```html 围栏，左栏把它渲成沙箱 iframe ─────────────────────

   右栏走的是「白名单 spec」（只能拼预置组件）；这一条是另一条路：她能写任意
   HTML/CSS/JS，代价是每次要好几百行代码，所以默认仍然只说话。

   安全边界三层，缺一层都不装：
   1. `sandbox="allow-scripts"`，**没有** `allow-same-origin`——文档拿不到父页面
      的源，碰不到 DOM / localStorage / cookie；也没有 top-navigation、popups、forms。
   2. srcdoc 里再压一层 CSP：`connect-src 'none'`（fetch / XHR / WebSocket 全断）、
      图只认 `data:` / `blob:`、不许提交表单。
   3. 父页面只认 `event.source === iframe.contentWindow` 的高度回报，别的消息不理。

   没有兜底卡片：她写坏了就是一个坏页面，但消息本体还在、字一个不丢。 */
/* 自由 HTML 通道总开关（2026-11-15 深夜，主人「先两条链路保留一下」）。
   false（当前）= 两条路都走结构化：左栏 html 围栏当普通文字原样显示（字一个不丢），
                  右栏 Today 渲 worker 写的 `<日期>.json` 卡片；
   true          = 恢复自由 HTML：左栏 html 围栏渲成沙箱框，右栏 Today 今天有
                  `<日期>.html` 就塞沙箱框。
   两条路共用同一份宿主接口（响应里 cards 与 html 一起带），所以切换只改这一行 +
   硬刷新，不用重启。代码、沙箱边界与 card-guide 技能都还在。 */
const FREE_HTML_UI = false;
const UI_FENCE = /```[ \t]*(?:html|htm)[ \t]*\r?\n([\s\S]*?)```/gi;
/* 左栏：正文里的 `dsh-ui` 围栏 → genui spec 卡片。
   和 html 围栏共用同一套 code-fence 分段规则：多段围栏各自成段、没闭合的那条整段
   按普通文字处理，后面的正文一个字都不吞。语言标记跟 genui 自己的规范走（只认
   `dsh-ui`，大小写不敏感，并吸收标签尾部的手滑标点，如 ```dsh-ui>）。
   收尾必须是单独一行的 ```（与宿主 markdown 一致）。 */
const SPEC_FENCE = /```[ \t]*dsh-ui[ \t]*[>`"'.,;:)\]】」』]*[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```/gi;

/* 一条正文切成「文字段 / dsh-ui 段」。没围栏时返回一段文字；全是空白时返回空数组。 */
function splitDshUiFences(text) {
  const source = typeof text === 'string' ? text : '';
  const segments = [];
  let last = 0;
  SPEC_FENCE.lastIndex = 0;
  let match = SPEC_FENCE.exec(source);
  while (match !== null) {
    if (match.index > last) segments.push({ kind: 'text', text: source.slice(last, match.index) });
    segments.push({ kind: 'spec', code: match[1] });
    last = match.index + match[0].length;
    match = SPEC_FENCE.exec(source);
  }
  if (last < source.length) segments.push({ kind: 'text', text: source.slice(last) });
  return segments.filter((segment) => segment.kind === 'spec' || segment.text.trim() !== '');
}

/* 围栏正文 → 可直接渲染的 spec。坏 JSON、不是对象、清洗后一个节点都不剩，一律返回
   null：调用方把原文当文字摆出来——卡片画不出来不许让字跟着消失。 */
function parseSpecFence(code) {
  let parsed;
  try {
    parsed = JSON.parse(String(code));
  } catch {
    return null;
  }
  if (!isObject(parsed)) return null;
  /* 只写了一个组件根的 spec：上游把它包成 items（spec.ts 的 wrapSingleComponentRoot）。 */
  const spec = typeof parsed.type === 'string'
    ? { items: [parsed] }
    : (Array.isArray(parsed.items) ? parsed : null);
  if (spec === null) return null;
  const clean = validateSpec(spec);
  return clean.items.length === 0 ? null : clean;
}

const UI_POLICY = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; "
  + "img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; "
  + "form-action 'none'; base-uri 'none'";

/* 卡片里能用的主题变量：她写 `var(--dl-ink)`，框里就自动是这页的墨色。
   抄的是 openhanako 的做法（它从主题里抠 20 个变量注入 iframe），这条决定了
   卡片看起来像这页的一部分，而不是一段外来网页。 */
const UI_TOKENS = [
  '--dl-paper', '--dl-paper-2', '--dl-paper-3',
  '--dl-ink', '--dl-ink-2', '--dl-ink-3',
  '--dl-rule', '--dl-rule-soft', '--dl-lede',
  '--dl-brand', '--dl-grad',
];

/* 采集当前主题变量。token 定义在 `.dl` 上（不是 `:root`），所以先找 `.dl`。
   值要拼进 `<style>`：带 `<>{}` 的一律丢掉，杜绝闭合标签逃逸。 */
function uiThemeVars() {
  try {
    if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return '';
    const scope = typeof document.querySelector === 'function'
      ? (document.querySelector('.dl') || document.documentElement)
      : null;
    if (scope === null) return '';
    const style = getComputedStyle(scope);
    return UI_TOKENS.map((name) => {
      const value = String(style.getPropertyValue(name) || '').trim();
      return value !== '' && !/[<>{}]/.test(value) ? name + ':' + value : '';
    }).filter(Boolean).join(';');
  } catch {
    return '';
  }
}

/* 基础排版：她只该写结构（h2/table/blockquote），字距行高由这里定。
   没有这一段，`<h2>` 会带着浏览器默认的衬线大字直接怼进纸色里。 */
const UI_FRAME_CSS = 'html,body{margin:0;padding:0}'
  + 'body{padding:10px 12px;font:13px/1.62 system-ui,-apple-system,"Segoe UI",sans-serif;'
  + 'color:var(--dl-ink,#241c16);background:transparent;-webkit-font-smoothing:antialiased}'
  + 'a{color:var(--dl-brand,#b8452f)}img{max-width:100%}button{font:inherit}'
  + 'h1{font-size:17px;font-weight:650;letter-spacing:-.01em;margin:0 0 6px}'
  + 'h2{font-size:14px;font-weight:650;margin:14px 0 6px}'
  + 'h3{font-size:13px;font-weight:650;margin:10px 0 4px}'
  + 'p{margin:4px 0}small{font-size:11px;color:var(--dl-ink-3,#8d7c70)}'
  + 'strong{font-weight:650}hr{border:none;border-top:1px solid var(--dl-rule-soft,rgb(120 86 62/.16));margin:10px 0}'
  + 'table{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0}'
  + 'th{text-align:left;font-weight:600;color:var(--dl-ink-2,#6f6055);padding:5px 8px;'
  + 'border-bottom:1px solid var(--dl-rule,rgb(120 86 62/.35))}'
  + 'td{padding:4px 8px;border-bottom:1px solid var(--dl-rule-soft,rgb(120 86 62/.16))}'
  + 'tr:last-child td{border-bottom:none}'
  + 'ul,ol{padding-left:18px;margin:4px 0}li{margin:2px 0}'
  + 'code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}'
  + 'pre{background:var(--dl-paper-2,#f7f1e6);border:1px solid var(--dl-rule-soft,rgb(120 86 62/.16));'
  + 'border-radius:8px;padding:8px 10px;overflow-x:auto}'
  + 'blockquote{margin:8px 0;padding:2px 0 2px 10px;border-left:2px solid var(--dl-rule,rgb(120 86 62/.35));'
  + 'color:var(--dl-ink-2,#6f6055)}';

/* 报高度：量 body 的盒子，不是 documentElement.scrollHeight——后者被框的
   视口撑满，短页面也会报 200，气泡就会留一片空白。
   再挂一个 ping：宿主在 load 后发一次，兜住「首报早于监听器挂上」的竞态。 */
const UI_REPORT = 'var r=function(){var b=document.body;'
  + 'var h=b?Math.ceil(b.getBoundingClientRect().height):0;'
  + 'parent.postMessage({dlUiFrame:1,h:h},"*")};'
  + 'addEventListener("load",r);new ResizeObserver(r).observe(document.body);r();'
  + 'addEventListener("message",function(e){if(e.data==="dlUiPing")r()});';

/* 把一条气泡的正文切成「文字段」和「界面段」。没闭合的围栏不算界面——
   宁可把它当普通文字显示，也不要把后面的正文一起吞掉。 */
function splitUiFences(text) {
  const source = typeof text === 'string' ? text : '';
  /* 通道停用：整条当文字，围栏原样留在正文里（不丢字、不吞正文）。 */
  if (!FREE_HTML_UI) return source.trim() === '' ? [] : [{ kind: 'text', text: source }];
  const segments = [];
  let last = 0;
  UI_FENCE.lastIndex = 0;
  let match = UI_FENCE.exec(source);
  while (match !== null) {
    if (match.index > last) segments.push({ kind: 'text', text: source.slice(last, match.index) });
    segments.push({ kind: 'ui', code: match[1] });
    last = match.index + match[0].length;
    match = UI_FENCE.exec(source);
  }
  if (last < source.length) segments.push({ kind: 'text', text: source.slice(last) });
  return segments.filter((segment) => segment.kind === 'ui' || segment.text.trim() !== '');
}

function uiDocument(code, themeVars) {
  const vars = typeof themeVars === 'string' && themeVars !== '' ? themeVars : uiThemeVars();
  return '<!doctype html><html><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta http-equiv="Content-Security-Policy" content="' + UI_POLICY + '">'
    + (vars === '' ? '' : '<style>:root{' + vars + '}</style>')
    + '<style>' + UI_FRAME_CSS + '</style></head><body>' + String(code)
    + '<script>' + UI_REPORT + '</scr' + 'ipt></body></html>';
}

/* 高度跟着内容走：80–620 之间，超出就在框里滚。
   不用 state：直接写节点上，省掉一次重渲染——界面高度是浏览器的反馈，不是 React 的状态。
   监听器只有一条（window 上），按 `event.source` 认是哪一帧，别的一律不理。 */
const UI_MIN_H = 80;
const UI_MAX_H = 620;
const UI_FRAMES = new Set();
let UI_WATCHING = false;

/* 卡片里的按钮：她只能**替你写好一句话**，不能替你发。
   框里 `parent.postMessage({dlUiPick:'先做评审'})` → 这里把话填进输入框，光标留在那，
   发不发、发什么，还是你按。派单不在这里发生：谁派活、派什么，要走她正常的接单路径，
   不能塞进一张卡片里——尤其右栏那张是 worker 写的。 */
const UI_PICK_MAX = 500;
let UI_PICK_SINK = null;

function setUiPickSink(sink) {
  UI_PICK_SINK = typeof sink === 'function' ? sink : null;
}

/* 卡片送来的话：只接字符串、去掉两头空白、统一换行、截断超长。 */
function uiPickText(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n?/g, '\n').trim().slice(0, UI_PICK_MAX);
}

function deliverUiPick(raw) {
  const text = uiPickText(raw);
  if (text !== '' && UI_PICK_SINK !== null) UI_PICK_SINK(text);
}

/* 只认我们挂上去的框：别的窗口/扩展发来的消息一律不理。 */
function uiFrameOf(source) {
  if (!source) return null;
  for (const node of UI_FRAMES) {
    if (node.contentWindow === source) return node;
  }
  return null;
}

function watchUiHeight() {
  if (UI_WATCHING || typeof window === 'undefined') return;
  UI_WATCHING = true;
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    const owner = uiFrameOf(event.source);
    if (owner === null) return;

    /* 按钮点出来的话：只接字符串，截断超长，空话不算数。 */
    if (typeof data.dlUiPick === 'string') {
      deliverUiPick(data.dlUiPick);
      return;
    }

    if (data.dlUiFrame !== 1) return;
    const next = Number(data.h);
    if (!Number.isFinite(next) || next <= 0) return;
    const height = Math.max(UI_MIN_H, Math.min(UI_MAX_H, Math.ceil(next))) + 'px';
    owner.style.height = height;
  });
}

/* 一个沙箱框。左栏（她给你做的界面）与右栏（worker 写的今天的界面）共用同一套
   边界与同一套高度回报，只有类名与标题不同。 */
function sandboxFrame(h, { key, code, wrapClass, frameClass, title }) {
  let mounted = null;
  const ref = (node) => {
    if (node !== null) {
      mounted = node;
      UI_FRAMES.add(node);
      watchUiHeight();
      /* load 后再 ping 一次：首报可能早于父页面挂上监听。 */
      if (typeof node.addEventListener === 'function') {
        node.addEventListener('load', () => {
          try {
            if (node.contentWindow) node.contentWindow.postMessage('dlUiPing', '*');
          } catch {
            /* 跨源时这里的异常没有意义，吞掉 */
          }
        });
      }
      return;
    }
    if (mounted !== null) UI_FRAMES.delete(mounted);
    mounted = null;
  };
  return h('div', { key, className: wrapClass }, h('iframe', {
    ref,
    className: frameClass,
    title,
    sandbox: 'allow-scripts',
    style: { height: '200px' },
    srcDoc: uiDocument(code),
  }));
}

function uiFrame(h, key, code) {
  return sandboxFrame(h, { key, code, wrapClass: 'dl-ui', frameClass: 'dl-ui-frame', title: '她做的界面' });
}

/* 事件窗口 → 气泡。纯函数：同一份窗口永远折叠出同一串气泡。
   瞬态 `assistant/live-chunk` 不进来（微信是整条到达，不是逐字），
   等待感由「正在输入」承担。 */
function foldThread(feed) {
  const bubbles = [];
  const entries = (feed && feed.entries) || [];
  for (const entry of entries) {
    if (!entry || entry.type !== 'event' || !entry.event) continue;
    const event = entry.event;
    if (event.type === 'user/message') {
      const message = event.data || {};
      if (!message.source || message.source.kind !== 'user') continue; /* 注入的上下文不是人话 */
      const text = textBlocks(message.content);
      if (text !== '') bubbles.push({ key: 'u' + event.seq, seq: event.seq, role: 'me', text });
      continue;
    }
    if (event.type === 'assistant/message') {
      const message = (event.data && event.data.message) || {};
      const text = textBlocks(message.content);
      if (text !== '') bubbles.push({ key: 'a' + event.seq, seq: event.seq, role: 'her', text }); /* 只有工具调用的步骤不留空泡 */
    }
  }
  return bubbles;
}

/* 「新建聊天」只折叠显示：会话还是那条 master，模型看到的历史一条不少，
   这里只是不把前面那段摆在你眼前。分界记成一条气泡的 seq——不晚于它的收进
   折叠行，之后的是新的一段。 */
function splitThread(thread, fold) {
  if (fold === null || fold === undefined) return { folded: [], shown: thread };
  const folded = [];
  const shown = [];
  for (const bubble of thread) {
    if (typeof bubble.seq === 'number' && bubble.seq <= fold) folded.push(bubble);
    else shown.push(bubble);
  }
  return { folded, shown };
}

/* 分界存本地：刷新之后还收着，否则一次刷新就把「新建」抹掉了。
   存不进去（隐私模式、被禁用）就当没存过，不挡住聊天。 */
const FOLD_KEY = 'dsh-daily/fold/';

function localStore() {
  try { return window.localStorage || null; } catch { return null; }
}

function readFold(sessionId) {
  const store = localStore();
  if (store === null) return null;
  try {
    const value = Number(store.getItem(FOLD_KEY + sessionId));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch { return null; }
}

function writeFold(sessionId, seq) {
  const store = localStore();
  if (store === null) return;
  try {
    if (seq === null) store.removeItem(FOLD_KEY + sessionId);
    else store.setItem(FOLD_KEY + sessionId, String(seq));
  } catch { /* 存不下就当这次折叠只活在这个页面里。 */ }
}

/* 草稿跟着会话走：正在打的话不该因为切面板、刷新、宿主重启就没了。
   发送成功才删；空串也删，免得删掉的字下次刷新又冒出来。 */
const DRAFT_KEY = 'dsh-daily/draft/';
/* 一段没发出去的话 20000 字够用了；再多也不该拿本地存储当草稿箱。 */
const DRAFT_MAX = 20000;

function draftKey(sessionId) {
  return DRAFT_KEY + sessionId;
}

function readDraft(sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return '';
  const store = localStore();
  if (store === null) return '';
  try {
    const value = store.getItem(draftKey(sessionId));
    return typeof value === 'string' ? value : '';
  } catch { return ''; }
}

function writeDraft(sessionId, text) {
  if (typeof sessionId !== 'string' || sessionId === '') return;
  const store = localStore();
  if (store === null) return;
  try {
    if (typeof text !== 'string' || text === '') store.removeItem(draftKey(sessionId));
    else store.setItem(draftKey(sessionId), text.length > DRAFT_MAX ? text.slice(0, DRAFT_MAX) : text);
  } catch { /* 存不下就当这段草稿只活在这个页面里。 */ }
}

/* 认到的主会话钉在本地：列表按最近活动重排，重复的 orchestrator（旧 UUID 那条
   标题一样）插进来时，左栏不能悄悄换到另一条会话上。 */
const MASTER_KEY = 'dsh-daily/master';

function readMasterSession() {
  const store = localStore();
  if (store === null) return null;
  try {
    const value = store.getItem(MASTER_KEY);
    return typeof value === 'string' && value !== '' ? value : null;
  } catch { return null; }
}

function writeMasterSession(sessionId) {
  const store = localStore();
  if (store === null) return;
  try {
    if (sessionId === null) store.removeItem(MASTER_KEY);
    else if (store.getItem(MASTER_KEY) !== sessionId) store.setItem(MASTER_KEY, sessionId);
  } catch { /* 钉不住就退回每次按列表认。 */ }
}

/* 主人最后停在哪个面板：刷新或被热重载掀回会话页之后，把自己这两页接回来。
   记在当前标签页里，切去会话页或别的面板就清掉；旧的设备级 localStorage 值分不清
   「停在日常」和「已经去聊天」，不再读取。 */
const PANEL_KEY = 'dsh-daily/panel';
const OWN_PANELS = ['daily', 'assistant'];

function panelStore() {
  try { return window.sessionStorage || null; } catch { return null; }
}

function readPanelPreference() {
  const store = panelStore();
  if (store === null) return null;
  try {
    const value = store.getItem(PANEL_KEY);
    return OWN_PANELS.indexOf(value) === -1 ? null : value;
  } catch { return null; }
}

function writePanelPreference(id) {
  const store = panelStore();
  if (store === null) return;
  try {
    if (OWN_PANELS.indexOf(id) === -1) store.removeItem(PANEL_KEY);
    else store.setItem(PANEL_KEY, id);
  } catch { /* 存不下只影响下一次刷新 */ }
}

/* 绑定日常会话：认不出就建一条、钉标题，然后 retain 等 ready；卸载时释放。
   ready 失败要说出来，不能静默停在空态。 */
function useMainSession() {
  const { useCallback, useEffect, useMemo, useRef, useState } = useReact();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const notify = () => setTick((value) => value + 1);
    sessionWaiters.add(notify);
    return () => { sessionWaiters.delete(notify); };
  }, []);
  const listState = useSource(sessions === null ? NULL_SOURCE : sessions.list);
  const id = useMemo(() => mainSessionId(listState), [listState]);
  const [bind, setBind] = useState({ id: undefined, binding: null, error: null });
  const pulled = useRef(false);

  /* 列表都还没来时先拉一次；只拉一次——refresh 会重发快照，不设闸会自己叫自己。 */
  useEffect(() => {
    if (sessions === null || listState === null || pulled.current) return;
    if (listState.phase === 'ready') return;
    pulled.current = true;
    sessions.refresh().catch(() => {});
  }, [listState]);

  useEffect(() => {
    if (sessions === null || id === undefined) {
      setBind({ id, binding: null, error: null });
      return undefined;
    }
    let live = true;
    let reference;
    try {
      reference = sessions.retain(id, { source: 'daily' });
    } catch (failure) {
      setBind({ id, binding: null, error: String((failure && failure.message) || failure) });
      return undefined;
    }
    setBind({ id, binding: null, error: null });
    reference.ready.then(
      (binding) => { if (live) setBind({ id, binding, error: null }); },
      (failure) => { if (live) setBind({ id, binding: null, error: String((failure && failure.message) || failure) }); },
    );
    return () => { live = false; reference.release(); };
  }, [id, tick]);

  const snapshot = useSource(bind.binding === null ? EMPTY_SNAPSHOT_SOURCE : bind.binding.session);
  const retry = useCallback(() => {
    publishSessions(pickupSessions());
    setTick((value) => value + 1);
    if (sessions !== null) sessions.refresh().catch(() => {});
  }, []);
  return { id, binding: bind.binding, error: bind.error, snapshot, retry };
}

/* ── 左栏 ───────────────────────────────────────────────────────────────── */

/* ── 母版 sprite 与品牌心 ─────────────────────────────────────────────────────
   图标一律用母版那套 1.5px stroke sprite：皮肤只负责 `.od-icon` 的几何，
   粗细与线头由 symbol 自己的属性决定，和原型逐笔一致。
   数据是「id + path d 列表 + circle 列表」，没有第二份来源。 */
const SPRITE_ICONS = [
  ['i-mail', ['M3.5 6.5h17v11h-17z', 'M3.9 7.2 12 13l8.1-5.8']],
  ['i-cal', ['M4 6.5h16v13H4z', 'M4 10.6h16', 'M8.4 4.2v4', 'M15.6 4.2v4']],
  ['i-check', ['M5 12.5l4.2 4.2L19 7']],
  ['i-list', ['M4 7.2l1.7 1.7L9 5.6', 'M4 15.4l1.7 1.7L9 13.8', 'M12 7.2h8', 'M12 15.4h8']],
  ['i-ticket', ['M4 7.5h16v3.1a1.9 1.9 0 0 0 0 3.8v3.1H4v-3.1a1.9 1.9 0 0 0 0-3.8z', 'M14.6 7.5v2.2', 'M14.6 13v2.2']],
  ['i-doc', ['M6.5 4h8l3.5 3.5V20h-11.5z', 'M14.5 4v3.5H18', 'M9 12.2h6', 'M9 15.6h6']],
  ['i-clock', ['M12 8.2V12l2.8 1.7'], [[12, 12, 7.8]]],
  ['i-gear', ['M4 8.2h16', 'M4 15.8h16'], [[9.2, 8.2, 2.1], [15, 15.8, 2.1]]],
  ['i-plus', ['M12 5.4v13.2', 'M5.4 12h13.2']],
  ['i-send', ['M4.5 12h14', 'M12.6 6.4 18.7 12l-6.1 5.6']],
  ['i-back', ['M19 12H5.4', 'M11 5.6 5 12l6 6.4']],
  ['i-warn', ['M12 4.6 20 19.4H4z', 'M12 9.6v4.2', 'M12 16.6v.4']],
  ['i-chev', ['M6.4 9.2 12 14.8l5.6-5.6']],
  ['i-chev-r', ['M9.2 6.4 14.8 12l-5.6 5.6']],
  ['i-chev-l', ['M14.8 6.4 9.2 12l5.6 5.6']],
  /* 双箭头：月历「上一年 / 下一年」。和单箭头同一套笔画，只是并排两笔。 */
  ['i-chev-ll', ['M15.6 6.4 10 12l5.6 5.6', 'M10.2 6.4 4.6 12l5.6 5.6']],
  ['i-chev-rr', ['M8.4 6.4 14 12l-5.6 5.6', 'M13.8 6.4 19.4 12l-5.6 5.6']],
  ['i-spark', ['M12 4.2l1.9 4.9 4.9 1.9-4.9 1.9L12 17.8l-1.9-4.9L5.2 11l4.9-1.9z', 'M18.4 16.6l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7z']],
  ['i-goal', [], [[12, 12, 7.8], [12, 12, 3.1]]],
  ['i-refresh', ['M19.2 12a7.2 7.2 0 1 1-2.4-5.4', 'M19.4 4.6v4.6h-4.6']],
  ['i-close', ['M6.4 6.4 17.6 17.6', 'M17.6 6.4 6.4 17.6']],
  ['i-ext', ['M10.4 5.8H5.6v12.6h12.6V14', 'M13.6 5.6h5v5', 'M18.6 5.6 10.8 13.4']],
  ['i-search', ['m15.3 15.3 4.2 4.2'], [[10.8, 10.8, 6]]],
  ['i-msg', ['M4.5 6.5h15v10.2h-8.5l-4 3.3v-3.3H4.5z']],
  ['i-news', ['M4.5 5.5h12v13h-12z', 'M16.5 8.5h3v8.2a1.8 1.8 0 0 1-1.8 1.8H16.5', 'M7.5 9.2h6', 'M7.5 12.6h6', 'M7.5 15.8h4']],
];

function Sprite() {
  const h = createEl;
  return h('svg', { className: 'sprite', 'aria-hidden': 'true', xmlns: 'http://www.w3.org/2000/svg' },
    SPRITE_ICONS.map(([id, paths, circles]) => h('symbol', {
      key: id,
      id,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
    paths.map((d, at) => h('path', { key: 'p' + at, d })),
    (circles === undefined ? [] : circles).map((circle, at) => h('circle', {
      key: 'c' + at, cx: circle[0], cy: circle[1], r: circle[2],
    })))));
}

/** 一枚 sprite 图标；尺寸走 `.od-icon` 的 `--od-icon-size`，和母版写法一致。 */
function icon(name, size) {
  const h = createEl;
  return h('svg', {
    className: 'od-icon',
    style: { '--od-icon-size': (size === undefined ? 14 : size) + 'px' },
    'aria-hidden': 'true',
  }, h('use', { href: '#' + name }));
}

/* 品牌那颗心：径向渐变 + 描边 + 高光，和母版 chat-head 里那枚同一份几何。 */
function BrandHeart({ idPrefix }) {
  const h = createEl;
  const id = (name) => (idPrefix === undefined ? 'dh' : idPrefix) + '-' + name;
  return h('span', { className: 'brand-heart-box', 'aria-hidden': 'true' },
    h('svg', { className: 'brand-heart', viewBox: '0 0 32 32', fill: 'none' },
      h('defs', null,
        h('radialGradient', { id: id('body'), cx: '36%', cy: '28%', fx: '31%', fy: '22%', r: '76%' },
          h('stop', { offset: '0%', stopColor: '#f6baa3' }),
          h('stop', { offset: '28%', stopColor: '#e28160' }),
          h('stop', { offset: '68%', stopColor: '#c96442' }),
          h('stop', { offset: '100%', stopColor: '#833118' })),
        h('linearGradient', { id: id('rim'), x1: '20%', y1: '15%', x2: '88%', y2: '90%' },
          h('stop', { offset: '0%', stopColor: '#ffffff', stopOpacity: 0.32 }),
          h('stop', { offset: '52%', stopColor: '#c96442', stopOpacity: 0 }),
          h('stop', { offset: '100%', stopColor: '#5d1f0d', stopOpacity: 0.45 })),
        h('linearGradient', { id: id('shine'), x1: '0%', y1: '0%', x2: '100%', y2: '100%' },
          h('stop', { offset: '0%', stopColor: '#faf9f5', stopOpacity: 0.82 }),
          h('stop', { offset: '100%', stopColor: '#faf9f5', stopOpacity: 0.1 }))),
      h('ellipse', { cx: 16, cy: 28.6, rx: 7.2, ry: 1.8, fill: '#833118', opacity: 0.22 }),
      h('path', { d: 'M16 8.8C14.2 5.4 9.6 4.2 6.4 6.2C2.8 8.4 2.4 13.6 5.2 17.6C8.2 21.8 13.2 25.2 16 27.2C18.8 25.2 23.8 21.8 26.8 17.6C29.6 13.6 29.2 8.4 25.6 6.2C22.4 4.2 17.8 5.4 16 8.8Z', fill: 'url(#' + id('body') + ')' }),
      h('path', { d: 'M16 8.8C14.2 5.4 9.6 4.2 6.4 6.2C2.8 8.4 2.4 13.6 5.2 17.6C8.2 21.8 13.2 25.2 16 27.2C18.8 25.2 23.8 21.8 26.8 17.6C29.6 13.6 29.2 8.4 25.6 6.2C22.4 4.2 17.8 5.4 16 8.8Z', stroke: 'url(#' + id('rim') + ')', strokeWidth: 1 }),
      h('path', { d: 'M7.6 9.4C8.6 7.4 11.1 6.9 12.6 7.9C11.3 8.4 9.5 9.6 8.5 11.5C7.6 11.3 7.1 10.4 7.6 9.4Z', fill: 'url(#' + id('shine') + ')' }),
      h('ellipse', { cx: 22.8, cy: 8.9, rx: 1.65, ry: 0.95, transform: 'rotate(24 22.8 8.9)', fill: '#faf9f5', opacity: 0.34 })));
}

function ChatPane(props) {
  const { createElement: h, useCallback, useEffect, useMemo, useRef, useState } = useReact();
  const onOpenCmd = props === null || props === undefined ? undefined : props.onOpenCmd;
  const { id, binding, error, snapshot, retry } = useMainSession();
  const feed = useSource(binding === null ? EMPTY_WINDOW_SOURCE : binding.eventSource);
  const thread = useMemo(() => foldThread(feed), [feed]);
  const pending = snapshot.pendingSubmissions || [];
  const reachable = binding !== null;

  /* 折叠分界跟会话走：换一条会话就是另一个 key；会话 id 到手后读一次本地记录。 */
  const [fold, setFold] = useState(null);
  const [unfolded, setUnfolded] = useState(false);
  const readFor = useRef(null);
  useEffect(() => {
    if (id === undefined || readFor.current === id) return;
    readFor.current = id;
    setFold(readFold(id));
    setUnfolded(false);
  }, [id]);

  /* 会话被重写过（历史清零、seq 从头数）时，本地那条分界指向不存在的消息：
     照着它收，会把新的一段一起吞掉。分界比整条会话的最后一条还大 → 作废并抹掉。 */
  const lastSeq = thread.length === 0 ? null : thread[thread.length - 1].seq;
  const stale = typeof fold === 'number' && typeof lastSeq === 'number' && lastSeq < fold;
  const boundary = stale ? null : fold;
  useEffect(() => {
    if (!stale) return;
    setFold(null);
    if (id !== undefined) writeFold(id, null);
  }, [stale, id]);
  const { folded, shown } = useMemo(() => splitThread(thread, boundary), [thread, boundary]);
  const bubbles = shown.length > MAX_BUBBLES ? shown.slice(shown.length - MAX_BUBBLES) : shown;

  const [draft, setDraft] = useState('');
  const [draftRestored, setDraftRestored] = useState(false);
  const [failure, setFailure] = useState('');
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const stick = useRef(true);
  /* 输入框里这段字属于哪条会话；换绑时先把那条会话的草稿放回来。 */
  const draftFor = useRef(null);

  /* 会话到手 / 换绑：读回那条会话的草稿。空串也是答案——那条会话没有没发出去的话。 */
  useEffect(() => {
    if (id === undefined || draftFor.current === id) return;
    draftFor.current = id;
    const saved = readDraft(id);
    setDraft(saved);
    setDraftRestored(saved !== '');
  }, [id]);

  /* 每敲一下都落盘：刷新、切面板、宿主重启都带得回来。清空就把键删掉。 */
  useEffect(() => {
    const owner = draftFor.current;
    if (owner === null) return;
    writeDraft(owner, draft);
  }, [draft]);

  /* 卡片按钮送来的话：填进输入框，不发送。输入框里已经有字就另起一行，
     不覆盖你正在打的——误点一下最多多一行字，按退格就没了。 */
  useEffect(() => {
    setUiPickSink((text) => {
      setDraft((prev) => (prev.trim() === '' ? text : prev.replace(/\s+$/, '') + '\n' + text));
      const box = inputRef.current;
      if (box && typeof box.focus === 'function') {
        box.focus();
        try {
          box.setSelectionRange(text.length, text.length);
        } catch {
          /* 老浏览器没有 setSelectionRange，光标位置不重要 */
        }
      }
    });
    return () => setUiPickSink(null);
  }, []);

  /* 新建聊天：把眼下最后一条当分界收起来，之后从空的一页开始说。
     消息照旧发给同一条 master 会话——历史没被删，也没被改。 */
  const newChat = useCallback(() => {
    const last = thread.length === 0 ? null : thread[thread.length - 1].seq;
    if (typeof last !== 'number') return;
    setFold(last);
    setUnfolded(false);
    if (id !== undefined) writeFold(id, last);
  }, [thread, id]);

  /* 新消息来了才滚到底，而且只有本来就在底部时才滚——翻旧消息时不被拽回来。 */
  const count = bubbles.length + pending.length;
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || !stick.current) return;
    box.scrollTop = box.scrollHeight;
  }, [count, snapshot.running]);

  const onScroll = useCallback(() => {
    const box = scrollRef.current;
    if (!box) return;
    stick.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
  }, []);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (text === '' || binding === null) return;
    setDraft('');
    setDraftRestored(false);
    setFailure('');
    let handle;
    try {
      /* 先登记本地回声再发：DSH 在持久事件到达时自己把它退场，
         我们不必做「消息到了再把乐观气泡删掉」的去重。 */
      handle = binding.session.beginSubmission({ mode: 'queue', text, attachments: [] });
      const result = await binding.session.prompt([{ type: 'text', text }], 'queue', undefined, handle.requestId);
      if (result && result.ok === false) {
        handle.abandon();
        setDraft(text);
        setFailure((result.error && (result.error.message || result.error.code)) || '未知原因');
      }
    } catch (thrown) {
      if (handle) handle.abandon();
      setDraft(text);
      setFailure(String((thrown && thrown.message) || thrown));
    }
  }, [binding, draft]);

  const stop = useCallback(() => {
    if (binding === null) return;
    /* 停止走 scope 上的 conversation：它是按 ctx 上的会话标签寻址的。 */
    const conversation = binding.ctx && binding.ctx.conversation;
    if (!conversation) return;
    conversation.cancel().catch(() => {});
  }, [binding]);

  const status = reachable ? (snapshot.running ? CHAT.busy : CHAT.at) : CHAT.offline;

  /* 一条气泡的渲染：换到的会话、折叠段、新的一段都走这里，样式只有一套。
     正文先切 `dsh-ui` 围栏（→ spec 卡片，本文件上半部的 vendored 渲染器），
     文字段再切 `html` 围栏（→ 沙箱 iframe，FREE_HTML_UI 关着时原样当文字）。
     两段都不吞正文：围栏没闭合时整条按文字走；spec 画不出来时把围栏原文当文字摆出来。
     带界面的气泡放宽宽度，否则 88% 的窄栏里放一张卡没意义。 */
  const bubble = (item) => {
    const segments = [];
    for (const part of splitDshUiFences(item.text)) {
      if (part.kind === 'spec') {
        const spec = parseSpecFence(part.code);
        /* 坏 JSON / 一个能画的节点都没有：降级成原文，不许整块消失。 */
        segments.push(spec === null ? { kind: 'text', text: part.code } : { kind: 'spec', spec });
        continue;
      }
      for (const inner of splitUiFences(part.text)) segments.push(inner);
    }
    const hasUi = segments.some((segment) => segment.kind !== 'text');
    return h('div', {
      key: item.key,
      className: item.role === 'me' ? 'msg msg--me' : 'msg',
    }, h('div', { className: hasUi ? 'bub bub--wide' : 'bub' },
      segments.map((segment, at) => {
        if (segment.kind === 'ui') return uiFrame(h, item.key + '-ui' + at, segment.code);
        if (segment.kind === 'spec') {
          return h('div', { key: item.key + '-spec' + at, className: 'dl-spec' },
            renderSpec(segment.spec, null, item.key + '-spec' + at));
        }
        return renderMarkdown(segment.text, item.key + '-md-' + at);
      })));
  };
  /* 页头只留字标、状态、两枚动作：副标题和键帽都撤了——这一段是看对话的地方，
     不是操作台。⌘K 仍然可用，只是不摆在脸上。 */
  return h('section', { className: 'chat', 'aria-label': '和 Diva 对话' },
    h('header', { className: 'chat-head' },
      h('span', { className: 'brand-wrap' },
        h(BrandHeart, { idPrefix: 'dh-d' }),
        h('span', { className: 'brand-mark' },
          CHAT.brand,
          h('span', { className: 'brand-mark-dot', 'aria-hidden': 'true' }, '.'))),
      h('div', { className: 'chat-head-end' },
        h('span', { className: reachable ? 'chat-status chat-status--ok' : 'chat-status chat-status--warn', role: 'status' }, status),
        h('button', {
          type: 'button',
          className: 'btn btn--ghost btn--compact',
          id: 'btn-cmd-open',
          'data-dl': 'cmd-open',
          title: '检索与跳转',
          'aria-label': '检索与跳转',
          onClick: () => { if (typeof onOpenCmd === 'function') onOpenCmd(); },
        }, icon('i-search', 14), h('span', null, '检索')),
        h('button', {
          type: 'button',
          className: 'btn btn--secondary btn--compact',
          title: CHAT.newChatHint,
          disabled: !reachable || thread.length === 0,
          onClick: newChat,
        }, icon('i-plus'), h('span', null, CHAT.newChat)),
        snapshot.running
          ? h('button', { type: 'button', className: 'btn btn--secondary btn--compact', onClick: stop }, CHAT.stop)
          : null)),

    h('div', { className: 'thread', ref: scrollRef, onScroll },
      h('div', { className: 'thread-inner' },

        reachable ? null : h('div', { className: 'dl-empty dl-empty--chat' },
          h('b', null, error === null ? CHAT.noSession : CHAT.attachFailed),
          h('p', null, error === null ? CHAT.noSessionHint : error),
          h('button', { type: 'button', className: 'btn btn--secondary btn--compact', onClick: retry }, CHAT.retry)),

        folded.length === 0 ? null : h('div', null,
          h('button', {
            type: 'button',
            className: 'fold-btn',
            'aria-expanded': String(unfolded),
            onClick: () => setUnfolded((value) => !value),
          }, icon('i-chev', 12), h('span', null, unfolded ? CHAT.foldLess : CHAT.foldMore(folded.length)))),

        unfolded ? folded.map(bubble) : null,

        reachable && bubbles.length === 0 && pending.length === 0
          ? h('div', { className: 'dl-note' }, fold === null ? CHAT.firstWords : CHAT.fresh)
          : null,

        bubbles.map(bubble),

        pending.map((echo) => h('div', { key: 'p' + echo.requestId, className: 'msg msg--me' },
          h('div', { className: 'bub' }, h('p', null, echo.text)))),

        reachable && snapshot.running
          ? h('div', { className: 'msg' },
            h('div', {
              className: 'bub bub--typing',
              title: CHAT.typing,
              role: 'status',
              'aria-label': CHAT.typing,
            }, h('i'), h('i'), h('i')))
          : null,

        failure === '' ? null : h('div', { className: 'dl-msg-error', role: 'alert' }, CHAT.sendFailed + failure))),

    h('div', { className: 'composer' },
      h('div', { className: 'composer-inner' },
        draftRestored && draft !== ''
          ? h('p', { className: 'composer-note', role: 'status' }, CHAT.draftRestored)
          : null,
        h('div', { className: 'composer-box' },
          h('textarea', {
            id: 'say',
            'data-dl': 'say',
            ref: inputRef,
            rows: 1,
            value: draft,
            placeholder: reachable ? CHAT.placeholder : CHAT.offline,
            'aria-label': reachable ? CHAT.placeholder : CHAT.offline,
            enterKeyHint: 'send',
            disabled: !reachable,
            onChange: (event) => setDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.key !== 'Enter' || event.shiftKey) return;
              event.preventDefault();
              send();
            },
          }),
          h('button', {
            type: 'button',
            className: 'btn btn--primary btn--compact',
            'data-dl': 'send',
            'aria-label': CHAT.send,
            disabled: !reachable || draft.trim() === '',
            onClick: send,
          }, icon('i-send', 14), h('span', null, CHAT.send))))));
}

/* ── 右栏：Today / 任务 / 悄悄话 ─────────────────────────────────────────────

   Today 走母版骨架：一条 `.stage-bar`（日期 + 四个动作）带一个 `.pane`（滚动归 pane），
   里面五个 `.sec-group`（需要注意 / 接下来 48 小时 / 她的简报 / 每日新闻 / 想了解）。
   宿主用同一个响应下发三样东西：
   - `cards`：worker 写的卡，进「她的简报」的时间线（`ul.tl > li`），与推荐同一条线；
   - `brief`：个人助手的梳理结果（注意项 + 推荐），注意项拆进「需要注意」，未来 48 小时
     内到期的拆进「接下来 48 小时」，推荐并进简报时间线；
   - `html`：整页 HTML 通道（`FREE_HTML_UI`）现在不在 Today 里画，等 S4 决定去留，
     这里只是照旧收着，不摆假页面。

   没梳理过 / 扫过但空 / 读盘失败三种脸色必须长得不一样：各说各的实话，不互相冒充。
   新闻与想了解有卡画卡；今天还没生成时先用更早最近一期并标日期，只有 schedule.running 为真才说「正在生成中…」；
   生成失败说原因，有文件但 0 条才说「没有」；今天这一栏给出下一次自动更新时间；
   历史日期没有区块文件时说「这一天没有…记录」、计数「—」，不再把已接上的通道说成「未接入」。

   任务页同理：四条演示任务、它们的假计数与筛选器都删掉了，没有数据源就只留空态。

   悄悄话页曾经也是占位（"等《心流》《野兔》上线再说"）。现在它有了冻结的接口
   （契约 §6/§8）：读 `/dsh-assistant/api/whispers`，每条带依据、可以接受或忽略。
   页面只做「把宿主已经判定过的事说清楚」，不自己生成建议、不编来源。 */

function TodayView({ today, todos, date, onDate, onOpenCalendar, onRefresh, onScan, onBrief, scanning, scanNote, onAsk, dismissed, onDisposeNeed, ignoredEntries = [], onRestoreIgnored = null, developerOff = false }) {
  /* 母版 Today：一条 stage-bar（日期 + 动作）+ 一个 .pane（滚动归它）。
     五组是常量，真数据只进各自 .panel；失败与「今天没内容」必须长得不一样。 */
  const { createElement: h, useState } = useReact();
  const now = new Date();
  const isToday = date === todayKey();
  const loading = today.data === null && today.state === 'loading';
  const failed = today.state === 'failed';
  const data = today.data === null
    ? { date, cards: [], html: null, history: [], brief: null }
    : today.data;
  const hidden = new Set([...(Array.isArray(dismissed) ? dismissed : []), ...readIgnoredKeys()]);
  const brief = data.brief === undefined || data.brief === null
    ? (data.brief === undefined ? null : data.brief)
    : { ...data.brief, attention: data.brief.attention.filter((item) => !ignoredHit(hidden, item.key) && !(developerOff && isWorkAttention(item))) };
  /* 2026-12-18：需要注意 改由 agent 挑（brief.attention 里 source.type === 'assistantTodos' 的条目）。
     待办行只渲染 agent 选中的那些（key = todo:<id>），不再由页面按 lane / 逾期规则自己挑；
     这些 assistantTodos 条目也不再走需要注意的普通行，避免同一张卡出现两次。
     2026-12-19：agent 自己写卡片（key = attention:…，带 title/body）后一律走卡片；
     只有旧数据里 key 还是 todo:<id> 的 assistantTodos 条目才继续当「选中的待办」行渲染。 */
  const isLegacyTodoSelector = (item) => item?.sourceType === 'assistantTodos'
    && typeof item?.key === 'string' && !item.key.startsWith('attention:');
  const split = attentionSplit(brief === null ? brief : {
    ...brief,
    attention: brief.attention.filter((item) => !isLegacyTodoSelector(item)),
  }, now);
  /* 总体待办（DV-LIFE-001）：只有今天才画——历史日期是回溯，不拿今天的待办冒充那天的。
     读不到要单独说实话，不能和「今天没有需要注意的事」混成一句。
     2026-12-12：今天只展开前 TODAY_TODO_LIMIT 条，其余留在工作页，不把 Today 变成第二块看板。 */
  const todoView = todos === undefined || todos === null
    ? { state: 'ready', data: [], error: null }
    : todos;
  const todoSelected = new Set((brief === null ? [] : brief.attention)
    .filter(isLegacyTodoSelector)
    .map((item) => item.key));
  const todoAll = isToday && Array.isArray(todoView.data)
    ? todoView.data.filter((item) => item.status === 'open' || item.status === 'doing')
      .filter((item) => todoSelected.has('todo:' + item.id))
      .filter((item) => !ignoredHit(hidden, 'todo:' + item.id))
      .filter((item) => !developerOff || item.domain !== 'work')
    : [];
  const todoRows = todoAll.slice(0, TODAY_TODO_LIMIT).map((item) => renderTodoRow(item, {
    onAsk: (row) => deliverUiPick(todoAskText(row)),
    onIgnore: (row) => onDisposeNeed({ key: 'todo:' + row.id, title: row.title, sourceType: 'todos' }, 'ignore'),
  }));
  const todoHidden = todoAll.length - todoRows.length;
  const todoFailed = todoView.state === 'failed';
  const readonly = !isToday;
  const blocked = readonly ? '非今日只读：先回到今天' : '';
  const [histOpen, setHistOpen] = useState(false);

  const note = scanNote === null || scanNote === undefined
    ? null
    : h('p', { className: 'dl-assist-msg', 'data-tone': scanNote.tone || '' }, scanNote.text);
  /* 母版与蓝图只写时刻（「上次梳理 21:14」）：日期已经在日期条上了，不重复。 */
  const headAt = brief !== null && brief.ranAt ? '上次梳理 ' + clockLabel(brief.ranAt).slice(-5) : '还没梳理过';
  /* 「要人」既包括简报里的高危项，也包括 Today 展开的高优先待办；不能只数前者。 */
  const todoHigh = todoAll.slice(0, TODAY_TODO_LIMIT).filter((item) => item.priority === 'high').length;
  const highCount = split.stay.filter((item) => item.severity === 'high').length + todoHigh;
  const needTotal = split.stay.length + split.soon.length + todoRows.length;
  const needCount = brief === null
    ? (todoRows.length === 0 ? '还没梳理过' : todoRows.length + ' 条要办')
    : needTotal === 0
      ? '0 条'
      : needTotal + ' 条 · ' + highCount + ' 要人 · ' + (needTotal - highCount) + ' 留意';
  const stageBar = h('div', { key: 'today-stage-bar', className: 'stage-bar' },
    h('div', { className: 'stage-meta' },
      h('div', { className: 'date-nav', role: 'group', 'aria-label': '切换或浏览日程' },
        h('button', {
          type: 'button', className: 'date-step-btn', id: 'btn-prev-day',
          'aria-label': '前一天', title: '前一天',
          onClick: () => onDate(shiftDay(date, -1)),
        }, icon('i-chev-l', 13)),
        h('button', {
          type: 'button', className: 'date-picker-btn', id: 'btn-open-calendar',
          'data-open-calendar': '1',
          'aria-haspopup': 'dialog',
          title: '打开月历，翻历史日期',
          onClick: () => { if (typeof onOpenCalendar === 'function') onOpenCalendar(); },
        }, icon('i-cal', 13), h('span', { id: 'today-date-label' }, dayHeading(date, now)), icon('i-chev', 11)),
        h('button', {
          type: 'button', className: 'date-step-btn', id: 'btn-next-day',
          'aria-label': '后一天', title: '后一天',
          disabled: isToday,
          onClick: () => { if (!isToday) onDate(shiftDay(date, 1)); },
        }, icon('i-chev-r', 13))),
      /* 正文区各组已各报一个计数（需要注意 / 每日新闻 / 想了解），这里只留梳理时刻，
         不再重复「N 条需关注」；少一组字，工具栏在 700px 上下也能一行放下。 */
      h('span', { id: 'today-last-run' }, headAt)),
    h('div', { className: 'stage-actions' },
      onScan
        ? h('button', {
          type: 'button', className: 'btn btn--primary btn--compact', id: 'btn-digest',
          disabled: loading || Boolean(scanning) || readonly,
          title: readonly ? blocked : '立刻扫一次六路数据源',
          onClick: onScan,
        }, icon('i-spark', 13), h('span', null, scanning === 'scan' ? '梳理中…' : '梳理一次'))
        : null,
      onBrief
        ? h('button', {
          type: 'button', className: 'btn btn--secondary btn--compact', id: 'btn-make-brief',
          disabled: loading || Boolean(scanning) || readonly,
          title: readonly ? blocked : '用已有材料写今天的简报',
          onClick: onBrief,
        }, icon('i-doc', 13), h('span', null, scanning === 'digest' ? '生成中…' : '生成简报'))
        : null,
      onAsk
        ? h('button', {
          type: 'button', className: 'btn btn--ghost btn--compact', id: 'btn-ask',
          disabled: readonly,
          title: readonly ? blocked : '把一句话填进左边对话框；发不发还是你按',
          onClick: () => onAsk(brief !== null && brief.attention.length > 0
            ? '关于「' + brief.attention[0].title + '」，你建议我怎么处理？'
            : '今天需要注意些什么？'),
        }, icon('i-msg', 13), h('span', null, '问 Diva'))
        : null,
      h('button', {
        type: 'button', className: 'btn btn--ghost btn--compact', id: 'btn-refresh-today',
        disabled: loading || readonly,
        title: readonly ? blocked : '重新读一次',
        onClick: onRefresh,
      }, icon('i-refresh', 13), h('span', null, loading ? '读取中…' : '刷新'))));

  const empty = (text) => h('div', { className: 'empty-state' }, text);
  /* 读盘途中每组两条骨架：不拿「今天没卡」冒充结果，也不空白。 */
  const skelRow = (index) => h('div', {
    key: 'skel' + index, className: 'crow is-skel', 'aria-hidden': 'true',
  }, h('span', null), h('span', null), h('span', null));
  const skeletonRows = [skelRow(0), skelRow(1)];
  const loaded = (content) => (loading ? skeletonRows : content);
  const countOf = (text) => (loading ? '读取中' : text);
  const failLine = brief !== null && brief.error
    ? h('div', { className: 'badge badge--danger' }, '上次梳理失败：' + brief.error)
    : null;
  /* 源告警不再铺在正文里：收进「需要注意」标题右侧的感叹号徽章，点开才看明细。 */
  const warnBadge = brief !== null && brief.warnings.length > 0
    ? h(SourceWarnBadge, { key: 'need-warn', warnings: brief.warnings })
    : null;
  /* 待办排前面（有明确动作），派生注意项按 attentionSplit().stay 的原序跟在后面，不按
     severity 重排；已逾期的留在这一组（48h 只收未来 48 小时内到期的）。
     2026-12-19：需要注意的卡片（不论严重度）都用同一张卡：标题、正文、「问问她」「忽略」。 */
  const todoHiddenLine = todoHidden > 0
    ? h('p', { className: 'row-why', 'data-dl': 'todo-hidden' },
      '其余 ' + todoHidden + ' 条放在「工作」页，今天不打扰。')
    : null;
  const needRows = [
    ...todoRows,
    ...(todoHiddenLine === null ? [] : [todoHiddenLine]),
    ...split.stay.map((item) => renderNeedRow(item, { onDispose: onDisposeNeed })),
    /* 未来 48 小时不再单开一栏：并进「需要注意」，用「48 小时内」标出临近到期。 */
    ...split.soon.slice().sort((left, right) => Date.parse(left.due) - Date.parse(right.due))
      .map((item) => renderNeedRow(item, { onDispose: onDisposeNeed }, { tag: '48 小时内' })),
  ];
  const todoFailLine = todoFailed
    ? h('p', { className: 'row-why' }, '待办没读到：' + (todoView.error || '宿主没响应')
      + '——注意项来自本地待办库，读不到就不显示，不是没有。')
    : null;
  const needBody = needRows.length === 0
    ? (failLine !== null || todoFailed ? null : empty('今天没有需要注意的事。'))
    : needRows;
  /* 「已忽略」入口（2026-12-20）：不抢需要注意的主位，收进一个可展开的折叠块；
     每行给标题/正文 + 「恢复」。恢复走宿主 /unignore，之后 /today 不再过滤它。 */
  const ignoredList = Array.isArray(ignoredEntries)
    ? ignoredEntries.filter(item => item !== null && typeof item === 'object' && typeof item.key === 'string')
    : [];
  const ignoredBlock = ignoredList.length === 0
    ? null
    : h('details', { className: 'ignored-group', 'data-dl': 'ignored-group' },
      h('summary', null, '已忽略 ' + ignoredList.length + ' 条'),
      ...ignoredList.slice().reverse().map((item) => {
        const title = typeof item.title === 'string' && item.title !== '' ? item.title : item.key;
        const body = typeof item.body === 'string' ? item.body : '';
        return h('div', { className: 'ignored-row', 'data-dl': 'ignored-row', 'data-ignored': item.key, key: item.key },
          h('div', { className: 'ignored-main' },
            h('span', { className: 'ignored-title' }, title),
            body === '' ? null : h('p', { className: 'row-why' }, body)),
          h('button', {
            type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': 'ignored-restore',
            title: '恢复这条，让它重新出现在「需要注意」',
            onClick: () => { if (typeof onRestoreIgnored === 'function') onRestoreIgnored(item); },
          }, '恢复'));
      }));
  const nothingYet = brief === null && needRows.length === 0 && !todoFailed;
  const needContent = loaded(nothingYet
    ? [empty('今天还没有梳理过。点上面的「梳理一次」，不用等定时。'), ignoredBlock]
    : [failLine, todoFailLine, needBody, ignoredBlock]);
  /* 她的简报：只放昨天的日记小作文，不放推荐/新闻/今日卡/时间线。
     没有 diary 就空态，不退回 briefTree（推荐归「每日新闻」）。 */
  const diary = data.diary ?? null;
  const diaryText = diary !== null && typeof diary.text === 'string' ? diary.text.trim() : '';
  const diaryDate = diary !== null && typeof diary.date === 'string' && diary.date !== '' ? diary.date : '';
  const diaryParagraphs = diaryText.split(/\n\s*\n/).map(part => part.trim()).filter(part => part !== '');
  /* 这组只放日记：计数必须跟屏幕上的东西同口径（有日记 1 篇，没有写 —），
     不能再去数旧的 digest / cards —— 那些不在这里显示。 */
  const briefCount = diaryText === '' ? '—' : '1 篇';
  const essay = diaryText === '' ? null : h('article', { className: 'brief-essay', 'data-dl': 'brief-essay' },
    h('p', { className: 'brief-essay-meta' }, diaryDate === '' ? '昨天' : '昨天 · ' + diaryDate),
    ...(diaryParagraphs.length === 0 ? [h('p', null, diaryText)] : diaryParagraphs.map((paragraph, index) => h('p', { key: 'p-' + index }, paragraph))));
  const briefContent = loaded(essay === null ? empty('昨天还没有记录。') : [essay]);
  /* 新闻与想了解：今天自己的分区文件优先；今天还没写时用 /today 带回来的更早最近一期，
     并在栏内标日期，不把上一天冒充今天。只有 schedule.running 为真才说「正在生成中…」，
     不拿「缺文件」猜正在生成。当天失败（brief.digestError）照旧说原因；今天这一栏
     总把下一次自动更新时间放出来（没有/关了就不说）。历史日期仍用这一天的空态。 */
  const newsCards = Array.isArray(data?.news) ? data.news : [];
  const learnCards = Array.isArray(data?.learn) ? data.learn : [];
  const newsPresent = data?.sections?.news?.present === true;
  const learnPresent = data?.sections?.learn?.present === true;
  const digestError = isToday && brief !== null && typeof brief.digestError === 'string' && brief.digestError !== ''
    ? brief.digestError : null;
  const schedule = data?.schedule ?? null;
  const generating = isToday && schedule !== null && schedule.running === true;
  const nextAt = isToday && schedule !== null && typeof schedule.nextAt === 'string' && schedule.nextAt !== ''
    ? schedule.nextAt : null;
  const nextUpdate = (() => {
    if (!isToday || schedule === null || generating) return '';
    if (schedule.enabled === false) return '自动更新已关闭';
    if (schedule.paused === true) return '自动更新已暂停';
    if (nextAt === null) return '';
    const at = Date.parse(nextAt);
    if (!Number.isFinite(at)) return '';
    return at <= Date.now() + 60_000 ? '即将更新' : '下次更新：' + clockLabel(nextAt);
  })();
  const generatingRow = (channel) => h('div', {
    className: channel + '-generating', 'data-dl': channel + '-generating', role: 'status', 'aria-busy': 'true',
  }, '正在生成中…');
  const digestFailure = (channel) => h('p', {
    className: 'dl-assist-msg', 'data-tone': 'bad', role: 'alert', 'data-dl': channel + '-error',
  }, '今天的' + (channel === 'news' ? '新闻' : '想了解') + '没生成成功：' + digestError + '。可以点上面的「生成简报」再试一次。');
  const carried = (channel) => {
    if (!isToday) return null;
    const entry = data?.fallback?.[channel] ?? null;
    if (entry === null || typeof entry !== 'object') return null;
    return { date: entry.date, cards: Array.isArray(entry.cards) ? entry.cards : [] };
  };
  const stateLine = (channel, previous) => {
    const parts = [];
    if (previous !== null) {
      parts.push('今天还没更新，先看 ' + dayHeading(previous.date, now) + '的' + (channel === 'news' ? '新闻' : '想了解'));
    }
    if (nextUpdate !== '') parts.push(nextUpdate);
    return parts.length === 0 ? null : h('p', {
      className: 'dl-assist-msg', 'data-dl': channel + '-state',
    }, parts.join(' · '));
  };
  const sectionView = (channel, cards, present, renderCard) => {
    if (generating) return { nodes: [generatingRow(channel)], count: '生成中' };
    if (cards.length > 0) {
      return {
        nodes: [stateLine(channel, null), ...cards.map(renderCard)].filter(Boolean),
        count: cards.length + ' 条',
      };
    }
    if (digestError !== null) {
      return {
        nodes: [digestFailure(channel), stateLine(channel, null)].filter(Boolean),
        count: '失败',
      };
    }
    const previous = present ? null : carried(channel);
    if (previous !== null) {
      const body = previous.cards.length > 0
        ? previous.cards.map(renderCard)
        : [empty(dayHeading(previous.date, now) + '那一期没有' + (channel === 'news' ? '新闻' : '想了解的内容') + '。')];
      return {
        nodes: [stateLine(channel, previous), ...body].filter(Boolean),
        count: previous.cards.length + ' 条',
      };
    }
    const emptyText = isToday
      ? (present
        ? (channel === 'news' ? '今天没有值得看的新闻。' : '桌面上还没有可了解的东西。')
        : '今天还没有更新。')
      : '这一天没有' + (channel === 'news' ? '新闻' : '想了解') + '记录。';
    return {
      nodes: [stateLine(channel, null), empty(emptyText)].filter(Boolean),
      count: present ? '0 条' : '—',
    };
  };
  const newsView = sectionView('news', newsCards, newsPresent, (card, index) => renderNewsCard(card, { key: 'news-' + index }));
  const learnView = sectionView('learn', learnCards, learnPresent, (card, index) => renderSectionCard(card, { key: 'learn-' + index, channel: 'learn' }));
  const newsContent = loaded(newsView.nodes);
  const newsCount = newsView.count;
  const learnContent = loaded(learnView.nodes);
  const learnCount = learnView.count;

  /* 失败与「今天没内容」必须长得不一样：失败只给一块可重试的 row，不画五组，
     也不出现任何空态句。 */
  const failedPanel = failed
    ? h('div', { className: 'panel' },
      h('div', { className: 'row row--lead', 'data-dl': 'row' },
        h('span', { className: 'ico-tile' }, icon('i-warn', 16)),
        h('div', { className: 'row-main' },
          h('div', { className: 'row-top' },
            h('span', { className: 'badge badge--danger' }, '没读到'),
            h('h3', { className: 'row-title' }, '这一天的记录没读到')),
          h('p', { className: 'row-why' }, (today.error ? today.error : '宿主没响应，或者接口返回了非预期内容。')
            + ' 已经写下的东西不会因为这次没读到而消失。')),
        h('div', { className: 'row-end' },
          h('div', { className: 'row-end-btns' },
            h('button', {
              type: 'button', className: 'btn btn--secondary btn--compact', onClick: onRefresh,
            }, '重新读一次')))))
    : null;

  const groups = failed ? [] : [
    h(SecGroup, {
      key: 'need', id: 'need', title: '需要注意', headingId: 'need-heading', countText: countOf(needCount),
      aside: warnBadge,
    }, needContent),
    h(SecGroup, { key: 'brief', id: 'brief', title: '她的简报', countText: countOf(briefCount) }, briefContent),
    h(SecGroup, {
      key: 'news', id: 'news', title: '每日新闻',
      countText: countOf(newsCount),
    }, newsContent),
    h(SecGroup, {
      key: 'learn', id: 'learn', title: '想了解',
      countText: countOf(learnCount),
    }, learnContent),
  ];

  const pane = h('div', { key: 'today-pane', className: 'pane', id: 'today-pane' },
    h('div', { className: 'pane-stack' },
      note,
      h('div', { className: 'history-banner', id: 'history-banner', hidden: isToday ? true : undefined },
        h('span', { id: 'history-banner-text' }, '正在回溯历史台账'),
        h('button', {
          type: 'button', className: 'btn btn--ivory btn--compact', id: 'btn-back-today',
          onClick: () => onDate(todayKey()),
        }, '回到今天 ' + todayKey().slice(5))),
      failedPanel,
      groups));

  return [stageBar, pane];
}

/**
 * 母版的一组：`.sec-group > .sec(h2 + .sec-count + .sec-end > [aside] + .tog-btn) + .panel[id]`。
 * `tog-btn` 的 aria-controls 与 `.panel` 的 id 成对；折叠状态按组 id 记在本地。
 */
function SecGroup({ id, title, countText, headingId, aside, children }) {
  const { createElement: h, useState } = useReact();
  const [folded, setFolded] = useState(readDayFold(id));
  const panelId = 'sec-' + id;
  return h('div', { className: 'sec-group', id: 'group-' + id },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', headingId === undefined ? null : { id: headingId }, title),
      h('span', { className: 'sec-count', id: id + '-count', 'data-dl': 'sec-count' }, countText),
      h('div', { className: 'sec-end' },
        aside === undefined || aside === null ? null : aside,
        h('button', {
          type: 'button',
          className: 'tog-btn',
          'aria-expanded': String(!folded),
          'aria-controls': panelId,
          'aria-label': '收起或展开' + title,
          onClick: () => {
            const next = !folded;
            setFolded(next);
            writeDayFold(id, next);
          },
        }, icon('i-chev', 14)))),
    h('div', { className: 'panel', id: panelId, hidden: folded ? true : undefined }, children));
}

/**
 * 「需要注意」标题右侧的源告警徽章：默认只有一枚感叹号，点开才列出没读到的源。
 * 打开时挂 Esc / 点外部关闭；aria-expanded 与 aria-controls 成对，详情不常驻 DOM。
 */
function SourceWarnBadge({ warnings }) {
  const { createElement: h, useEffect, useRef, useState } = useReact();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const count = warnings.length;
  const popId = 'need-warn-pop';
  useEffect(() => {
    if (!open) return undefined;
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current !== null && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);
  return h('span', { className: 'sec-warn', ref: rootRef },
    h('button', {
      type: 'button',
      className: 'sec-warn-btn',
      'data-dl': 'need-warn',
      'aria-expanded': String(open),
      'aria-controls': popId,
      'aria-label': '有 ' + count + ' 个源没读到',
      title: '有 ' + count + ' 个源没读到',
      onClick: () => setOpen((value) => !value),
    }, icon('i-warn', 13)),
    open
      ? h('div', {
        className: 'sec-warn-pop',
        id: popId,
        'data-dl': 'need-warn-pop',
        role: 'region',
        'aria-label': '没读到的源',
      },
      h('p', { className: 'sec-warn-title' }, '有 ' + count + ' 个源没读到'),
      h('ul', { className: 'sec-warn-list' },
        warnings.map((warning, index) => h('li', { key: 'warn-' + index },
          h('span', { className: 'sec-warn-source' }, warning.source),
          '（' + warning.reason + '）'))))
      : null);
}

/**
 * Today 行只露一句「为什么现在看它」：优先取备注里的「下一步」，没有就取第一行，
 * 最多 90 字。卡片的完整备注（来源 / 日志）在工作页的编辑器里，不在这里铺开。
 */
function todoWhyOf(note) {
  if (typeof note !== 'string' || note.trim() === '') return '';
  const lines = note.split('\n').map((line) => line.trim()).filter((line) => line !== '');
  const next = lines.find((line) => /^下一步[:：]/.test(line)) ?? lines[0] ?? '';
  const text = next.replace(/^下一步[:：]\s*/, '');
  return text.length > 90 ? text.slice(0, 89) + '…' : text;
}

/**
 * 一条待办（DV-LIFE-001）：注意档用母版 `.row--lead`，审批档多一枚「同意」。
 * 点掉只改状态、不删记录：Today 移除的是「要你办」这层，档案仍在待办库里。
 */
/** 新闻卡：完整文章式卡片，不再用「需要注意」那行；来源链接、摘要与 genui 节点一起画。 */
function renderNewsCard(card, { key }) {
  const h = createEl;
  const nodes = Array.isArray(card.nodes) ? card.nodes : [];
  const rich = nodes.length > 0 && nodes[0]?.type === 'card';
  const spec = nodes.length > 0 ? renderSpec({ items: nodes }, null, 'news-card-' + key) : null;
  const ask = () => deliverUiPick('看看这条新闻：' + card.title
    + (typeof card.body === 'string' && card.body !== '' ? '｜摘要：' + card.body : '')
    + '｜来源：每日新闻');
  return h('article', { className: 'news-card', 'data-dl': 'news-card', 'data-rich': rich ? 'true' : 'false', key },
    rich ? null : h('div', { className: 'news-card-head' },
      h('span', { className: 'badge badge--plain' }, '每日新闻'),
      typeof card.url === 'string' && /^https?:\/\//i.test(card.url)
        ? h('a', {
          className: 'news-card-src', href: card.url, target: '_blank', rel: 'noopener noreferrer',
          title: '打开原文',
        }, '原文 ↗')
        : null),
    rich ? null : h('h3', { className: 'news-card-title' }, card.title),
    !rich && typeof card.body === 'string' && card.body !== '' ? h('p', { className: 'news-card-summary' }, card.body) : null,
    spec === null ? null : h('div', { className: 'news-card-spec' }, spec),
    h('div', { className: 'news-card-foot' },
      h('button', {
        type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': 'news-ask',
        title: '把这条填进聊天框（不发送）', onClick: ask,
      }, '问问她')));
}
/** 分区卡（learn）：保留轻量行式；news 走 renderNewsCard，不再共用需要注意的 row。 */
function sectionAskText(card, channel) {
  const parts = ['看看这个待办：' + card.title];
  if (typeof card.body === 'string' && card.body !== '') parts.push('备注：' + card.body);
  parts.push('来源：' + (channel === 'learn' ? '桌面观察' : '每日新闻'));
  return parts.join('｜');
}

function renderSectionCard(card, { key, channel }) {
  const h = createEl;
  const isLearn = channel === 'learn';
  const graph = Array.isArray(card.nodes) && card.nodes.length > 0
    ? renderSpec({ items: card.nodes }, null, 'section-' + key)
    : null;
  const button = h('div', { className: 'row-end-btns' },
    h('button', {
      type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': channel + '-ask',
      title: '把这条填进聊天框（不发送）',
      onClick: () => deliverUiPick(sectionAskText(card, channel)),
    }, '问问她'));
  /* 想了解是轻量行：不再套需要注意的 .row--lead（珊瑚底只留给真要处理的事）。 */
  return h('div', { className: 'row' + (isLearn ? '' : ' row--lead'), 'data-dl': 'row', key },
    h('span', { className: 'ico-tile' }, icon(isLearn ? 'i-doc' : 'i-list', 16)),
    h('div', { className: 'row-main' },
      h('div', { className: 'row-top' }, h('h3', { className: 'row-title' }, card.title)),
      typeof card.body === 'string' && card.body !== '' ? h('p', { className: 'row-why' }, card.body) : null,
      graph),
    button === null ? null : h('div', { className: 'row-end' }, button));
}

/** 未完成且 dueAt 早于现在：逾期。completed/dismissed 不提醒。 */
function isOverdueTodo(item, nowMs = Date.now()) {
  const at = Date.parse(item?.dueAt ?? '');
  if (!Number.isFinite(at) || at >= nowMs) return false;
  return item?.status !== 'done' && item?.status !== 'dismissed';
}

/** 逾期多久：按小时/天说人话，不写负数，也不精确到分制造焦虑。 */
function overdueLabelOf(dueAt, nowMs = Date.now()) {
  const at = Date.parse(dueAt ?? '');
  if (!Number.isFinite(at) || at >= nowMs) return '';
  const hours = Math.floor((nowMs - at) / 3_600_000);
  if (hours < 1) return '不到 1 小时';
  if (hours < 24) return hours + ' 小时';
  return Math.floor(hours / 24) + ' 天';
}

function renderTodoRow(item, handlers) {
  const h = createEl;
  const approval = item.lane === 'approval';
  const due = typeof item.dueAt === 'string' ? item.dueAt : '';
  const overdue = isOverdueTodo(item);
  const overdueLabel = overdue ? overdueLabelOf(due) : '';
  const stamp = due === '' || overdue ? '' : '到期 ' + due.slice(5, 16).replace('T', ' ');
  const why = todoWhyOf(item.note);
  const ask = () => {
    if (handlers !== null && handlers !== undefined && typeof handlers.onAsk === 'function') handlers.onAsk(item);
  };
  const ignore = () => {
    if (handlers !== null && handlers !== undefined && typeof handlers.onIgnore === 'function') handlers.onIgnore(item);
  };
  const end = [];
  if (overdue) end.push(h('span', { className: 'row-due row-due--overdue' }, '逾期', h('strong', null, overdueLabel)));
  else if (stamp !== '') end.push(h('span', { className: 'row-due' }, '到期', h('strong', null, due.slice(5, 16).replace('T', ' '))));
  end.push(h('div', { className: 'row-end-btns' },
    h('button', {
      type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': 'todo-ask',
      title: '把这条填进聊天框（不发送）', onClick: ask,
    }, '问问她'),
    h('button', {
      type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': 'todo-ignore',
      title: '不再出现在「需要注意」，不改卡片状态', onClick: ignore,
    }, '忽略')));
  return h('div', { className: 'row row--lead', 'data-dl': 'row', 'data-todo': item.id },
    h('span', { className: 'ico-tile' }, icon(approval ? 'i-check' : item.priority === 'high' ? 'i-warn' : 'i-list', 16)),
    h('div', { className: 'row-main' },
      h('div', { className: 'row-top' },
        overdue ? h('span', { className: 'badge badge--danger' }, '逾期') : null,
        h('span', { className: 'badge ' + (approval ? 'badge--danger' : item.priority === 'high' ? 'badge--warn' : '') },
          approval ? '待批' : item.priority === 'high' ? '要人' : '待办'),
        h('h3', { className: 'row-title' }, item.title)),
      why === '' ? null : h('p', { className: 'row-why' }, why),
      h('div', { className: 'row-meta' },
        h('span', null, item.domain === 'life' ? '生活' : '工作'),
        item.source !== undefined && item.source !== null && item.source.kind === 'persist'
          ? h('span', null, '持久化带来')
          : null)),
    h('div', { className: 'row-end' }, end));
}

/* 卡片上的按钮只做两件事（2026-12-15 主人定）：
   问（把卡片内容填进聊天框，由人决定）与忽略（不再出现，不改状态）。
   **任何改状态的动作都走分区下拉**，不在按钮上。 */
function needDispositionOf() {
  return { label: '忽略', action: 'ignore', title: '这条不再出现在「需要注意」' };
}

/* 统一的问法：看看这个待办：<标题>｜备注：<…>｜分区/来源：<…>；空字段整段不出。 */
function todoColumnLabelOf(item) {
  const known = { col_todo: '待办', col_doing: '进行中', col_persist: '持久化', col_done: '已完成' };
  const id = typeof item.column === 'string' ? item.column : '';
  return known[id] ?? id;
}

function todoAskText(item) {
  const parts = ['看看这个待办：' + item.title];
  const note = todoWhyOf(item.note);
  if (note !== '') parts.push('备注：' + note);
  const where = [item.domain === 'life' ? '生活' : '工作', todoColumnLabelOf(item)]
    .filter((piece) => typeof piece === 'string' && piece !== '').join(' · ');
  if (where !== '') parts.push('分区：' + where);
  return parts.join('｜');
}

/** 卡片正文：新卡片用 agent 写的 body；旧数据（只有 why）退回 why，空字段整段不出。 */
function needBodyOf(item) {
  const body = typeof item?.body === 'string' ? item.body.trim() : '';
  if (body !== '') return body;
  return typeof item?.why === 'string' ? item.why.trim() : '';
}

/** 「问问她」只填不发：注意项与待办同一条格式，内容用卡片的 title + body。 */
function needAskText(item) {
  const parts = ['看看这个待办：' + item.title];
  const body = needBodyOf(item);
  if (body !== '') parts.push('备注：' + body);
  const source = SOURCE_LABEL[item.sourceType] || '来源';
  parts.push('来源：' + source);
  return parts.join('｜');
}

/**
 * 一条「需要注意」卡片（2026-12-19 改革）：agent 写的标题 + 正文，右侧「问问她」「忽略」。
 * 沿用 Today 母版 `.row--lead`（图标 / 徽章+标题 / 正文 / 元信息 / 到期+按钮），不新增颜色。
 * 旧数据只有 title/why 时正文退回 why，照常渲染。
 */
function renderNeedRow(item, handlers, options = {}) {
  const h = createEl;
  const source = SOURCE_LABEL[item.sourceType] || '来源';
  const body = needBodyOf(item);
  const tag = typeof options?.tag === 'string' ? options.tag : '';
  /* 机器引用（ticket:t9 / session:… / assistant:todos.json）不给人看：来源名已经说清；
     只有可读的 evidence（比如发件人）才摆出来，否则退回到期时间。 */
  const evidenceText = typeof item.evidence === 'string' ? item.evidence.trim() : '';
  const readableEvidence = evidenceText !== '' && !/^[A-Za-z][\w.-]*:[^\s]+$/.test(evidenceText) ? evidenceText : '';
  const stamp = readableEvidence !== '' ? readableEvidence : (item.due !== '' ? '到期 ' + clockLabel(item.due) : '');
  const link = item.sourceUrl === ''
    ? null
    : h('a', {
      className: 'btn btn--ghost btn--compact',
      href: item.sourceUrl,
      target: '_blank',
      rel: 'noreferrer noopener',
    }, icon(item.sourceType === 'gmail' ? 'i-ext' : 'i-cal', 13),
    h('span', null, item.sourceType === 'gmail' ? '打开邮件' : '打开日历'));
  const disposition = needDispositionOf();
  const dispose = (action) => {
    if (handlers !== null && handlers !== undefined && typeof handlers.onDispose === 'function') handlers.onDispose(item, action);
  };
  const end = [];
  if (item.due !== '') end.push(h('span', { className: 'row-due' }, '到期', h('strong', null, clockLabel(item.due))));
  end.push(h('div', { className: 'row-end-btns' },
    link,
    h('button', {
      type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': 'need-ask',
      title: '把这条填进聊天框（不发送）',
      onClick: () => deliverUiPick(needAskText(item)),
    }, '问问她'),
    h('button', {
      type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': 'need-dispose',
      'data-action': disposition.action, title: disposition.title,
      onClick: () => dispose(disposition.action),
    }, disposition.label)));
  const tone = item.severity === 'high' ? 'badge--danger' : item.severity === 'normal' ? 'badge--warn' : '';
  /* 只有真要人动手（高危 / 48 小时内）才铺珊瑚底；留意级用普通行。
     整组都铺底色会把一屏染成一大块粉，分出轻重才是这张卡要传达的东西。 */
  const lead = item.severity === 'high' || tag !== '';
  return h('div', { className: 'row' + (lead ? ' row--lead' : ''), 'data-dl': 'row', 'data-need': item.key },
    h('span', { className: 'ico-tile' }, icon(SOURCE_ICON[item.sourceType] || 'i-doc', 16)),
    h('div', { className: 'row-main' },
      h('div', { className: 'row-top' },
        h('span', { className: 'badge ' + tone }, SEVERITY_LABEL[item.severity] || '要人'),
        tag === '' ? null : h('span', { className: 'badge badge--warn' }, tag),
        h('h3', { className: 'row-title', 'data-dl': 'need-title' }, item.title)),
      body === '' ? null : h('p', { className: 'row-why', 'data-dl': 'need-body' }, body),
      h('div', { className: 'row-meta' },
        h('span', null, source),
        stamp === '' ? null : h('span', null, stamp))),
    end.length === 0 ? null : h('div', { className: 'row-end' }, end));
}

/* 来源 → 母版 sprite 图标：认不出来的来源用中性文档图标，不编新图标。 */
const SOURCE_ICON = {
  gmail: 'i-mail',
  calendar: 'i-cal',
  todolist: 'i-list',
  tickets: 'i-ticket',
  proposals: 'i-doc',
  schedules: 'i-clock',
  todos: 'i-check',
  assistantTodos: 'i-check',
  goals: 'i-goal',
  agent: 'i-spark',
};

/**
 * 「她的简报」：简报头 + 时间线 + 更早的记录。
 * 时间线的重复单元是 `ul.tl > li`（time + span(b 标题 + 摘要 + 为什么推给你/依据)）；
 * 历史按天一行，点一行切到那天。没有可写的东西时只说一句空态。
 */
function briefTree({ brief, data, now, histOpen, onToggleHist, onDate, onOpenCalendar }) {
  const h = createEl;
  const digest = brief === null ? [] : brief.digest;
  const stampValue = brief === null ? null : (brief.digestRanAt === null ? brief.ranAt : brief.digestRanAt);
  const stamp = stampValue === null ? '' : clockLabel(stampValue).slice(-5);
  const items = [];
  /* 先「她写的」后「推荐」：worker 的卡与简报推荐共用同一条时间线。 */
  const cards = Array.isArray(data.cards) ? data.cards : [];
  for (const [index, card] of cards.entries()) {
    items.push(h('li', { key: 'card-' + index },
      h('time', null, stamp),
      h('span', null,
        h('b', null, card.title),
        card.body === '' ? null : h('span', { className: 'mut' }, card.body),
        Array.isArray(card.nodes) && card.nodes.length > 0
          ? renderSpec({ items: card.nodes }, null, 'brief-card-' + index)
          : null)));
  }
  for (const [index, item] of digest.entries()) {
    const why = [];
    if (typeof item.why === 'string' && item.why !== '') why.push('为什么推给你：' + item.why);
    if (item.basis !== null && typeof item.basis === 'object' && item.basis.text !== '') why.push('依据：' + item.basis.text);
    items.push(h('li', { key: 'digest-' + index },
      h('time', null, stamp),
      h('span', null,
        h('b', null, h('a', {
          className: 'insight-link',
          href: item.url,
          target: '_blank',
          rel: 'noreferrer noopener',
        }, item.title)),
        typeof item.summary === 'string' && item.summary !== '' ? h('span', { className: 'mut' }, item.summary) : null,
        why.length === 0 ? null : h('span', { className: 'mut' }, why.join(' · ')))));
  }
  /* 空态分四档说真话：没梳理过 / 简报跑过但推荐没生成 / 生成了但没值得推的 / 按 stats 说清楚。 */
  const emptyText = brief === null
    ? TODAY_EMPTY_TEXT
    : (brief.digestRanAt === null
      ? '还没有生成推荐，点上面的「生成简报」。'
      : (brief.digestStats === null ? '今天没有值得推荐的。' : emptyDigestText(brief)));
  const head = h('div', { className: 'brief-head' },
    h('strong', null, dayHeading(data.date, now)),
    h('span', { id: 'brief-time' }, stampValue === null ? '还没生成' : clockLabel(stampValue)),
    /* D4：头行固定写「她写的 N 张 · 推荐 M 条」，没卡也写 0 张。 */
    h('span', { className: 'brief-tag' }, '她写的 ' + cards.length + ' 张 · 推荐 ' + digest.length + ' 条'));
  const body = h('div', { className: 'brief-body' },
    brief !== null && brief.digestError !== null
      ? h('div', { className: 'badge badge--danger' }, '简报生成失败：' + brief.digestError)
      : null,
    items.length === 0
      ? h('div', { className: 'empty-state' }, emptyText)
      : h('ul', { className: 'tl' }, items));
  return [head, body];
}

/* 折叠记忆与日期算术：两个纯函数，读不到环境就给默认值，不抛。 */
const DAY_FOLD_KEY = 'dl.day.collapse.';

function readDayFold(id) {
  try {
    return window.localStorage.getItem(DAY_FOLD_KEY + id) === '1';
  } catch {
    return false;
  }
}

function writeDayFold(id, folded) {
  try {
    window.localStorage.setItem(DAY_FOLD_KEY + id, folded ? '1' : '0');
  } catch {
    /* 存不了就算了：折叠是偏好，不是数据 */
  }
}

/* 窄宽度下「对话 / 台账」停在哪：偏好，不是数据，读不到就给 chat。 */
const PANE_KEY = 'dl.pane';

function readPane() {
  try {
    return window.localStorage.getItem(PANE_KEY) === 'ledger' ? 'ledger' : 'chat';
  } catch {
    return 'chat';
  }
}

function writePane(pane) {
  try {
    window.localStorage.setItem(PANE_KEY, pane);
  } catch {
    /* 存不了就算了 */
  }
}

/* 左右分栏比例：默认 50/50，拖分隔条后记在本地；窄栏不读它（单列由容器查询接管）。 */
const CHAT_RATIO_KEY = 'dl.split.ratio';
const CHAT_RATIO_MIN = 0.3;
const CHAT_RATIO_MAX = 0.75;

function readChatRatio() {
  try {
    const value = Number(window.localStorage.getItem(CHAT_RATIO_KEY));
    return Number.isFinite(value) && value >= CHAT_RATIO_MIN && value <= CHAT_RATIO_MAX ? value : 0.5;
  } catch {
    return 0.5;
  }
}

function writeChatRatio(value) {
  try {
    window.localStorage.setItem(CHAT_RATIO_KEY, String(value));
  } catch {
    /* 存不了就按这次拖的算，下次回到 50/50。 */
  }
}

function clampChatRatio(value) {
  return Math.min(Math.max(value, CHAT_RATIO_MIN), CHAT_RATIO_MAX);
}

/** 'YYYY-MM-DD' ± n 天 → 'YYYY-MM-DD'；认不出来的日期按今天算，不返回空串。 */
function shiftDay(date, delta) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof date === 'string' ? date : '');
  const base = match === null
    ? new Date()
    : new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  base.setDate(base.getDate() + delta);
  return todayKey(base);
}

/**
 * 忽略键命中：新卡片 key 是 `attention:<ref>`，旧忽略清单里存的是 `<ref>`（如 `ticket:t1`），
 * 两种都认，升级后之前点过忽略的条目不会重新冒出来。
 * @param {Set<string>} keys 被忽略的 key 集合。
 * @param {string} key 条目的 key。
 * @returns {boolean}
 */
function ignoredHit(keys, key) {
  if (typeof key !== 'string' || key === '') return false;
  if (keys.has(key)) return true;
  return key.startsWith('attention:') && keys.has(key.slice('attention:'.length));
}

/**
 * 把「需要注意」按到期时间劈成两堆：已到期/没写到期时间的留在原处，
 * 未来 48 小时内到期的单独成区。窗口与宿主 sources.js 的 48 小时一致；
 * `due` 认不出来的一律留在原处，不猜它「快到了」。
 */
function attentionSplit(brief, now) {
  const at = now instanceof Date ? now.getTime() : Date.now();
  const limit = at + 48 * 60 * 60 * 1000;
  const stay = [];
  const soon = [];
  for (const item of (brief === null || brief === undefined ? [] : brief.attention)) {
    const due = typeof item.due === 'string' ? Date.parse(item.due) : NaN;
    if (Number.isFinite(due) && due > at && due <= limit) soon.push(item);
    else stay.push(item);
  }
  return { stay, soon };
}

/**
 * 空推荐要说清「查了没有」：搜索几条、用了哪些主题，全部来自 worker 的 stats。
 * @param {object|null} brief `briefOf` 的结果。
 * @returns {string} 空推荐区的说明。
 */
function emptyDigestText(brief) {
  const stats = brief === null || brief === undefined ? null : brief.digestStats;
  if (stats === null || typeof stats !== 'object') return '没有找到合适的推荐。';
  const topics = Array.isArray(stats.topics) && stats.topics.length > 0 ? ' · 主题：' + stats.topics.join('、') : '';
  return '今天没有值得推荐的（搜索 ' + stats.web + ' 条）' + topics;
}

const SEVERITY_LABEL = { high: '要人', normal: '留意', low: '有空再看' };
const SOURCE_LABEL = {
  gmail: 'Gmail',
  calendar: 'Google Calendar',
  todolist: 'TODOLIST',
  tickets: '工单',
  proposals: '提案',
  schedules: '定时',
  todos: '会话待办',
  assistantTodos: '待办',
  goals: '会话目标',
  agent: 'Diva 提醒',
};

/** ISO 时刻 → 本地 `HH:mm`；认不出来就原样截断，不编时间。 */
function clockLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value.slice(0, 16) : '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return month + '-' + day + ' ' + hour + ':' + minute;
}

/* 悄悄话页在下面「个人助手 · 悄悄话页」一节，与工作页同一套接入格式。 */

/* ── 个人助手：配置面板与三个接口 ────────────────────────────────────────────

   宿主半边（`index.js` + `job.js`）暴露四条：读/写配置、读状态、立刻扫一次。
   面板只做两件事——把配置摊开给人改、把状态如实说出来。它不猜、不补默认值：
   读不到就写「读不到」，保存失败就逐条列 `problems`。 */

const CONFIG_API = '/dsh-daily/api/config';
const STATUS_API = '/dsh-daily/api/status';
const RUN_API = '/dsh-daily/api/run';

async function requestJson(url, options) {
  const scope = typeof window === 'undefined' ? null : window;
  if (scope === null || typeof scope.fetch !== 'function') return null;
  try {
    const init = options === undefined ? { headers: { accept: 'application/json' }, cache: 'no-store' } : options;
    const reply = await scope.fetch(url, init);
    if (!reply || typeof reply.json !== 'function') return null;
    const body = await reply.json();
    if (body === null || typeof body !== 'object') return null;
    return { status: reply.ok === true ? 200 : Number(reply.status) || 500, body };
  } catch {
    return null;
  }
}

async function fetchAssistantState() {
  const [configReply, statusReply] = await Promise.all([
    requestJson(CONFIG_API),
    requestJson(STATUS_API),
  ]);
  if (configReply === null && statusReply === null) return null;
  return {
    config: configReply !== null && configReply.body.ok === true ? configReply.body.config : null,
    problems: configReply !== null && Array.isArray(configReply.body.problems) ? configReply.body.problems : [],
    present: configReply !== null && configReply.body.present === true,
    status: statusReply !== null && statusReply.body.ok === true ? statusReply.body.status : null,
    memory: statusReply !== null && statusReply.body.ok === true ? statusReply.body.memory : null,
  };
}

async function fetchAssistantStatus() {
  const reply = await requestJson(STATUS_API);
  if (reply === null || reply.body.ok !== true) return null;
  return { status: reply.body.status, memory: reply.body.memory };
}

/** 保存配置：`ok:false` 时把宿主的 `problems` 原样带回来。 */
async function saveAssistantConfig(config) {
  const reply = await requestJson(CONFIG_API, {
    method: 'PUT',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(config),
    cache: 'no-store',
  });
  if (reply === null) return null;
  const body = reply.body;
  if (body.ok === true) return { ok: true, config: body.config, problems: [] };
  return { ok: false, problems: Array.isArray(body.problems) ? body.problems : [String(body.message ?? '保存失败')] };
}

/** 手动跑一次扫描。`ok:false` 的 `skipped` 要说清楚原因（忙/禁用/暂停）。 */
async function runScanOnce(kind = 'scan') {
  const reply = await requestJson(RUN_API, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ kind }),
    cache: 'no-store',
  });
  if (reply === null) return null;
  const body = reply.body;
  if (body.ok === true) return {
    ok: true, attention: Number(body.attention) || 0, warnings: Number(body.warnings) || 0, digest: Number(body.digest) || 0,
    dispatched: body.dispatched === true, message: typeof body.message === 'string' ? body.message : '',
  };
  if (typeof body.skipped === 'string') return { ok: false, skipped: body.message ?? body.skipped };
  return { ok: false, skipped: String(body.message ?? 'HTTP ' + reply.status) };
}

const PANEL_SOURCES = [
  { id: 'tickets', label: '等你的工单', hint: '上游判为 person' },
  { id: 'proposals', label: '待验证/待发布的提案', hint: '最新版本' },
  { id: 'schedules', label: '定时任务', hint: '48 小时内到期' },
  { id: 'goals', label: '进行中的目标', hint: '默认关闭' },
];

function statusPill(status) {
  if (status === null) return { tone: 'danger', text: '读不到状态' };
  if (status.paused === true) return { tone: 'danger', text: '已暂停' };
  if (status.enabled === false) return { tone: 'warn', text: '已关闭' };
  if (Number(status.consecutiveFailures) > 0) return { tone: 'warn', text: '上次失败' };
  return { tone: 'ok', text: '运行中' };
}

/* 面板要自己带样式：`<style data-plugin="dsh-daily">` 只挂在 DailyPage 的返回里，
   同一个插件的另一个主面板（这个）不会连带渲染它，于是整页裸奔成浏览器默认样式。
   所以这里也带一份同一份 CSS；`--dl-*` 变量定义在 `.dl` 上，根元素必须同时挂 `dl`，
   `.dl-assist` 才有画布色、发丝线和字号。 */
function AssistantShell(h, children) {
  /* 个人助手是另一个主面板，日常那棵树里的 sprite 母版它拿不到：
     不在这里挂一份，失败态 `.ico-tile` 的警告图标就是空的。 */
  return h('div', { className: 'dl' },
    h(Sprite, null),
    h('div', { className: 'dl-assist' }, h('div', { className: 'dl-assist-inner' }, children)),
    h('style', { 'data-plugin': 'dsh-daily' }, CSS));
}

/* 一节 = 母版 sec-group 语法：.sec-group[id] > .sec(h2 + .sec-count) + .panel。
   与 Today / 工作 / 任务 的 `SecGroup` 同构（`data-dl="sec"` 在 `.sec` 头行上、
   计数在 `.sec-count[data-dl="sec-count"]`、`id` 只给 `.sec-group`），
   差别只有一条：这里不挂折叠键——设置页的节折起来会持久化到 localStorage，
   下次进来设置就「消失」了，代价大于收益。
   `countText` 只放**真算得出来**的数字；算不出的给状态词，不编。 */
function assistSection(h, id, title, countText, children) {
  return h('div', { className: 'sec-group', id: 'group-' + id },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, title),
      h('span', { className: 'sec-count', id: id + '-count', 'data-dl': 'sec-count' }, countText)),
    h('div', { className: 'panel', id: 'sec-' + id }, ...children));
}

const WATCH_CLASS_LABEL = { notify: '说给你听', action: '要做/拍板', fact: '沉淀', drop: '丢掉' };
const WATCH_CLASS_TONE = { notify: 'accent', action: 'warn', fact: 'ok', drop: 'plain' };
const WATCH_CHANGE_LABEL = { add: '新增', update: '更新', remove: '移出' };
const WATCH_CHANGE_TONE = { add: 'ok', update: 'accent', remove: 'plain' };

/** 「她注意到的事实」= 副手整理后的 fact 变化（只读）；原始 shadow 行收在默认折叠的调试区。 */
function WatchShadowView() {
  const { createElement: h } = useReact();
  const { view, refresh } = useAssistPage(fetchWatchShadow);
  const rows = view.state === 'ready' && view.data !== null ? view.data.rows : [];
  const changes = rows.flatMap((row) => (Array.isArray(row.facts) ? row.facts : []).map((change) => ({ row, change })));
  const loading = view.state === 'loading';
  const failed = view.state === 'failed';
  const modeText = view.state === 'ready' && view.data !== null && view.data.mode === 'observe'
    ? '观察期 · 还剩 ' + view.data.daysLeft + ' 天'
    : '';
  const countText = (loading ? '读取中' : failed ? '没读到' : changes.length + ' 条变化')
    + (modeText === '' ? '' : ' · ' + modeText);
  const rawUnit = (row, index) => h('div', {
    key: 'watch-' + index, className: 'watch-row', 'data-dl': 'watch-shadow', 'data-class': row.class,
  },
  h('div', { className: 'watch-head' },
    h('span', { className: 'badge badge--' + (WATCH_CLASS_TONE[row.class] || 'plain') }, WATCH_CLASS_LABEL[row.class] || row.class),
    h('h3', { className: 'watch-title' }, row.title)),
  [row.source, row.ref].some(Boolean)
    ? h('p', { className: 'watch-source' }, [row.source, row.ref].filter(Boolean).join(' · '))
    : null,
  row.reason === '' ? null : h('p', { className: 'watch-reason' }, row.reason),
  h('p', { className: 'watch-meta' },
    [clockLabel(row.at), row.confidence === null ? '' : '置信 ' + Math.round(row.confidence * 100) + '%'].filter(Boolean).join(' · ')));
  const changeUnit = ({ row, change }, index) => h('div', {
    key: 'change-' + index, className: 'watch-row', 'data-dl': 'watch-change', 'data-op': change.op,
  },
  h('div', { className: 'watch-head' },
    h('span', { className: 'badge badge--' + (WATCH_CHANGE_TONE[change.op] || 'plain') }, WATCH_CHANGE_LABEL[change.op] || change.op),
    h('h3', { className: 'watch-title' }, change.statement)),
  h('p', { className: 'watch-meta' },
    [factSourceLabel({ kind: row.source, ref: row.ref }), clockLabel(row.at)].filter(Boolean).join(' · ')));
  const rawDebug = rows.length === 0 ? null : h('details', { className: 'watch-debug', 'data-dl': 'watch-raw' },
    h('summary', null, '原始观察 ' + rows.length + ' 条（调试）'),
    h('div', { className: 'watch-list' }, rows.map(rawUnit)));
  const content = [
    changes.length === 0
      ? h('p', { className: 'dl-assist-hint' }, '她还没有整理出关于你的事实。')
      : h('div', { className: 'watch-list' }, changes.map(changeUnit)),
    rawDebug,
  ].filter(Boolean);
  return h('div', { key: 'watch-shadow-group', className: 'sec-group' },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, '她注意到的事实'),
      h('span', { className: 'sec-count', 'data-dl': 'sec-count' }, countText),
      h('div', { className: 'sec-end' }, h('button', {
        type: 'button', className: 'btn btn--ghost btn--compact', id: 'btn-watch-refresh',
        disabled: loading, onClick: refresh,
      }, loading ? '读取中…' : '刷新'))),
    paneBody(h, {
      view, empty: changes.length === 0 && rows.length === 0, onRetry: refresh,
      emptyText: '她还没有整理出关于你的事实。',
      panelId: 'watch-shadow-panel',
      children: content,
    }));
}

function AssistantPage() {
  const { useState, useEffect, useRef } = useReact();
  const [data, setData] = useState({ state: 'loading', config: null, problems: [], present: false, status: null, memory: null });
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState(null);
  const [problems, setProblems] = useState([]);
  /* 悄悄话 2026-12-10 从日常搬进来，追溯也跟着进来（它只从悄悄话行打开）。
     与下面三条 early return 无关，所以 hook 必须留在最顶层。 */
  const [trace, setTrace] = useState(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const bundle = await fetchAssistantState();
      if (!alive) return;
      if (bundle === null) {
        setData((previous) => ({ ...previous, state: 'failed' }));
        return;
      }
      setData({ state: 'ready', ...bundle });
      setProblems(bundle.problems);
      if (!dirtyRef.current) {
        setDraft(bundle.config);
        setDirty(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let live = true;
    const timer = setInterval(async () => {
      const fresh = await fetchAssistantStatus();
      if (live && fresh) setData((previous) => ({ ...previous, status: fresh.status, memory: fresh.memory }));
    }, 15000);
    return () => { live = false; clearInterval(timer); };
  }, []);

  const change = (mutate) => {
    setDraft((previous) => {
      if (previous === null) return previous;
      const next = JSON.parse(JSON.stringify(previous));
      mutate(next);
      return next;
    });
    dirtyRef.current = true;
    setDirty(true);
    setMessage(null);
  };

  const save = async () => {
    if (draft === null || saving) return;
    setSaving(true);
    const result = await saveAssistantConfig(draft);
    setSaving(false);
    if (result === null) {
      setMessage({ tone: 'bad', text: '保存失败：宿主没响应。' });
      return;
    }
    if (!result.ok) {
      setProblems(result.problems);
      setMessage({ tone: 'bad', text: '没有保存：' + result.problems.length + ' 处需要改。' });
      return;
    }
    setProblems([]);
    setDirty(false);
    dirtyRef.current = false;
    setDraft(result.config);
    setData((previous) => ({ ...previous, config: result.config, present: true }));
    setMessage({ tone: 'ok', text: '已保存，设置已生效。' });
    const fresh = await fetchAssistantStatus();
    if (fresh) setData((previous) => ({ ...previous, status: fresh.status, memory: fresh.memory }));
  };

  const scan = async (kind = 'scan') => {
    if (scanning) return;
    setScanning(true);
    const result = await runScanOnce(kind);
    setScanning(false);
    if (result === null) {
      setMessage({ tone: 'bad', text: '没能触发：宿主没响应。' });
      return;
    }
    if (!result.ok) {
      setMessage({ tone: 'bad', text: '这次没跑：' + String(result.skipped) + '。' });
      return;
    }
    if (result.dispatched === true) {
      setMessage({ tone: 'ok', text: result.message !== '' ? result.message : '已派给 agent，完成后主会话会通知你。' });
      const fresh = await fetchAssistantStatus();
      if (fresh !== null) setData((previous) => ({ ...previous, status: fresh.status, memory: fresh.memory }));
      return;
    }
    setMessage({ tone: 'ok', text: kind === 'digest' ? '已生成 ' + result.digest + ' 条推荐。' : '梳理完成：' + result.attention + ' 条需要注意，' + result.warnings + ' 条源告警。' });
    const fresh = await fetchAssistantStatus();
    if (fresh !== null) setData((previous) => ({ ...previous, status: fresh.status, memory: fresh.memory }));
  };

  const h = createEl;
  const status = data.status;
  const pill = statusPill(status);
  const config = draft;

  /* 悄悄话（2026-12-10 从「日常 › 悄悄话」整页搬来）：同一份 `WhisperView`，数据仍走
     `/dsh-assistant/api/whispers`。**它不依赖 dsh-daily 的 config**，所以三个分支都挂——
     配置读不到时也照常能看、能决定，不跟着一起消失。 */
  const watchBlock = h(WatchShadowView);
  const traceLayer = trace === null
    ? null
    : h(TracePanel, { key: trace.type + ':' + trace.id, entry: trace, onClose: () => setTrace(null) });
  /* 追溯是浮层，挂在 `.dl` 里才取得到 token；三个分支共用这一个出口。 */
  const shell = (children) => AssistantShell(h, [...children, traceLayer]);

  if (data.state === 'loading') {
    return shell([
      h('div', { className: 'dl-assist-head' }, h('span', { className: 'dl-assist-title' }, '个人助手')),
      h('p', { className: 'dl-assist-hint' }, '正在读配置…'),
      watchBlock,
    ]);
  }
  if (config === null) {
    return shell([
      h('div', { className: 'dl-assist-head' },
        h('span', { className: 'dl-assist-title' }, '个人助手'),
        h('span', { className: 'dl-assist-pill', 'data-tone': 'danger' }, '读不到配置')),
      assistSection(h, 'fallback', '宿主没把配置交出来', '读不到配置', [
        h('p', { className: 'dl-assist-hint' }, '可能是 dsh-daily 的宿主半边没起来，或 DSH_HOME 里还没有 daily 目录。刷新页面再试一次。'),
        h('p', { className: 'dl-assist-hint' }, '每天自动梳理是靠宿主跑的；面板读不到配置时，它也不会替你猜默认值。')
      ]),
      watchBlock,
    ]);
  }

  const sources = config.attention.sources;
  /* 数据源里真开着几路（直接数 PANEL_SOURCES，不另立一份清单）。 */
  const sourcesOn = PANEL_SOURCES.filter((source) => sources[source.id] === true).length;
  const field = (label, control, hint) => h('label', { className: 'dl-assist-field' },
    h('span', null, label),
    control,
    hint === undefined ? null : h('span', { className: 'dl-assist-hint' }, hint));
  /* 受控输入要用 onChange：只挂 onInput 时 React 把它当成没有变更回调，
     警告并渲染成只读字段——数字框点了没反应。文本域同理。 */
  const numberInput = (value, onInput, min, max) => h('input', {
    type: 'number', min, max, value: String(value),
    onChange: (event) => onInput(Number(event.target.value)),
  });

  return shell([
    h('div', { className: 'dl-assist-head' },
      h('span', { className: 'dl-assist-title' }, '个人助手'),
      h('span', { className: 'dl-assist-sub' }, '管理每日简报和后台运行'),
      h('span', { className: 'dl-assist-pill', 'data-tone': pill.tone }, pill.text)),

      message === null ? null : h('p', { className: 'dl-assist-msg', 'data-tone': message.tone }, message.text),
      problems.length === 0 ? null : h('ul', { className: 'dl-assist-problems' }, problems.map((problem, index) => h('li', { key: 'p' + index }, problem))),

      /* 总览 */
      assistSection(h, 'overview', '总览', config.enabled === true ? '已开启' : '已关闭', [
        h('div', { className: 'dl-assist-row' },
          h('label', { className: 'dl-assist-check' },
            h('input', {
              type: 'checkbox',
              checked: config.enabled === true,
              onChange: (event) => change((next) => { next.enabled = event.target.checked; }),
            }),
            h('span', null, '开着（关掉只是不自动跑，配置都还在）'))),
        h('p', { className: 'dl-assist-hint' },
          status === null
            ? '状态读不到。'
            : '上次扫描：' + (status.lastScanAt ? clockLabel(status.lastScanAt) : '还没扫过')
              + '｜下次：' + (status.nextScanAt ? clockLabel(status.nextScanAt) : '马上')
              + (Number(status.consecutiveFailures) > 0 ? '｜连续失败 ' + status.consecutiveFailures + ' 次' : '')),
        status !== null && status.lastError ? h('p', { className: 'dl-assist-msg', 'data-tone': 'bad' }, '上次失败：' + status.lastError) : null,
        h('div', { className: 'dl-assist-actions' },
          h('button', { type: 'button', className: 'dl-btn', onClick: () => scan(), disabled: scanning }, scanning ? '正在运行…' : '立即扫描一次'),
          h('button', { type: 'button', className: 'dl-btn dl-btn--ghost', onClick: () => scan('digest'), disabled: scanning || dirty }, '生成推荐'),
          h('button', { type: 'button', className: 'dl-btn dl-btn--ghost', onClick: save, disabled: saving || !dirty }, saving ? '保存中…' : (dirty ? '保存修改' : '没有改动')),
          h('span', { className: 'dl-assist-hint' }, data.present ? '' : '还没有配置文件，保存后生成'))
      ]),

      /* 悄悄话（2026-12-10 从日常整页搬来）：放在总览之后、了解用户之前——
         它是这一页唯一「要你决定」的块，别埋到只读的记忆诊断后面。 */
      watchBlock,

      /* 每日任务 */
      assistSection(h, 'schedule', '每日任务', '每 ' + config.attention.everyMinutes + ' 分钟 · ' + config.digest.at, [
        h('div', { className: 'dl-assist-grid' },
          field('扫描间隔（分钟）', numberInput(config.attention.everyMinutes, (value) => change((next) => { next.attention.everyMinutes = value; }), 5, 240), '5–240，保存后下一次 tick 生效'),
          field('每日简报时刻', h('input', {
            type: 'time', value: config.digest.at,
            onChange: (event) => change((next) => { next.digest.at = event.target.value; }),
          })),
          field('简报的日子', h('select', {
            value: config.digest.days,
            onChange: (event) => change((next) => { next.digest.days = event.target.value; }),
          }, h('option', { value: 'daily' }, '每天'), h('option', { value: 'weekdays' }, '工作日'))),
          field('错过怎么处理', h('select', {
            value: config.digest.missed,
            onChange: (event) => change((next) => { next.digest.missed = event.target.value; }),
          }, h('option', { value: 'skip' }, '跳过，不补'), h('option', { value: 'run-on-start' }, '启动时补跑'))),
          field('每天几条', numberInput(config.digest.maxItems, (value) => change((next) => { next.digest.maxItems = value; }), 3, 20), '3–20'),
          field('语言', h('select', {
            value: config.digest.language,
            onChange: (event) => change((next) => { next.digest.language = event.target.value; }),
          }, h('option', { value: 'zh' }, '中文'), h('option', { value: 'en' }, 'English'))))
      ]),

      /* 偏好 */
      assistSection(h, 'prefs', '内容偏好', config.digest.topics.length + ' 个主题', [
        field('兴趣主题（一行一条，建议 3–5 条）', h('textarea', {
          value: config.digest.topics.join('\n'),
          onChange: (event) => change((next) => {
            next.digest.topics = String(event.target.value).split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
          }),
        }, null), '用于检索公开网页并生成每日推荐'),
        h('div', { className: 'dl-assist-grid' },
          field('简报长度', h('select', {
            value: config.digest.length,
            onChange: (event) => change((next) => { next.digest.length = event.target.value; }),
          }, h('option', { value: 'short' }, '短（3–5 条）'), h('option', { value: 'normal' }, '中（8 条）'))))
      ]),

      /* 数据源 */
      assistSection(h, 'sources', '数据源', sourcesOn + '/' + PANEL_SOURCES.length + ' 路', [
        h('p', { className: 'dl-assist-hint' }, '数据源都只读、都不经过模型；关掉哪一路，它就不会出现在「需要注意」里。'),
        h('div', { className: 'dl-assist-checks' },
          PANEL_SOURCES.map((source) => h('label', { key: source.id, className: 'dl-assist-check' },
            h('input', {
              type: 'checkbox',
              checked: sources[source.id] === true,
              onChange: (event) => change((next) => { next.attention.sources[source.id] = event.target.checked; }),
            }),
            h('span', null, source.label),
            h('small', null, source.hint))))
      ]),

      /* 失败与保留 */
      assistSection(h, 'failure', '失败与保留', '连败 ' + config.failure.maxConsecutive + ' 次暂停', [
        h('div', { className: 'dl-assist-grid' },
          field('连续失败几次自动暂停', numberInput(config.failure.maxConsecutive, (value) => change((next) => { next.failure.maxConsecutive = value; }), 1, 10), '不重试；暂停后要手动回来'),
          field('产物保留天数', numberInput(config.retentionDays, (value) => change((next) => { next.retentionDays = value; }), 1, 365), '只删 daily/ 里过期的日期文件'))
      ]),

      /* 记忆：只读 */
      assistSection(h, 'memory', '记忆（只读）', data.memory && data.memory.cards !== null ? data.memory.cards + ' 张卡' : '读不到', [
        h('div', { className: 'dl-assist-mem' },
          h('div', null,
            h('b', null, data.memory && data.memory.cards !== null ? String(data.memory.cards) : '—'),
            h('span', null, '记忆卡条数')),
          h('div', null,
            h('b', null, data.memory && data.memory.lastRecapAt ? clockLabel(data.memory.lastRecapAt) : '—'),
            h('span', null, '最近一次 recap')),
          h('div', null,
            h('b', null, data.memory === null || data.memory.recallInjectionEnabled === null || data.memory.recallInjectionEnabled === undefined
              ? '—'
              : (data.memory.recallInjectionEnabled ? '开' : '关')),
            h('span', null, '自动召回'))),
        h('p', { className: 'dl-assist-hint' }, '这三项由记忆与记忆宫殿各自掌管；这里只显示，改要去各自的面板。')
      ]),
  ]);
}

/* 一枚罗盘：外圈 + 指针。与咖啡杯同一画法，16px 时线条粗细一致。 */
function AssistantIcon(props) {
  const size = props && props.size ? props.size : 16;
  const { createElement: h } = useReact();
  return h('svg', {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  h('circle', { cx: 12, cy: 12, r: 9 }),
  h('path', { d: 'M15.5 8.5 13 13l-4.5 2.5L11 11z' }));
}

/* ── 个人助手 · 任务页：`/dsh-assistant/api` 的接入格式（E4/E5/E6 照抄这五段） ──

   这一页是后续三页的样板。给同一文件里再加一页，只做这五件事：

   1. **传输** `assistCall(path, body?)`：GET 读、POST 派动作。它只回两种形状——
      `{ok:true, body}` 或 `{ok:false, status, code, message}`，永不抛异常。
      浏览器没连上宿主也走 `{ok:false, code:'no_host'}`，页面因此不用写 try/catch。
   2. **读取** `useAssistPage(load)`：只回三态 `loading / ready / failed` 与 `refresh()`。
      `load()` 回的就是宿主投影，页面不缓存、不补默认值；宿主说没有才是空。
   3. **骨架** `paneBody`（S5 起）：三张脸 = 读取中骨架 / 读不到（`.row--lead` + 重试）/
      空态。空态（宿主回了空列表）与失败态（宿主没响应 / `ok:false`）长得不一样、
      文案也不一样，不许混成一句。S8 起追溯面板也走这一份，旧的三张脸外壳已退场。
   4. **投影** `scheduleRowsOf(body)`：白名单取字段。契约不符（没有 `schedules` 数组）
      算失败，不算空——不拿空数组冒充「还没有安排」。
   5. **动作** `scheduleActionsOf(row)` 决定渲染哪几个按钮（不支持的**不渲染**，不是
      disabled 摆着），`scheduleCommand()` 拼 POST 体，失败把 `code/message` 落在行上。

   数据只在读取时存在组件的 state 里，不写盘、不碰 ActMem。 */

const ASSIST_API = '/dsh-assistant/api';
const DAILY_API = '/dsh-daily/api';

/** GET/POST 一个宿主接口。永远返回结果对象，不抛。
    `base` 分两个前缀：助手投影走 `/dsh-assistant/api`，日常自己的看板走
    `/dsh-daily/api`；信封与错误形状两边同一套，所以只留一个实现。 */
async function apiCall(base, path, body) {
  const scope = typeof window === 'undefined' ? null : window;
  if (scope === null || typeof scope.fetch !== 'function') {
    return { ok: false, status: 0, code: 'no_host', message: '宿主没有响应：这个页面没连到宿主。' };
  }
  const init = body === undefined
    ? { method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store' }
    : { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' };
  let reply;
  try {
    reply = await scope.fetch(base + path, init);
  } catch {
    return { ok: false, status: 0, code: 'unreachable', message: '宿主没响应或接口不可达。' };
  }
  let payload = null;
  try {
    payload = typeof reply.json === 'function' ? await reply.json() : null;
  } catch {
    payload = null;
  }
  const status = Number(reply.status) || 0;
  if (reply.ok === true && payload !== null && typeof payload === 'object' && payload.ok === true) {
    return { ok: true, status, body: payload };
  }
  const code = payload !== null && typeof payload === 'object' && typeof payload.code === 'string' && payload.code !== ''
    ? payload.code
    : 'bad_response';
  const message = payload !== null && typeof payload === 'object' && typeof payload.message === 'string' && payload.message !== ''
    ? payload.message
    : 'HTTP ' + status;
  return { ok: false, status, code, message };
}

const assistCall = (path, body) => apiCall(ASSIST_API, path, body);
const dailyCall = (path, body) => apiCall(DAILY_API, path, body);

/** 三态读取：组件每次挂载、每次 refresh 都重新问宿主。 */
function useAssistPage(load) {
  const { useState, useEffect } = useReact();
  const [view, setView] = useState({ state: 'loading', data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setView((previous) => (previous.data === null
      ? { state: 'loading', data: null, error: null }
      : { state: 'ready', data: previous.data, error: null }));
    (async () => {
      const next = await load();
      if (alive) setView(next);
    })();
    return () => { alive = false; };
  }, [attempt]);
  return { view, refresh: () => setAttempt((value) => value + 1) };
}

/* 四页共用的「三张脸」：读取中 / 读不到 / 空 / 内容。S5/S6/S7 的每个
   `.pane-stack` 都走这里，免得三处各写一套骨架与失败块。
   失败态与 Today 的失败块同形（`.row--lead` + `badge--danger` + 重试），但语义不同：
   那一处是「注意到了」，这一处是「读不到」；同一形状、不同落点，不抽公共件。 */
function paneBody(h, options) {
  /* options 兜底了 null，view 也必须兜：三个调用点里漏传 view 就是整页白屏。 */
  const { view = { state: '' }, empty, emptyText, onRetry, panelId = '', children } = options ?? {};
  /* `panelId`：这一栈要一个常驻的 `.panel#<id>` 挂点（工作页三节要被 S6/S7 认出来），
     三张脸都套同一个框；不传就是 S4 的原样（骨架/失败自带框，空态与内容裸着）。 */
  const inPanel = (content) => (panelId === '' ? content : h('div', { className: 'panel', id: panelId }, content));
  if (view.state === 'loading') {
    /* 两条骨架，不摆空态：还没读完就摆空态等于告诉人「今天没有」。 */
    const skel = (index) => h('div', {
      key: 'skel' + index, className: 'crow is-skel', 'aria-hidden': 'true',
    }, h('span', null), h('span', null), h('span', null));
    return panelId === ''
      ? h('div', { className: 'panel' }, skel(0), skel(1))
      : h('div', { className: 'panel', id: panelId }, skel(0), skel(1));
  }
  if (view.state === 'failed') {
    const error = view.error ?? { code: 'unknown', message: '' };
    return h('div', panelId === '' ? { className: 'panel' } : { className: 'panel', id: panelId },
      h('div', { className: 'row row--lead' },
        h('span', { className: 'ico-tile' }, icon('i-warn', 16)),
        h('div', { className: 'row-main' },
          h('div', { className: 'row-top' },
            h('span', { className: 'badge badge--danger' }, '没读到'),
            h('h3', { className: 'row-title' }, '读取失败（' + String(error.code) + '）')),
          h('p', { className: 'row-why' }, String(error.message ?? ''))),
        h('div', { className: 'row-end' },
          h('div', { className: 'row-end-btns' },
            h('button', {
              type: 'button', className: 'btn btn--secondary btn--compact', onClick: onRetry,
            }, '重试')))));
  }
  if (empty === true) return inPanel(h('div', { className: 'empty-state' }, emptyText || '还没有内容。'));
  return inPanel(children);
}

/* ── 月历：42 格真数据，读不到就退回「历史翻阅」─────────────────────────────

   `GET /days?month=YYYY-MM`（宿主半边 listDays）一天一个计数：
   `{date, cards, attention, digest, brief, warn}`，正文一律不出。里面只有「有文件的日子」，
   所以 42 格里大多数没有数据——那是**空态**（这一天没有台账），不是「未接入」。
   `/days` 读不到时不画空网格（R7：失败不冒充空），换成 `today.data.history` 的历史翻阅
   列表 + 原因 + 重试：能翻。

   月视图只画点，要点开那天的内容走既有链路（`onPick` → 回到 Today 并换日期）。

   月份可以前后翻（月 / 年两组箭头）：翻月只是把「选中的那天」挪到目标月，
   `month` 由它派生，effect 就按新月份重取 `/days`——不新增取数路径。 */

/* 翻月是纯字符串算术：不碰 UTC，也不让两位年被 `new Date(≤99, …)` 当成 19xx。
   日号保留（31 号翻到 2 月取 28/29），越界夹在 1000-01～9999-12，
   保证 `/days?month=` 永远收到合法的 `YYYY-MM`。 */
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function daysInMonthOf(year, month) {
  if (month === 2) return (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28;
  return MONTH_DAYS[month - 1];
}

/** `'YYYY-MM'` ± n 月 → `'YYYY-MM'`；形状不对原样返回，越界夹到 1000-01 / 9999-12。 */
function shiftMonth(month, delta) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(typeof month === 'string' ? month : '');
  if (match === null) return typeof month === 'string' ? month : '';
  const step = Number(delta);
  if (!Number.isFinite(step)) return match[1] + '-' + match[2];
  const low = 1000 * 12;
  const high = 9999 * 12 + 11;
  const index = Math.min(high, Math.max(low, Number(match[1]) * 12 + (Number(match[2]) - 1) + Math.trunc(step)));
  const year = Math.floor(index / 12);
  const mon = index % 12 + 1;
  return String(year).padStart(4, '0') + '-' + String(mon).padStart(2, '0');
}

/** `'YYYY-MM-DD'` ± n 月 → `'YYYY-MM-DD'`；日号超界取当月最后一天，形状不对原样返回。 */
function shiftDateByMonths(date, delta) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(typeof date === 'string' ? date : '');
  if (match === null) return typeof date === 'string' ? date : '';
  const month = shiftMonth(match[1] + '-' + match[2], delta);
  const monthMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (monthMatch === null) return date;
  const last = daysInMonthOf(Number(monthMatch[1]), Number(monthMatch[2]));
  return month + '-' + String(Math.min(Number(match[3]), last)).padStart(2, '0');
}

/** 42 格、周一起算：`{iso, num, out, isToday, selected}`。用本地日历算，不碰 UTC 字符串。 */
function calCellsOf(options) {
  const { year, month, today, selected } = options ?? {};
  const first = new Date(Number(year), Number(month) - 1, 1);
  /* getDay()：周日 0 … 周六 6；周一起算把周日挪到最后，2026-11-01 是周日 → 垫 6 格。 */
  const leading = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
  const cells = [];
  for (let index = 0; index < 42; index += 1) {
    const position = index - leading + 1;
    const iso = todayKey(new Date(Number(year), Number(month) - 1, position));
    cells.push({
      iso,
      num: Number(iso.slice(8)),
      out: position < 1 || position > daysInMonth,
      isToday: iso === today,
      selected: iso === selected,
    });
  }
  return cells;
}

/** `/days` 的 body → 白名单；缺的计数按 0、缺的 brief 按 false，但不许把整天丢掉。 */
function daysOf(value) {
  const days = [];
  if (!Array.isArray(value)) return days;
  const count = (raw) => {
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
  };
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue;
    if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
    days.push({
      date: item.date,
      cards: count(item.cards),
      attention: count(item.attention),
      digest: count(item.digest),
      brief: item.brief === true,
      warn: count(item.warn),
    });
  }
  return days;
}

/** 读一个月：`days: null` = 读不到（带原因），跟「这个月没有记录」（空数组）分开。 */
async function fetchDays(month) {
  const scope = typeof window === 'undefined' ? null : window;
  if (scope === null || typeof scope.fetch !== 'function') {
    return { days: null, error: '这个环境里没有 fetch，读不到月视图。' };
  }
  try {
    const reply = await scope.fetch(DAYS_API + '?month=' + encodeURIComponent(month), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    const body = reply !== null && typeof reply === 'object' && typeof reply.json === 'function'
      ? await reply.json().catch(() => null)
      : null;
    if (!reply || reply.ok !== true) {
      const reason = body !== null && typeof body === 'object' && typeof body.error === 'string' && body.error !== ''
        ? body.error
        : '宿主回了 ' + String(reply && reply.status ? reply.status : '无响应') + '。';
      return { days: null, error: reason };
    }
    if (body === null || typeof body !== 'object' || body.ok !== true) {
      const reason = body !== null && typeof body === 'object' && typeof body.error === 'string' && body.error !== ''
        ? body.error
        : '返回的不是约定的形状。';
      return { days: null, error: reason };
    }
    return { days: daysOf(body.days), error: null };
  } catch (error) {
    const reason = error && typeof error.message === 'string' ? error.message : '请求抛错。';
    return { days: null, error: '请求失败：' + reason };
  }
}

/** 'YYYY-MM' → '2026 年 11 月'；形状不对就照原样画，不猜。 */
function monthTitleOf(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(typeof month === 'string' ? month : '');
  return match === null ? String(month ?? '') : match[1] + ' 年 ' + Number(match[2]) + ' 月';
}

/** 一天记录上的点：真实计数字段，最多两条，按 要人 → 推荐 → 告警 取。 */
function calPillsOf(day) {
  if (day === undefined) return [];
  const pills = [];
  if (day.attention > 0) pills.push({ text: day.attention + ' 要人', tone: 'accent' });
  if (day.digest > 0) pills.push({ text: day.digest + ' 推荐', tone: 'plain' });
  if (day.warn > 0) pills.push({ text: day.warn + ' 告警', tone: 'warn' });
  return pills.slice(0, 2);
}

function CalendarDialog(props) {
  const { createElement: h, useState, useEffect } = useReact();
  const { open, selected, today: todayView, onClose, onPick } = props;
  /* 停在日历里看的那一天：跟着外面选的日期走；点格子就地换，翻月/翻年也挪它。 */
  const [focusIso, setFocusIso] = useState(null);
  /* 关着的时候不认「上次点过的格子」：**首帧**就是页面当前选中的那天（以及那个月），
     不用等 effect 把状态复位完——跨月重开也就不会闪一帧旧月网格。 */
  const focus = open === true && typeof focusIso === 'string' ? focusIso : selected;
  const month = focus.slice(0, 7);
  const [view, setView] = useState({ state: 'idle', days: null, error: null });
  const [attempt, setAttempt] = useState(0);

  /* 翻月只有一个动作：把 focus 挪到目标月，月份由它派生，读取 effect 跟着换月。
     形状不对（理论上不会发生）就不动，免得把空月份送进 `/days`。 */
  const step = (months) => {
    const next = shiftDateByMonths(focus, months);
    if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setFocusIso(next);
  };
  /* 月份标题是控件不是纯文字：‹‹ ‹ 标题 › ››，与日期条同一套笔画与尺寸。 */
  const monthNav = h('div', { className: 'cal-nav', role: 'group', 'aria-label': '切换月份' },
    h('button', {
      type: 'button', className: 'cal-step-btn', id: 'btn-cal-prev-year',
      'aria-label': '上一年', title: '上一年', onClick: () => step(-12),
    }, icon('i-chev-ll', 13)),
    h('button', {
      type: 'button', className: 'cal-step-btn', id: 'btn-cal-prev-month',
      'aria-label': '上个月', title: '上个月', onClick: () => step(-1),
    }, icon('i-chev-l', 13)),
    h('span', { className: 'cal-month-title', id: 'cal-month-title' }, monthTitleOf(month)),
    h('button', {
      type: 'button', className: 'cal-step-btn', id: 'btn-cal-next-month',
      'aria-label': '下个月', title: '下个月', onClick: () => step(1),
    }, icon('i-chev-r', 13)),
    h('button', {
      type: 'button', className: 'cal-step-btn', id: 'btn-cal-next-year',
      'aria-label': '下一年', title: '下一年', onClick: () => step(12),
    }, icon('i-chev-rr', 13)));

  /* 复位放在「关」这一侧：关掉就清掉选中的格子，下一次打开的状态本来就是干净的。
     不然点过 12 月某格 → 关掉 → ‹ › 挪到 10 月 → 再打开，右栏还停在 12 月。 */
  useEffect(() => {
    if (open === true) return;
    setFocusIso(null);
  }, [open]);

  useEffect(() => {
    if (open !== true) return undefined;
    let alive = true;
    setView({ state: 'loading', days: null, error: null });
    (async () => {
      const next = await fetchDays(month);
      if (!alive) return;
      setView(next.days === null
        ? { state: 'failed', days: null, error: next.error }
        : { state: 'ready', days: next.days, error: null });
    })();
    return () => { alive = false; };
  }, [open, month, attempt]);

  const now = todayKey();
  const days = view.state === 'ready' ? view.days : [];
  const byDate = new Map(days.map((day) => [day.date, day]));
  const cells = calCellsOf({
    year: Number(month.slice(0, 4)),
    month: Number(month.slice(5, 7)),
    today: now,
    selected: focus,
  });

  const cellOf = (cell) => {
    if (cell.out === true) {
      /* 相邻月的格子也点得动：点它就翻到那个月（以前是 aria-hidden 的死块）。 */
      return h('button', {
        key: cell.iso,
        type: 'button',
        className: 'cal-cell is-out',
        'data-dl': 'cal-cell',
        'data-cal-iso': cell.iso,
        'aria-label': dayHeading(cell.iso, new Date()) + '（非本月，点开跳到那个月）',
        onClick: () => setFocusIso(cell.iso),
      }, h('div', { className: 'cal-cell-top' }, h('span', { className: 'cal-num' }, String(cell.num))));
    }
    const day = byDate.get(cell.iso);
    const pills = calPillsOf(day);
    const foot = day !== undefined && day.cards > 0 ? day.cards + ' 卡' : '';
    const classes = ['cal-cell'];
    if (cell.isToday) classes.push('is-today');
    if (cell.selected) classes.push('is-selected');
    return h('button', {
      key: cell.iso,
      type: 'button',
      className: classes.join(' '),
      'data-dl': 'cal-cell',
      'data-cal-iso': cell.iso,
      'aria-selected': String(cell.selected),
      'aria-label': dayHeading(cell.iso, new Date()) + (cell.isToday ? '（今天）' : ''),
      onClick: () => setFocusIso(cell.iso),
    },
    h('div', { className: 'cal-cell-top' },
      h('span', { className: 'cal-num' }, String(cell.num)),
      /* 有简报的点：只有真生成过简报的日子才有。 */
      day !== undefined && day.brief === true
        ? h('span', { className: 'cal-brief-mark', title: '已生成当日简报' })
        : null),
    pills.length === 0
      ? null
      : h('div', { className: 'cal-pills' },
        pills.map((pill) => h('span', { key: pill.text, className: pill.tone === 'plain' ? 'cal-pill' : 'cal-pill cal-pill--' + pill.tone }, pill.text))),
    foot === '' ? null : h('span', { className: 'cal-cell-foot' }, foot));
  };

  const focusDay = byDate.get(focus);
  const isTodayFocus = focus === now;
  const isFutureFocus = focus > now;
  /* 徽标只说这一天**真有**的事：没有台账就是没有台账，不许借「已归档」的壳。 */
  const focusBadge = focusDay === undefined
    ? (isTodayFocus
      ? { tone: 'plain', text: '今天 · 没有台账' }
      : isFutureFocus ? { tone: 'plain', text: '未来排期 · 暂无记录' } : { tone: 'plain', text: '没有台账' })
    : (isTodayFocus
      ? { tone: 'accent', text: '今天 · 实时台账' }
      : isFutureFocus ? { tone: 'warn', text: '未来排期' }
        : focusDay.brief === true
          ? { tone: 'ok', text: '历史简报已归档' }
          : { tone: 'plain', text: '历史台账 · 未生成简报' });
  const inspector = h('aside', { className: 'cal-inspector', 'aria-label': '选中日期概括' },
    h('div', { className: 'cal-insp-head' },
      h('div', { className: 'od-row', style: { justifyContent: 'space-between' } },
        h('span', {
          className: focusBadge.tone === 'plain' ? 'badge' : 'badge badge--' + focusBadge.tone,
          'data-dl': 'cal-focus-badge',
        }, focusBadge.text)),
      h('h3', { className: 'cal-insp-date' }, dayHeading(focus, new Date()))),
    focusDay === undefined
      ? h('p', { className: 'cal-insp-summary' }, '这一天没有台账记录。')
      : h('div', null,
        h('div', { className: 'det-sec-title' }, '这天留下了什么'),
        h('div', { className: 'cal-insp-list' },
          h('div', { className: 'cal-insp-item' }, h('time', null, String(focusDay.cards)), h('span', null, '张卡')),
          h('div', { className: 'cal-insp-item' }, h('time', null, String(focusDay.attention)), h('span', null, '条要人')),
          h('div', { className: 'cal-insp-item' }, h('time', null, String(focusDay.digest)), h('span', null, '条推荐')),
          h('div', { className: 'cal-insp-item' }, h('time', null, String(focusDay.warn)), h('span', null, '条告警')),
          h('div', { className: 'cal-insp-item' }, h('time', null, focusDay.brief ? '已生成' : '未生成'), h('span', null, '当日简报')))),
    h('div', { className: 'cal-insp-foot' },
      h('button', {
        type: 'button',
        className: 'btn btn--primary',
        onClick: () => { if (typeof onPick === 'function') onPick(focus); },
      }, isTodayFocus ? '回到当前实时 Today 视图' : '切到 ' + dayHeading(focus, new Date()) + ' 台账视图')));

  const history = todayView !== null && todayView !== undefined && todayView.data !== null
    && Array.isArray(todayView.data.history) ? todayView.data.history : [];

  /* 读不到月视图：不画空网格，换成能翻的历史列表 + 原因 + 重试；月份照样翻得动。 */
  const fallback = h('div', { className: 'cal-main', 'data-dl': 'cal-fallback' },
    h('div', { className: 'cal-toolbar' },
      monthNav,
      h('span', { className: 'source-strip-meta' }, '月视图没读到')),
    h('p', { className: 'dl-assist-msg', 'data-tone': 'bad' }, '月视图没读到：' + String(view.error ?? '宿主没响应。')),
    h('div', { className: 'cal-toolbar' },
      h('button', {
        type: 'button',
        className: 'btn btn--secondary btn--compact',
        onClick: () => setAttempt((value) => value + 1),
      }, '再试一次'),
      h('span', { className: 'dl-assist-hint' }, '下面列的是宿主给过的历史日期，可以照常翻。')),
    history.length === 0
      ? h('div', { className: 'empty-state' }, '宿主还没给可翻的历史日期。')
      : h('div', { className: 'panel' },
        history.map((day) => h('div', { key: day.date, className: 'crow' },
          h('span', { className: 'ico-tile' }, icon('i-cal', 15)),
          h('h4', { className: 'crow-title' }, dayHeading(day.date, new Date())),
          /* 卡数走 sibling `.crow-meta`：塞进标题会跟着 nowrap + ellipsis 被截。 */
          h('span', { className: 'crow-meta' }, day.cards.length + ' 张卡'),
          h('button', {
            type: 'button',
            className: 'btn btn--ghost btn--compact',
            onClick: () => { if (typeof onPick === 'function') onPick(day.date); },
          }, '打开')))));
  let body = null;
  if (open === true) {
    if (view.state === 'failed') {
      body = fallback;
    } else if (view.state === 'ready') {
      body = h('div', { className: 'cal-layout' },
        h('div', { className: 'cal-main' },
          h('div', { className: 'cal-toolbar' },
            monthNav,
            h('div', { className: 'cal-legend' },
              /* 图例与格子上的 pill 用**同一套词**，也**同一种颜色**：红=要人 / 灰=推荐 /
                 黄=告警 / 绿=有简报。绿是母版给「已生成简报」的，只许这一个意思。 */
              h('span', { className: 'cal-legend-item' }, h('span', { className: 'cal-dot' }), '要人'),
              h('span', { className: 'cal-legend-item' }, h('span', { className: 'cal-dot cal-dot--plain' }), '推荐'),
              h('span', { className: 'cal-legend-item' }, h('span', { className: 'cal-dot cal-dot--warn' }), '告警'),
              h('span', { className: 'cal-legend-item' }, h('span', { className: 'cal-brief-mark' }), '有简报'))),
          h('div', { className: 'cal-weekdays', 'aria-hidden': 'true' },
            ['一', '二', '三', '四', '五', '六', '日'].map((word) => h('span', { key: word }, word))),
          h('div', {
            className: 'cal-grid',
            id: 'cal-grid',
            role: 'grid',
            'aria-label': monthTitleOf(month) + '日历',
          }, cells.map(cellOf))),
        inspector);
    } else {
      body = h('div', { className: 'cal-main' },
        h('div', { className: 'cal-toolbar' }, monthNav),
        paneBody(h, { view: { state: 'loading' } }));
    }
  }
  return h(DailyDialog, {
    id: 'dlg-calendar',
    title: '日程概括与历史回溯',
    wide: true,
    open,
    onClose,
    bodyClass: null,
    headActions: h('button', {
      type: 'button',
      className: 'btn btn--secondary btn--compact',
      onClick: () => setFocusIso(now),
    }, '定位今天 ' + now.slice(5)),
  }, body);
}

/* ── ⌘K 全局检索：只跳已有实体 ───────────────────────────────────────────────

   条目只从**已经读到的数据**里来：四个视图、Today 给的历史日期、需要注意的条目，
   以及别处传进来的目标 / 任务 / 悄悄话索引（`paletteIndex`，缺省就没有）。
   没有 /tasks 后端就不造工单条目，没有新闻源就不造新闻条目——一条点了没反应的
   条目比没有更糟（R6）。面板本身不取数：`items` 由外面喂，喂什么画什么。 */

const CMD_KIND = { goal: '目标', task: '任务', whisper: '悄悄话' };
const CMD_ICON = { goal: 'i-goal', task: 'i-check', whisper: 'i-msg' };
/* 点了要换视图的条目都得顺手接管窄宽 pane，否则点了还停在对话栏。tab / attention / whisper
   直接改页签，goal / task 走 openGoal / openSchedule（只改页签、不碰 pane），五条入口同一条
   规矩。写成一张表而不是散在 if 里：以后加门类只要进这张表，不用再记一遍。 */
const TAKEOVER_KINDS = new Set(['tab', 'attention', 'whisper', 'goal', 'task']);

/** `{attention, history, index, tabs}` → 条目数组。顺序：视图 → 日期 → 需要注意 → 索引实体。 */
function cmdItemsOf(options) {
  const { attention, history, index, tabs = TABS } = options ?? {};
  const items = tabs.map((tab) => ({ id: 'tab:' + tab.id, kind: '视图', title: tab.label, icon: 'i-list' }));
  if (Array.isArray(history)) {
    for (const day of history) {
      if (day === null || typeof day !== 'object') continue;
      if (typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
      items.push({ id: 'day:' + day.date, kind: '日期', title: dayHeading(day.date, new Date()), icon: 'i-cal' });
    }
  }
  if (Array.isArray(attention)) {
    for (const item of attention) {
      if (item === null || typeof item !== 'object') continue;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (title === '') continue;
      const key = typeof item.key === 'string' && item.key !== '' ? item.key : title;
      items.push({ id: 'attention:' + key, kind: '需要注意', title, icon: 'i-spark' });
    }
  }
  const lists = index !== null && typeof index === 'object' ? index : {};
  for (const type of ['goals', 'tasks', 'whispers']) {
    const key = type === 'goals' ? 'goal' : type === 'tasks' ? 'task' : 'whisper';
    const list = Array.isArray(lists[type]) ? lists[type] : [];
    for (const entry of list) {
      if (entry === null || typeof entry !== 'object') continue;
      const title = typeof entry.title === 'string' ? entry.title.trim() : '';
      if (title === '' || typeof entry.id !== 'string' || entry.id === '') continue;
      items.push({ id: key + ':' + entry.id, kind: CMD_KIND[key], title, icon: CMD_ICON[key] });
    }
  }
  return items;
}

/** 过滤：标题与门类各认一次子串，大小写不敏感；空关键词全给。 */
function cmdFilterOf(items, query) {
  const needle = String(query ?? '').trim().toLowerCase();
  if (needle === '') return items;
  return items.filter((item) => item.title.toLowerCase().includes(needle) || item.kind.toLowerCase().includes(needle));
}

function CmdPalette(props) {
  const { createElement: h, useState, useEffect } = useReact();
  const { open, items, onRun, onClose } = props;
  const list = Array.isArray(items) ? items : [];
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  /* 关着的时候就把查询当作空：**首帧**就不带上一次的字，不用等 effect 跑完。
     复位放在「关」这一侧（见下面的 effect），所以再打开时状态本来就是干净的。 */
  const q = open === true ? query : '';
  const shown = cmdFilterOf(list, q);
  /* 焦点交给输入框。不这么做的话：`<dialog>.showModal()` 会把焦点给首个可聚焦元素（头行的
     关闭键），于是打开后打字进不去输入框、↑↓ 不生效，按 Enter 反而触发关闭键把面板关掉。
     焦点在主路径上由 `DailyDialog` 在 `showModal()` 之后按 `[data-autofocus]` 落位；
     这里再补一次直取，是为了没有 `querySelector` 的宿主（含测试用的假 DOM）也能落位。 */
  useEffect(() => {
    if (open !== true) {
      /* 关掉就复位：下次打开的第一帧已经是空查询 + 第一条。 */
      setQuery('');
      setActive(0);
      return;
    }
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const input = document.getElementById('cmd-input');
    if (input !== null && input !== undefined && typeof input.focus === 'function') input.focus();
  }, [open]);
  /* 选中项永远落在可见范围里：查询变短、条目变少时不会指向不存在的那一行。 */
  const index = shown.length === 0 ? -1 : Math.min(Math.max(active, 0), shown.length - 1);
  const run = (item) => { if (item !== undefined && typeof onRun === 'function') onRun(item); };
  const step = (delta) => {
    if (shown.length === 0) return;
    setActive((current) => {
      const from = Math.min(Math.max(current, 0), shown.length - 1);
      return (from + delta + shown.length) % shown.length;
    });
  };
  const onKeyDown = (event) => {
    const key = event === null || event === undefined ? '' : event.key;
    if (key === 'ArrowDown') { if (event.preventDefault) event.preventDefault(); step(1); return; }
    if (key === 'ArrowUp') { if (event.preventDefault) event.preventDefault(); step(-1); return; }
    /* Enter 走「当前渲染出来的那一行」：index 就是这一轮的选中项。 */
    if (key === 'Enter') { if (event.preventDefault) event.preventDefault(); run(shown[index]); }
    /* Esc 交给原生 dialog 的 cancel，这里不重复处理。 */
  };

  const body = open !== true
    ? null
    : h('div', { className: 'cmd-body' },
      h('div', { className: 'cmd-input-wrap' },
        icon('i-search', 16),
        h('input', {
          id: 'cmd-input',
          type: 'text',
          /* 打开后焦点落这里（`DailyDialog` 在 showModal 之后按这个标记找）。 */
          'data-autofocus': true,
          /* 不写「任务、工单」：我们没有工单后端，占位符不许答应没有的东西。 */
          placeholder: '搜索日期、需要注意的条目、视图…',
          autoComplete: 'off',
          'aria-label': '输入检索关键词',
          value: q,
          onChange: (event) => {
            const next = event !== null && event !== undefined && event.target !== undefined
              ? String(event.target.value ?? '')
              : '';
            setQuery(next);
            setActive(0);
          },
          onKeyDown,
        })),
      shown.length === 0
        ? h('div', { className: 'cmd-list', id: 'cmd-list', role: 'listbox' },
          h('div', { className: 'empty-state' }, '没有匹配的日期、条目或视图。'))
        : h('div', { className: 'cmd-list', id: 'cmd-list', role: 'listbox' },
          shown.map((item, at) => h('button', {
            key: item.id,
            type: 'button',
            role: 'option',
            className: at === index ? 'cmd-item is-active' : 'cmd-item',
            'data-dl': 'cmd-item',
            'aria-selected': String(at === index),
            onClick: () => run(item),
          },
          h('span', { className: 'cmd-item-left' }, icon(item.icon, 15), h('span', { className: 'cmd-item-title' }, item.title)),
          h('span', { className: 'cmd-item-kind' }, item.kind)))));

  return h(DailyDialog, {
    id: 'dlg-cmd',
    title: '快速检索与跳转',
    open,
    onClose,
    bodyClass: null,
    foot: h('span', { className: 'source-strip-meta' },
      h('kbd', null, '↑'), ' ', h('kbd', null, '↓'), ' 选择 · ',
      h('kbd', null, 'Enter'), ' 跳转 · ',
      h('kbd', null, 'Esc'), ' 关闭'),
  }, body);
}

/* 安排态（契约 §9 第二套词）→ 页面词。
   **优先读宿主给的 `state`/`overdue`**（契约 §4 冻结）；宿主没给（老响应、memory 适配器、
   测试夹具）才从 status/nextRunAt/missedSlot 派生，派生规则见 scheduleStateOf。
   宿主给了词表外的状态就显示「未知状态」，不猜成成功或失败。 */
const SCHEDULE_STATE = {
  scheduled: { label: '已安排', tone: 'ok' },
  paused: { label: '已暂停', tone: 'warn' },
  cancelled: { label: '已取消', tone: 'danger' },
  succeeded: { label: '已完成', tone: 'ok' },
  missed: { label: '已错过', tone: 'warn' },
  unknown: { label: '未知状态', tone: 'warn' },
};

/** 契约 §9 冻的五个安排态词；宿主给别的词不算。 */
const HOST_SCHEDULE_STATE = new Set(['scheduled', 'paused', 'cancelled', 'succeeded', 'missed']);

/* 类型与「上次运行结果」都是宿主的原词，页面只翻成一看就懂的中文；
   词表外的值原样显示，不猜成「成功」或「失败」。 */
const KIND_LABEL = { reminder: '提醒', routine: '例行', autonomous: '自主' };
const LAST_RUN_LABEL = {
  delivered: '已投递',
  dispatched: '已派工',
  fallback: '兜底补发',
  blocked: '没送出去',
  duplicate: '重复，没再发',
  missed: '错过',
};
const WEEKDAY_LABEL = ['一', '二', '三', '四', '五', '六', '日'];

/** 规则 → 一句人话（卡片上的「计划」那一格）。认不出的规则写「规则没给出」，不猜。 */
function scheduleRuleTextOf(rule) {
  if (rule === null || typeof rule !== 'object' || typeof rule.type !== 'string') return '规则没给出';
  switch (rule.type) {
    case 'at':
      return typeof rule.at === 'string' && rule.at !== '' ? '单次 ' + clockLabel(rule.at) : '规则没给出';
    case 'daily':
      return typeof rule.time === 'string' && rule.time !== '' ? '每天 ' + rule.time.slice(0, 5) : '规则没给出';
    case 'weekly': {
      const days = Array.isArray(rule.weekdays)
        ? rule.weekdays.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)
        : [];
      const time = typeof rule.time === 'string' && rule.time !== '' ? rule.time.slice(0, 5) : '';
      return days.length === 0 || time === ''
        ? '规则没给出'
        : '每周' + days.map((day) => WEEKDAY_LABEL[day - 1]).join('·') + ' ' + time;
    }
    case 'every': {
      const seconds = Number(rule.seconds);
      if (!Number.isFinite(seconds) || seconds < 1) return '规则没给出';
      if (seconds % 3600 === 0) return '每 ' + (seconds / 3600) + ' 小时';
      if (seconds % 60 === 0) return '每 ' + (seconds / 60) + ' 分钟';
      return '每 ' + seconds + ' 秒';
    }
    case 'cron':
      return typeof rule.expression === 'string' && rule.expression !== '' ? 'cron ' + rule.expression : '规则没给出';
    default:
      return '规则没给出';
  }
}

/* ── 为你推荐：只把一句提示词填进输入框（不发、不派） ───────────────────────
   主人 2026-12-09：任务列表下面给几条能一键填进聊天框的话。它们**不是任务**、也不触发
   任何执行：点一下只把 `prompt` 交给 `onAsk`（左栏的 `deliverUiPick`），发不发由人按。
   想加一条就改这个数组；`id` 稳定，测试与将来的偏好排序都按它认。 */
const RECOMMENDATIONS = [
  {
    id: 'brief',
    title: '每日优先事项简报',
    desc: '每天早上从工作看板、待办和最近的对话里整理最重要的几件事。',
    prompt: '帮我整理今天最重要的几件事：从工作看板、待办和最近的对话里挑出来，按优先级排好，说清每件为什么重要。',
  },
  {
    id: 'board',
    title: '工作看板盘点',
    desc: '把工作看板里的进行中、待验收和需要拍板的事项按优先级整理。',
    prompt: '帮我把现在的工作看板过一遍：进行中、待验收、需要我拍板的，按优先级列出来，并告诉我下一步该处理什么。',
  },
  {
    id: 'memory',
    title: '记忆与知识回顾',
    desc: '从最近的记忆卡、记忆宫殿和日记里回顾值得记住的变化和决定。',
    prompt: '帮我回顾最近一周的记录和记忆，找出值得记住的变化、决定，以及还没闭环的事。',
  },
  {
    id: 'skill',
    title: '技能与连接器巡检',
    desc: '查看技能、MCP 与 MSP 接入的状态，找出异常或可整理的地方。',
    prompt: '帮我检查一下技能与连接器：哪些技能、MCP 和 MSP 接入在运行，哪些有异常，以及有什么值得整理的。',
  },
  {
    id: 'weekly',
    title: '每周项目进展汇总',
    desc: '每周整理重点项目的进展、风险、阻塞和下一步。',
    prompt: '帮我汇总重点项目这周的进展、风险、阻塞和下一步。',
  },
  {
    id: 'deadline',
    title: '截止事项提前检查',
    desc: '提前发现未来两周的重要 Deadline，整理材料、依赖和风险。',
    prompt: '帮我检查未来两周的重要截止事项，整理需要的材料、依赖和风险。',
  },
  {
    id: 'loop',
    title: '未完成事项跟进',
    desc: '每周找出拖着没闭环的事，明确下一步或决定放弃。',
    prompt: '帮我找出拖着没闭环的事，逐条说清下一步；该放弃的也直接说。',
  },
];

/** 宿主给了 `state` 就用它；没给才从 `status` + `nextRunAt` + `missedSlot` 派生。 */
function scheduleStateOf(row, now) {
  if (typeof row.state === 'string' && row.state !== '') {
    return HOST_SCHEDULE_STATE.has(row.state) ? row.state : 'unknown';
  }
  const stamp = Number.isFinite(now) ? now : Date.now();
  const at = typeof row.nextRunAt === 'string' && row.nextRunAt !== '' ? new Date(row.nextRunAt).getTime() : NaN;
  const missedSlot = typeof row.missedSlot === 'string' ? row.missedSlot : '';
  if (row.status === 'active') {
    if (!Number.isFinite(at)) return missedSlot === '' ? 'unknown' : 'missed';
    if (at <= stamp) return missedSlot === '' ? 'scheduled' : 'missed';
    return 'scheduled';
  }
  if (row.status === 'paused') return 'paused';
  if (row.status === 'cancelled') return 'cancelled';
  if (row.status === 'completed') return 'succeeded';
  return 'unknown';
}

/** 宿主给 `overdue` 就用它；没给才派生。派生：active 已到底、还没被标错过 → 「已到期，等待投递」。 */
function scheduleOverdueOf(row, now) {
  if (typeof row.overdue === 'boolean') return row.overdue;
  /* 宿主给了状态却没给 overdue：那是宿主说「没有」，不替它加戏。 */
  if (typeof row.state === 'string' && row.state !== '') return false;
  if (row.status !== 'active') return false;
  const stamp = Number.isFinite(now) ? now : Date.now();
  const at = typeof row.nextRunAt === 'string' && row.nextRunAt !== '' ? new Date(row.nextRunAt).getTime() : NaN;
  const missedSlot = typeof row.missedSlot === 'string' ? row.missedSlot : '';
  return Number.isFinite(at) && at <= stamp && missedSlot === '';
}

/** `nextRunAt` → 时刻；没填、坏值回 NaN（排序用，不编时间）。 */
function runStampOf(row) {
  if (row === null || typeof row !== 'object') return NaN;
  if (typeof row.nextRunAt !== 'string' || row.nextRunAt === '') return NaN;
  const at = new Date(row.nextRunAt).getTime();
  return Number.isNaN(at) ? NaN : at;
}

/** 状态排序的先后：在跑的 → 错过的 → 暂停的 → 取消/完成 → 认不出的。 */
const ROW_STATE_ORDER = { scheduled: 0, missed: 1, paused: 2, cancelled: 3, succeeded: 4, unknown: 5 };

/**
 * 任务列表的排序：`due`（默认，按到期升序，没有下次时间的垫底）与
 * `state`（按上面那张表，在跑的在前）。两种都稳定：同一档保留宿主给的原顺序，
 * 不在页面里另排一套「谁更重要」。
 */
function sortRows(rows, mode) {
  const list = Array.isArray(rows) ? rows.slice() : [];
  if (mode === 'state') {
    const rankOf = (row) => {
      const rank = ROW_STATE_ORDER[scheduleStateOf(row)];
      return rank === undefined ? ROW_STATE_ORDER.unknown : rank;
    };
    return list.sort((left, right) => rankOf(left) - rankOf(right));
  }
  return list.sort((left, right) => {
    const a = runStampOf(left);
    const b = runStampOf(right);
    if (!Number.isFinite(a) && !Number.isFinite(b)) return 0;
    if (!Number.isFinite(a)) return 1;
    if (!Number.isFinite(b)) return -1;
    return a - b;
  });
}

/** 今天到期几条：按**本地日期**比 `nextRunAt`，取消与已完成不算（它们不会到点）。 */
function dueTodayOf(rows, now) {
  const stamp = Number.isFinite(now) ? now : Date.now();
  const day = new Date(stamp);
  const y = day.getFullYear();
  const m = day.getMonth();
  const d = day.getDate();
  let count = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row === null || typeof row !== 'object') continue;
    const state = scheduleStateOf(row, stamp);
    if (state === 'cancelled' || state === 'succeeded') continue;
    const at = runStampOf(row);
    if (!Number.isFinite(at)) continue;
    const when = new Date(at);
    if (when.getFullYear() === y && when.getMonth() === m && when.getDate() === d) count += 1;
  }
  return count;
}

/* 「取消」是停用留档（还能改期回来），「删除」是彻底移除。两个按钮并存：
   取消掉的记录不会自己离开列表，只能靠删除清（owner 2026-11-27 的要求）。 */
const ACTION_LABEL = { run: '立即运行', reschedule: '改期', pause: '暂停', resume: '恢复', cancel: '取消', remove: '删除' };

/** `/state` 的 body → 行投影；`schedules` 不是数组就回 null（契约不符，按失败算）。 */
function scheduleRowsOf(body) {
  if (body === null || typeof body !== 'object' || !Array.isArray(body.schedules)) return null;
  const rows = [];
  for (const item of body.schedules) {
    if (item === null || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (id === '' || title === '') continue; /* 半条记录不画 */
    const rule = item.rule !== null && typeof item.rule === 'object' ? item.rule : null;
    const adapter = item.adapter !== null && typeof item.adapter === 'object' ? item.adapter : {};
    /* 契约 §4 的三块证据：`lastRun`（跑过没有）、`createdAt`（从哪来）、
       `delivery`（投递到哪条路、成了没有）。全是可选的，缺就是缺：
       `lastRun` 给 null（不编空对象，否则「没跑过」会被画成「跑过但全空」）。 */
    const lastRunSource = item.lastRun !== null && typeof item.lastRun === 'object' ? item.lastRun : null;
    const deliverySource = item.delivery !== null && typeof item.delivery === 'object' ? item.delivery : {};
    rows.push({
      id,
      version: Number.isInteger(item.version) ? item.version : 0,
      kind: typeof item.kind === 'string' ? item.kind : '',
      title,
      instruction: typeof item.instruction === 'string' ? item.instruction.trim() : '',
      timeZone: typeof item.timeZone === 'string' ? item.timeZone : '',
      status: typeof item.status === 'string' ? item.status : 'unknown',
      rule,
      nextRunAt: typeof item.nextRunAt === 'string' ? item.nextRunAt : '',
      goalId: typeof item.goalId === 'string' ? item.goalId : '',
      sessionId: typeof adapter.sessionId === 'string' ? adapter.sessionId : '',
      missedSlot: typeof item.missedSlot === 'string' ? item.missedSlot : '',
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
      lastRun: lastRunSource === null
        ? null
        : {
          at: typeof lastRunSource.at === 'string' ? lastRunSource.at : '',
          ticketId: typeof lastRunSource.ticketId === 'string' ? lastRunSource.ticketId : '',
          outcome: typeof lastRunSource.outcome === 'string' ? lastRunSource.outcome : '',
        },
      /* `delivery.at` / `triggerId` 这一版不画，只留三格能落到界面上的。 */
      delivery: {
        path: typeof deliverySource.path === 'string' ? deliverySource.path : '',
        status: typeof deliverySource.status === 'string' ? deliverySource.status : '',
        reason: typeof deliverySource.reason === 'string' ? deliverySource.reason : '',
      },
      /* 契约 §4：宿主直接给安排态与「已到期」，页面优先读这两个。 */
      state: typeof item.state === 'string' ? item.state : '',
      overdue: typeof item.overdue === 'boolean' ? item.overdue : null,
    });
  }
  return rows;
}

/** 这一行允许哪几个动作。不支持的按钮不渲染（契约 §9 冻结矩阵 + owner 追加的 remove/run）。 */
function scheduleActionsOf(row) {
  /* 没有 id 就发不出命令：宁可一个按钮都不摆，也不摆一个点了报错的。 */
  if (row === null || typeof row !== 'object' || typeof row.id !== 'string' || row.id === '') return [];
  const state = scheduleStateOf(row);
  /* 手动运行 = 把当前 nextRunAt 立刻派工一次——只对走派工链的例行/自主有意义。
     提醒由 DSH 原生投递（契约 §4 单路径），这里不给按钮，详情里写明原因。 */
  const runnable = row.kind !== 'reminder' && typeof row.nextRunAt === 'string' && row.nextRunAt !== '';
  if (state === 'scheduled') {
    const actions = [];
    if (runnable) actions.push('run');
    /* 改期只对单次安排有意义：周期规则的下一次由规则本身决定，改周期得改 rule，
       那是另一种操作，这一版不摆按钮。 */
    if (row.rule !== null && row.rule.type === 'at' && row.instruction !== '' && row.kind !== '' && row.timeZone !== '') {
      actions.push('reschedule');
    }
    return actions.concat(['pause', 'cancel', 'remove']);
  }
  if (state === 'paused') return ['resume', 'cancel', 'remove'];
  /* 错过：还活着的记录能补跑一次（派工链），其余只剩删除。 */
  if (state === 'missed') return runnable ? ['run', 'remove'] : ['remove'];
  /* 取消/完成/未知：状态动不了，但记录还躺在列表里——唯一的键是删除。 */
  if (state === 'cancelled' || state === 'succeeded' || state === 'unknown') return ['remove'];
  return [];
}

/** 本地 `datetime-local` 值 → ISO（UTC 偏移就是 `Z`）；空值、坏值回 ''，不编时间。 */
function isoFromLocalInput(value) {
  if (typeof value !== 'string' || value === '') return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

/** ISO → `datetime-local` 的输入值，用于改期表单的初值。 */
function localInputValue(iso) {
  if (typeof iso !== 'string' || iso === '') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value) => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
    + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

/** 动作 → POST 体（契约 §8：`{action, id, expectedVersion, at?, input?}`）。 */
function scheduleCommand(row, action, at) {
  /* 手动运行：只把 id 与版本号交上去；派工文本是记录自己的 instruction，页面不重写。 */
  if (action === 'run') {
    return { path: '/schedules', body: { action: 'runNow', id: row.id, expectedVersion: row.version } };
  }
  if (action === 'pause' || action === 'cancel' || action === 'remove') {
    return { path: '/schedules', body: { action, id: row.id, expectedVersion: row.version } };
  }
  if (action === 'resume') {
    return {
      path: '/schedules',
      body: {
        action: 'resume',
        id: row.id,
        expectedVersion: row.version,
        ...(typeof at === 'string' && at !== '' ? { at } : {}),
      },
    };
  }
  if (action === 'reschedule') {
    if (typeof at !== 'string' || at === '') return null;
    return {
      path: '/schedules',
      body: {
        action: 'upsert',
        input: {
          id: row.id,
          expectedVersion: row.version,
          kind: row.kind,
          title: row.title,
          instruction: row.instruction,
          timeZone: row.timeZone,
          rule: { type: 'at', at },
          ...(row.goalId === '' ? {} : { goalId: row.goalId }),
          ...(row.sessionId === '' ? {} : { adapter: { sessionId: row.sessionId } }),
        },
      },
    };
  }
  return null;
}

/** 读 `/state`：三个分支各自明确，契约不符不算空。 */
async function fetchScheduleState() {
  const reply = await assistCall('/state');
  if (reply.ok !== true) return { state: 'failed', data: null, error: { code: reply.code, message: reply.message } };
  const rows = scheduleRowsOf(reply.body);
  if (rows === null) {
    return { state: 'failed', data: null, error: { code: 'bad_response', message: '宿主返回的 state 里没有 schedules 数组。' } };
  }
  const goalDomains = {};
  for (const goal of Array.isArray(reply.body.goals) ? reply.body.goals : []) {
    if (goal !== null && typeof goal === 'object' && typeof goal.id === 'string' && goal.id !== '') {
      goalDomains[goal.id] = goal.domain === 'life' ? 'life' : 'work';
    }
  }
  return {
    state: 'ready',
    data: {
      adapter: typeof reply.body.adapter === 'string' ? reply.body.adapter : '',
      rows,
      goalDomains,
    },
    error: null,
  };
}

/** 派一个动作；成功后由调用方 refresh，失败把 code/message 交给调用方显示。 */
async function runScheduleAction(row, action, at) {
  const request = scheduleCommand(row, action, at);
  if (request === null) return { ok: false, code: 'invalid_input', message: '这个动作缺少必要参数。' };
  const reply = await assistCall(request.path, request.body);
  /* `remove` 的成功回包带 `deleted`：false 表示「已经不在那儿了」，是幂等成功，不是失败。
     `run` 的回包带**结算之后**的整条投影（宿主等派工队列排空才回），调用方按证据说话。 */
  return reply.ok === true
    ? {
      ok: true,
      deleted: typeof reply.body?.deleted === 'boolean' ? reply.body.deleted : undefined,
      item: reply.body !== null && typeof reply.body === 'object'
        && reply.body.item !== null && typeof reply.body.item === 'object' ? reply.body.item : null,
    }
    : { ok: false, code: reply.code, message: reply.message };
}

/** 手动运行之后那句反馈：只按宿主回来的证据说话，没有证据就不宣称跑过了。 */
function runNoteOf(row, item) {
  const lastRun = item !== null && typeof item === 'object'
    && item.lastRun !== null && typeof item.lastRun === 'object' ? item.lastRun : null;
  const delivery = item !== null && typeof item === 'object'
    && item.delivery !== null && typeof item.delivery === 'object' ? item.delivery : null;
  const outcome = lastRun !== null && typeof lastRun.outcome === 'string' ? lastRun.outcome : '';
  const reason = delivery !== null && typeof delivery.reason === 'string' ? delivery.reason : '';
  if (outcome === 'blocked') {
    return { tone: 'bad', text: '立即运行没送出去（' + (reason === '' ? '原因没给' : reason) + '）：' + row.title };
  }
  if (outcome === 'duplicate') return { tone: 'ok', text: '宿主判为重复，这次没有重复派工：' + row.title };
  if (outcome === 'dispatched' || outcome === 'delivered' || outcome === 'fallback') {
    return { tone: 'ok', text: '已派工：' + row.title };
  }
  return { tone: '', text: '已触发，但宿主没回投递结果；看这张卡上的「上次执行」：' + row.title };
}

/** 任务卡：状态、执行时间（下次 / 上次 / 计划 / 类型）、描述、管理四块分开摆。
    整卡可点开详情；内层按钮 `stopPropagation`——点「立即运行」不能顺带翻开详情。

    「立即运行」只对走派工链的例行 / 自主出现（`scheduleActionsOf` 决定）：
    提醒由 DSH 原生投递（契约 §4 单路径），面板不假装能触发。
    「暂停 / 恢复」就地切换真实状态；`at` 规则的「恢复」要选时间，留在详情里做。
    「删除」仍是两步：第一次只是把键改成「确认删除」，第二次才发请求。 */
function renderTaskCard(h, item, ctx) {
  const state = scheduleStateOf(item);
  const meta = SCHEDULE_STATE[state] === undefined ? SCHEDULE_STATE.unknown : SCHEDULE_STATE[state];
  const actions = scheduleActionsOf(item);
  const focused = ctx.focus !== null && ctx.focus !== undefined
    && ctx.focus.tab === 'task' && ctx.focus.id === item.id;
  const overdue = scheduleOverdueOf(item);
  const open = () => ctx.open(item.id);
  const stop = (event) => {
    if (event !== null && typeof event === 'object' && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
  };
  const busy = (action) => ctx.busy === item.id + ':' + action;
  const armed = ctx.confirmRemove === item.id;

  const kind = KIND_LABEL[item.kind] === undefined
    ? (item.kind === '' ? '未知类型' : item.kind)
    : KIND_LABEL[item.kind];
  const lastRun = item.lastRun;
  const outcome = lastRun === null ? '' : (LAST_RUN_LABEL[lastRun.outcome] === undefined
    ? lastRun.outcome
    : LAST_RUN_LABEL[lastRun.outcome]);
  const lastText = lastRun === null
    ? '还没跑过'
    : clockLabel(lastRun.at) + (outcome === '' ? '' : ' · ' + outcome);

  /* 恢复：`at` 规则要重新给一个时刻（详情里的表单），这里不画「再点一下猜时间」的键。 */
  const directResume = item.rule === null || item.rule.type !== 'at';
  const toggle = actions.includes('pause')
    ? { action: 'pause', label: '暂停' }
    : actions.includes('resume') && directResume
      ? { action: 'resume', label: '恢复' }
      : null;

  return h('li', {
    key: item.id,
    className: 'task-card' + (focused ? ' is-focus' : ''),
    /* 行级钩子：S7/S10 按 `task-row` 认任务卡（`row` 是 Today 的卡片行钩子）。 */
    'data-dl': 'task-row',
    'data-task-id': item.id,
    /* 只在命中时写这个属性：每张卡都带 "false" 会让 `[data-focus]` 命中全部。 */
    'data-focus': focused ? 'true' : undefined,
    tabIndex: 0,
    onClick: open,
    /* 卡片不加 `role="button"`（会盖掉列表语义），键盘可达靠 tabIndex + Enter/Space。
       内层按钮的 Enter/Space 会冒泡到这里：不挡就是「按一次按钮、顺带翻开详情」。 */
    onKeyDown: (event) => {
      if (event === null || typeof event !== 'object') return;
      if (event.target !== event.currentTarget) return;
      if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
      if (typeof event.preventDefault === 'function') event.preventDefault();
      open();
    },
  },
  h('div', { className: 'task-card-head' },
    h('button', {
      type: 'button',
      className: 'task-row-btn',
      'data-task-id': item.id,
      onClick: (event) => {
        stop(event);
        open();
      },
    }, item.title),
    overdue ? h('span', { className: 'row-flag' }, '已到期，等待投递') : null,
    h('span', { className: 'badge badge--' + meta.tone, 'data-tone': meta.tone }, meta.label)),
  h('dl', { className: 'task-facts' },
    h('div', null,
      h('dt', null, '下次执行'),
      h('dd', null, item.nextRunAt === '' ? '没有下次时间' : clockLabel(item.nextRunAt))),
    h('div', null,
      h('dt', null, '上次执行'),
      h('dd', null, lastText)),
    h('div', null,
      h('dt', null, '计划'),
      h('dd', null, scheduleRuleTextOf(item.rule))),
    /* 时区不是装饰：宿主没给就写「未知时区」，不拿浏览器本地时区兜底。 */
    h('div', null,
      h('dt', null, '类型'),
      h('dd', null, kind + (item.timeZone === '' ? '' : ' · ' + item.timeZone)))),
  /* 描述是安排自己的话（instruction）；没给就整行不画，不拿标题顶替。 */
  item.instruction === ''
    ? null
    : h('p', { className: 'task-desc', title: item.instruction }, item.instruction),
  h('div', { className: 'task-actions' },
    actions.includes('run')
      ? h('button', {
        type: 'button',
        className: 'btn btn--secondary btn--compact',
        'aria-label': '立即运行「' + item.title + '」',
        disabled: ctx.busy !== '',
        onClick: (event) => {
          stop(event);
          ctx.submit(item, 'run');
        },
      }, busy('run') ? '…' : '立即运行')
      : null,
    toggle === null
      ? null
      : h('button', {
        type: 'button',
        className: 'btn btn--secondary btn--compact',
        'aria-label': toggle.label + '「' + item.title + '」',
        disabled: ctx.busy !== '',
        onClick: (event) => {
          stop(event);
          ctx.submit(item, toggle.action);
        },
      }, busy(toggle.action) ? '…' : toggle.label),
    actions.includes('remove')
      ? h('button', {
        type: 'button',
        className: (armed ? 'btn btn--danger btn--compact' : 'btn btn--secondary btn--compact')
          + (ctx.compact ? ' task-remove' : ''),
        'data-remove-armed': armed ? 'true' : undefined,
        'aria-label': armed ? '确认删除「' + item.title + '」' : '删除「' + item.title + '」',
        disabled: ctx.busy !== '',
        onClick: (event) => {
          stop(event);
          if (!armed) {
            ctx.armRemove(item.id);
            return;
          }
          ctx.disarmRemove();
          ctx.submit(item, 'remove');
        },
      }, busy('remove') ? '…' : (armed ? '确认删除' : '删除'))
      : null,
    /* 窄栏里整张卡就是详情入口，不再多摆一个独占一行的「详情」键。 */
    ctx.compact
      ? null
      : h('button', {
        type: 'button',
        className: 'btn btn--ghost btn--compact',
        onClick: (event) => {
          stop(event);
          open();
        },
      }, '详情')));
}

/** 一条安排的详情：母版 `.det-card` 的三节（从哪来 / 卡在哪 / 她做过的）+ 改期表单。
    动作仍只取 `scheduleActionsOf` 的矩阵，页面不发明动作；缺的证据整行不画，
    不写「未知」占位（R7：读不到就说读不到，不编）。 */
function renderTaskDetail(h, item, ctx) {
  const state = scheduleStateOf(item);
  const meta = SCHEDULE_STATE[state] === undefined ? SCHEDULE_STATE.unknown : SCHEDULE_STATE[state];
  const actions = scheduleActionsOf(item);
  /* 关联目标要落到目标所在页：生活目标去生活页，其余（含旧记录）去工作页。 */
  const goalTab = typeof ctx.goalTabOf === 'function' ? ctx.goalTabOf(item.goalId) : 'work';
  const error = ctx.errors[item.id];
  const editing = ctx.editing !== null && ctx.editing !== undefined && ctx.editing.id === item.id ? ctx.editing : null;
  const busy = (action) => ctx.busy === item.id + ':' + action;
  /* 工单号是「去工作页」的唯一依据：没跑过就没有这个键，不摆一个点了没用的。 */
  const ticketId = item.lastRun === null ? '' : item.lastRun.ticketId;

  /* 删除不可恢复：第一次点只是把键改成「确认删除」（危险色），第二次才发请求。
     中间点别的按钮、切走、提交别的动作都会复位——不让一次误点就删掉记录。 */
  const actionButton = (action) => {
    const armed = action === 'remove' && ctx.confirmRemove === item.id;
    return h('button', {
      key: action,
      type: 'button',
      className: armed ? 'btn btn--danger btn--compact' : 'btn btn--secondary btn--compact',
      'data-remove-armed': armed ? 'true' : undefined,
      'aria-label': action === 'remove'
        ? (armed ? '确认删除「' + item.title + '」' : '删除「' + item.title + '」')
        : undefined,
      disabled: ctx.busy !== '',
      onClick: () => {
        if (action === 'remove') {
          if (!armed) {
            ctx.armRemove(item.id);
            return;
          }
          ctx.disarmRemove();
          ctx.submit(item, 'remove', undefined);
          return;
        }
        /* 改期与「恢复到某个时刻」要先填时间；其余是直接动作。 */
        const direct = action === 'run' || action === 'pause' || action === 'cancel'
          || (action === 'resume' && (item.rule === null || item.rule.type !== 'at'));
        if (!direct) {
          setEditingForm(ctx, item, action);
          return;
        }
        ctx.submit(item, action, undefined);
      },
    }, busy(action) ? '…' : (armed ? '确认删除' : ACTION_LABEL[action]));
  };
  /* 与「取消」的区别写在键旁边，别让人把停用当成删除。 */
  const removeHint = actions.includes('remove')
    ? h('span', { key: 'remove-hint', className: 'mut' },
      '删除会彻底移除；只是不想再跑，点「取消」')
    : null;
  /* 提醒类没有「立即运行」：它只由 DSH 原生投递（契约 §4 单路径），在这里说清为什么，
     而不是摆一个点了没反应的键。 */
  const runHint = item.kind === 'reminder' && (state === 'scheduled' || state === 'missed')
    ? h('span', { key: 'run-hint', className: 'mut' },
      '提醒由 DSH 原生投递，不能手动运行；要提前说一次请用「改期」')
    : null;

  /* 状态徽标 → 到期 → 计划 → 时区 → id → 关联目标。目标落点留在详情里：
     卡片已经有两层点击，不再往卡片里塞按钮；`goalId` 为空就整段不画。 */
  const metaBits = [
    h('span', { key: 'status', className: 'badge badge--' + meta.tone, 'data-tone': meta.tone }, meta.label),
    h('span', { key: 'due' }, item.nextRunAt === '' ? '没有下次时间' : '到期：' + clockLabel(item.nextRunAt)),
    h('span', { key: 'rule' }, '计划：' + scheduleRuleTextOf(item.rule)),
    h('span', { key: 'zone' }, '时区：' + (item.timeZone === '' ? '未知时区' : item.timeZone)),
    h('span', { key: 'id', className: 'mono' }, item.id),
    item.goalId === ''
      ? null
      : h('span', { key: 'goal' }, '关联目标：', typeof ctx.onOpenGoal === 'function'
        /* 没有互跳通道就只写 id，不画一个点了没反应的键。 */
        ? h('button', {
          type: 'button',
          className: 'linkish',
          onClick: () => ctx.onOpenGoal(item.goalId, goalTab),
        }, item.goalId)
        : item.goalId),
  ].filter((node) => node !== null);

  const top = h('div', { className: 'det-top' },
    h('button', {
      key: 'back',
      type: 'button',
      className: 'btn btn--ghost btn--compact',
      onClick: () => ctx.close(),
    }, '← 任务'),
    h('div', { className: 'od-row', style: { '--od-gap': '8px' } },
      /* 问 Diva 走 Today 的同一条通道；没有通道（单页渲染、测试假宿主）就不画。 */
      typeof ctx.onAsk === 'function'
        ? h('button', {
          key: 'ask',
          type: 'button',
          className: 'btn btn--ghost btn--compact',
          onClick: () => ctx.onAsk('帮我看一下安排「' + item.title + '」：投到哪了，卡在哪？'),
        }, '问 Diva')
        : null,
      typeof ctx.onOpenTrace === 'function'
        ? h('button', {
          key: 'trace',
          type: 'button',
          className: 'btn btn--ghost btn--compact',
          onClick: () => ctx.onOpenTrace({ type: 'schedule', id: item.id }),
        }, '追溯')
        : null,
      actions.map(actionButton),
      removeHint,
      runHint,
      /* 只有跑出过工单才有跨页跳转（母版 G-1e 的硬连接）；目标是空的就按不动并写清原因。 */
      ticketId === ''
        ? null
        : h('button', {
          key: 'work',
          type: 'button',
          className: 'btn btn--primary btn--compact',
          disabled: item.goalId === '',
          title: item.goalId === '' ? '这张工单没有关联目标，目标页只到目标层' : undefined,
          onClick: () => {
            if (item.goalId !== '' && typeof ctx.onOpenGoal === 'function') ctx.onOpenGoal(item.goalId, goalTab);
          },
        }, goalTab === 'life' ? '去生活页' : '去工作页')));

  const originSection = h('section', null,
    h('h3', { className: 'det-sec-title' }, '从哪来'),
    h('div', { className: 'quote' },
      h('span', null, item.instruction === '' ? item.title : item.instruction),
      item.createdAt === '' ? null : h('time', null, '建于 ' + clockLabel(item.createdAt))));

  /* 卡在哪：投递 → 上次运行 → 错过槽位。原词照抄（`orchestrator_unavailable`
     这类 code 泛化成「失败」就没人能查了），没有的整行不画。 */
  const blockedRows = [];
  if (item.delivery.status !== '' || item.delivery.reason !== '') {
    const parts = [
      item.delivery.status === '' ? '' : item.delivery.status,
      item.delivery.reason === '' ? '' : item.delivery.reason,
    ].filter((part) => part !== '');
    blockedRows.push(h('dt', { key: 'dt-delivery' }, '投递'));
    blockedRows.push(h('dd', { key: 'dd-delivery' },
      parts.join(' · '),
      item.delivery.path === '' ? null : h('span', { className: 'mut' }, '（' + item.delivery.path + '）')));
  }
  if (item.lastRun !== null) {
    const parts = [
      item.lastRun.at === '' ? '' : clockLabel(item.lastRun.at),
      item.lastRun.outcome === '' ? '' : item.lastRun.outcome,
      item.lastRun.ticketId === '' ? '' : '工单 ' + item.lastRun.ticketId,
    ].filter((part) => part !== '');
    blockedRows.push(h('dt', { key: 'dt-run' }, '上次运行'));
    blockedRows.push(h('dd', { key: 'dd-run' }, parts.length === 0 ? '跑过，宿主没给细节' : parts.join(' · ')));
  }
  if (item.missedSlot !== '') {
    blockedRows.push(h('dt', { key: 'dt-slot' }, '错过槽位'));
    blockedRows.push(h('dd', { key: 'dd-slot' }, clockLabel(item.missedSlot)));
  }
  const blockedSection = h('section', null,
    h('h3', { className: 'det-sec-title' }, '卡在哪'),
    blockedRows.length === 0
      ? h('p', { className: 'mut' }, '宿主还没给这张安排的投递与运行记录。')
      : h('dl', { className: 'kv' }, blockedRows));

  /* 她做过的：只读历史，复用 `.conds` 的形状但不可点（母版 G-1f 的只读变体）。 */
  const doneSection = h('section', null,
    h('h3', { className: 'det-sec-title' }, '她做过的'),
    item.lastRun === null
      ? h('div', { className: 'empty-state' }, '还没有运行记录。到点之后她做了什么，会记在这里。')
      : h('ul', { className: 'conds' },
        h('li', null,
          h('div', { className: 'cond-btn task-done' },
            h('span', { className: 'cond-box' }, icon('i-check', 11)),
            h('span', { className: 'cond-text' },
              item.lastRun.outcome === '' ? '跑过一次，宿主没给结果。' : item.lastRun.outcome)))));

  const form = editing === null
    ? null
    : h('div', { className: 'det-advance' },
      h('label', { className: 'dl-assist-field' },
        h('span', null, editing.action === 'resume' ? '恢复到什么时候' : '改到什么时候'),
        h('input', {
          type: 'datetime-local',
          value: editing.value,
          onChange: (event) => ctx.setEditing({ id: item.id, action: editing.action, value: event.target.value }),
        })),
      h('button', {
        type: 'button',
        className: 'btn btn--secondary btn--compact',
        disabled: ctx.busy !== '',
        onClick: () => {
          const at = isoFromLocalInput(editing.value);
          if (at === '') {
            ctx.setEditing(null);
            ctx.setErrors((previous) => ({ ...previous, [item.id]: { code: 'invalid_input', message: '时间没填完整。' } }));
            return;
          }
          ctx.submit(item, editing.action, at);
        },
      }, editing.action === 'resume' ? '确认恢复' : '确认改期'),
      h('button', { type: 'button', className: 'btn btn--ghost btn--compact', onClick: () => ctx.setEditing(null) }, '取消'));

  /* 动作失败的反馈贴在动作段下面：它解释的是刚才那一按（code 与原因原文）。 */
  const errorNote = error === undefined
    ? null
    : h('p', { className: 'det-note', 'data-tone': 'danger' }, '操作没成功（' + error.code + '）：' + error.message);

  return h('article', { key: item.id, className: 'panel det-card' },
    top,
    h('div', null,
      h('h2', { className: 'det-title' }, item.title),
      h('div', { className: 'det-meta' }, metaBits)),
    originSection,
    blockedSection,
    doneSection,
    form,
    errorNote);
}

/** 打开改期/恢复表单的初值：单次安排的 `at`，认不出来就空着让人填。 */
function setEditingForm(ctx, item, action) {
  const at = item.rule !== null && typeof item.rule.at === 'string' ? item.rule.at : '';
  ctx.setEditing({ id: item.id, action, value: localInputValue(at) });
}

/** 任务页：宽版是 `.stage-bar` + `.pane#task-pane`，窄版（关于她 › 任务）换成栏头 +
    `.about-task-body#task-pane`（不接管滚动）。两种壳下都是两个互斥的 `.pane-stack`
    （列表 / 详情），靠 `hidden` 让位，不做路由（D5）。数据仍是一次 `GET /state` 的
    `schedules`，动作仍是 `POST /schedules` 的四条命令。 */
function TasksView(props) {
  const { focus = null, onOpenGoal = null, onOpenTrace = null, onAsk = null, compact = false } = props ?? {};
  const { createElement: h, useState, useEffect } = useReact();
  const { view, refresh } = useAssistPage(fetchScheduleState);
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState(null);
  /* 删除要两步：这里记「哪一行已经被点过一次」，换行/切走/提交都会清掉。 */
  const [confirmRemove, setConfirmRemove] = useState('');
  const [sortBy, setSortBy] = useState('due');
  const [onlyRunning, setOnlyRunning] = useState(false);

  /* 从工作页跳过来时把那一行带进视野；没有 DOM（测试里的假宿主）就安静跳过。
     `focus` 只管高亮，不当持久选中态——点页签时 DailyPage 会清掉它。 */
  useEffect(() => {
    if (focus === null || focus.tab !== 'task') return;
    const scope = typeof document === 'undefined' ? null : document;
    const node = scope !== null && typeof scope.querySelector === 'function'
      ? scope.querySelector('#task-pane [data-focus="true"]')
      : null;
    if (node !== null && node !== undefined && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [focus === null ? '' : focus.id]);

  const submit = async (row, action, at) => {
    if (busy !== '') return;
    setBusy(row.id + ':' + action);
    setEditing(null);
    setConfirmRemove('');
    setErrors((previous) => {
      const next = { ...previous };
      delete next[row.id];
      return next;
    });
    const result = await runScheduleAction(row, action, at);
    setBusy('');
    if (result.ok === true) {
      /* 删除是唯一会让记录消失的动作：回包说「已经不在」时照实说，不冒充刚删掉；
         然后回列表——不留在一条已经不存在的记录上。 */
      if (action === 'remove') {
        setOpenId(null);
        setEditing(null);
        setConfirmRemove('');
        setNote({
          tone: 'ok',
          text: result.deleted === false
            ? '这条安排已经不在了（可能刚被别处删掉）：' + row.title
            : '已删除：' + row.title,
        });
      } else if (action === 'run') {
        /* 手动运行的回包里是**结算之后**的整条记录：按投递证据说话，不写「已提交」。 */
        setNote(runNoteOf(row, result.item));
      } else {
        setNote({ tone: 'ok', text: ACTION_LABEL[action] + '已提交：' + row.title });
      }
    } else {
      setNote(null);
      setErrors((previous) => ({ ...previous, [row.id]: { code: result.code, message: result.message } }));
    }
    /* 勾选态、状态徽标与下一次时间都归宿主：丢掉本地猜测，重新读一次。 */
    refresh();
  };

  const rows = view.state === 'ready' && view.data !== null ? view.data.rows : [];
  const adapter = view.state === 'ready' && view.data !== null ? view.data.adapter : '';
  const loading = view.state === 'loading';
  const failed = view.state === 'failed';
  const openRow = openId === null ? null : rows.find((item) => item.id === openId) ?? null;
  const goalDomains = view.state === 'ready' && view.data !== null ? (view.data.goalDomains ?? {}) : {};

  const ctx = {
    editing, setEditing, busy, errors, setErrors, submit, focus, compact,
    onOpenGoal, onOpenTrace, onAsk,
    goalTabOf: (goalId) => (goalDomains[goalId] === 'life' ? 'life' : 'work'),
    confirmRemove,
    armRemove: (id) => setConfirmRemove(id),
    disarmRemove: () => setConfirmRemove(''),
    open: (id) => { setOpenId(id); setEditing(null); setNote(null); setConfirmRemove(''); },
    close: () => { setOpenId(null); setEditing(null); setConfirmRemove(''); },
  };

  /* 「只看在跑」= `scheduled` 或宿主说「已到期、还在 miss 窗口内」；不改 `rows` 本身，
     页头计数永远报宿主给的真相（筛选不改事实）。 */
  const visible = onlyRunning
    ? rows.filter((item) => scheduleStateOf(item) === 'scheduled' || scheduleOverdueOf(item))
    : rows;
  const list = sortRows(visible, sortBy);
  /* 节标题旁的计数：读盘中写「读取中」、失败写「没读到」，都不拿 0 冒充结果（R7）。 */
  /* 紧凑模式的计数只报张数与读盘状态：排序由工具条的键自己说明，
     不再把「按到期」也塞进一行里折两次。 */
  const countText = compact
    ? (loading ? '读取中' : failed ? '没读到' : list.length + ' 条')
    : loading ? '读取中' : failed ? '没读到'
      : list.length + ' 条 · ' + (sortBy === 'due' ? '按到期' : '按状态') + (onlyRunning ? ' · 只看在跑' : '');

  /* 三个工具键两处复用：宽版在 stage-bar，紧凑版在栏头下面一排。 */
  const sortButton = h('button', {
    type: 'button',
    className: 'btn btn--secondary btn--compact',
    id: 'btn-task-sort',
    'aria-pressed': sortBy === 'due' ? 'true' : 'false',
    onClick: () => setSortBy(sortBy === 'due' ? 'state' : 'due'),
  }, sortBy === 'due' ? '按到期' : '按状态');
  /* 母版这里是「只看我」；`ScheduleRecord` 没有 owner，语义改成「只看在跑」（未确认 3）。 */
  const mineButton = h('button', {
    type: 'button',
    className: 'btn btn--secondary btn--compact',
    id: 'btn-task-mine',
    'aria-pressed': onlyRunning ? 'true' : 'false',
    onClick: () => setOnlyRunning(!onlyRunning),
  }, '只看在跑');
  const refreshButton = h('button', {
    type: 'button',
    className: 'btn btn--ghost btn--compact',
    id: 'btn-task-refresh',
    disabled: loading,
    onClick: refresh,
  }, icon('i-refresh', 13), h('span', null, loading ? '读取中…' : '刷新'));

  const stageBar = compact ? null : h('div', { key: 'task-stage-bar', className: 'stage-bar' },
    /* 调度实现（`/state` 的 adapter）母版阶段条没有槽位，挂在 title 上不占版面。 */
    h('div', { className: 'stage-meta', title: adapter === '' ? undefined : '调度实现：' + adapter },
      h('strong', { id: 'task-summary' }, loading || failed ? '任务' : '任务 · ' + rows.length + ' 条在列'),
      h('span', null, '·'),
      h('span', { id: 'task-due-today' },
        loading ? '读取中' : failed ? '没读到' : dueTodayOf(rows, Date.now()) + ' 条今天到期')),
    h('div', { className: 'stage-actions' }, sortButton, mineButton, refreshButton));

  /* 紧凑版（关于她 › 任务）：栏头与工具键由这一列自己画，不再挂整页阶段条。 */
  const compactHead = compact ? h('div', { key: 'task-compact-head', className: 'about-task-head' },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, '任务'),
      h('span', { className: 'sec-count', id: 'task-summary', 'data-dl': 'sec-count' }, countText)),
    h('div', { className: 'about-task-tools' }, sortButton, mineButton, refreshButton)) : null;

  /* 任务卡列表：一条一张，状态 / 执行时间 / 描述 / 管理都在卡上（见 renderTaskCard）。 */
  const cards = h('ul', { key: 'task-cards', className: 'task-list', id: 'task-cards' },
    list.map((item) => renderTaskCard(h, item, ctx)));

  /* 空表与失败态互斥：真的一条都没有时是「还没有任何安排」，筛完是空的时是「当前筛选下没有」，
     两句话说的是两件事，不互相冒充。 */
  const emptyText = rows.length === 0
    ? '还没有任何安排。她接下任务之后，这里会按下次时间列出来。'
    : '当前筛选下没有任务。「只看在跑」再点一次取消筛选。';
  const emptyEl = h('div', {
    key: 'task-empty', className: 'empty-state', id: 'task-empty', hidden: list.length > 0,
  },
  h('p', { key: 'task-empty-text' }, emptyText),
  /* 筛空时给出路：真按一下就把筛选清掉（母版 #btn-task-reset）；
     一条都没有时不给这个键——那时清筛选也变不出任务来。 */
  rows.length === 0 || list.length > 0
    ? null
    : h('button', {
      key: 'task-reset',
      type: 'button',
      className: 'btn btn--ghost btn--compact',
      id: 'btn-task-reset',
      onClick: () => setOnlyRunning(false),
    }, '清除筛选'));
  /* 一节三段式：`.sec(h2 + .sec-count)` + 面板 + 说明带（母版 G-1b：说明带在 .panel 之外）。
     紧凑版的「任务」栏头已经由 `compactHead` 画过一遍，这里不再重复一节标题。 */
  const secGroup = h('div', { className: 'sec-group' },
    compact ? null : h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, '任务列表'),
      h('span', { className: 'sec-count', id: 'task-list-meta', 'data-dl': 'sec-count' }, countText)),
    paneBody(h, {
      view,
      onRetry: refresh,
      panelId: 'task-list',
      children: [cards, emptyEl],
    }),
    h('p', { className: 'source-strip-meta' },
      '按 /dsh-assistant/api/state 的 schedules 列；状态与下次 / 上次执行都取自宿主。「立即运行」会立刻派工一次（提醒类由 DSH 原生投递，不能手动触发）。'));

  /* 为你推荐：任务列表下面的提示词，点一下只把话填进左栏输入框——不发送、不派工。
     它是静态文案，不依赖 `/state`：任务读不到时照样可用。没有输入框通道时（单页渲染、
     测试假宿主）渲染成说明文字，不画点了没反应的按钮。 */
  const recoItem = (item) => {
    const body = [
      h('span', { key: 'title', className: 'reco-title' }, item.title),
      h('span', { key: 'desc', className: 'reco-desc' }, item.desc),
    ];
    return typeof onAsk === 'function'
      ? h('button', {
        key: item.id,
        type: 'button',
        className: 'reco',
        'data-reco-id': item.id,
        /* 悬停能看到真正会填进输入框的那句话，不是另一份文案。 */
        title: item.prompt,
        onClick: () => onAsk(item.prompt),
      }, body)
      : h('div', { key: item.id, className: 'reco', 'data-reco-id': item.id, 'data-disabled': 'true' }, body);
  };
  const recoList = h('div', { className: 'reco-grid' }, RECOMMENDATIONS.map(recoItem));
  const recoGroup = compact
    /* 窄栏里 7 条推荐会把任务列撑得很长：收进可展开的一节，默认不展开；
       点开仍是同一批按钮，点一下只填输入框。 */
    ? h('details', { key: 'task-reco', className: 'about-reco', id: 'group-reco' },
        h('summary', null, '为你推荐 · ' + RECOMMENDATIONS.length + ' 条'),
        recoList,
        h('p', { className: 'source-strip-meta' },
          '点一下只会把一句提示词填进左栏输入框，不会直接执行；发不发、发什么，还是你按。'))
    : h('div', { key: 'task-reco', className: 'sec-group', id: 'group-reco' },
        h('div', { className: 'sec', 'data-dl': 'sec' },
          h('h2', null, '为你推荐'),
          h('span', { className: 'sec-count', id: 'reco-count', 'data-dl': 'sec-count' },
            RECOMMENDATIONS.length + ' 条 · 点一下只填进输入框')),
        h('div', { className: 'panel', id: 'reco-panel' }, recoList),
        h('p', { className: 'source-strip-meta' },
          '点一下只会把一句提示词填进左栏输入框，不会直接执行；发不发、发什么，还是你按。'));

  /* 动作反馈只画一份，放在当前可见的那一栈里：列表态在列表上方，详情态在卡片上方。 */
  const noteNode = note === null
    ? null
    : h('p', { key: 'task-note', className: 'dl-assist-msg', 'data-tone': note.tone }, note.text);

  /* 列表态直接在卡上点按钮失败时，`errors` 只会在详情卡里画——那就等于什么都没发生。
     这里把失败按条摆到列表上方，code 与原因照原文，不泛化成「失败」。 */
  const listErrors = rows
    .filter((item) => errors[item.id] !== undefined)
    .map((item) => h('p', {
      key: 'task-error-' + item.id,
      className: 'dl-assist-msg',
      'data-tone': 'bad',
      'data-row': item.id,
    }, '「' + item.title + '」操作没成功（' + errors[item.id].code + '）：' + errors[item.id].message));

  const listStack = h('div', { key: 'task-list-view', className: 'pane-stack', id: 'task-list-view', hidden: openRow !== null },
    openRow === null ? [noteNode, ...listErrors] : null,
    secGroup,
    /* 推荐在列表下面，详情态不显示（那一栈整块 hidden）。 */
    recoGroup);

  /* 详情栈：与列表栈并列，靠 `hidden` 互斥（母版 G-1b），不做路由。 */
  const detailStack = h('div', { key: 'task-detail-view', className: 'pane-stack', id: 'task-detail-view', hidden: openRow === null },
    openRow === null ? null : noteNode,
    openRow === null ? null : renderTaskDetail(h, openRow, ctx));

  /* 紧凑模式挂在「关于她 › 任务」里：不接管滚动、不叠整页内边距（`.pane` 那套留给宽版），
     列表与详情仍靠 `hidden` 互斥；`#task-pane` 这个 id 保留，互跳时的滚动定位认它。 */
  const body = h('div', {
    key: 'task-pane',
    className: compact ? 'about-task-body' : 'pane',
    id: 'task-pane',
  }, listStack, detailStack);

  return compact ? [compactHead, body] : [stageBar, body];
}

/* ── 个人助手 · 工作页（目标）与「工作 ↔ 任务」互跳 ────────────────────────────

   数据同样来自 `GET /dsh-assistant/api/state`（一次拿 schedules + goals，互跳要用的
   反查正好在同一份投影里）；动作 `POST /dsh-assistant/api/goals`，信封按契约 §8：
   `{action, id, expectedVersion, satisfied?|note?}`。

   三条硬规矩：
   1. **完成按钮只在成功条件逐条勾满时才出现**。没勾满就不给这个键（契约 §5：成功条件未满足不得置 done）。
   2. 目标状态的动作矩阵是本页决定（契约 §9 只冻结了安排态与执行态）：active →
      推进/暂停/完成（勾满才给）；paused → 恢复；blocked/done/未知 → 无（blocked 显示原因）。
   3. 互跳只改本组件的页签 state（`DailyPage` 的 `focus`），不开路由、不开窗口。 */

const GOAL_STATUS = {
  active: { label: '进行中', tone: 'ok' },
  paused: { label: '已暂停', tone: 'warn' },
  done: { label: '已完成', tone: 'ok' },
  blocked: { label: '卡住了', tone: 'danger' },
  unknown: { label: '未知状态', tone: 'warn' },
};

const GOAL_ACTION_LABEL = { pause: '暂停', resume: '恢复', complete: '完成', advance: '推进' };

/** 进度里的一条：`{at,note,ticketId?,artifactRef?}`，只留字符串。 */
function progressOf(value) {
  const items = [];
  if (!Array.isArray(value)) return items;
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue;
    const note = typeof item.note === 'string' ? item.note.trim() : '';
    if (note === '') continue;
    items.push({
      at: typeof item.at === 'string' ? item.at : '',
      note,
      ticketId: typeof item.ticketId === 'string' ? item.ticketId : '',
      artifactRef: typeof item.artifactRef === 'string' ? item.artifactRef : '',
    });
  }
  return items;
}

/**
 * `/state` 的 body → 目标行投影。
 * - `goals` 缺失 → 空（E4 宿主上线前 `/state` 还没有这个键，按 Lead 的约定当空，不算失败）
 * - `goals` 存在但不是数组 → null（契约不符，按失败算）
 */
function goalRowsOf(body) {
  if (body === null || typeof body !== 'object') return null;
  if (body.goals !== undefined && !Array.isArray(body.goals)) return null;
  const raw = Array.isArray(body.goals) ? body.goals : [];
  const rows = [];
  for (const item of raw) {
    if (item === null || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id : '';
    const statement = typeof item.statement === 'string' ? item.statement.trim() : '';
    if (id === '' || statement === '') continue; /* 半条记录不画 */
    const criteria = [];
    if (Array.isArray(item.successCriteria)) {
      for (const criterion of item.successCriteria) {
        if (typeof criterion === 'string' && criterion.trim() !== '') criteria.push(criterion.trim());
      }
    }
    const lastRun = item.lastRun !== null && typeof item.lastRun === 'object'
      ? {
        at: typeof item.lastRun.at === 'string' ? item.lastRun.at : '',
        ticketId: typeof item.lastRun.ticketId === 'string' ? item.lastRun.ticketId : '',
        outcome: typeof item.lastRun.outcome === 'string' ? item.lastRun.outcome : '',
      }
      : null;
    rows.push({
      id,
      version: Number.isInteger(item.version) ? item.version : 0,
      domain: item.domain === 'life' ? 'life' : 'work',
      statement,
      status: GOAL_STATUS[item.status] === undefined ? 'unknown' : item.status,
      successCriteria: criteria,
      dueAt: typeof item.dueAt === 'string' ? item.dueAt : '',
      nextCheckAt: typeof item.nextCheckAt === 'string' ? item.nextCheckAt : '',
      blockedReason: typeof item.blockedReason === 'string' ? item.blockedReason.trim() : '',
      progress: progressOf(item.progress),
      lastRun,
      scheduleIds: Array.isArray(item.scheduleIds)
        ? item.scheduleIds.filter((value) => typeof value === 'string' && value !== '')
        : [],
    });
  }
  return rows;
}

/** 目标当前允许的动作（完成另算：要勾满成功条件）。 */
function goalActionsOf(goal) {
  if (goal.status === 'active') return ['advance', 'pause'];
  if (goal.status === 'paused') return ['resume'];
  /* 契约 §5/§9：卡住也能恢复（回 active，blockedReason 留作历史）。 */
  if (goal.status === 'blocked') return ['resume'];
  return [];
}

/** 动作 → POST 体（契约 §8 信封；`satisfied`/`note` 是 §5 的命令参数）。 */
function goalCommand(goal, action, payload) {
  if (action === 'pause' || action === 'resume') {
    return { path: '/goals', body: { action, id: goal.id, expectedVersion: goal.version } };
  }
  if (action === 'complete') {
    return {
      path: '/goals',
      body: {
        action: 'complete',
        id: goal.id,
        expectedVersion: goal.version,
        satisfied: Array.isArray(payload) ? payload.slice() : [],
      },
    };
  }
  if (action === 'advance') {
    const note = typeof payload === 'string' ? payload.trim() : '';
    if (note === '') return null;
    return { path: '/goals', body: { action: 'advance', id: goal.id, expectedVersion: goal.version, note } };
  }
  return null;
}

async function runGoalAction(goal, action, payload) {
  const request = goalCommand(goal, action, payload);
  if (request === null) return { ok: false, code: 'invalid_input', message: '这个动作缺少必要参数。' };
  const reply = await assistCall(request.path, request.body);
  return reply.ok === true ? { ok: true } : { ok: false, code: reply.code, message: reply.message };
}

/** 读 `/state`：schedules 必须有（互跳要反查），goals 缺失按空；工作页只留 work 目标。
    `todos` / `persists` 是工作看板的卡片来源，缺了按失败算——不摆一块「空看板」骗人。 */
async function fetchWorkState() {
  const reply = await assistCall('/state');
  if (reply.ok !== true) return { state: 'failed', data: null, error: { code: reply.code, message: reply.message } };
  const schedules = scheduleRowsOf(reply.body);
  if (schedules === null) {
    return { state: 'failed', data: null, error: { code: 'bad_response', message: '宿主返回的 state 里没有 schedules 数组。' } };
  }
  const goals = goalRowsOf(reply.body);
  if (goals === null) {
    return { state: 'failed', data: null, error: { code: 'bad_response', message: '宿主返回的 goals 不是数组。' } };
  }
  const todos = workTodoRowsOf(reply.body.todos);
  const persists = workPersistRowsOf(reply.body.persists);
  if (todos === null || persists === null) {
    return { state: 'failed', data: null, error: { code: 'bad_response', message: '宿主返回的 state 里没有 todos / persists 数组。' } };
  }
  return {
    state: 'ready',
    data: {
      adapter: typeof reply.body.adapter === 'string' ? reply.body.adapter : '',
      goals: goals.filter((goal) => goal.domain !== 'life'), schedules, todos, persists,
    },
    error: null,
  };
}

/* ── 工作看板（工作页的规划层）：布局走 /dsh-daily/api/boards，卡片走助手库 ──

   一个目标一块看板；四列默认「待办 / 进行中 / 持久化 / 已完成」，可加自定义分区。
   2026-12-11 起两件事分开：
   - **布局只有列**（列与顺序），整板 POST（CAS）落盘在 `board.js`；
   - **卡片活在个人助手的待办 / 持久化库里**，页面从 `/state` 读来自己投影到列上。
   所以「加卡 / 改卡 / 挪列 / 删卡」都打 `/dsh-assistant/api/todos`（持久化打 `/persists`），
   再也不写看板文件的 `cards`。这里只认白名单投影：形状不对按失败算，不按空算。 */

const BOARDS_API = '/boards';
const BOARD_MAX_COLUMNS = 12;
const BOARD_MAX_CARDS = 200;
const BOARD_COLUMN_KINDS = ['todo', 'doing', 'persistent', 'done', 'custom'];
const COLUMN_ID = /^col_[A-Za-z0-9-]{1,48}$/;
const CARD_ID = /^card_[A-Za-z0-9-]{1,64}$/;

/** 列的投影：四个默认 kind 或 custom；卡片只留 `{id,title,note}`。 */
function boardColumnsOf(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > BOARD_MAX_COLUMNS) return null;
  const columns = [];
  const columnIds = new Set();
  const cardIds = new Set();
  let total = 0;
  for (const raw of value) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const id = typeof raw.id === 'string' ? raw.id : '';
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const kind = typeof raw.kind === 'string' && BOARD_COLUMN_KINDS.includes(raw.kind) ? raw.kind : '';
    if (!COLUMN_ID.test(id) || columnIds.has(id) || title === '' || title.length > 40 || kind === '') return null;
    if (!Array.isArray(raw.cards)) return null;
    columnIds.add(id);
    const cards = [];
    for (const rawCard of raw.cards) {
      if (rawCard === null || typeof rawCard !== 'object' || Array.isArray(rawCard)) return null;
      const cardId = typeof rawCard.id === 'string' ? rawCard.id : '';
      const cardTitle = typeof rawCard.title === 'string' ? rawCard.title.trim() : '';
      const note = rawCard.note === undefined ? '' : typeof rawCard.note === 'string' ? rawCard.note.trim() : null;
      if (!CARD_ID.test(cardId) || cardIds.has(cardId) || cardTitle === '' || cardTitle.length > 200) return null;
      if (note === null || note.length > 1000) return null;
      cardIds.add(cardId);
      cards.push({ id: cardId, title: cardTitle, note });
    }
    total += cards.length;
    if (total > BOARD_MAX_CARDS) return null;
    columns.push({ id, title, kind, cards });
  }
  return columns;
}

/** `/boards` 的回包 → 看板投影；`{board, persisted|created}`。形状不对回 null。 */
function boardOf(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body.board;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const goalId = typeof raw.goalId === 'string' ? raw.goalId : '';
  if (goalId === '' || !Number.isInteger(raw.version) || raw.version < 0) return null;
  const columns = boardColumnsOf(raw.columns);
  if (columns === null) return null;
  return {
    goalId,
    version: raw.version,
    columns,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    persisted: body.persisted === true || body.created === true,
  };
}

/* ── 卡片投影：布局 + 两份库 → 看板 ──────────────────────────────────────────

   归列规则与宿主 `board-tool.js` 的 `readBoardItems`/`listBoards` 是同一套（两边各有一份，
   改一处要同时改另一处）：给了 `column` 且这列还在就认它；没给按状态落默认列
   （done→已完成、doing→进行中、其余→待办）。持久化一律进 `persistent` 列——
   它没有「挪列」这回事，挪进别的列会让人以为它换了性质。 */

const WORK_TODO_STATUS = ['open', 'doing', 'done', 'dismissed'];
const WORK_PERSIST_STATUS = ['active', 'paused', 'closed'];
const WORK_TODO_LANES = ['attention', 'approval', 'agent'];
const WORK_TODO_PRIORITIES = ['high', 'normal', 'low'];
/** 持久化卡面的状态徽章：与目标状态同口径（active 进行中 / paused 已暂停）；closed 不进看板。 */
const WORK_PERSIST_STATUS_META = {
  active: { label: '进行中', tone: 'ok' },
  paused: { label: '已暂停', tone: 'warn' },
};

/** 挪进语义列时顺手改状态：看板上看到的列就是这条待办的状态。 */
const WORK_COLUMN_STATUS = { todo: 'open', doing: 'doing', done: 'done' };

/** 一条待办 → 工作页条目（白名单）；`dismissed` 不进球桌：放下就是不在。 */
function workTodoRowsOf(value) {
  if (!Array.isArray(value)) return null;
  const rows = [];
  for (const raw of value) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
    if (raw.domain !== 'work') continue;
    const id = typeof raw.id === 'string' ? raw.id : '';
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (id === '' || title === '') continue;
    if (!WORK_TODO_STATUS.includes(raw.status) || raw.status === 'dismissed') continue;
    rows.push({
      id,
      goalId: typeof raw.goalId === 'string' ? raw.goalId : '',
      title,
      note: typeof raw.note === 'string' ? raw.note : '',
      status: raw.status,
      /* 读的三件事：这条要不要打扰主人（lane）、有多急（priority）、什么时候到期（dueAt）。
         少了它们，看板只是标题墙，agent 与人都没法排轻重。 */
      lane: WORK_TODO_LANES.includes(raw.lane) ? raw.lane : 'agent',
      priority: WORK_TODO_PRIORITIES.includes(raw.priority) ? raw.priority : 'normal',
      ...(typeof raw.dueAt === 'string' && Number.isFinite(Date.parse(raw.dueAt)) ? { dueAt: raw.dueAt } : {}),
      ...(typeof raw.updatedAt === 'string' && raw.updatedAt !== '' ? { updatedAt: raw.updatedAt } : {}),
      ...(typeof raw.column === 'string' && COLUMN_ID.test(raw.column) ? { column: raw.column } : {}),
      ...(Array.isArray(raw.subtasks) && raw.subtasks.length > 0
        ? {
          subtasks: raw.subtasks.filter(item => item !== null && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string')
            .map(item => ({
              id: item.id, title: item.title,
              ...(typeof item.note === 'string' && item.note !== '' ? { note: item.note } : {}),
              done: item.done === true,
            })),
        }
        : {}),
      version: Number.isInteger(raw.version) ? raw.version : 0,
    });
    const row = rows[rows.length - 1];
    if (Array.isArray(row.subtasks) && row.subtasks.length > 0) {
      row.subtaskProgress = { done: row.subtasks.filter(item => item.done).length, total: row.subtasks.length };
    }
  }
  return rows;
}

/** 一条持久化 → 工作页条目；`closed` 不再显示（收起的记录还在库里，档案可查）。 */
function workPersistRowsOf(value) {
  if (!Array.isArray(value)) return null;
  const rows = [];
  for (const raw of value) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
    if (raw.domain !== 'work') continue;
    const id = typeof raw.id === 'string' ? raw.id : '';
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (id === '' || title === '') continue;
    if (!WORK_PERSIST_STATUS.includes(raw.status) || raw.status === 'closed') continue;
    rows.push({
      id,
      goalId: typeof raw.goalId === 'string' ? raw.goalId : '',
      title,
      note: typeof raw.instruction === 'string' ? raw.instruction : '',
      status: raw.status,
      version: Number.isInteger(raw.version) ? raw.version : 0,
    });
  }
  return rows;
}

/** 归列：见上面那段注释。找不到列（列被删了）回 undefined，条目照实算「没处放」。 */
function columnOfCard(card, columns) {
  if (card.column !== undefined) {
    const named = columns.find((column) => column.id === card.column);
    if (named !== undefined && named.kind !== 'persistent') return named;
  }
  if (card.kind === 'persist') return columns.find((column) => column.kind === 'persistent');
  const kind = card.status === 'done' ? 'done' : card.status === 'doing' ? 'doing' : 'todo';
  return columns.find((column) => column.kind === kind);
}

/**
 * 布局 + 两份库 → 可渲染的列（列里带 cards）。
 * `unplaced` 是没处落的条目数：页面照实说，不把看不见的条目当成不存在。
 * @returns {{columns: object[], unplaced: {todo: number, persist: number}}}
 */
function projectBoard(layout, todos, persists) {
  const columns = layout.map((column) => ({ id: column.id, title: column.title, kind: column.kind, cards: [] }));
  const unplaced = { todo: 0, persist: 0 };
  const place = (card) => {
    const column = columnOfCard(card, columns);
    if (column === undefined) {
      unplaced[card.kind === 'persist' ? 'persist' : 'todo'] += 1;
      return;
    }
    column.cards.push(card);
  };
  for (const todo of todos) {
    place({
      id: todo.id, kind: 'todo', title: todo.title, note: todo.note,
      status: todo.status, version: todo.version, column: todo.column,
      lane: todo.lane, priority: todo.priority,
      ...(todo.dueAt === undefined ? {} : { dueAt: todo.dueAt }),
      ...(todo.updatedAt === undefined ? {} : { updatedAt: todo.updatedAt }),
      ...(Array.isArray(todo.subtasks) && todo.subtasks.length > 0 ? { subtasks: todo.subtasks } : {}),
      ...(todo.subtaskProgress === undefined ? {} : { subtaskProgress: todo.subtaskProgress }),
    });
  }
  for (const persist of persists) {
    place({ id: persist.id, kind: 'persist', title: persist.title, note: persist.note, status: persist.status, version: persist.version });
  }
  return { columns, unplaced };
}

/** 保存布局：只发列的身份，`cards` 一律空（卡片现在住在待办库，不再往文件里写）。 */
function layoutOf(columns) {
  return columns.map((column) => ({ id: column.id, title: column.title, kind: column.kind, cards: [] }));
}

/** 在投影出来的列里找一张卡：卡片动作要知道它属于哪份库。 */
function cardInColumns(columns, cardId) {
  for (const column of columns) {
    const card = column.cards.find((item) => item.id === cardId);
    if (card !== undefined) return { card, column };
  }
  return null;
}

/** 卡片写失败的统一说法：版本冲突要说清「刚被别处改过」，不含糊成「失败」。 */
function cardWriteError(reply) {
  if (reply.code === 'version_conflict') return '这条刚被别处改过（版本冲突），已重新读取，请再操作一次。';
  return '没写成（' + reply.code + '）：' + reply.message;
}

function countBoardCards(columns) {
  let total = 0;
  for (const column of columns) total += column.cards.length;
  return total;
}

/** 到期显示：卡面只给 `MM-DD HH:mm`，过期加「已过期」由徽章色区分。坏值当没有。 */
function dueStampOf(dueAt) {
  if (typeof dueAt !== 'string' || dueAt === '') return '';
  const ms = Date.parse(dueAt);
  if (!Number.isFinite(ms)) return '';
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, '0');
  return pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

/** ISO → `<input type="datetime-local">` 的本地点分（不带秒与偏移，输入框只认这个）。 */
function dueInputOf(dueAt) {
  if (typeof dueAt !== 'string' || dueAt === '') return '';
  const ms = Date.parse(dueAt);
  if (!Number.isFinite(ms)) return '';
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
    + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

/** 输入框的本地点分 → 带偏移的 ISO；清空 = null（服务把 null 当「没有排期」）。 */
function isoFromDueInput(value) {
  if (typeof value !== 'string' || value === '') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * 卡片徽章：谁该看（要你 / 待批 / agent）、多急（高优 / 低）、什么时候到期。
 * 持久化卡不是待办，没有档位，标「长期」与运行状态（进行中 / 已暂停）。
 */
function cardBadgesOf(card) {
  const badges = [];
  if (card.kind === 'persist') {
    badges.push({ key: 'p', label: '长期', tone: 'plain' });
    const state = WORK_PERSIST_STATUS_META[card.status];
    if (state !== undefined) badges.push({ key: 's', label: state.label, tone: state.tone });
    return badges;
  }
  if (card.lane === 'attention') badges.push({ key: 'a', label: '要你', tone: 'warn' });
  if (card.lane === 'approval') badges.push({ key: 'r', label: '待批', tone: 'danger' });
  if (card.priority === 'high') badges.push({ key: 'h', label: '高优', tone: 'danger' });
  if (card.priority === 'low') badges.push({ key: 'l', label: '低', tone: 'plain' });
  /* 子待办数不再塞进徽章行：卡面下方的进度（done/total）与「子待办 N 项」已说清，
     同一件事在一张窄卡上写三遍只会更吵（2026-12-20）。 */
  const stamp = dueStampOf(card.dueAt);
  if (stamp !== '') {
    const overdue = Date.parse(card.dueAt) < Date.now();
    badges.push({ key: 'd', label: (overdue ? '已过期 ' : '到期 ') + stamp, tone: overdue ? 'danger' : 'accent' });
  }
  return badges;
}

/** 看板头汇总：要人 / 待批 / 高优 / 在做，数的是 open+doing 的待办，不含已完成的档案。 */
function workSummaryOf(columns) {
  const summary = { attention: 0, approval: 0, high: 0, doing: 0 };
  for (const column of columns) {
    for (const card of column.cards) {
      if (card.kind === 'persist') continue;
      if (card.status === 'done') continue;
      if (card.lane === 'attention') summary.attention += 1;
      if (card.lane === 'approval') summary.approval += 1;
      if (card.priority === 'high') summary.high += 1;
      if (card.status === 'doing') summary.doing += 1;
    }
  }
  return summary;
}

/* ── 视图切换（看板 / 卡片）与分区收起 ──────────────────────────────────────
   偏好存本地；读不到（隐私模式、被禁用）就按默认，不挡住看板。 */
const WORK_VIEW_KEY = 'dl.work.view';
const WORK_FOLD_KEY = 'dl.work.fold.';
const WORK_CARD_KIND_RANK = { persistent: 0, doing: 1, custom: 2, todo: 3, done: 4 };

function readWorkView() {
  try {
    return window.localStorage.getItem(WORK_VIEW_KEY) === 'cards' ? 'cards' : 'board';
  } catch {
    return 'board';
  }
}

function writeWorkView(view) {
  try {
    window.localStorage.setItem(WORK_VIEW_KEY, view === 'cards' ? 'cards' : 'board');
  } catch {
    /* 偏好存不了不影响看板。 */
  }
}

function readWorkFold(columnId, fallback = false) {
  try {
    const value = window.localStorage.getItem(WORK_FOLD_KEY + columnId);
    return value === null ? fallback === true : value === '1';
  } catch {
    return fallback === true;
  }
}

function writeWorkFold(columnId, folded) {
  try {
    window.localStorage.setItem(WORK_FOLD_KEY + columnId, folded ? '1' : '0');
  } catch {
    /* 同上：收起是偏好，不是数据。 */
  }
}

/** 卡片视图的分区顺序：持久化 → 进行中 → 自定义 → 待办 → 已完成；同档保持原顺序。 */
function cardsOrderOf(columns) {
  return columns
    .map((column, index) => ({ column, index }))
    .sort((left, right) => {
      const leftRank = WORK_CARD_KIND_RANK[left.column.kind] ?? 2;
      const rightRank = WORK_CARD_KIND_RANK[right.column.kind] ?? 2;
      return leftRank - rightRank || left.index - right.index;
    })
    .map((entry) => entry.column);
}

/** 工作看板所有分区都可收起；「已完成」默认收起（用户手动展开后按本地偏好）。 */
function isFoldableColumn() {
  return true;
}

/** 浏览器/Node 都有 `crypto.randomUUID`；没有就退回时间戳+随机串（仍满足 id 正则）。 */
function randomBoardId() {
  const scope = typeof globalThis === 'object' ? globalThis.crypto : undefined;
  if (scope !== undefined && scope !== null && typeof scope.randomUUID === 'function') return scope.randomUUID();
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function makeColumn(title) {
  return { id: 'col_' + randomBoardId(), title: title.trim(), kind: 'custom', cards: [] };
}

/** 纯函数共用的深拷贝：列与卡都换新对象，调用方拿到的永远是「下一版」。 */
function cloneColumns(columns) {
  return columns.map((column) => ({ ...column, cards: column.cards.map((card) => ({ ...card })) }));
}

function addColumnToBoard(columns, column) {
  if (columns.length >= BOARD_MAX_COLUMNS || columns.some((item) => item.id === column.id)) return null;
  return [...cloneColumns(columns), { ...column, cards: [] }];
}

function updateColumnInBoard(columns, columnId, patch) {
  if (patch.title === undefined) return null;
  const next = cloneColumns(columns);
  const column = next.find((item) => item.id === columnId);
  if (column === undefined) return null;
  column.title = patch.title;
  return next;
}

/** 删分区：非空列与最后一列一律拒绝（返回 null，由页面说明原因）。 */
function removeColumnFromBoard(columns, columnId) {
  if (columns.length <= 1) return null;
  const column = columns.find((item) => item.id === columnId);
  if (column === undefined || column.cards.length > 0) return null;
  return cloneColumns(columns).filter((item) => item.id !== columnId);
}

function goalStatusOf(goal) {
  return GOAL_STATUS[goal.status] === undefined ? GOAL_STATUS.unknown : GOAL_STATUS[goal.status];
}

/** 工作页的目标顺序：active → paused → blocked → done；同状态保持原顺序。
    默认选中的目标必须是还在跑的，而不是库里的第一条（旧目标可能先建、已 paused）。 */
const GOAL_ORDER = { active: 0, paused: 1, blocked: 2, done: 3 };
function orderedGoals(rows) {
  return rows
    .slice()
    .sort((left, right) => (GOAL_ORDER[left.status] ?? 9) - (GOAL_ORDER[right.status] ?? 9));
}

/** 目标详情：母版 `.det-card`（卡头动作段 → 标题与元信息 → 成功条件 → 推进表单）。
    成功条件走 `ol.rule-list > li > button.cond-btn[role=checkbox]`；
    `完成` 只在条件勾满、且目标还在跑时出现（契约 §5：未满足不得置 done，空条件同样不满足）。 */
function renderGoalDetailView(h, goal, ctx) {
  const status = goalStatusOf(goal);
  const satisfied = Array.isArray(ctx.satisfied[goal.id]) ? ctx.satisfied[goal.id] : [];
  const criteria = goal.successCriteria;
  const doneCount = criteria.filter((criterion, index) => satisfied.includes(index)).length;
  const remaining = criteria.filter((criterion, index) => !satisfied.includes(index));
  const completeReady = criteria.length > 0 && remaining.length === 0;
  const actions = goalActionsOf(goal);
  const error = ctx.errors[goal.id];
  const advancing = ctx.advancing !== null && ctx.advancing.id === goal.id ? ctx.advancing : null;
  const busy = (action) => ctx.busy === goal.id + ':' + action;

  /* 动作段：`advance/pause/resume` 是 secondary，`完成` 是 primary；两个固定位（返回、追溯）走 ghost。 */
  const actionButton = (action) => h('button', {
    key: action,
    type: 'button',
    className: 'btn btn--secondary btn--compact',
    disabled: ctx.busy !== '',
    onClick: () => {
      if (action === 'advance') {
        ctx.setAdvancing({ id: goal.id, note: '' });
        return;
      }
      ctx.submit(goal, action);
    },
  }, busy(action) ? '…' : GOAL_ACTION_LABEL[action]);

  /* blockedReason 恢复后不删：状态还是 blocked 时是「卡住的原因」，
     回到 active/paused 之后当历史显示（契约 §5 的判定不因恢复而抹掉）。 */
  const metaBits = [
    h('span', { key: 'status', className: 'badge badge--' + status.tone }, status.label),
    h('span', { key: 'due' }, goal.dueAt === '' ? '没有截止' : '截止：' + clockLabel(goal.dueAt)),
    goal.nextCheckAt === '' ? null : h('span', { key: 'check' }, '下次检查：' + clockLabel(goal.nextCheckAt)),
    goal.blockedReason === ''
      ? null
      : h('span', { key: 'blocked', className: 'det-blocked' },
        (goal.status === 'blocked' ? '卡住的原因：' : '上次卡住的原因：') + goal.blockedReason),
  ].filter((node) => node !== null);

  const completeButton = completeReady && goal.status === 'active'
    ? h('button', {
      key: 'complete',
      type: 'button',
      className: 'btn btn--primary btn--compact',
      disabled: ctx.busy !== '',
      onClick: () => ctx.submit(goal, 'complete', criteria),
    }, busy('complete') ? '…' : '完成')
    : null;

  const top = h('div', { className: 'det-top' },
    h('button', {
      type: 'button',
      className: 'btn btn--ghost btn--compact',
      onClick: () => ctx.close(),
    }, '← 看板'),
    h('div', { className: 'od-row', style: { '--od-gap': '8px' } },
      /* 问 Diva：走的是 Today 同一条通道（把这句话送进输入条），不是假按钮。
         没有通道（测试里的假宿主、单页渲染）就不画，画了点了没反应才是骗人。 */
      typeof ctx.onAsk === 'function'
        ? h('button', {
          type: 'button',
          className: 'btn btn--ghost btn--compact',
          onClick: () => ctx.onAsk('帮我看一下目标「' + goal.statement + '」：现在卡在哪，下一步该做什么？'),
        }, '问 Diva')
        : null,
      typeof ctx.onOpenTrace === 'function'
        ? h('button', {
          type: 'button',
          className: 'btn btn--ghost btn--compact',
          onClick: () => ctx.onOpenTrace({ type: 'goal', id: goal.id }),
        }, '追溯')
        : null,
      actions.map(actionButton),
      completeButton));

  /* 一条成功条件：整行就是 checkbox（`aria-checked` 才是状态），勾/取消都靠它。 */
  const condList = h('ol', { className: 'rule-list' }, criteria.map((criterion, index) => {
    const checked = satisfied.includes(index);
    return h('li', { key: 'criterion' + index },
      h('button', {
        type: 'button',
        className: 'cond-btn',
        role: 'checkbox',
        'aria-checked': checked ? 'true' : 'false',
        onClick: () => ctx.toggle(goal.id, index),
      },
      h('span', { className: 'cond-box' }, checked ? icon('i-check', 11) : null),
      h('span', { className: 'cond-text' }, criterion)));
  }));

  /* 空条件与列表的进度位同一措辞（「无成功条件」），同一事实不写两种说法。
     清单就在上面逐条列着：不再在初始态用警示色复述「还差 N 条」——那只会把正常
     初始页读成报错，并多占四五行（2026-12-20 评审）。 */
  const condSection = h('section', null, criteria.length === 0
    ? [h('h3', { key: 'h', className: 'det-sec-title' }, '成功条件'),
      h('p', { key: 'empty', className: 'mut' }, '无成功条件，按契约不能标完成。')]
    : [h('h3', { key: 'h', className: 'det-sec-title' }, '成功条件 ' + doneCount + '/' + criteria.length),
      condList]);

  const advanceForm = advancing === null
    ? null
    : h('div', { className: 'det-advance' },
      h('label', { className: 'dl-assist-field' },
        h('span', null, '这一次推进了什么（会记进进度）'),
        h('input', {
          type: 'text',
          value: advancing.note,
          onChange: (event) => ctx.setAdvancing({ id: goal.id, note: event.target.value }),
        })),
      h('button', {
        type: 'button',
        className: 'btn btn--secondary btn--compact',
        disabled: ctx.busy !== '',
        onClick: () => {
          const text = advancing.note.trim();
          if (text === '') {
            ctx.setAdvancing(null);
            ctx.setErrors((previous) => ({ ...previous, [goal.id]: { code: 'invalid_input', message: '写一句这次推进了什么。' } }));
            return;
          }
          ctx.submit(goal, 'advance', text);
        },
      }, '记下'),
      h('button', { type: 'button', className: 'btn btn--ghost btn--compact', onClick: () => ctx.setAdvancing(null) }, '取消'));

  /* 动作失败的反馈贴身放在动作段下面（`code：message` 原文，不泛化成「失败」）。 */
  const errorNote = error === undefined
    ? null
    : h('p', { className: 'det-note', 'data-tone': 'danger' },
      '操作没成功（' + error.code + '）：' + error.message);

  /* 进度时间线：母版 `ul.tl > li`（time + span(b 摘要 + 引用)），最新的一条在最上面。 */
  const timelineSection = h('section', null,
    h('h3', { className: 'det-sec-title' }, '进度时间线（' + goal.progress.length + ' 条）'),
    goal.progress.length === 0
      ? h('p', { className: 'mut' }, '还没有进度记录。')
      : h('ul', { className: 'tl' }, goal.progress.slice().reverse().map((item, index) => h('li', { key: 'progress' + index },
        h('time', null, item.at === '' ? '' : clockLabel(item.at)),
        h('span', null,
          h('b', null, item.note),
          item.ticketId === '' ? null : h('span', { className: 'mut' }, '工单 ' + item.ticketId),
          item.artifactRef === '' ? null : h('span', { className: 'mut' }, '产物 ' + item.artifactRef))))));

  /* 关联的安排：用目标的 `scheduleIds` 去 schedules 里反查；查不到就说查不到，不漏 `dd`（漏了栅格会错位）。 */
  const relatedSection = h('section', null,
    h('h3', { className: 'det-sec-title' }, '关联的安排（' + goal.scheduleIds.length + ' 条）'),
    goal.scheduleIds.length === 0
      ? h('p', { className: 'mut' }, '这个目标下还没有安排。')
      : h('dl', { className: 'kv' }, goal.scheduleIds.flatMap((scheduleId) => {
        const schedule = ctx.schedules.find((item) => item.id === scheduleId) ?? null;
        return [
          h('dt', { key: 'dt-' + scheduleId }, schedule === null ? scheduleId : schedule.title),
          h('dd', { key: 'dd-' + scheduleId }, schedule === null
            ? '这张安排不在当前列表里'
            : h('div', { className: 'od-row' },
              (() => {
                const state = scheduleStateOf(schedule);
                const stateMeta = SCHEDULE_STATE[state] === undefined ? SCHEDULE_STATE.unknown : SCHEDULE_STATE[state];
                return h('span', { className: 'badge badge--' + stateMeta.tone }, stateMeta.label);
              })(),
              h('span', null, schedule.nextRunAt === '' ? '未排' : clockLabel(schedule.nextRunAt)),
              typeof ctx.onOpenSchedule === 'function'
                ? h('button', {
                  type: 'button',
                  className: 'btn btn--ghost btn--compact',
                  onClick: () => ctx.onOpenSchedule(schedule.id),
                }, '打开任务页')
                : null)),
        ];
      })));

  /* 最近一次运行：母版 `.quote`（结果原文 + 时刻 + 工单）；没跑过就照实说。 */
  const lastRunSection = h('section', null,
    h('h3', { className: 'det-sec-title' }, '最近一次运行'),
    goal.lastRun === null
      ? h('p', { className: 'mut' }, '还没跑过。')
      : h('div', { className: 'quote' },
        goal.lastRun.outcome === '' ? null : h('span', null, goal.lastRun.outcome),
        h('time', null, [
          goal.lastRun.at === '' ? '' : clockLabel(goal.lastRun.at),
          goal.lastRun.ticketId,
        ].filter((part) => part !== '').join(' · '))));

  /* 删除目标从看板头部挪进详情（2026-12-20）：破坏性动作不和一排常用按钮挤在一起。 */
  const deleteSection = h('section', { className: 'det-danger' },
    h('h3', { className: 'det-sec-title' }, '删除目标'),
    ctx.confirmDeleteGoal === true
      ? h('div', { className: 'wk-confirm' },
        h('span', { className: 'wk-confirm-text' },
          '删除「' + goal.statement.slice(0, 24) + '」？它的看板和卡片会一起消失；删除前会先备份。'),
        h('button', {
          type: 'button', id: 'btn-work-delete-goal', className: 'btn btn--danger btn--compact',
          disabled: ctx.busy !== '', onClick: ctx.deleteGoal,
        }, '真的删除'),
        h('button', {
          type: 'button', className: 'btn btn--ghost btn--compact', onClick: ctx.cancelDeleteGoal,
        }, '取消'))
      : h('div', { className: 'wk-edit-actions' },
        h('span', { className: 'mut' }, '删除这个目标连同它的看板和卡片；删除前会先备份。'),
        h('button', {
          type: 'button', id: 'btn-work-delete-goal', className: 'btn btn--ghost btn--compact wk-danger-text',
          disabled: ctx.busy !== '', onClick: ctx.deleteGoal,
        }, '删除目标')));

  return h('article', { key: goal.id, className: 'panel det-card' },
    top,
    h('div', null,
      h('h2', { className: 'det-title' }, goal.statement),
      h('div', { className: 'det-meta' }, metaBits)),
    condSection,
    advanceForm,
    /* 动作失败的反馈贴在动作段之后：它解释的是刚才那一按，不该跑到标题上面去。 */
    errorNote,
    timelineSection,
    relatedSection,
    lastRunSection,
    deleteSection);
}

/* ── 工作页：目标切换器 + 每目标一块看板 ──────────────────────────────────────

   结构学 Trello：一列一列横向排，卡片在列里；顶部胶囊切目标（epic），
   点开一个目标就在下面展开它的看板。视觉沿用 `.dl` 的暖纸/白卡/细线。

   四条硬规矩：
   1. **看板与目标状态分开**：四列是卡片（story）的分类，不改变目标
      `active/paused/done/blocked`；把卡片拖进「已完成」不会完成目标。
   2. **整板 CAS**：所有修改先算新 `columns`，再 POST；409 就重读，不本地硬覆盖。
   3. **读不到就报读不到**：看板失败摆失败块 + 重试，不摆空四列冒充；只有宿主
      明确说文件不存在才给种子四列。
   4. **拖拽与按钮两条路**：键盘/触屏不依赖拖放也能完成加、移、编、删。 */

/** 看板读取中：四列形骨架，不先摆空列；卡片视图竖着摆同样的骨架。 */
function renderBoardSkeleton(h, cardsView) {
  return h('div', {
    className: 'wk-skeleton' + (cardsView ? ' wk-skeleton--cards' : ''),
    'aria-busy': 'true', 'aria-label': '看板读取中',
  },
    [0, 1, 2, 3].map((index) => h('div', { key: 'wk-skel-' + index, className: 'wk-col is-skel' },
      h('span', { className: 'wk-skel-line' }),
      h('span', { className: 'wk-skel-line' }),
      h('span', { className: 'wk-skel-line' }))));
}

/** 拖到卡片上时判落点：指针在卡片上半插在它前面（index），下半插在后面（index + 1）。
    拿不到 rect 或 clientY（测试里的假事件）就退回 index + 1，与拖到列的空白处一致。 */
function dropIndexFromEvent(event, index) {
  const at = Number.isInteger(index) && index >= 0 ? index : 0;
  const after = at + 1;
  if (event === null || typeof event !== 'object') return after;
  const node = event.currentTarget;
  if (node === null || typeof node !== 'object' || typeof node.getBoundingClientRect !== 'function') return after;
  const rect = node.getBoundingClientRect();
  if (rect === null || typeof rect !== 'object') return after;
  const middle = (Number(rect.top) + Number(rect.bottom)) / 2;
  const y = Number(event.clientY);
  if (!Number.isFinite(middle) || !Number.isFinite(y)) return after;
  return y < middle ? at : after;
}

/* 拖到看板横向边缘时用 rAF 推 scrollLeft：列多了以后，拖到最右边的列就没法再往右放。 */
let edgeScrollFrame = 0;
function stopEdgeScroll() {
  if (edgeScrollFrame !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(edgeScrollFrame);
  edgeScrollFrame = 0;
}
function scrollableAncestor(node) {
  let current = node;
  while (current !== null && current !== undefined && typeof current === 'object') {
    if (typeof current.scrollWidth === 'number' && typeof current.clientWidth === 'number'
      && current.scrollWidth > current.clientWidth && typeof current.scrollLeft === 'number') return current;
    current = current.parentElement;
  }
  return null;
}
function edgeScrollFrom(event) {
  const container = scrollableAncestor(event?.currentTarget);
  if (container === null) { stopEdgeScroll(); return; }
  const rect = typeof event.currentTarget.getBoundingClientRect === 'function' ? event.currentTarget.getBoundingClientRect() : null;
  const x = Number(event?.clientX);
  if (rect === null || !Number.isFinite(x)) { stopEdgeScroll(); return; }
  const edge = 56;
  const direction = x < Number(rect.left) + edge ? -1 : x > Number(rect.right) - edge ? 1 : 0;
  stopEdgeScroll();
  if (direction === 0 || typeof requestAnimationFrame !== 'function') return;
  const step = 16 * direction;
  const tick = () => {
    const max = container.scrollWidth - container.clientWidth;
    container.scrollLeft = Math.min(max, Math.max(0, container.scrollLeft + step));
    edgeScrollFrame = requestAnimationFrame(tick);
  };
  edgeScrollFrame = requestAnimationFrame(tick);
}

/** 一张卡片：标题 + 备注摘要；点开由 WorkView 挂到 DailyDialog 里编辑。 */
function renderBoardCard(h, card, column, index, ctx) {
  return h('div', {
    key: card.id,
    className: 'wk-card' + (ctx.cardsView ? ' wk-card--lg' : '') + (ctx.dragCardId === card.id ? ' is-dragging' : ''),
    'data-dl': 'board-card',
    'data-card': card.id,
    'data-kind': card.kind,
    role: 'button',
    tabIndex: 0,
    /* 持久化不挪列：它只有「持久化」那一列，拖了也没处去。 */
    draggable: ctx.busy === '' && card.kind !== 'persist',
    title: card.kind === 'persist' ? '点开编辑；持久化不挪列' : '点开编辑；拖动可换列',
    'aria-label': '编辑卡片：' + card.title,
    onClick: () => ctx.openEditor(card),
    onKeyDown: (event) => {
      if (event === null || typeof event !== 'object') return;
      if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
      if (typeof event.preventDefault === 'function') event.preventDefault();
      ctx.openEditor(card);
    },
    onDragStart: (event) => {
      if (event !== null && typeof event === 'object' && event.dataTransfer !== null
        && typeof event.dataTransfer === 'object' && typeof event.dataTransfer.setData === 'function') {
        event.dataTransfer.setData('text/plain', card.id);
      }
      ctx.onDragStart(card.id);
    },
    onDragEnd: ctx.onDragEnd,
    onDragOver: (event) => {
      if (event !== null && typeof event === 'object') {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
      }
      ctx.onDragOver(column.id, dropIndexFromEvent(event, index), event);
    },
    onDrop: (event) => {
      if (event !== null && typeof event === 'object') {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
      }
      ctx.onDrop(column.id, Number.isInteger(ctx.dropIndex) && ctx.dropIndex >= 0 ? ctx.dropIndex : index);
    },
  },
  h('span', { className: 'wk-card-title' }, card.title),
  (() => {
    const badges = cardBadgesOf(card);
    return badges.length === 0 ? null : h('span', { className: 'wk-card-badges' },
      badges.map((badge) => h('span', {
        key: badge.key, className: 'badge badge--' + badge.tone + ' wk-card-badge',
      }, badge.label)));
  })(),
  card.note === '' ? null : h('span', { className: 'wk-card-note' }, card.note),
  (() => {
    const subtasks = Array.isArray(card.subtasks) ? card.subtasks : [];
    if (subtasks.length === 0) return null;
    const done = subtasks.filter(item => item.done).length;
    const percent = Math.round((done / subtasks.length) * 100);
    const row = (item) => h('li', { key: item.id, className: 'wk-subtask' + (item.done ? ' is-done' : '') },
      h('label', { className: 'wk-subtask-check' },
        h('input', {
          type: 'checkbox', checked: item.done,
          onChange: () => ctx.toggleSubtask(card.id, item.id),
          onClick: (event) => { if (typeof event.stopPropagation === 'function') event.stopPropagation(); },
        }),
        h('span', { className: 'wk-subtask-title' }, item.title)),
      item.note === undefined ? null : h('span', { className: 'wk-subtask-note', title: item.note }, item.note));
    const progress = h('span', { className: 'wk-card-progress' },
      h('span', { className: 'wk-progress-track', 'aria-hidden': 'true' },
        h('span', { className: 'wk-progress-fill', style: { width: percent + '%' } })),
      h('span', null, done + '/' + subtasks.length));
    /* 看板卡面只留进度条；子待办清单折进 details（卡片视图默认展开）。
       原先看板卡面直接摊开前三条子待办，长备注会把一张卡撑到半屏高。 */
    return h(React.Fragment, null, progress,
      h('details', {
        className: 'wk-subtasks', open: ctx.cardsView === true,
        onClick: (event) => { if (typeof event.stopPropagation === 'function') event.stopPropagation(); },
      },
      h('summary', null, '子待办 ' + subtasks.length + ' 项'),
      h('ul', null, subtasks.map(row))));
  })());
}

/** 编辑器里的子待办段：勾选/标题/说明/新增/删除；保存时整组提交。 */
function renderSubtaskEditor(h, card, ctx) {
  const subtasks = Array.isArray(card.subtasks) ? card.subtasks : [];
  return h('div', { className: 'wk-field wk-subtasks-edit' },
    h('span', { className: 'wk-subtasks-title' }, '子待办（' + subtasks.length + '）'),
    ...subtasks.map((item, index) => h('div', { className: 'wk-subtask-edit', key: item.id ?? 'new-' + index },
      h('input', {
        type: 'checkbox', checked: item.done === true, title: '完成',
        onChange: () => ctx.patchSubtask(index, { done: item.done !== true }),
      }),
      h('input', {
        type: 'text', value: item.title ?? '', maxLength: 200, placeholder: '子待办标题',
        onChange: (event) => ctx.patchSubtask(index, { title: event.target.value }),
      }),
      h('button', {
        type: 'button', className: 'btn btn--ghost btn--compact wk-danger-text',
        title: '删除子待办', onClick: () => ctx.removeSubtask(index),
      }, '删除'),
      h('details', { className: 'wk-subtask-note-edit' },
        h('summary', null, '说明'),
        h('textarea', {
          value: item.note ?? '', maxLength: 1000, rows: 2, placeholder: '说明（可选）',
          onChange: (event) => ctx.patchSubtask(index, { note: event.target.value }),
        })))),
    h('button', {
      type: 'button', className: 'btn btn--secondary btn--compact wk-subtask-add', onClick: ctx.addSubtask,
    }, '+ 添加子待办'));
}

/**
 * 卡片编辑器内容：挂在 DailyDialog 的遮罩层里，不再挤进 230px 的列。
 * 2026-12-20 版式调整：副标题不再重复标题（改成「待办 · N 项子待办」/「持久化安排」的上下文行）；
 * 标签 13px / 输入 13.5px；优先级·谁看·到期 两列排（不再三列硬挤）；子待办单独成块；
 * 动作按钮移到弹窗底栏（renderCardEditorFoot），不随正文滚走。
 */
function renderCardEditor(h, ctx) {
  const card = ctx.editingCard;
  const column = ctx.editorColumn ?? { title: '' };
  const subtaskCount = Array.isArray(card.subtasks) ? card.subtasks.length : 0;
  const persistState = card.kind === 'persist' ? WORK_PERSIST_STATUS_META[card.status] : undefined;
  const meta = card.kind === 'persist'
    ? '持久化安排' + (persistState === undefined ? '' : ' · ' + persistState.label)
    : '待办' + (subtaskCount > 0 ? ' · ' + subtaskCount + ' 项子待办' : '');
  return h('div', { className: 'wk-card-editor' },
    h('p', { className: 'wk-editor-sub', 'data-dl': 'card-editor-meta' }, meta),
    h('label', { className: 'wk-field' },
      h('span', null, '标题'),
      h('input', {
        id: 'card-editor-title', type: 'text', 'data-autofocus': true, className: 'wk-editor-title-input',
        value: card.title, maxLength: 200, placeholder: '这张卡要办什么？',
        onChange: (event) => ctx.patchEditing({ title: event.target.value }),
      })),
    /* 分区下拉：列出全部分区（含已完成与自定义列）；选当前列不做动作（moveCardTo 自带判重与报错）。 */
    card.kind === 'persist'
      ? null
      : h('label', { className: 'wk-field' },
        h('span', null, '分区'),
        h('select', {
          value: column.id ?? '', 'aria-label': '分区', disabled: ctx.busy !== '',
          onChange: (event) => {
            const target = (ctx.columns ?? []).find((item) => item.id === event.target.value);
            if (target !== undefined) void ctx.moveCardTo(card.id, target);
          },
        },
        ...(ctx.columns ?? []).map((item) => h('option', { key: item.id, value: item.id }, item.title)))),
    card.kind === 'persist'
      ? h('label', { className: 'wk-field' },
        h('span', null, '到点要它做什么'),
        h('textarea', {
          value: card.instruction, maxLength: 2000, rows: 4, placeholder: '比如：看有没有免费游戏',
          onChange: (event) => ctx.patchEditing({ instruction: event.target.value }),
        }))
      : h('div', { className: 'wk-field-row' },
        h('label', { className: 'wk-field' },
          h('span', null, '优先级'),
          h('select', {
            value: card.priority ?? 'normal',
            onChange: (event) => ctx.patchEditing({ priority: event.target.value }),
          },
          h('option', { value: 'high' }, '高'),
          h('option', { value: 'normal' }, '普通'),
          h('option', { value: 'low' }, '低'))),
        h('label', { className: 'wk-field' },
          h('span', null, '谁看'),
          h('select', {
            value: card.lane ?? 'agent',
            title: 'attention：要我看（进 Today）；approval：等我拍板；agent：agent 自己办，不打扰',
            onChange: (event) => ctx.patchEditing({ lane: event.target.value }),
          },
          h('option', { value: 'attention' }, '要我看'),
          h('option', { value: 'approval' }, '等我拍板'),
          h('option', { value: 'agent' }, 'agent 自己办'))),
        h('label', { className: 'wk-field' },
          h('span', null, '到期'),
          h('input', {
            type: 'datetime-local', value: dueInputOf(card.dueAt),
            onChange: (event) => ctx.patchEditing({ dueAt: isoFromDueInput(event.target.value) }),
          }))),
    card.kind === 'persist'
      ? null
      : h('label', { className: 'wk-field' },
        h('span', null, '备注'),
        h('textarea', {
          value: card.note, maxLength: 1000, rows: 4, placeholder: '备注（可选）',
          onChange: (event) => ctx.patchEditing({ note: event.target.value }),
        })),
    card.kind === 'persist' ? null : renderSubtaskEditor(h, card, ctx),
    ctx.cardError === null ? null : h('p', { className: 'wk-error', role: 'alert' }, ctx.cardError));
}

/**
 * 「问问 Diva」把话填进聊天框（不发送）用的文案：这张卡的标题 + 备注或到点要做的事 + 子待办摘要；
 * 空字段整段不出（与 Today 的「问问她」同一个 deliverUiPick 机制）。
 * @param {object} card 编辑中的卡片。
 * @returns {string}
 */
function cardAskText(card) {
  const persist = card.kind === 'persist';
  const parts = ['关于这个' + (persist ? '持久化安排' : '待办') + '「' + String(card.title ?? '').trim() + '」'];
  if (persist) {
    const instruction = typeof card.instruction === 'string' ? card.instruction.trim() : '';
    if (instruction !== '') parts.push('到点要做：' + instruction);
  } else {
    const note = typeof card.note === 'string' ? card.note.trim() : '';
    if (note !== '') parts.push('备注：' + note);
    const subtasks = (Array.isArray(card.subtasks) ? card.subtasks : [])
      .filter((item) => item !== null && typeof item === 'object' && typeof item.title === 'string' && item.title.trim() !== '')
      .map((item) => (item.done === true ? '✓ ' : '') + item.title.trim().slice(0, 40));
    if (subtasks.length > 0) {
      const shown = subtasks.slice(0, 5).join('；') + (subtasks.length > 5 ? '；…共 ' + subtasks.length + ' 项' : '');
      parts.push('子待办（' + subtasks.length + '）：' + shown);
    }
  }
  parts.push('你怎么看？');
  return parts.join('｜');
}

/**
 * 编辑卡片的底栏（钉在弹窗底部，不随正文滚走）：保存 / 取消 → 问问 Diva →
 * 持久化的暂停 / 恢复 → 删除卡片（持久化是「收起这条」）。删除带二次确认，确认区排在动作行上面。
 * @param {Function} h createElement。
 * @param {object} ctx boardCtx。
 * @returns {object|null}
 */
function renderCardEditorFoot(h, ctx) {
  const card = ctx.editingCard;
  if (card === null || card === undefined) return null;
  const persist = card.kind === 'persist';
  return h('div', { className: 'wk-edit-foot', 'data-dl': 'card-editor-foot' },
    ctx.confirmDelete
      ? h('div', { className: 'wk-confirm' },
        h('span', { className: 'wk-confirm-text' },
          (persist ? '收起「' : '删除「') + card.title.slice(0, 24) + '」？'
          + (persist ? '收起后这条持久化安排不再运行，记录留在库里。' : '删掉后这张卡片就从看板消失，不能恢复。')),
        h('button', {
          type: 'button', className: 'btn btn--danger btn--compact', disabled: ctx.busy !== '', onClick: ctx.deleteCard,
        }, persist ? '真的收起' : '真的删除'),
        h('button', {
          type: 'button', className: 'btn btn--ghost btn--compact', onClick: ctx.cancelDelete,
        }, persist ? '先不收' : '先不删'))
      : null,
    h('div', { className: 'wk-edit-actions' },
      h('button', {
        type: 'button', className: 'btn btn--primary btn--compact', disabled: ctx.busy !== '', onClick: ctx.saveCard,
      }, ctx.busy === 'board' ? '…' : '保存'),
      h('button', { type: 'button', className: 'btn btn--ghost btn--compact', onClick: ctx.closeEditor }, '取消'),
      h('button', {
        type: 'button', className: 'btn btn--ghost btn--compact', 'data-dl': 'card-ask-diva',
        title: '把这张卡的情况填进聊天框（不发送）', onClick: () => deliverUiPick(cardAskText(card)),
      }, icon('i-msg', 13), h('span', null, '问问 Diva')),
      persist && (card.status === 'active' || card.status === 'paused')
        ? h('button', {
          type: 'button', className: 'btn btn--secondary btn--compact',
          'data-dl': 'persist-status-action',
          disabled: ctx.busy !== '',
          title: card.status === 'active'
            ? '立即暂停这条持久化；记录保留，可随时恢复'
            : '立即恢复这条持久化；状态与排期按宿主规则继续',
          onClick: ctx.togglePersistStatus,
        }, card.status === 'active' ? '暂停' : '恢复')
        : null,
      ctx.confirmDelete
        ? null
        : h('button', {
          type: 'button', className: 'btn btn--ghost btn--compact wk-danger-text wk-edit-danger',
          disabled: ctx.busy !== '', onClick: ctx.askDelete,
        }, persist ? '收起这条' : '删除卡片')));
}

/** 一列：列头（语义点 + 标题 + 张数 + 加卡/编辑列）+ 卡片 + 列底加卡。
    卡片视图里换成整行大卡；待办与已完成多一枚收起按钮，收起后只留列头。 */
function renderBoardColumn(h, column, columnIndex, ctx) {
  const cardsView = ctx.cardsView === true;
  const editing = ctx.editingColumn !== null && ctx.editingColumn.id === column.id;
  const adding = ctx.addingCard === column.id;
  const full = column.cards.length >= BOARD_MAX_CARDS;
  const collapsible = isFoldableColumn(column);
  const folded = collapsible && ctx.isFolded(column.id, column.kind === 'done');
  return h('section', {
    key: column.id,
    className: 'wk-col' + (cardsView ? ' wk-col--cards' : '') + (ctx.dropColumnId === column.id ? ' is-drop' : ''),
    'data-dl': 'board-column',
    'data-col': column.id,
    onDragOver: (event) => {
      if (folded) return;
      if (event !== null && typeof event === 'object' && typeof event.preventDefault === 'function') event.preventDefault();
      ctx.onDragOver(column.id, column.cards.length, event);
    },
    onDrop: (event) => {
      if (folded) return;
      if (event !== null && typeof event === 'object' && typeof event.preventDefault === 'function') event.preventDefault();
      ctx.onDrop(column.id, Number.isInteger(ctx.dropIndex) && ctx.dropIndex >= 0 ? ctx.dropIndex : column.cards.length);
    },
  },
  h('div', { className: 'wk-col-head' },
    collapsible
      ? h('button', {
        key: 'fold', type: 'button', className: 'wk-col-toggle',
        'aria-expanded': folded ? 'false' : 'true',
        'aria-label': (folded ? '展开「' : '收起「') + column.title + '」',
        title: folded ? '展开' : '收起',
        onClick: () => ctx.toggleFold(column.id, column.kind === 'done'),
      }, icon('i-chev', 12))
      : null,
    h('span', { className: 'wk-col-dot', 'data-kind': column.kind, 'aria-hidden': 'true' }),
    editing
      ? h('input', {
        type: 'text', className: 'wk-col-input', value: ctx.editingColumn.title, maxLength: 40,
        'aria-label': '分区名字', onChange: (event) => ctx.patchColumn({ title: event.target.value }),
      })
      : h('div', { className: 'wk-col-title-wrap' },
        h('div', { className: 'wk-col-title-row' },
          h('h3', { className: 'wk-col-title' }, column.title),
          h('span', { className: 'wk-col-count' }, String(column.cards.length))),
        column.kind === 'persistent' ? h('span', { className: 'wk-col-sub' }, '长期、反复做') : null),
    h('div', { className: 'wk-col-actions' },
      h('button', {
        type: 'button', className: 'btn btn--ghost btn--compact wk-col-edit-btn', 'aria-label': '编辑分区「' + column.title + '」',
        disabled: ctx.busy !== '' || adding, onClick: () => ctx.startEditColumn(column),
      }, '编辑'))),
  h('div', { className: 'wk-col-body', hidden: folded },
    editing
      ? h('div', { className: 'wk-col-edit' },
        ctx.columnError === null ? null : h('p', { className: 'wk-error', role: 'alert' }, ctx.columnError),
        h('div', { className: 'wk-edit-actions' },
          h('button', { type: 'button', className: 'btn btn--primary btn--compact', disabled: ctx.busy !== '', onClick: ctx.saveColumn }, '保存'),
          h('button', { type: 'button', className: 'btn btn--ghost btn--compact', onClick: ctx.cancelColumn }, '取消')),
        h('div', { className: 'wk-edit-actions' },
          ctx.confirmColumnDelete
            ? h('button', { type: 'button', className: 'btn btn--danger btn--compact', disabled: ctx.busy !== '', onClick: ctx.deleteColumn }, '真的删除分区')
            : h('button', { type: 'button', className: 'btn btn--ghost btn--compact wk-danger-text', disabled: ctx.busy !== '', onClick: ctx.deleteColumn }, '删除分区'),
          ctx.confirmColumnDelete
            ? h('button', { type: 'button', className: 'btn btn--ghost btn--compact', onClick: ctx.cancelColumn }, '取消删除')
            : null))
      : null,
    h('div', { className: 'wk-cards' },
      column.cards.map((card, index) => renderBoardCard(h, card, column, index, ctx))),
    adding
      ? h('div', { className: 'wk-add-form' },
        h('input', {
          type: 'text', className: 'wk-card-input', value: ctx.cardDraft, maxLength: 200,
          placeholder: column.kind === 'persistent' ? '这件事叫什么（例如：Epic 免费游戏）' : '这张卡片要做什么',
          onChange: (event) => ctx.setCardDraft(event.target.value),
          onKeyDown: (event) => {
            if (event === null || typeof event !== 'object') return;
            if (event.key === 'Enter') {
              if (typeof event.preventDefault === 'function') event.preventDefault();
              ctx.submitCard();
            }
            if (event.key === 'Escape') ctx.cancelAddCard();
          },
        }),
        /* 持久化要自己醒：标题之外还缺一句「醒来做什么」，缺了就不让加（不替人编一个）。 */
        column.kind === 'persistent'
          ? h('input', {
            type: 'text', className: 'wk-card-input', id: 'new-persist-instruction', value: ctx.persistDraft, maxLength: 2000,
            placeholder: '到点要它做什么',
            onChange: (event) => ctx.setPersistDraft(event.target.value),
            onKeyDown: (event) => {
              if (event === null || typeof event !== 'object') return;
              if (event.key === 'Enter') {
                if (typeof event.preventDefault === 'function') event.preventDefault();
                ctx.submitCard();
              }
              if (event.key === 'Escape') ctx.cancelAddCard();
            },
          })
          : null,
        ctx.cardError === null ? null : h('p', { className: 'wk-error', role: 'alert' }, ctx.cardError),
        h('div', { className: 'wk-edit-actions' },
          h('button', { type: 'button', className: 'btn btn--primary btn--compact', disabled: ctx.busy !== '', onClick: ctx.submitCard }, ctx.busy === 'board' ? '…' : '添加'),
          h('button', { type: 'button', className: 'btn btn--ghost btn--compact', onClick: ctx.cancelAddCard }, '取消')))
      : h('button', {
        type: 'button', className: 'wk-add', disabled: ctx.busy !== '' || full,
        title: full ? '一块看板最多 200 张卡片' : '添加卡片',
        'aria-label': full ? '这一列已满：一块看板最多 200 张卡片' : '添加卡片到「' + column.title + '」',
        onClick: () => ctx.startAddCard(column.id),
      }, full ? null : icon('i-plus', 12), full ? '已满 200 张卡片' : '添加卡片')));
}

/** 看板头卡：目标原话 + 目标状态 + 成功条件条数 + 卡片总数 + 要人/待批汇总 + 视图切换 + 目标详情入口。 */
function renderBoardHeader(h, goal, ctx) {
  const status = goalStatusOf(goal);
  const cards = ctx.boardReady ? countBoardCards(ctx.columns) : null;
  const summary = ctx.boardReady ? workSummaryOf(ctx.columns) : null;
  const summaryBits = summary === null
    ? []
    : [
      summary.attention > 0 ? h('span', { key: 'sum-a', className: 'wk-sum wk-sum--warn' }, '要你 ' + summary.attention) : null,
      summary.approval > 0 ? h('span', { key: 'sum-r', className: 'wk-sum wk-sum--danger' }, '待批 ' + summary.approval) : null,
      summary.high > 0 ? h('span', { key: 'sum-h', className: 'wk-sum' }, '高优 ' + summary.high) : null,
      summary.doing > 0 ? h('span', { key: 'sum-d', className: 'wk-sum' }, '在做 ' + summary.doing) : null,
    ].filter((node) => node !== null);
  return h('div', { className: 'wk-head panel', 'data-dl': 'board-head' },
    h('div', { className: 'wk-head-main' },
      h('h2', { className: 'wk-title', title: goal.statement }, goal.statement),
      h('div', { className: 'wk-meta' },
        h('span', { className: 'badge badge--' + status.tone }, status.label),
        h('span', null, '成功条件 ' + goal.successCriteria.length + ' 条'),
        h('span', null, cards === null
          ? (ctx.boardFailed ? '看板没读到' : '看板读取中…')
          : cards + ' 张卡片'),
        ...summaryBits)),
    h('div', { className: 'wk-head-actions' },
      h('button', {
        type: 'button', className: 'btn btn--secondary btn--compact', id: 'btn-work-goal-detail',
        onClick: ctx.openDetail,
      }, '目标详情'),
      typeof ctx.onAsk === 'function'
        ? h('button', {
          type: 'button', className: 'btn btn--secondary btn--compact', id: 'btn-work-ask-focus',
          title: '把问题填进左栏；发不发还是你按',
          onClick: () => ctx.onAsk('用工作看板（daily_board）或 assistant_todo 看一下目标「' + goal.statement
            + '」今天该推进什么：按轻重缓急给 3 条建议，说明哪些要我看、哪些你自己做。'),
        }, icon('i-spark', 13), '今天推进什么？')
        : null,
      /* 视图切换只改怎么看，不改数据：看板是横向 Trello 列，卡片是纵向大卡。 */
      h('div', { className: 'wk-view', role: 'group', 'aria-label': '看板视图' },
        h('button', {
          type: 'button', id: 'btn-work-view-board', className: 'wk-view-opt',
          'aria-pressed': ctx.view === 'board' ? 'true' : 'false',
          title: '横向分区看板', onClick: () => ctx.switchView('board'),
        }, '看板'),
        h('button', {
          type: 'button', id: 'btn-work-view-cards', className: 'wk-view-opt',
          'aria-pressed': ctx.view === 'cards' ? 'true' : 'false',
          title: '纵向大卡片', onClick: () => ctx.switchView('cards'),
        }, '卡片'))));
}

/** 列区末尾的「添加分区 / 满 12 个」控件；看板与卡片两个视图共用。 */
function renderAddColumnControl(h, ctx) {
  if (ctx.columns.length >= BOARD_MAX_COLUMNS) {
    return h('div', { key: 'wk-add-col-full', className: 'wk-add-col is-full' }, '最多 12 个分区');
  }
  if (!ctx.addingColumn) {
    return h('button', {
      key: 'wk-add-col', type: 'button', className: 'wk-add-col',
      disabled: ctx.busy !== '', onClick: ctx.startAddColumn,
    }, icon('i-plus', 13), '添加分区');
  }
  return h('div', { key: 'wk-add-col-form', className: 'wk-add-col-form' },
    h('input', {
      id: 'new-column-title',
      type: 'text', className: 'wk-card-input', value: ctx.columnDraft, maxLength: 40,
      placeholder: '分区名字（例如：本周）',
      onChange: (event) => ctx.setColumnDraft(event.target.value),
      onKeyDown: (event) => {
        if (event === null || typeof event !== 'object') return;
        if (event.key === 'Enter') {
          if (typeof event.preventDefault === 'function') event.preventDefault();
          ctx.submitColumn();
        }
        if (event.key === 'Escape') ctx.cancelAddColumn();
      },
    }),
    ctx.columnError === null ? null : h('p', { className: 'wk-error', role: 'alert' }, ctx.columnError),
    h('div', { className: 'wk-edit-actions' },
      h('button', {
        type: 'button', id: 'btn-new-column-submit', className: 'btn btn--primary btn--compact',
        disabled: ctx.busy !== '', onClick: ctx.submitColumn,
      }, '添加分区'),
      h('button', { type: 'button', className: 'btn btn--ghost btn--compact', onClick: ctx.cancelAddColumn }, '取消')));
}

/** 看板主体：看板视图横向滚动列区；卡片视图纵向大卡，末尾同样能加分区。 */
function renderBoardBody(h, ctx) {
  const missing = ctx.unplaced === undefined || ctx.unplaced === null ? 0 : ctx.unplaced.persist ?? 0;
  const foot = [
    h('p', { key: 'wk-foot', className: 'wk-foot' }, '卡片进「已完成」只代表这张卡做完；目标完成仍要在「目标详情」里逐条勾满成功条件。'),
    /* 没处落的条目照实说：不放在看不见的地方，也不假装它们不存在。 */
    missing === 0
      ? null
      : h('p', { key: 'wk-foot-missing', className: 'wk-foot', role: 'status' },
        '有 ' + missing + ' 条长期条目没处放：这块看板没有「持久化」分区，加一个就能看到。'),
  ].filter((node) => node !== null);
  if (ctx.cardsView) {
    return h('div', { className: 'wk-board-area wk-board-area--cards' },
      h('div', { className: 'wk-card-list' },
        ctx.displayColumns.map((column, index) => renderBoardColumn(h, column, index, ctx)),
        renderAddColumnControl(h, ctx)),
      foot);
  }
  const columnArea = h('div', {
    className: 'wk-scroll',
    ref: ctx.scrollRef,
    onScroll: ctx.onScrollBoard,
  },
  ctx.columns.map((column, index) => renderBoardColumn(h, column, index, ctx)),
  renderAddColumnControl(h, ctx));

  return h('div', { className: 'wk-board-area' },
    /* 看板工具条（2026-12-20 评审后加回）：分区数、左右滚动、添加分区都摆在列区上方，
       不用先猜「原来还能横向滑」，也不用滑到最后一列才能找到添加分区。 */
    h('div', { className: 'wk-board-bar' },
      h('span', { className: 'wk-board-meta' }, ctx.columns.length + ' 个分区'),
      h('div', { className: 'wk-board-tools' },
        h('button', {
          type: 'button', className: 'wk-nav-btn',
          'aria-label': '向左滚动看板', title: '向左滚动',
          disabled: !ctx.scrollState.left, onClick: () => ctx.scrollBoard(-1),
        }, icon('i-chev-l', 14)),
        h('button', {
          type: 'button', className: 'wk-nav-btn',
          'aria-label': '向右滚动看板', title: '向右滚动',
          disabled: !ctx.scrollState.right, onClick: () => ctx.scrollBoard(1),
        }, icon('i-chev-r', 14)),
        h('button', {
          type: 'button', className: 'btn btn--secondary btn--compact', id: 'btn-work-add-column',
          disabled: ctx.busy !== '' || ctx.columns.length >= BOARD_MAX_COLUMNS,
          title: ctx.columns.length >= BOARD_MAX_COLUMNS ? '最多 12 个分区' : '添加分区',
          onClick: ctx.startAddColumn,
        }, icon('i-plus', 12), ctx.columns.length >= BOARD_MAX_COLUMNS ? '已满 12 个分区' : '添加分区'))),
    h('div', { className: 'wk-scroll-wrap' }, columnArea),
    foot);
}

/** 新建目标弹窗的主体：原话 + 成功条件（一行一条）。 */
function renderNewGoalForm(h, ctx) {
  return h('div', { className: 'wk-form' },
    h('label', { className: 'dl-assist-field' },
      h('span', null, '目标（原话）'),
      h('textarea', {
        id: 'new-goal-statement',
        value: ctx.draft.statement, maxLength: 2000, rows: 3, placeholder: '想做成什么事',
        'data-autofocus': true,
        onChange: (event) => ctx.patchDraft({ statement: event.target.value }),
      })),
    h('label', { className: 'dl-assist-field' },
      h('span', null, '成功条件（一行一条）'),
      h('textarea', {
        id: 'new-goal-criteria',
        value: ctx.draft.criteria, rows: 4, placeholder: '至少一条；完成目标时要逐条勾满',
        onChange: (event) => ctx.patchDraft({ criteria: event.target.value }),
      })),
    ctx.draftError === null ? null : h('p', { className: 'wk-error', role: 'alert' }, ctx.draftError));
}

/** 工作页：目标切换器 + 选中目标的看板；目标详情仍是同页第二个栈（`hidden` 互斥）。 */
function WorkView(props) {
  const { focus = null, onOpenSchedule = null, onOpenTrace = null, onAsk = null } = props ?? {};
  const { createElement: h, useState, useEffect, useRef } = useReact();
  const { view, refresh } = useAssistPage(fetchWorkState);
  const [selectedId, setSelectedId] = useState('');
  const [confirmDeleteGoal, setConfirmDeleteGoal] = useState(false);
  const [workView, setWorkView] = useState(readWorkView());
  const [folded, setFolded] = useState({});
  const [board, setBoard] = useState({ state: 'idle', data: null, error: null });
  const [boardAttempt, setBoardAttempt] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [satisfied, setSatisfied] = useState({});
  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState(null);
  const [advancing, setAdvancing] = useState(null);
  const [boardError, setBoardError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ statement: '', criteria: '' });
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [draftError, setDraftError] = useState(null);
  const [addingCard, setAddingCard] = useState(null);
  const [cardDraft, setCardDraft] = useState('');
  /* 持久化那一列的第二个输入框：醒来到点要做什么。与标题分开存，空着就不让加。 */
  const [persistDraft, setPersistDraft] = useState('');
  const [cardError, setCardError] = useState(null);
  const [editingCard, setEditingCard] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingColumn, setEditingColumn] = useState(null);
  const [columnError, setColumnError] = useState(null);
  const [addingColumn, setAddingColumn] = useState(false);
  const [columnDraft, setColumnDraft] = useState('');
  const [dragCardId, setDragCardId] = useState('');
  const [dropColumnId, setDropColumnId] = useState('');
  const [dropIndex, setDropIndex] = useState(-1);
  const [confirmColumnDelete, setConfirmColumnDelete] = useState(false);
  const [scrollState, setScrollState] = useState({ left: false, right: false });
  const scrollRef = useRef(null);
  const lastCardId = useRef('');

  const rows = view.state === 'ready' && view.data !== null ? view.data.goals : [];
  /* 旧目标（E7 验收）先建、已 paused；工作页默认应落在还在跑的 DIVA 目标上。 */
  const orderedRows = orderedGoals(rows);
  const schedules = view.state === 'ready' && view.data !== null ? view.data.schedules : [];
  const adapter = view.state === 'ready' && view.data !== null ? view.data.adapter : '';
  const loading = view.state === 'loading';
  const failed = view.state === 'failed';
  const selectedGoal = rows.find((item) => item.id === selectedId) ?? null;
  const workTodos = view.state === 'ready' && view.data !== null ? view.data.todos : [];
  const workPersists = view.state === 'ready' && view.data !== null ? view.data.persists : [];
  /* 布局来自 `/boards`（只有列），卡片来自两份库；投影结果才是要画的东西。 */
  const layout = board.state === 'ready' && board.data !== null ? board.data.columns : [];
  const projected = projectBoard(
    layout,
    workTodos.filter((item) => item.goalId === selectedId),
    workPersists.filter((item) => item.goalId === selectedId),
  );
  const columns = projected.columns;
  const visibleColumns = workView === 'cards' ? cardsOrderOf(columns) : columns;
  /* 卡片编辑器挂在遮罩层里：先找到它当前所在列（分区下拉的 value 要用）。 */
  const editorFound = editingCard === null ? null : cardInColumns(columns, editingCard.id);
  const editorColumn = editorFound?.column ?? { id: '', title: '', kind: 'custom' };
  const goal = openId === null ? null : rows.find((item) => item.id === openId) ?? null;
  const goalIdsKey = orderedRows.map((item) => item.id).join('|');

  /* 默认选中：列表变了也只在「当前没选 / 选的没了」时换，不打断用户。
     `focus` 从任务页跳进来时优先选它（由下面的 effect 落选中状态）。 */
  useEffect(() => {
    if (orderedRows.length === 0) {
      if (selectedId !== '') setSelectedId('');
      return;
    }
    if (selectedId === '' || !orderedRows.some((item) => item.id === selectedId)) {
      setSelectedId(orderedRows[0].id);
    }
  }, [goalIdsKey]);

  /* 选中目标 → 读它的看板。切目标时先保留旧板过渡成 loading，避免闪一屏空态。
     同时清掉所有就地编辑状态：默认四列的 id 在每块看板都一样，草稿带到新板会上错地方。 */
  useEffect(() => {
    if (selectedId === '') {
      setBoard({ state: 'idle', data: null, error: null });
      return undefined;
    }
    setAddingCard(null);
    setCardDraft('');
    setPersistDraft('');
    setCardError(null);
    setEditingCard(null);
    setConfirmDelete(false);
    
    setEditingColumn(null);
    setColumnError(null);
    setConfirmColumnDelete(false);
    setAddingColumn(false);
    setColumnDraft('');
    setBoardError(null);
    setDragCardId('');
    setDropColumnId('');
    setDropIndex(-1);
    let alive = true;
    setBoard((previous) => (previous.data !== null && previous.data.goalId === selectedId
      ? { state: 'ready', data: previous.data, error: null }
      : { state: 'loading', data: null, error: null }));
    (async () => {
      const reply = await dailyCall(BOARDS_API + '?goalId=' + encodeURIComponent(selectedId));
      if (!alive) return;
      if (reply.ok !== true) {
        setBoard({ state: 'failed', data: null, error: { code: reply.code, message: reply.message } });
        return;
      }
      const next = boardOf(reply.body);
      if (next === null) {
        setBoard({ state: 'failed', data: null, error: { code: 'bad_response', message: '宿主返回的看板形状不对。' } });
        return;
      }
      setBoard({ state: 'ready', data: next, error: null });
    })();
    return () => { alive = false; };
  }, [selectedId, boardAttempt]);

  /* 任务页「去工作页」：选中对应目标，落在看板上；详情由目标头卡里的按钮另开。 */
  useEffect(() => {
    if (focus === null || focus.tab !== 'work') return;
    setOpenId(null);
    setSelectedId(focus.id);
  }, [focus === null ? '' : focus.id]);

  /* 互跳命中的目标胶囊可能在屏幕外：把它带进视野。没有 DOM（测试里的假宿主）就安静跳过。
     `focus` 只管高亮，不当持久选中态——点页签时 DailyPage 会清掉它（Review Focus 5）。 */
  useEffect(() => {
    if (focus === null || focus.tab !== 'work') return;
    const scope = typeof document === 'undefined' ? null : document;
    const node = scope !== null && typeof scope.querySelector === 'function'
      ? scope.querySelector('#work-pane [data-focus="true"]')
      : null;
    if (node !== null && node !== undefined && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [focus === null ? '' : focus.id, selectedId]);

  /* 添加分区的表单在列区末尾；从看板头卡点进来时把它滚进视野（窄面板里尤其重要）。
     没有 DOM（测试里的假宿主）就安静跳过。 */
  useEffect(() => {
    if (!addingColumn) return;
    const scope = typeof document === 'undefined' ? null : document;
    const node = scope !== null && typeof scope.querySelector === 'function' ? scope.querySelector('.wk-scroll') : null;
    if (node !== null && node !== undefined && typeof node.scrollTo === 'function') {
      node.scrollTo({ left: node.scrollWidth, behavior: 'smooth' });
    }
  }, [addingColumn]);

  /* 横向滚动把手：列放不下时给左右各一枚，不依赖浏览器是否显示细滚动条。 */
  const measureScroll = () => {
    const node = scrollRef.current;
    if (node === null || node === undefined) return;
    const width = typeof node.clientWidth === 'number' ? node.clientWidth : 0;
    const total = typeof node.scrollWidth === 'number' ? node.scrollWidth : 0;
    const left = typeof node.scrollLeft === 'number' ? node.scrollLeft : 0;
    setScrollState({ left: left > 4, right: left + width < total - 4 });
  };

  const scrollBoard = (direction) => {
    const node = scrollRef.current;
    if (node === null || node === undefined || typeof node.scrollBy !== 'function') return;
    node.scrollBy({ left: direction * 240, behavior: 'smooth' });
  };

  useEffect(() => {
    if (board.state !== 'ready' || workView !== 'board') return undefined;
    measureScroll();
    if (typeof ResizeObserver !== 'function') return undefined;
    const node = scrollRef.current;
    if (node === null || node === undefined) return undefined;
    const observer = new ResizeObserver(() => measureScroll());
    observer.observe(node);
    return () => observer.disconnect();
  }, [board.state, board.data === null ? -1 : board.data.version, columns.length, addingColumn, workView]);

  /* 打开卡片编辑器：焦点送进标题框；关闭后把焦点还给原卡片。 */
  useEffect(() => {
    if (editingCard === null) return;
    const scope = typeof document === 'undefined' ? null : document;
    const node = scope !== null && typeof scope.querySelector === 'function'
      ? scope.querySelector('#card-editor-title')
      : null;
    if (node !== null && node !== undefined && typeof node.focus === 'function') node.focus();
  }, [editingCard === null ? '' : editingCard.id]);

  useEffect(() => {
    if (editingCard !== null) return;
    const id = lastCardId.current;
    if (id === '') return;
    lastCardId.current = '';
    const scope = typeof document === 'undefined' ? null : document;
    const node = scope !== null && typeof scope.querySelector === 'function'
      ? scope.querySelector('[data-card="' + id + '"]')
      : null;
    if (node !== null && node !== undefined && typeof node.focus === 'function') node.focus();
  }, [editingCard === null ? '' : editingCard.id]);

  const submit = async (target, action, payload) => {
    if (busy !== '') return;
    setBusy(target.id + ':' + action);
    setAdvancing(null);
    setErrors((previous) => {
      const next = { ...previous };
      delete next[target.id];
      return next;
    });
    const result = await runGoalAction(target, action, payload);
    setBusy('');
    if (result.ok === true) {
      setNote({ tone: 'ok', text: GOAL_ACTION_LABEL[action] + '已提交：' + target.statement.slice(0, 30) });
    } else {
      setNote(null);
      setErrors((previous) => ({ ...previous, [target.id]: { code: result.code, message: result.message } }));
    }
    refresh();
  };

  const toggle = (goalId, index) => setSatisfied((previous) => {
    const current = Array.isArray(previous[goalId]) ? previous[goalId] : [];
    const next = current.includes(index) ? current.filter((value) => value !== index) : current.concat([index]);
    return { ...previous, [goalId]: next };
  });

  const refreshAll = () => {
    setBoardError(null);
    setBoardAttempt((value) => value + 1);
    refresh();
  };

  /* 切视图只换排版：就地编辑不跨视图带过去，避免在看不见的卡片上留着编辑器。 */
  const switchView = (next) => {
    if (next !== 'board' && next !== 'cards') return;
    if (next === workView) return;
    writeWorkView(next);
    setWorkView(next);
    setEditingCard(null);
    setConfirmDelete(false);
    
    setCardError(null);
    setAddingCard(null);
    setCardDraft('');
    setPersistDraft('');
    setEditingColumn(null);
    setConfirmColumnDelete(false);
    setColumnError(null);
    setAddingColumn(false);
    setColumnDraft('');
    setDragCardId('');
    setDropColumnId('');
    setDropIndex(-1);
  };

  /* 收起是偏好：按列 id 记在本地，刷新后待办/已完成还照旧收起。 */
  const isFolded = (columnId, fallback = false) => (folded[columnId] !== undefined ? folded[columnId] : readWorkFold(columnId, fallback));

  const toggleFold = (columnId, fallback = false) => {
    const next = !isFolded(columnId, fallback);
    writeWorkFold(columnId, next);
    setFolded((previous) => ({ ...previous, [columnId]: next }));
  };

  /* 整板保存：**只存布局**（列与顺序），卡片一律不写。带 `expectedVersion` 发；成功用回包换板。 */
  const saveColumns = async (next) => {
    const current = board.data;
    if (current === null || busy !== '') return false;
    setBusy('board');
    setBoardError(null);
    const reply = await dailyCall(BOARDS_API, {
      goalId: current.goalId,
      expectedVersion: current.version,
      columns: layoutOf(next),
    });
    setBusy('');
    if (reply.ok === true) {
      const updated = boardOf(reply.body);
      if (updated === null) {
        setBoardError({ code: 'bad_response', message: '宿主保存后返回的看板形状不对。' });
        return false;
      }
      setBoard({ state: 'ready', data: updated, error: null });
      return true;
    }
    if (reply.code === 'version_conflict') {
      setNote({ tone: 'warn', text: '这块看板刚被别处改过，已刷新到最新版本；刚才那一步没生效，请再来一次。' });
      setBoardError({ code: 'version_conflict', message: '看板已被别处改过；已重读，请再操作一次。' });
      setBoardAttempt((value) => value + 1);
      return false;
    }
    setBoardError({ code: reply.code, message: reply.message });
    return false;
  };

  /* 删除目标是不可逆的：第一次只进入确认态，第二次才真的删（并先备份）。 */
  const deleteGoal = async () => {
    const target = selectedGoal;
    if (target === null || busy !== '') return;
    if (!confirmDeleteGoal) { setConfirmDeleteGoal(true); return; }
    setBusy(target.id + ':delete');
    const reply = await assistCall('/goals', { action: 'delete', id: target.id, confirm: target.id });
    setBusy('');
    setConfirmDeleteGoal(false);
    if (reply.ok !== true) {
      setNote({ tone: 'bad', text: '目标没删成：' + (reply.message ?? '未知原因') });
      return;
    }
    setNote({ tone: 'ok', text: '已彻底删除目标：' + target.statement.slice(0, 30) });
    setOpenId(null);
    setSelectedId('');
    refreshAll();
  };

  const startAddCard = (columnId) => {
    setAddingCard(columnId);
    setCardDraft('');
    setPersistDraft('');
    setCardError(null);
    setEditingCard(null);
    setEditingColumn(null);
  };

  const cancelAddCard = () => {
    setAddingCard(null);
    setCardDraft('');
    setPersistDraft('');
    setCardError(null);
  };

  /* 卡片写入口：待办打 `/todos`，持久化打 `/persists`。写成功重读 `/state`——
     库是唯一真相，页面不自己改本地副本。 */
  const writeCard = async (kind, body) => {
    setBusy('board');
    const reply = await assistCall(kind === 'persist' ? '/persists' : '/todos', body);
    setBusy('');
    return reply;
  };

  /* 写失败：版本冲突要说清「刚被别处改过」并重读，不让编辑器停在一个过期版本上。 */
  const failCard = (reply) => {
    setCardError(cardWriteError(reply));
    if (reply.code !== 'version_conflict') return;
    setEditingCard(null);
    setConfirmDelete(false);
    
    setNote({ tone: 'warn', text: '这条刚被别处改过：已按最新版本重读，请再打开一次。' });
    refresh();
  };

  const submitCard = async () => {
    if (addingCard === null || busy !== '' || selectedGoal === null) return;
    const column = columns.find((item) => item.id === addingCard);
    if (column === undefined) {
      setCardError('这个分区已经不在这块看板里了。');
      return;
    }
    const title = cardDraft.trim();
    if (title === '') {
      setCardError('卡片需要标题。');
      return;
    }
    let reply;
    if (column.kind === 'persistent') {
      const instruction = persistDraft.trim();
      if (instruction === '') {
        setCardError('「到点要它做什么」不能空：持久化要自己醒，得知道醒来做什么。');
        return;
      }
      reply = await writeCard('persist', {
        action: 'add',
        input: { domain: 'work', goalId: selectedGoal.id, title, instruction },
      });
    } else {
      reply = await writeCard('todo', {
        action: 'add',
        /* 看板上的一张卡不等于一条要主人办的事：默认 agent 档，要进 Today 得显式给 attention。 */
        input: {
          domain: 'work', goalId: selectedGoal.id, title, note: '', column: column.id,
          lane: 'agent', source: { kind: 'agent' },
        },
      });
    }
    if (reply.ok !== true) {
      failCard(reply);
      return;
    }
    setCardError(null);
    setCardDraft('');
    setPersistDraft('');
    refresh();
  };

  const openEditor = (card) => {
    lastCardId.current = card.id;
    setEditingCard({
      id: card.id, kind: card.kind, version: card.version,
      title: card.title, note: card.note,
      lane: card.lane ?? 'agent', priority: card.priority ?? 'normal',
      ...(card.dueAt === undefined ? {} : { dueAt: card.dueAt }),
      ...(Array.isArray(card.subtasks) ? { subtasks: card.subtasks } : {}),
      /* 持久化的第二条文字是 instruction；后端没有「备注」这个字段。 */
      instruction: card.kind === 'persist' ? card.note : '',
      /* 持久化的运行状态（进行中 / 已暂停）也带进编辑器，副标题才能写清。 */
      ...(card.kind === 'persist' ? { status: card.status } : {}),
    });
    setConfirmDelete(false);
    
    setCardError(null);
    setAddingCard(null);
    setEditingColumn(null);
    setAddingColumn(false);
  };

  const closeEditor = () => {
    setEditingCard(null);
    setConfirmDelete(false);
    
    setCardError(null);
  };

  const patchEditing = (patch) => setEditingCard((previous) => (previous === null ? previous : { ...previous, ...patch }));
  const patchSubtask = (index, patch) => setEditingCard((previous) => {
    if (previous === null) return previous;
    const subtasks = (Array.isArray(previous.subtasks) ? previous.subtasks : []).map((item, at) => (at === index ? { ...item, ...patch } : item));
    return { ...previous, subtasks };
  });
  const addSubtask = () => setEditingCard((previous) => (previous === null
    ? previous
    : { ...previous, subtasks: [...(Array.isArray(previous.subtasks) ? previous.subtasks : []), { title: '', note: '', done: false }] }));
  const removeSubtask = (index) => setEditingCard((previous) => (previous === null
    ? previous
    : { ...previous, subtasks: (Array.isArray(previous.subtasks) ? previous.subtasks : []).filter((_, at) => at !== index) }));

  const saveCard = async () => {
    if (editingCard === null || busy !== '') return;
    const title = editingCard.title.trim();
    if (title === '') {
      setCardError('卡片需要标题。');
      return;
    }
    let reply;
    /* 只有这条卡真的有 subtasks 字段时才整组提交；旧卡/旧客户端不碰它。
       空标题行不落盘；有字段但清空则显式 []，让服务端删子项。 */
    const editedSubtasks = (Array.isArray(editingCard.subtasks) ? editingCard.subtasks : [])
      .map(item => ({
        ...(typeof item.id === 'string' && item.id !== '' ? { id: item.id } : {}),
        title: String(item.title ?? '').trim(),
        ...(String(item.note ?? '').trim() === '' ? {} : { note: String(item.note).trim() }),
        done: item.done === true,
      }))
      .filter(item => item.title !== '');
    if (editingCard.kind === 'persist') {
      const instruction = (editingCard.instruction ?? '').trim();
      if (instruction === '') {
        setCardError('「到点要它做什么」不能空。');
        return;
      }
      reply = await writeCard('persist', {
        action: 'update', id: editingCard.id, expectedVersion: editingCard.version,
        input: { title, instruction },
      });
    } else {
      reply = await writeCard('todo', {
        action: 'update', id: editingCard.id, expectedVersion: editingCard.version,
        input: {
          title,
          note: editingCard.note.trim(),
          lane: editingCard.lane ?? 'agent',
          priority: editingCard.priority ?? 'normal',
          dueAt: editingCard.dueAt ?? null,
          ...(Array.isArray(editingCard.subtasks) ? { subtasks: editedSubtasks } : {}),
        },
      });
    }
    if (reply.ok !== true) {
      failCard(reply);
      return;
    }
    setCardError(null);
    closeEditor();
    refresh();
  };;

  /* 删待办是真删（`remove`）；收起持久化只改状态（`close`），记录留在库里可查。 */
  const deleteCard = async () => {
    if (editingCard === null || busy !== '') return;
    const reply = editingCard.kind === 'persist'
      ? await writeCard('persist', { action: 'close', id: editingCard.id, expectedVersion: editingCard.version })
      : await writeCard('todo', { action: 'remove', id: editingCard.id, expectedVersion: editingCard.version });
    if (reply.ok !== true) {
      failCard(reply);
      return;
    }
    setCardError(null);
    closeEditor();
    refresh();
  };

  /* 持久化的状态只走 pause / resume 动作，和存标题 / 指令的 update 分开。
     成功后只同步状态与版本，保留编辑器里还没保存的文字。 */
  const togglePersistStatus = async () => {
    if (editingCard === null || busy !== '' || editingCard.kind !== 'persist') return;
    if (editingCard.status !== 'active' && editingCard.status !== 'paused') return;
    const action = editingCard.status === 'active' ? 'pause' : 'resume';
    const nextStatus = action === 'pause' ? 'paused' : 'active';
    const reply = await writeCard('persist', {
      action, id: editingCard.id, expectedVersion: editingCard.version,
    });
    if (reply.ok !== true) {
      failCard(reply);
      return;
    }
    const nextVersion = Number.isInteger(reply.body?.version)
      ? reply.body.version
      : Number.isInteger(reply.body?.item?.version) ? reply.body.item.version : undefined;
    setCardError(null);
    setEditingCard((previous) => (previous === null || previous.id !== editingCard.id ? previous : {
      ...previous,
      status: nextStatus,
      ...(nextVersion === undefined ? {} : { version: nextVersion }),
    }));
    refresh();
  };

  

  /* 挪一张待办：进语义列顺手改状态（看到的列就是它的状态），进自定义列只改归位。 */
  const moveCardTo = async (cardId, target, position) => {
    const found = cardInColumns(columns, cardId);
    const sameColumn = found !== null && found.column.id === target.id;
    /* 同列拖拽只有给了落点才有意义（重排）；没给就保持「不挪」的旧行为。 */
    if (found === null || (sameColumn && !Number.isInteger(position))) return;
    if (found.card.kind === 'persist') {
      setCardError('持久化不挪列：它就是「持久化」那一列。');
      return;
    }
    if (target.kind === 'persistent') {
      setCardError('待办不能挪进「持久化」：要长期反复做，请在那里新建一条持久化。');
      return;
    }
    const status = WORK_COLUMN_STATUS[target.kind];
    const reply = await writeCard('todo', {
      action: 'move', id: found.card.id, expectedVersion: found.card.version,
      input: {
        column: target.id,
        ...(status === undefined ? {} : { status }),
        ...(Number.isInteger(position) && position >= 0 ? { position } : {}),
      },
    });
    if (reply.ok !== true) {
      failCard(reply);
      return;
    }
    setCardError(null);
    refresh();
    /* 编辑器保持打开，可以连按移到更远的列；把卡片带进视野（拖拽之外的第二条路）。 */
    if (typeof setTimeout !== 'function') return;
    setTimeout(() => {
      const scope = typeof document === 'undefined' ? null : document;
      const node = scope !== null && typeof scope.querySelector === 'function'
        ? scope.querySelector('[data-card="' + cardId + '"]')
        : null;
      if (node !== null && node !== undefined && typeof node.scrollIntoView === 'function') {
        node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }, 0);
  };

  /* 卡面勾选子待办：整组替换 + 父卡 CAS；失败不本地假成功。 */
  const toggleSubtask = async (cardId, subtaskId) => {
    const found = cardInColumns(columns, cardId);
    if (found === null || busy !== '') return;
    const subtasks = (Array.isArray(found.card.subtasks) ? found.card.subtasks : []).map(item => (
      item.id === subtaskId ? { ...item, done: !item.done } : item
    ));
    const reply = await writeCard('todo', {
      action: 'update', id: cardId, expectedVersion: found.card.version, input: { subtasks },
    });
    if (reply.ok !== true) { failCard(reply); return; }
    setCardError(null);
    refresh();
  };

  const dropOnColumn = async (columnId, index) => {
    const cardId = dragCardId;
    setDragCardId('');
    setDropColumnId('');
    setDropIndex(-1);
    stopEdgeScroll();
    if (cardId === '' || busy !== '') return;
    const target = columns.find((column) => column.id === columnId);
    if (target === undefined) return;
    await moveCardTo(cardId, target, Number.isInteger(index) ? index : undefined);
  };

  const startEditColumn = (column) => {
    setEditingColumn({ id: column.id, title: column.title });
    setColumnError(null);
    setConfirmColumnDelete(false);
    setAddingColumn(false);
  };

  const patchColumn = (patch) => setEditingColumn((previous) => (previous === null ? previous : { ...previous, ...patch }));

  const saveColumn = async () => {
    if (editingColumn === null || busy !== '') return;
    const title = editingColumn.title.trim();
    if (title === '') {
      setColumnError('分区需要一个名字。');
      return;
    }
    const next = updateColumnInBoard(columns, editingColumn.id, { title });
    if (next === null) {
      setColumnError('这个分区已经不在这块看板里了。');
      return;
    }
    setColumnError(null);
    const saved = await saveColumns(next);
    if (saved) {
      setEditingColumn(null);
      setColumnError(null);
      setConfirmColumnDelete(false);
    }
  };

  const cancelColumn = () => {
    setEditingColumn(null);
    setColumnError(null);
    setConfirmColumnDelete(false);
  };

  const deleteColumn = async () => {
    if (editingColumn === null || busy !== '') return;
    const column = columns.find((item) => item.id === editingColumn.id);
    if (column === undefined) return;
    if (column.cards.length > 0) {
      setColumnError(column.kind === 'persistent'
        ? '这一列还有 ' + column.cards.length + ' 条持久化；先在库里收起它们（或换一条看板）才能删这个分区。'
        : '这一列还有 ' + column.cards.length + ' 张卡片，先移走才能删。');
      setConfirmColumnDelete(false);
      return;
    }
    if (columns.length <= 1) {
      setColumnError('至少要留一个分区。');
      setConfirmColumnDelete(false);
      return;
    }
    /* 破坏性操作两步：第一次只把按钮换成「真的删除分区」。 */
    if (!confirmColumnDelete) {
      setConfirmColumnDelete(true);
      return;
    }
    const next = removeColumnFromBoard(columns, editingColumn.id);
    if (next === null) {
      setColumnError('这个分区现在不能删。');
      setConfirmColumnDelete(false);
      return;
    }
    const saved = await saveColumns(next);
    if (saved) {
      setEditingColumn(null);
      setColumnError(null);
      setConfirmColumnDelete(false);
    }
  };

  const startAddColumn = () => {
    setAddingColumn(true);
    setColumnDraft('');
    setColumnError(null);
    setEditingColumn(null);
    setConfirmColumnDelete(false);
  };

  const cancelAddColumn = () => {
    setAddingColumn(false);
    setColumnDraft('');
    setColumnError(null);
    setConfirmColumnDelete(false);
  };

  const submitColumn = async () => {
    if (busy !== '') return;
    const title = columnDraft.trim();
    if (title === '') {
      setColumnError('分区需要一个名字。');
      return;
    }
    const next = addColumnToBoard(columns, makeColumn(title));
    if (next === null) {
      setColumnError('最多 12 个分区。');
      return;
    }
    setColumnError(null);
    const saved = await saveColumns(next);
    if (saved) {
      setAddingColumn(false);
      setColumnDraft('');
    }
  };

  const createGoal = async () => {
    const statement = draft.statement.trim();
    const criteria = draft.criteria.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
    if (statement === '') {
      setDraftError('写一句目标原话。');
      return;
    }
    if (criteria.length === 0) {
      setDraftError('至少写一条成功条件。');
      return;
    }
    if (criteria.length > 20) {
      setDraftError('最多 20 条成功条件。');
      return;
    }
    if (creatingBusy) return;
    setCreatingBusy(true);
    setDraftError(null);
    const reply = await assistCall('/goals', {
      action: 'upsert',
      input: { statement, successCriteria: criteria },
    });
    setCreatingBusy(false);
    if (reply.ok !== true) {
      setDraftError('创建失败（' + reply.code + '）：' + reply.message);
      return;
    }
    const item = reply.body !== null && typeof reply.body === 'object' ? reply.body.item : null;
    const id = item !== null && typeof item === 'object' && typeof item.id === 'string' ? item.id : '';
    setCreating(false);
    setDraft({ statement: '', criteria: '' });
    setNote({ tone: 'ok', text: '目标已创建：' + statement.slice(0, 30) });
    if (id !== '') setSelectedId(id);
    refresh();
  };

  const detailCtx = {
    focus, schedules, satisfied, errors, setErrors, busy, advancing, setAdvancing,
    submit, toggle, onOpenSchedule, onOpenTrace, onAsk,
    deleteGoal, confirmDeleteGoal, cancelDeleteGoal: () => setConfirmDeleteGoal(false),
    open: (id) => setOpenId(id),
    close: () => setOpenId(null),
  };

  const boardCtx = {
    onAsk: typeof onAsk === 'function' ? onAsk : null,
    columns, busy, boardError, boardReady: board.state === 'ready', boardFailed: board.state === 'failed',
    view: workView, switchView, cardsView: workView === 'cards', displayColumns: visibleColumns,
    /* 投影没处落的条目数：页脚照实说，不把看不见的条目当成不存在。 */
    unplaced: projected.unplaced,
    editorColumn, moveCardTo,
    isFolded, toggleFold,
    addingCard, cardDraft, persistDraft, cardError,
    editingCard, confirmDelete,
    editingColumn, columnError, confirmColumnDelete,
    addingColumn, columnDraft,
    dragCardId, dropColumnId, dropIndex,
    scrollState, scrollRef, scrollBoard,
    onScrollBoard: measureScroll,
    setCardDraft, setPersistDraft, setColumnDraft, setConfirmDelete,
    cancelDelete: () => setConfirmDelete(false),
    deleteGoal,
    confirmDeleteGoal,
    cancelDeleteGoal: () => setConfirmDeleteGoal(false),
    toggleSubtask,
    patchSubtask, addSubtask, removeSubtask,
    openDetail: () => {
      if (selectedGoal !== null) { setConfirmDeleteGoal(false); setOpenId(selectedGoal.id); }
    },
    startAddCard, cancelAddCard, submitCard,
    openEditor, closeEditor, patchEditing, saveCard,
    askDelete: () => { setConfirmDelete(true); },
    deleteCard, togglePersistStatus,
    startEditColumn, patchColumn, saveColumn, cancelColumn, deleteColumn,
    startAddColumn, cancelAddColumn, submitColumn,
    onDragStart: (cardId) => {
      setDragCardId(cardId);
      setDropColumnId('');
      setDropIndex(-1);
    },
    onDragEnd: () => {
      stopEdgeScroll();
      setDragCardId('');
      setDropColumnId('');
      setDropIndex(-1);
    },
    onDragOver: (columnId, index, event) => {
      setDropColumnId(columnId);
      setDropIndex(index);
      if (event !== null && typeof event === 'object') edgeScrollFrom(event);
    },
    onDrop: (columnId, index) => {
      stopEdgeScroll();
      return dropOnColumn(columnId, index);
    },
  };
  const noteNode = note === null
    ? null
    : h('p', {
      key: 'work-note', className: 'dl-assist-msg', 'data-tone': note.tone,
      role: 'status', 'aria-live': 'polite',
    }, note.text);

  const stageBar = h('div', { key: 'work-stage-bar', className: 'stage-bar' },
    /* 调度实现（`/state` 的 adapter）母版阶段条没有槽位，挂在 title 上不占版面。 */
    h('div', { className: 'stage-meta', title: adapter === '' ? undefined : '调度实现：' + adapter },
      h('strong', { id: 'work-summary' }, loading || failed ? '工作' : '工作 · ' + rows.length + ' 个目标')),
    h('div', { className: 'stage-actions' },
      /* 目标切换收进工具条（2026-12-20）：不再单独占一条通栏；顺序仍按状态排。
         只剩一个目标也照常显示下拉，换目标的入口不因数量少而消失。 */
      orderedRows.length === 0 ? null : h('label', { className: 'wk-goal-select' },
        h('span', null, '目标'),
        h('select', {
          'data-dl': 'goal-select', value: selectedId, 'aria-label': '选择目标',
          onChange: (event) => { setOpenId(null); setSelectedId(event.target.value); },
        }, orderedRows.map((item) => h('option', { key: item.id, value: item.id, title: item.statement }, item.statement)))),
      h('button', {
        type: 'button', className: 'btn btn--primary btn--compact', id: 'btn-work-new-goal',
        disabled: creatingBusy || loading,
        onClick: () => {
          setDraftError(null);
          setCreating(true);
        },
      }, icon('i-plus', 13), h('span', null, '新目标')),
      h('button', {
        type: 'button', className: 'btn btn--ghost btn--compact', id: 'btn-work-refresh',
        disabled: loading || busy === 'board',
        onClick: refreshAll,
      }, icon('i-refresh', 13), h('span', null, loading || busy === 'board' ? '读取中…' : '刷新'))));

  let boardBody = null;
  if (loading || failed) {
    boardBody = paneBody(h, { view, onRetry: refreshAll });
  } else if (rows.length === 0) {
    boardBody = paneBody(h, {
      view, empty: true, onRetry: refreshAll,
      emptyText: '还没有目标。新建一个目标，它就会有一块自己的看板。',
    });
  } else if (selectedGoal === null) {
    /* 刚创建/刚切目标、goal 列表还没回来的那一拍：摆骨架，不留白。 */
    boardBody = renderBoardSkeleton(h, workView === 'cards');
  } else {
    boardBody = [
      renderBoardHeader(h, selectedGoal, boardCtx),
      boardError === null
        ? null
        : h('p', {
          key: 'work-board-error', className: 'wk-error wk-error--board', role: 'alert',
        }, '看板没保存成功（' + boardError.code + '）：' + boardError.message),
      board.state === 'loading'
        ? renderBoardSkeleton(h, workView === 'cards')
        : board.state === 'failed'
          ? paneBody(h, {
            view: { state: 'failed', error: board.error },
            onRetry: () => setBoardAttempt((value) => value + 1),
          })
          : renderBoardBody(h, boardCtx),
    ];
  }

  const boardStack = h('div', {
    key: 'work-board-view', className: 'pane-stack wk-stack', id: 'work-board-view', hidden: goal !== null,
  },
  boardBody,
  view.state === 'ready' && rows.length === 0
    ? h('div', { key: 'work-empty-cta', className: 'wk-empty-cta' },
      h('button', {
        type: 'button', className: 'btn btn--primary',
        onClick: () => {
          setDraftError(null);
          setCreating(true);
        },
      }, '＋ 新目标'))
    : null);

  /* 详情栈：与看板栈并列，靠 `hidden` 互斥（母版 F-1c），不做路由。 */
  const detailStack = h('div', {
    key: 'work-detail-view', className: 'pane-stack', id: 'work-detail-view', hidden: goal === null,
  }, goal === null ? null : renderGoalDetailView(h, goal, detailCtx));

  /* 新建目标浮层：挂在 pane 里而不是 stage 直下，避免给 `.stage` 多造一行。 */
  const newGoalDialog = h(DailyDialog, {
    id: 'dlg-new-goal',
    title: '新建目标',
    open: creating,
    onClose: () => {
      if (!creatingBusy) setCreating(false);
    },
    foot: [
      h('button', {
        key: 'cancel', type: 'button', className: 'btn btn--ghost btn--compact',
        disabled: creatingBusy, onClick: () => setCreating(false),
      }, '取消'),
      h('button', {
        key: 'create', type: 'button', className: 'btn btn--primary btn--compact wk-create',
        disabled: creatingBusy || draft.statement.trim() === '' || draft.criteria.trim() === '',
        onClick: createGoal,
      }, creatingBusy ? '创建中…' : '创建目标'),
    ],
  }, creating ? renderNewGoalForm(h, {
    draft, draftError, patchDraft: (patch) => setDraft((previous) => ({ ...previous, ...patch })),
  }) : null);

  /* 卡片编辑器浮层：点卡进遮罩层，列表留在后面当上下文；关闭/点遮罩/Esc 都走 closeEditor。 */
  const cardDialog = h(DailyDialog, {
    id: 'dlg-card-editor',
    title: editingCard !== null && editingCard.kind === 'persist' ? '编辑持久化' : '编辑卡片',
    open: editingCard !== null,
    onClose: closeEditor,
    bodyClass: 'wk-dialog-body',
    foot: editingCard === null ? null : renderCardEditorFoot(h, boardCtx),
  }, editingCard === null ? null : renderCardEditor(h, boardCtx));

  return [
    h('div', { key: 'work-head', className: 'wk-head-wrap' }, stageBar),
    h('div', { key: 'work-pane', className: 'pane', id: 'work-pane' },
      noteNode, boardStack, detailStack, newGoalDialog, cardDialog),
  ];
}

/* 忽略清单的浏览器侧副本：宿主写 daily/ignored.json 是账本，这里只保证「点了立刻消失」。
   读不到存储就只在本次会话里生效，不假装已经持久化。 */
const IGNORED_CACHE = 'dsh-daily/ignored-keys';
function browserScope() {
  return typeof window === 'undefined' ? null : window;
}
function readIgnoredKeys() {
  try {
    const scope = browserScope();
    if (scope === null) return [];
    const raw = scope.localStorage.getItem(IGNORED_CACHE);
    const list = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(list) ? list.filter((key) => typeof key === 'string' && key !== '').slice(-500) : [];
  } catch {
    return [];
  }
}
function writeIgnoredKeys(keys) {
  try {
    const scope = browserScope();
    if (scope !== null) scope.localStorage.setItem(IGNORED_CACHE, JSON.stringify(keys.slice(-500)));
  } catch {
    /* 存储不可用：本次会话里仍生效，下一次刷新会重来——不谎称写成功。 */
  }
}

/* ── 个人助手 · 悄悄话页：消息流 + 依据 + 接受/忽略 ───────────────────────────

   数据 `GET /dsh-assistant/api/whispers`（契约 §8），动作 `POST` 同一前缀：
   `{action:'accept'|'ignore', id, idempotencyKey, scope?}`。

   三条硬规矩：
   1. **幂等键只由「哪一条 + 第几版」决定**（`id + '@v' + version`）：双击、切页、
     刷新后点同一条都是同一个键；宿主回 `duplicate:true` 就是「已经派过同一张工单」，
     页面照实说，不装作又成功了一次。
   2. **blocked 必须显示 `blockedReason` 原文**：不泛化成「失败」，也不自己编原因；
      宿主没给就照实说「没给原因」。
   3. **依据只来自 evidence**：可以展开/收起；一条都没有就说「这条没有依据」，
      不臆造来源。每条留 `data-trace-id`，E6 的追溯从那里接进去。 */

const WHISPER_KIND = { finding: '发现', suggestion: '建议', capability: '能力提案' };
const WHISPER_STATUS = {
  new: { label: '新的', tone: 'ok' },
  accepted: { label: '已接受', tone: 'ok' },
  ignored: { label: '已忽略', tone: 'muted' },
  blocked: { label: '受阻', tone: 'danger' },
  unknown: { label: '未知状态', tone: 'warn' },
};
const WHISPER_SOURCE = {
  gmail: 'Gmail',
  calendar: '日历',
  goal: '目标',
  schedule: '安排',
  ticket: '工单',
  user: '你自己',
};
const WHISPER_ACTION_LABEL = { accept: '接受', ignore_once: '忽略一次', ignore_always: '永久忽略' };

/** 一条依据 → 白名单。没有 ref 的依据不算依据（不许编）。 */
function evidenceOf(value) {
  const items = [];
  if (!Array.isArray(value)) return items;
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue;
    const ref = typeof item.ref === 'string' ? item.ref.trim() : '';
    if (ref === '') continue;
    items.push({
      sourceType: typeof item.sourceType === 'string' ? item.sourceType : '',
      ref,
      at: typeof item.at === 'string' ? item.at : '',
      quote: typeof item.quote === 'string' ? item.quote.trim() : '',
    });
  }
  return items;
}

/** `/whispers` 的 body → 行投影；`whispers` 不是数组就回 null（契约不符，按失败算）。 */
function whisperRowsOf(body) {
  if (body === null || typeof body !== 'object' || !Array.isArray(body.whispers)) return null;
  const rows = [];
  for (const item of body.whispers) {
    if (item === null || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (id === '' || title === '') continue; /* 半条记录不画 */
    rows.push({
      id,
      version: Number.isInteger(item.version) ? item.version : 0,
      kind: WHISPER_KIND[item.kind] === undefined ? 'unknown' : item.kind,
      title,
      body: typeof item.body === 'string' ? item.body.trim() : '',
      evidence: evidenceOf(item.evidence),
      status: WHISPER_STATUS[item.status] === undefined ? 'unknown' : item.status,
      blockedReason: typeof item.blockedReason === 'string' ? item.blockedReason.trim() : '',
      ticketId: typeof item.ticketId === 'string' ? item.ticketId : '',
      candidateId: typeof item.candidateId === 'string' ? item.candidateId : '',
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
      decidedAt: typeof item.decidedAt === 'string' ? item.decidedAt : '',
    });
  }
  return rows;
}

/** 幂等键：同一条记录、同一版本永远是同一个值（双击/切页/刷新都一样）。 */
function idempotencyKeyOf(row) {
  return row.id + '@v' + String(row.version);
}

/** 这条允许哪几个动作（契约 §9 没冻结悄悄话矩阵，这页按状态定，写进日志）。 */
function whisperActionsOf(row) {
  if (row.status === 'new') return ['accept', 'ignore_once', 'ignore_always'];
  /* 受阻的条目派不出工单，但可以不理它：至少能清掉。 */
  if (row.status === 'blocked') return ['ignore_once', 'ignore_always'];
  return [];
}

/** 动作 → POST 体（契约 §8：`{action,id,idempotencyKey,scope?}`）。 */
function whisperCommand(row, action) {
  if (WHISPER_ACTION_LABEL[action] === undefined) return null;
  const body = {
    action: action === 'accept' ? 'accept' : 'ignore',
    id: row.id,
    idempotencyKey: idempotencyKeyOf(row),
  };
  if (action === 'ignore_once') body.scope = 'once';
  if (action === 'ignore_always') body.scope = 'always';
  return { path: '/whispers', body };
}

async function runWhisperAction(row, action) {
  const request = whisperCommand(row, action);
  if (request === null) return { ok: false, code: 'invalid_input', message: '不认识这个动作。' };
  const reply = await assistCall(request.path, request.body);
  if (reply.ok !== true) return { ok: false, code: reply.code, message: reply.message };
  const payload = reply.body !== null && typeof reply.body === 'object' ? reply.body : {};
  return {
    ok: true,
    duplicate: payload.duplicate === true,
    ticketId: typeof payload.ticketId === 'string' ? payload.ticketId : '',
    candidateId: typeof payload.candidateId === 'string' ? payload.candidateId : '',
  };
}

/** 副手观察（observe 只读）：/dsh-daily-watch/api/shadow。 */
async function fetchWatchShadow() {
  const reply = await requestJson('/dsh-daily-watch/api/shadow?limit=100', {
    headers: { accept: 'application/json' }, cache: 'no-store',
  });
  if (reply === null) return { state: 'failed', data: null, error: { code: 'transport', message: '宿主没响应。' } };
  const body = reply.body;
  if (body === null || typeof body !== 'object' || body.ok !== true || !Array.isArray(body.entries)) {
    return { state: 'failed', data: null, error: {
      code: typeof body?.code === 'string' ? body.code : 'bad_response',
      message: typeof body?.message === 'string' ? body.message : 'shadow 不是约定的形状。',
    } };
  }
  const rows = body.entries.filter((row) => row !== null && typeof row === 'object' && typeof row.at === 'string').map((row) => ({
    at: row.at,
    date: typeof row.date === 'string' ? row.date : '',
    source: typeof row.source === 'string' ? row.source : '',
    ref: typeof row.ref === 'string' ? row.ref : '',
    title: typeof row.title === 'string' && row.title.trim() !== '' ? row.title.trim().slice(0, 200) : '(没有标题)',
    class: ['notify', 'action', 'fact', 'drop'].includes(row.class) ? row.class : 'drop',
    wouldNotify: row.wouldNotify === true,
    reason: typeof row.reason === 'string' ? row.reason.slice(0, 600) : '',
    confidence: Number.isFinite(Number(row.confidence)) ? Math.max(0, Math.min(1, Number(row.confidence))) : null,
    facts: Array.isArray(row.facts) ? row.facts
      .filter((change) => change !== null && typeof change === 'object')
      .map((change) => ({
        op: ['add', 'update', 'remove'].includes(change.op) ? change.op : '',
        id: typeof change.id === 'string' ? change.id : '',
        statement: typeof change.statement === 'string' ? change.statement.trim().slice(0, 600) : '',
      }))
      .filter((change) => change.op !== '' && change.statement !== '')
      .slice(0, 8) : [],
  }));
  return { state: 'ready', data: { mode: typeof body.mode === 'string' ? body.mode : 'observe', daysLeft: Number(body.daysLeft) || 0, rows }, error: null };
}

async function fetchWhisperState() {
  const reply = await assistCall('/whispers');
  if (reply.ok !== true) return { state: 'failed', data: null, error: { code: reply.code, message: reply.message } };
  const rows = whisperRowsOf(reply.body);
  if (rows === null) {
    return { state: 'failed', data: null, error: { code: 'bad_response', message: '宿主返回的 whispers 不是数组。' } };
  }
  return { state: 'ready', data: { rows }, error: null };
}

function whisperStatusOf(row) {
  return WHISPER_STATUS[row.status] === undefined ? WHISPER_STATUS.unknown : WHISPER_STATUS[row.status];
}

function whisperKindOf(row) {
  return WHISPER_KIND[row.kind] === undefined ? '未分类' : WHISPER_KIND[row.kind];
}

function whisperSourceOf(evidence) {
  if (WHISPER_SOURCE[evidence.sourceType] !== undefined) return WHISPER_SOURCE[evidence.sourceType];
  return evidence.sourceType === '' ? '未知来源' : evidence.sourceType;
}

/** 未决口径（D1 之后没有软忽略态）：有决策键的才算未决 = `new` + `blocked`。
    展开忽略菜单期间这条仍是 `new`，天然计入。页签徽标与阶段条摘共用这一个函数。 */
function pendingWhisperCount(rows) {
  return rows.filter((row) => row.status === 'new' || row.status === 'blocked').length;
}

/** 页头第二个计数：宿主给「已忽略」终态的条数（契约没有 scope 字段，只区分 ignored）。 */
function ignoredWhisperCount(rows) {
  return rows.filter((row) => row.status === 'ignored').length;
}

/** 「最近处理」= 已经决过、不需要再决策的（接受 / 忽略）。`blocked` 还要决策，留在主列表。 */
function recentWhispersOf(rows) {
  return rows
    .filter((row) => row.status === 'accepted' || row.status === 'ignored')
    .slice()
    .sort((left, right) => {
      if (left.decidedAt === right.decidedAt) return 0;
      return left.decidedAt < right.decidedAt ? 1 : -1;
    });
}

/** 「最近处理」的一行：母版只读三件套 `.crow`（图标 + 标题 + 元信息）。 */
function renderRecentWhisper(h, row) {
  const accepted = row.status === 'accepted';
  const meta = accepted ? '接受' : '忽略';
  return h('div', { key: 'recent-' + row.id, className: 'crow', 'data-row': row.id },
    icon(accepted ? 'i-check' : 'i-close', 14),
    h('h4', { className: 'crow-title' }, row.title),
    h('span', { className: 'crow-meta' },
      meta
      + (accepted && row.ticketId !== '' ? ' · 工单 ' + row.ticketId : '')
      + (row.decidedAt === '' ? '' : ' · ' + clockLabel(row.decidedAt))));
}

/**
 * 一条悄悄话 = 母版 `div.wh`。内部顺序固定（蓝图 H-3 第 4 条）：
 * `.wh-top`（类型徽标 + 状态 + 时间）→ `h3` → `p` → `.wh-act` → `.ev-list` → `.wh-result`。
 *
 * 「忽略」是**就地展开的二选一**（D1）：契约里没有软忽略态，本地记「已忽略」刷新即失，
 * 就是撒谎。所以点「忽略」只把这一行换成两枚真键（只忽略这次 / 永久忽略）+ 取消，
 * 选中才发请求；没选之前不摆结果条、不写「已忽略」。
 */
function renderWhisperUnit(h, row, ctx) {
  const status = whisperStatusOf(row);
  const actions = whisperActionsOf(row);
  const expanded = ctx.expanded[row.id] === true;
  const menuOpen = ctx.ignoreMenuFor === row.id;
  const error = ctx.errors[row.id];
  const busy = (action) => ctx.busy === row.id + ':' + action;
  const frozen = ctx.busy !== '';

  const decision = [];
  if (menuOpen) {
    decision.push(h('button', {
      key: 'ignore_once',
      type: 'button',
      className: 'btn btn--secondary btn--compact',
      disabled: frozen,
      onClick: () => ctx.submit(row, 'ignore_once'),
    }, busy('ignore_once') ? '…' : '只忽略这次'));
    decision.push(h('button', {
      key: 'ignore_always',
      type: 'button',
      className: 'btn btn--danger btn--compact',
      disabled: frozen,
      onClick: () => ctx.submit(row, 'ignore_always'),
    }, busy('ignore_always') ? '…' : '永久忽略'));
    /* 取消只是收起菜单：契约没有撤销动作，这枚键不假装撤销了什么。 */
    decision.push(h('button', {
      key: 'ignore_cancel',
      type: 'button',
      className: 'btn btn--ghost btn--compact',
      onClick: () => ctx.closeIgnoreMenu(),
    }, '取消'));
  } else if (actions.length > 0) {
    if (actions.indexOf('accept') !== -1) {
      decision.push(h('button', {
        key: 'accept',
        type: 'button',
        className: 'btn btn--primary btn--compact',
        disabled: frozen,
        onClick: () => ctx.submit(row, 'accept'),
      }, busy('accept') ? '…' : '接受'));
    }
    if (actions.indexOf('ignore_once') !== -1) {
      decision.push(h('button', {
        key: 'ignore',
        type: 'button',
        className: 'btn btn--secondary btn--compact',
        disabled: frozen,
        onClick: () => ctx.openIgnoreMenu(row.id),
      }, '忽略'));
    }
  }

  const actRow = h('div', { className: 'wh-act' },
    row.evidence.length === 0
      ? null
      : h('button', {
        key: 'evidence',
        type: 'button',
        className: 'btn btn--ghost btn--compact',
        'aria-expanded': expanded ? 'true' : 'false',
        'aria-controls': 'ev-' + row.id,
        onClick: () => ctx.toggleEvidence(row.id),
      }, h('span', null, '依据 ' + row.evidence.length + ' 条')),
    h('button', {
      key: 'ask',
      type: 'button',
      className: 'btn btn--ghost btn--compact',
      onClick: () => deliverUiPick('关于这条悄悄话「' + row.title + '」，你怎么看？'),
    }, icon('i-msg', 12), h('span', null, '问 Diva')),
    typeof ctx.onOpenTrace === 'function'
      ? h('button', {
        key: 'trace',
        type: 'button',
        className: 'btn btn--ghost btn--compact',
        onClick: () => ctx.onOpenTrace({ type: 'whisper', id: row.id }),
      }, '追溯')
      : null,
    h('span', { key: 'gap', className: 'gap', 'aria-hidden': 'true' }),
    decision);

  /* 依据区：`span.k` 放 `sourceType` 原词（不翻译，未确认 3），`span.v` 放 ref + 引用原文。
     收起时连行都不画，只留一个 hidden 的空壳——`aria-expanded` 与 `hidden` 成对。 */
  const evidence = row.evidence.length === 0
    ? h('p', { key: 'no-evidence', className: 'dl-assist-hint' }, '这条没有依据。')
    : h('div', { key: 'ev', className: 'ev-list', id: 'ev-' + row.id, hidden: !expanded },
      expanded
        ? row.evidence.map((item, index) => h('div', {
          key: 'ev-item-' + index,
          className: 'ev-item',
        },
        h('span', { className: 'k', title: whisperSourceOf(item) }, item.sourceType === '' ? '未知来源' : item.sourceType),
        h('span', { className: 'v' },
          item.ref + (item.quote === '' ? '' : ' · 「' + item.quote + '」'))))
        : null);

  /* 结果条永远在最后：折叠依据时不会把它看成下一条的。 */
  const result = row.status === 'accepted'
    ? h('div', { key: 'result', className: 'wh-result' },
      '已接受' + (row.ticketId === '' ? '。' : '，派出的工单：' + row.ticketId)
      + (row.candidateId === '' ? '' : '；候选：' + row.candidateId))
    : row.status === 'ignored'
      ? h('div', { key: 'result', className: 'wh-result', 'data-tone': 'mute' },
        '已忽略' + (row.decidedAt === '' ? '。' : ' · ' + clockLabel(row.decidedAt)))
      : row.status === 'blocked'
        ? h('div', { key: 'result', className: 'wh-result', 'data-tone': 'warn' },
          '受阻：' + (row.blockedReason === '' ? '宿主没给原因，去追溯里看。' : row.blockedReason))
        : null;

  return h('div', {
    key: row.id,
    className: 'wh',
    'data-dl': 'whisper',
    'data-trace-id': 'whisper:' + row.id,
    'data-status': row.status,
  },
  h('div', { className: 'wh-top' },
    h('span', { className: 'badge badge--plain' }, whisperKindOf(row)),
    h('span', null, status.label),
    row.createdAt === '' ? null : h('time', { dateTime: row.createdAt }, clockLabel(row.createdAt))),
  h('h3', null, row.title),
  row.body === '' ? null : h('p', null, row.body),
  actRow,
  evidence,
  error === undefined
    ? null
    : h('p', { key: 'error', className: 'det-note', 'data-tone': 'danger' },
      '操作没成功（' + error.code + '）：' + error.message),
  result);
}

/** 悄悄话页：`.stage-bar`（两种计数）+ `.pane#whisper-pane > .pane-stack`（三节）。
    滚动归 `.pane`（D5）；没有详情层，也不做钻取。 */
function WhisperView(props) {
  const { onOpenTrace = null } = props ?? {};
  const { createElement: h, useState } = useReact();
  const { view, refresh } = useAssistPage(fetchWhisperState);
  const [expanded, setExpanded] = useState({});
  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState(null);
  /* 只记「哪一行展开了忽略菜单」，**不记「已忽略」**：契约里没有那个状态（D1）。 */
  const [ignoreMenuFor, setIgnoreMenuFor] = useState(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(true);

  const submit = async (row, action) => {
    if (busy !== '') return;
    setIgnoreMenuFor(null);
    setBusy(row.id + ':' + action);
    setErrors((previous) => {
      const next = { ...previous };
      delete next[row.id];
      return next;
    });
    const result = await runWhisperAction(row, action);
    setBusy('');
    if (result.ok !== true) {
      setNote(null);
      setErrors((previous) => ({ ...previous, [row.id]: { code: result.code, message: result.message } }));
    } else if (action === 'accept') {
      /* 宿主回的 duplicate 是「同一张工单已经派过」：照实说，不装作又成功了一次。 */
      const text = result.duplicate
        ? '已经派过同一张工单' + (result.ticketId === '' ? '。' : '：' + result.ticketId)
        : '已接受' + (result.ticketId === '' ? '。' : '，派出的工单：' + result.ticketId);
      setNote({ tone: result.duplicate ? 'warn' : 'ok', text });
    } else {
      setNote({ tone: 'ok', text: action === 'ignore_once' ? '已忽略这一条。' : '已永久忽略，之后不再提。' });
    }
    refresh();
  };

  const toggleEvidence = (id) => setExpanded((previous) => ({ ...previous, [id]: previous[id] !== true }));
  const openIgnoreMenu = (id) => { setNote(null); setIgnoreMenuFor(id); };
  const closeIgnoreMenu = () => setIgnoreMenuFor(null);

  const rows = view.state === 'ready' && view.data !== null ? view.data.rows : [];
  const pending = pendingWhisperCount(rows);

  const loading = view.state === 'loading';
  const failed = view.state === 'failed';
  /* 页头两句话都只报事实：读盘中/失败不拿 0 冒充结果（R7）。 */
  const summaryText = loading
    ? '悄悄话 · 读取中'
    : failed
      ? '悄悄话 · 没读到'
      : pending === 0
        ? '悄悄话 · 都处理完了'
        : '悄悄话 · ' + pending + ' 条等你决定';
  const ignored = ignoredWhisperCount(rows);
  const permText = loading || failed
    ? ''
    : ignored === 0 ? '没有忽略过的' : ignored + ' 条已忽略';

  /* 未知（读取中/没读到）时连分隔符一起不画：留一个空 `·` 会读成「悄悄话 · 读取中 ·」。 */
  const permBits = permText === ''
    ? null
    : [h('span', null, '·'), h('span', { id: 'whisper-perm-count' }, permText)];

  const stageBar = h('div', { key: 'whisper-stage-bar', className: 'stage-bar' },
    h('div', { className: 'stage-meta' },
      h('strong', { id: 'whisper-summary' }, summaryText),
      permBits),
    h('div', { className: 'stage-actions' },
      h('button', {
        type: 'button',
        className: 'btn btn--ghost btn--compact',
        id: 'btn-whisper-refresh',
        disabled: loading,
        onClick: refresh,
      }, icon('i-refresh', 13), h('span', null, loading ? '读取中…' : '刷新'))));

  const ctx = {
    expanded, toggleEvidence, busy, errors, submit, onOpenTrace,
    ignoreMenuFor, openIgnoreMenu, closeIgnoreMenu,
  };
  const units = rows.map((row) => renderWhisperUnit(h, row, ctx));
  const recent = recentWhispersOf(rows);

  /* 三节顺序固定：她注意到的（待决）→ 她按什么写（判断标准）→ 最近处理（已决）。 */
  const listGroup = h('div', { key: 'whisper-list-group', className: 'sec-group' },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, '她注意到的'),
      h('span', { className: 'sec-count', 'data-dl': 'sec-count' }, '接受会派工单')),
    paneBody(h, {
      view,
      empty: rows.length === 0,
      emptyText: '还没有悄悄话。她注意到什么、想改什么，会先放到这里。',
      onRetry: refresh,
      panelId: 'whisper-list',
      children: units,
    }));

  const rulesGroup = h('div', { key: 'whisper-rules-group', className: 'sec-group' },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, '她按什么写'),
      h('span', { className: 'sec-count', 'data-dl': 'sec-count' }, '三条规则'),
      h('div', { className: 'sec-end' },
        h('button', {
          type: 'button',
          className: 'tog-btn',
          'aria-expanded': rulesOpen ? 'true' : 'false',
          'aria-controls': 'sec-rules',
          'aria-label': '收起或展开写作规则',
          onClick: () => setRulesOpen(!rulesOpen),
        }, icon('i-chev', 14)))),
    h('div', { className: 'panel', id: 'sec-rules', hidden: !rulesOpen },
      h('ol', { className: 'rule-list' },
        /* 三条都是代码里真实成立的规则（未确认 4）：没有正式规则文档，不抄母版文案。 */
        h('li', null, '只在有依据时写：每条都必须带一个 ref，没有 ref 的不进这一页。'),
        h('li', null, '同一条在同一版本里只提一次；版本变了才算新的一条。'),
        h('li', null, '你不决定它就一直在；永久忽略之后不再提这条。'))));

  const recentGroup = h('div', { key: 'whisper-recent-group', className: 'sec-group' },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, '最近处理'),
      h('span', {
        className: 'sec-count',
        id: 'recent-wh-count',
        'data-dl': 'sec-count',
      }, loading ? '读取中' : failed ? '没读到' : recent.length + ' 条'),
      h('div', { className: 'sec-end' },
        h('button', {
          type: 'button',
          className: 'tog-btn',
          'aria-expanded': recentOpen ? 'true' : 'false',
          'aria-controls': 'sec-recent-wh',
          'aria-label': '收起或展开最近处理',
          onClick: () => setRecentOpen(!recentOpen),
        }, icon('i-chev', 14)))),
    h('div', { className: 'panel', id: 'sec-recent-wh', hidden: !recentOpen },
      loading || failed
        ? null
        : recent.length === 0
          ? h('div', { className: 'empty-state' }, '还没有处理过任何一条。')
          : recent.map((row) => renderRecentWhisper(h, row))));

  const pane = h('div', { key: 'whisper-pane', className: 'pane', id: 'whisper-pane' },
    h('div', { className: 'pane-stack' },
      note === null ? null : h('p', { key: 'whisper-note', className: 'dl-assist-msg', 'data-tone': note.tone }, note.text),
      listGroup,
      h('p', { key: 'whisper-source-note', className: 'source-strip-meta' }, '每条都带依据；没有依据的条目不进这一页。'),
      rulesGroup,
      recentGroup));

  return [stageBar, pane];
}

/* ── 右栏：Today 的空态与按天分区 ────────────────────────────────────────────

   验证期用的示例卡（今天天气 / 每日推荐）与四条演示任务在 2026-11-15 按主人要求
   删掉了：那些只是验证能力，不是内容。Today 现在只画 worker 真正写下的卡，
   没有就一句话——不摆假数据，也不新造示例。 */

/* 没跑过 ≠ 今天没事（R7）：这句话只许说「还没看过」，不许替主人宣布「没有要注意的事」。 */
const TODAY_EMPTY_TEXT = '今天还没梳理过，这里先空着。点上面的「梳理一次」，不用等定时。';

/** Today「需要注意」只展开这么多条待办：其余留在工作页，保证「今天先做什么」看得清。 */
const TODAY_TODO_LIMIT = 6;

/** '2026-11-15' → '11 月 15 日'；不是今年的带上年份，免得历史跨年分不清。 */
function dayHeading(date, now) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof date === 'string' ? date : '');
  if (match === null) return typeof date === 'string' ? date : '';
  const day = now instanceof Date ? now : new Date();
  const head = Number(match[2]) + ' 月 ' + Number(match[3]) + ' 日';
  return Number(match[1]) === day.getFullYear() ? head : match[1] + ' 年 ' + head;
}

/**
 * 一天 → spec 节点：日期分区头 + 每张卡（标题 + 可选正文 + 可选 nodes）。日期不进卡里。
 *
 * 卡内顺序固定为 title（card 的标题）、body（小字）、nodes（worker 写的 genui
 * 节点，原样交给 renderSpec）。没有 nodes 的旧卡就是「标题 + 正文」两行，行为不变。
 *
 * 这一版右栏改成手写 DOM 之后不再经过它渲染，但**契约没变**：它是「一张卡怎么排」
 * 的唯一文字化定义，`tests/daily-client.test.mjs` 按它断言（卡里不写日期、半张卡不画、
 * nodes 原样保留）。留着它比留一段注释更可靠——改排布却忘了改契约时，测试会红。
 */
function daySection(day, now) {
  const nodes = [{ type: 'divider', label: dayHeading(day.date, now) }];
  const cards = Array.isArray(day.cards) ? day.cards : [];
  for (const item of cards) {
    const row = item !== null && typeof item === 'object' ? item : {};
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const body = typeof row.body === 'string' ? row.body.trim() : '';
    const extra = Array.isArray(row.nodes) ? row.nodes : [];
    if (title === '' || (body === '' && extra.length === 0)) continue; /* 半张卡不画 */
    const items = [];
    if (body !== '') items.push(t(body, 'body'));
    for (const node of extra) items.push(node);
    nodes.push({ type: 'card', title, items });
  }
  return nodes;
}

/** 整页 spec：今天一块（没卡就一句空态）+ 历史倒序往下；没卡的日子不画分区头。 */
function todaySpec(data, now) {
  const items = daySection(data, now);
  if (data.cards.length === 0) items.push({ type: 'text', size: 'muted', content: TODAY_EMPTY_TEXT });
  for (const day of data.history) items.push.apply(items, daySection(day, now));
  return { items };
}

/* ── 个人助手 · 追溯页：一条记录是怎么来的、怎么执行的 ───────────────────────

   数据 `GET /dsh-assistant/api/trace?type=goal|schedule|whisper|ticket&id=…`（契约 §7）：
   `{node, upstream[], downstream[], missing[], degraded}`，`Ref = {type,id,label,at?,state?}`。

   三条硬规矩：
   1. **降级要显式**：`degraded:true` 或 `missing` 非空时，把缺的引用逐条列出来
      （「这张工单的记录找不到了」），已有字段照常显示，不报错、不空白。
   2. **`state:'unknown'` 就说「未知」**：认不出来的状态词画原词，不猜成成功或失败。
   3. **恢复操作复用既有入口**：只有 `state==='failed_retryable'` 的工单给「重试」，
      走 `POST /orchestrator/api/tickets/:id/retry`（带 `x-orchestrator-request: 1`），
      不新造反口；其它状态不摆按钮。

   它是同页的详情面板（不是新页签）：从工作目标详情、任务行、悄悄话任一条打开，
   `← 返回` 回到原来那一页。 */

const TRACE_TYPE = {
  goal: { label: '目标', unit: '个' },
  schedule: { label: '安排', unit: '条' },
  whisper: { label: '悄悄话', unit: '条' },
  ticket: { label: '工单', unit: '张' },
  receipt: { label: '回执', unit: '条' },
  source: { label: '来源', unit: '个' },
  decision: { label: '决定', unit: '个' },
  assignment: { label: '执行', unit: '次' },
};

/* 契约 §9 的两套状态词，这里只做显示映射；认不出来画原词，不猜。 */
const TRACE_STATE = {
  waiting: { label: '等待外部', tone: 'warn' },
  running: { label: '执行中', tone: 'ok' },
  succeeded: { label: '成功', tone: 'ok' },
  failed_retryable: { label: '失败（可重试）', tone: 'danger' },
  failed_terminal: { label: '失败（终局）', tone: 'danger' },
  scheduled: { label: '已安排', tone: 'ok' },
  paused: { label: '已暂停', tone: 'warn' },
  cancelled: { label: '已取消', tone: 'warn' },
  missed: { label: '已错过', tone: 'warn' },
  unknown: { label: '未知', tone: 'warn' },
};

function traceTypeOf(type) {
  return TRACE_TYPE[type] === undefined ? { label: type === '' ? '未知类型' : type, unit: '条' } : TRACE_TYPE[type];
}

/** 一条 Ref → 白名单；没有 type 或 id 的不算引用（半条记录不画）。 */
function traceRefOf(value) {
  if (value === null || typeof value !== 'object') return null;
  const type = typeof value.type === 'string' ? value.type : '';
  const id = typeof value.id === 'string' ? value.id : '';
  if (type === '' || id === '') return null;
  return {
    type,
    id,
    label: typeof value.label === 'string' ? value.label.trim() : '',
    at: typeof value.at === 'string' ? value.at : '',
    state: typeof value.state === 'string' ? value.state : '',
  };
}

function traceRefsOf(value) {
  const refs = [];
  if (!Array.isArray(value)) return refs;
  for (const item of value) {
    const ref = traceRefOf(item);
    if (ref !== null) refs.push(ref);
  }
  return refs;
}

/** `/trace` 的 body → 投影；五个键缺一个就回 null（契约不符，按失败算）。 */
function traceOf(body) {
  if (body === null || typeof body !== 'object') return null;
  const node = traceRefOf(body.node);
  if (node === null) return null;
  if (!Array.isArray(body.upstream) || !Array.isArray(body.downstream) || !Array.isArray(body.missing)) return null;
  if (typeof body.degraded !== 'boolean') return null;
  return {
    node,
    upstream: traceRefsOf(body.upstream),
    downstream: traceRefsOf(body.downstream),
    missing: traceRefsOf(body.missing),
    degraded: body.degraded,
  };
}

function traceDegradedOf(projection) {
  return projection.degraded === true || projection.missing.length > 0;
}

function traceMissingTextOf(ref) {
  const kind = traceTypeOf(ref.type);
  return '这' + kind.unit + kind.label + '的记录找不到了';
}

function traceStateOf(ref) {
  const known = TRACE_STATE[ref.state];
  if (known !== undefined) return { label: known.label, tone: known.tone, raw: false };
  if (ref.state === '') return null;
  /* 不认识的词照原样画：它是宿主给的事实，但不是我们词表里的意思，不去猜。 */
  return { label: ref.state, tone: 'warn', raw: true };
}

/** 只有「失败可重试」的工单能点重试；契约 §9 的执行态词决定，不从别处推。 */
function traceRetryableOf(ref) {
  return ref.type === 'ticket' && ref.state === 'failed_retryable';
}

async function fetchTrace(entry) {
  const reply = await assistCall('/trace?type=' + encodeURIComponent(entry.type) + '&id=' + encodeURIComponent(entry.id));
  if (reply.ok !== true) return { state: 'failed', data: null, error: { code: reply.code, message: reply.message } };
  const projection = traceOf(reply.body);
  if (projection === null) {
    return {
      state: 'failed',
      data: null,
      error: { code: 'bad_response', message: '宿主返回的追溯缺 node / upstream / downstream / missing / degraded 之一。' },
    };
  }
  return { state: 'ready', data: projection, error: null };
}

/** 复用既有恢复入口（不新造）：`POST /orchestrator/api/tickets/:id/retry`。 */
async function retryTicket(id) {
  const scope = typeof window === 'undefined' ? null : window;
  if (scope === null || typeof scope.fetch !== 'function') {
    return { ok: false, code: 'no_host', message: '宿主没有响应：这个页面没连到宿主。' };
  }
  let reply;
  try {
    reply = await scope.fetch('/orchestrator/api/tickets/' + encodeURIComponent(id) + '/retry', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-orchestrator-request': '1',
      },
      body: '{}',
    });
  } catch {
    return { ok: false, code: 'unreachable', message: '宿主没响应或接口不可达。' };
  }
  let payload = null;
  try {
    payload = typeof reply.json === 'function' ? await reply.json() : null;
  } catch {
    payload = null;
  }
  const status = Number(reply.status) || 0;
  const object = payload !== null && typeof payload === 'object' ? payload : {};
  if (reply.ok === true && (object.retried === true || object.ok === true)) return { ok: true };
  const code = typeof object.code === 'string' && object.code !== ''
    ? object.code
    : typeof object.error === 'string' && object.error !== ''
      ? object.error
      : 'http_' + status;
  const message = typeof object.message === 'string' && object.message !== '' ? object.message : 'HTTP ' + status;
  return { ok: false, code, message };
}

/** 一条引用画一行：类型、标题、时间、状态；可重试的工单自带「重试」。 */
function renderTraceRef(h, ref, ctx) {
  const kind = traceTypeOf(ref.type);
  const state = traceStateOf(ref);
  const retryable = traceRetryableOf(ref);
  const busy = ctx.busy === 'retry:' + ref.id;
  const error = ctx.errors['retry:' + ref.id];
  return h('li', { key: ref.type + ':' + ref.id, className: 'dl-trace-ref', 'data-type': ref.type },
    h('div', { className: 'dl-trace-ref-head' },
      h('span', { className: 'dl-trace-ref-kind' }, kind.label),
      h('span', { className: 'dl-trace-ref-label' }, ref.label === '' ? ref.id : ref.label),
      state === null ? null : h('span', { className: 'dl-assist-pill dl-trace-pill', 'data-tone': state.tone }, state.label)),
    h('div', { className: 'dl-trace-ref-meta' },
      h('span', { className: 'dl-trace-ref-id' }, ref.id),
      ref.at === '' ? null : h('span', { className: 'dl-trace-ref-at' }, clockLabel(ref.at))),
    retryable && typeof ctx.onRetry === 'function'
      ? h('div', { className: 'dl-trace-actions' },
        h('button', {
          type: 'button',
          className: 'dl-btn dl-btn--ghost dl-trace-retry',
          disabled: ctx.busy !== '',
          onClick: () => ctx.onRetry(ref),
        }, busy ? '…' : '重试'))
      : null,
    error === undefined
      ? null
      : h('p', { className: 'dl-assist-msg', 'data-tone': 'bad' }, '重试没成功（' + error.code + '）：' + error.message));
}

function renderTraceSection(h, title, refs, ctx) {
  return h('section', { className: 'dl-trace-section' },
    h('h3', { className: 'dl-trace-h' }, title),
    refs.length === 0
      ? h('p', { className: 'dl-assist-hint' }, '没有记录。')
      : h('ol', { className: 'dl-trace-list' }, refs.map((ref) => renderTraceRef(h, ref, ctx))));
}

/** 降级块：把缺的引用逐条点名，已有字段不受影响。 */
function renderTraceDegraded(h, data) {
  const rows = data.missing.map((ref) => h('li', {
    key: 'missing:' + ref.type + ':' + ref.id,
    className: 'dl-trace-missing-row',
    'data-type': ref.type,
  },
  h('b', null, traceMissingTextOf(ref)),
  h('span', { className: 'dl-trace-ref-id' }, ref.label === '' ? ref.id : ref.label + '（' + ref.id + '）')));
  return h('section', { className: 'dl-trace-degraded', 'data-tone': 'warn' },
    h('b', null, '这条链有断点'),
    h('span', null, data.missing.length === 0
      ? '宿主标了降级，但没说缺哪几处。'
      : '缺的引用列在下面，已有字段照常显示。'),
    data.missing.length === 0 ? null : h('ul', { className: 'dl-trace-missing' }, rows));
}

/** 追溯面板：节点、降级、上游、下游。故意不排序：链的顺序是宿主给的。 */
function TracePanel(props) {
  const { entry, onClose } = props;
  const { createElement: h, useState } = useReact();
  const { view, refresh } = useAssistPage(() => fetchTrace(entry));
  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState(null);

  const retry = async (ref) => {
    if (busy !== '') return;
    setBusy('retry:' + ref.id);
    setErrors((previous) => {
      const next = { ...previous };
      delete next['retry:' + ref.id];
      return next;
    });
    const result = await retryTicket(ref.id);
    setBusy('');
    if (result.ok === true) {
      setNote({ tone: 'ok', text: '已重新派发这张工单，等下一次执行。' });
    } else {
      setNote(null);
      setErrors((previous) => ({ ...previous, ['retry:' + ref.id]: { code: result.code, message: result.message } }));
    }
    refresh();
  };

  const data = view.state === 'ready' && view.data !== null ? view.data : null;
  const ctx = { busy, errors, onRetry: retry };
  const nodeState = data === null ? null : traceStateOf(data.node);
  const nodeKind = data === null ? null : traceTypeOf(data.node.type);
  const degraded = data === null ? false : traceDegradedOf(data);

  return h(DailyDialog, {
    id: 'dlg-trace',
    title: '追溯',
    open: true,
    onClose,
    headActions: h('button', {
      type: 'button',
      className: 'btn btn--secondary btn--compact',
      disabled: view.state === 'loading',
      onClick: refresh,
    }, icon('i-refresh', 14), h('span', null, view.state === 'loading' ? '读取中…' : '刷新')),
  },
  note === null ? null : h('p', { className: 'dl-assist-msg', 'data-tone': note.tone }, note.text),
  /* 被追溯的是谁：头行说「追溯」，这张副标题说「哪一条」（门类用页面词，不甩英文 type）。 */
  h('p', { className: 'dl-assist-hint' }, traceTypeOf(entry.type).label + '：' + entry.id),
  /* 三张脸与四页共用一份骨架（S5 起 paneBody）：读取中不摆空态，读不到不冒充空。 */
  paneBody(h, {
    view,
    empty: false,
    onRetry: refresh,
    children: data === null ? null : h('div', { className: 'dl-trace' },
      h('section', { className: 'dl-trace-node' },
        h('div', { className: 'dl-trace-node-head' },
          h('span', { className: 'dl-trace-ref-kind' }, nodeKind.label),
          h('span', { className: 'dl-trace-node-label' }, data.node.label === '' ? data.node.id : data.node.label),
          nodeState === null ? null : h('span', { className: 'dl-assist-pill dl-trace-pill', 'data-tone': nodeState.tone }, nodeState.label)),
        h('div', { className: 'dl-trace-ref-meta' },
          h('span', { className: 'dl-trace-ref-id' }, data.node.id),
          data.node.at === '' ? null : h('span', { className: 'dl-trace-ref-at' }, clockLabel(data.node.at)))),
      degraded ? renderTraceDegraded(h, data) : null,
      renderTraceSection(h, '上游：这条是怎么来的', data.upstream, ctx),
      renderTraceSection(h, '下游：怎么执行的', data.downstream, ctx)),
  }));
}

/* ── 主体 ───────────────────────────────────────────────────────────────── */

/* 「关于她」两栏的占位文案：没有数据源的地方只写指路，不编内容；
   接上数据源时连同这些常量一起换掉。 */
const ABOUT_WHISPER_TEXT = '悄悄话整页在 VIVY工具 › 个人助手。这一栏先占位，之后接「她注意到、想对你说」的消息流。';
const ABOUT_DIARY_TEXT = '还没接数据。以后这里放她每天记下来的几行。';

/* 四键与 stage 同键（`about` 不是 `her`）：`.tab[data-tab]` 与 `.stage[data-stage]`
   必须同键，`aria-controls` / `aria-labelledby` 才指得回去。页签顺序就是信息架构：
   台账（Today、工作）在前，生活紧随工作，关于她压轴。 */
const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'work', label: '工作' },
  { id: 'life', label: '生活' },
  { id: 'about', label: '关于她' },
];

/* ── 关于她 / 生活（2026-12-10）──────────────────────────────────────────── */

/** 默认头像：一个笑脸，画在 24 格上、描边 1.6，与同一列的描边图标一个画法。
    不引图片资产：Live2D 模型与立绘各有许可，界面上先放这个占位。 */
function SmileyAvatar() {
  const { createElement: h } = useReact();
  return h('span', {
    className: 'about-avatar',
    role: 'img',
    'aria-label': '默认头像：笑脸',
  },
  h('svg', {
    viewBox: '0 0 24 24',
    width: 44,
    height: 44,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  h('circle', { cx: 12, cy: 12, r: 9 }),
  h('path', { d: 'M9 9.6v.1' }),
  h('path', { d: 'M15 9.6v.1' }),
  h('path', { d: 'M8.4 14.1c.9 1.2 2.1 1.8 3.6 1.8s2.7-.6 3.6-1.8' })));
}

/** 一栏的占位体：虚线框里一个「占位」标和一句真话。不是空态，也不是假数据。 */
function aboutPlaceholder(h, text) {
  return h('div', { className: 'panel about-card' },
    h('span', { className: 'badge badge--plain about-tag' }, '占位'),
    h('p', { className: 'about-note' }, text));
}

/** 事实的来源：内部 kind/ref 换成人话；认不出的保留原样，方便回查。 */
function factSourceLabel(evidence) {
  const kind = evidence !== null && typeof evidence === 'object' && typeof evidence.kind === 'string' ? evidence.kind : '';
  const ref = evidence !== null && typeof evidence === 'object' && typeof evidence.ref === 'string' ? evidence.ref : '';
  const diary = /^diary:(\d{4}-\d{2}-\d{2})$/.exec(ref);
  if (diary !== null) return diary[1] + ' 的日记';
  const dialogue = /^conversation:(\d{4}-\d{2}-\d{2}):/.exec(ref);
  if (dialogue !== null) return dialogue[1] + ' 的对话';
  const labels = {
    conversation: '对话', session: '会话', desktop: '桌面', gmail: '邮件', email: '邮件',
    tickets: '工单', proposals: '提案', schedules: '定时任务', goals: '目标',
  };
  if (labels[kind] !== undefined) return labels[kind];
  return [kind, ref].filter(Boolean).join(' · ');
}

/* 三栏的键与标题：选择器、三块 `data-about` 与 `aria-controls` 共用这一张表。
   顺序就是主人给的信息架构：悄悄话 → 任务 → 日记。 */
const ABOUT_SECTIONS = [
  { id: 'whisper', label: '悄悄话' },
  { id: 'task', label: '任务' },
  { id: 'diary', label: '日记' },
  { id: 'insight', label: '我所了解' },
];
/* 默认开「任务」：三栏里只有它有真数据，打开就能用；另外两栏是占位。 */
const ABOUT_DEFAULT = 'task';

function profileToDraft(profile, expired = []) {
  const src = profile && typeof profile === 'object' ? profile : {};
  const scalarSources = src.sources && typeof src.sources === 'object' ? src.sources : {};
  const scalar = (field) => {
    const value = src[field];
    const fallbackSource = typeof scalarSources[field] === 'string' ? scalarSources[field] : '';
    if (typeof value === 'string') return { text: value, source: value !== '' ? fallbackSource : '' };
    if (value && typeof value === 'object') {
      return { text: typeof value.text === 'string' ? value.text : '', source: typeof value.source === 'string' ? value.source : fallbackSource };
    }
    return { text: '', source: '' };
  };
  const who = scalar('who');
  const role = scalar('role');
  const industry = scalar('industry');
  const listItems = (items) => Array.isArray(items) ? items : [];
  const currentRaw = listItems(src.currentInterests);
  const longTermRaw = listItems(src.longTermInterests);
  const avoidList = listItems(src.avoid);
  const hasDeputy = (items) => items.some((item) => item && typeof item === 'object' && item.source === 'deputy');
  const toCurrentItem = (item) => {
    if (typeof item === 'string') return item.trim() === '' ? null : { text: item.trim(), ttlDays: 14, source: 'user' };
    if (!item || typeof item !== 'object' || typeof item.text !== 'string' || item.text.trim() === '') return null;
    const ttl = Number.isInteger(item.ttlDays) && item.ttlDays >= 1 && item.ttlDays <= 90 ? item.ttlDays : 14;
    return { text: item.text.trim(), ttlDays: ttl, source: item.source === 'deputy' ? 'deputy' : 'user' };
  };
  const toPlainItem = (item) => {
    if (typeof item === 'string') return item.trim() === '' ? null : { text: item.trim(), source: 'user' };
    if (!item || typeof item !== 'object' || typeof item.text !== 'string' || item.text.trim() === '') return null;
    return { text: item.text.trim(), source: item.source === 'deputy' ? 'deputy' : 'user' };
  };
  const currentInterests = currentRaw.map(toCurrentItem).filter(Boolean);
  const longTermInterests = longTermRaw.map(toPlainItem).filter(Boolean);
  const formatPlain = (item) => {
    if (typeof item === 'string') return item;
    return item && typeof item === 'object' && typeof item.text === 'string' ? item.text : '';
  };
  const normKey = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const deputyKeys = (items) => items
    .filter((item) => item && typeof item === 'object' && item.source === 'deputy' && typeof item.text === 'string')
    .map((item) => normKey(item.text))
    .filter((key) => key !== '');
  return {
    notes: typeof src.notes === 'string' ? src.notes : '',
    who: who.text,
    role: role.text,
    industry: industry.text,
    originalScalars: { who: who.text, role: role.text, industry: industry.text },
    currentInterests,
    longTermInterests,
    avoidText: avoidList.map(formatPlain).filter((line) => line !== '').join('\n'),
    sources: { who: who.source, role: role.source, industry: industry.source },
    deputyItems: {
      currentInterests: deputyKeys(currentRaw),
      longTermInterests: deputyKeys(longTermRaw),
      avoid: deputyKeys(avoidList),
    },
    expiredCount: Array.isArray(expired) ? expired.length : 0,
    listHasDeputy: {
      currentInterests: hasDeputy(currentRaw),
      longTermInterests: hasDeputy(longTermRaw),
      avoid: hasDeputy(avoidList),
    },
  };
}

function draftToProfilePayload(draft) {
  const src = draft && typeof draft === 'object' ? draft : {};
  const normKey = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const linesOf = (value) => String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
  const deputySets = src.deputyItems && typeof src.deputyItems === 'object' ? src.deputyItems : {};
  const isDeputyItem = (field, text) => Array.isArray(deputySets[field]) && deputySets[field].includes(normKey(text));
  const currentInterests = (Array.isArray(src.currentInterests) ? src.currentInterests : [])
    .filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim() !== '')
    .map((entry) => {
      const text = entry.text.trim();
      const item = entry.ttlDays && entry.ttlDays !== 14 ? { text, ttlDays: Number(entry.ttlDays) } : { text };
      return (entry.source === 'deputy' || isDeputyItem('currentInterests', text)) ? { ...item, source: 'deputy' } : item;
    });
  const longTermInterests = (Array.isArray(src.longTermInterests) ? src.longTermInterests : [])
    .filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim() !== '')
    .map((entry) => {
      const text = entry.text.trim();
      return (entry.source === 'deputy' || isDeputyItem('longTermInterests', text)) ? { text, source: 'deputy' } : { text };
    });
  const avoid = linesOf(src.avoidText).map((text) => (
    isDeputyItem('avoid', text) ? { text, source: 'deputy' } : { text }
  ));
  const who = String(src.who ?? '').trim();
  const role = String(src.role ?? '').trim();
  const industry = String(src.industry ?? '').trim();
  const notes = String(src.notes ?? '').trim();
  const prevSources = src.sources && typeof src.sources === 'object' ? src.sources : {};
  const orig = src.originalScalars && typeof src.originalScalars === 'object' ? src.originalScalars : {};
  const sources = {};
  if (prevSources.who === 'deputy' && who !== '' && normKey(who) === normKey(orig.who)) sources.who = 'deputy';
  if (prevSources.role === 'deputy' && role !== '' && normKey(role) === normKey(orig.role)) sources.role = 'deputy';
  if (prevSources.industry === 'deputy' && industry !== '' && normKey(industry) === normKey(orig.industry)) sources.industry = 'deputy';
  return {
    who,
    role,
    industry,
    notes,
    ...(Object.keys(sources).length > 0 ? { sources } : {}),
    currentInterests,
    longTermInterests,
    avoid,
  };
}

/** 「关于她」页：头像 + 名字 + 名字下面一排选择器，同一位置只开一栏。
    三块常驻、非当前块 `hidden`（切栏不重建组件，任务不重跑读取）。
    任务是真数据（`TasksView compact` 压成窄栏并自带表头与计数）；另外两栏没有数据源，先占位。 */
function AboutView(props) {
  const { createElement: h, useState, useEffect } = useReact();
  const developerOff = useDeveloperModeOff();
  const { focus = null, onOpenGoal = null, onOpenTrace = null, onAsk = null } = props ?? {};
  const visibleSections = visibleAboutSectionsFor(developerOff);
  const [section, setSection] = useState(developerOff ? 'whisper' : ABOUT_DEFAULT);
  const [diary, setDiary] = useState([]);
  const [factsView, setFactsView] = useState(null);
  const [factBusy, setFactBusy] = useState(false);
  const [profileDraft, setProfileDraft] = useState(profileToDraft(null, []));
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [essayBusy, setEssayBusy] = useState(false);
  const [essayError, setEssayError] = useState('');
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const body = await requestJson('/dsh-daily/api/facts');
        if (alive) setFactsView(body?.body?.ok === true ? { facts: body.body.facts, feedback: body.body.feedback } : null);
      } catch { if (alive) setFactsView(null); }
      try {
        const body = await requestJson('/dsh-daily/api/diary?last=30');
        const entries = Array.isArray(body?.body?.entries) ? body.body.entries : [];
        if (alive) setDiary(entries);
      } catch { if (alive) setDiary([]); }
      try {
        const body = await requestJson('/dsh-daily/api/profile');
        if (alive && body?.body?.ok === true) setProfileDraft(profileToDraft(body.body.profile, body.body.expired));
      } catch { /* 旧后端或 404 时静默保持空表单，不报错 */ }
    })();
    return () => { alive = false; };
  }, []);
  /* 工作页点任务卡「详情」会带着 `focus.tab === 'task'` 跳进来；选择器要跟着落到「任务」，
     否则跳到一栏看不见详情。只在换 focus 时跟一次，之后用户自己点栏不会被拉回去。 */
  useEffect(() => {
    if (!developerOff && focus !== null && focus !== undefined && focus.tab === 'task') setSection('task');
  }, [focus, developerOff]);
  useEffect(() => {
    if (developerOff && section === 'task') setSection('whisper');
  }, [developerOff, section]);

  const actFact = async (id, action) => {
    if (factBusy) return;
    setFactBusy(true);
    try {
      const reply = await requestJson('/dsh-daily/api/facts', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      if (reply?.body?.ok === true) {
        const fresh = await requestJson('/dsh-daily/api/facts');
        if (fresh?.body?.ok === true) setFactsView({ facts: fresh.body.facts, feedback: fresh.body.feedback });
      }
    } finally { setFactBusy(false); }
  };

  const setDraftField = (key) => (ev) => {
    const value = ev?.target?.value ?? '';
    setProfileDraft((prev) => ({ ...prev, [key]: value }));
    if (profileMsg !== '') setProfileMsg('');
    if (profileError !== '') setProfileError('');
  };

  const saveProfile = async () => {
    if (profileBusy) return;
    setProfileBusy(true);
    setProfileMsg('');
    setProfileError('');
    try {
      const reply = await requestJson('/dsh-daily/api/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(draftToProfilePayload(profileDraft)),
      });
      if (reply?.body?.ok === true) {
        setProfileDraft(profileToDraft(reply.body.profile, reply.body.expired));
        setProfileMsg('已保存，下一次每日新闻与需要注意会用它。');
      } else {
        const msg = Array.isArray(reply?.body?.problems) && reply.body.problems[0]
          ? reply.body.problems[0]
          : (reply?.body?.message || '保存失败，请检查输入');
        setProfileError(msg);
      }
    } finally { setProfileBusy(false); }
  };

  const refreshEssay = async () => {
    if (essayBusy) return;
    setEssayBusy(true);
    setEssayError('');
    try {
      const reply = await requestJson('/dsh-daily-watch/api/refresh-essay', {
        method: 'POST',
        headers: { accept: 'application/json' },
      });
      if (reply?.body?.ok === true) {
        const fresh = await requestJson('/dsh-daily/api/facts');
        if (fresh?.body?.ok === true) setFactsView({ facts: fresh.body.facts, feedback: fresh.body.feedback });
      } else {
        setEssayError('重新整理失败：副手服务暂不可用或模型未返回结果。');
      }
    } catch {
      setEssayError('重新整理失败：副手服务暂不可用或模型未返回结果。');
    } finally { setEssayBusy(false); }
  };

  /* 一栏 = 一个 tabpanel。id 与选择器的 `aria-controls` 成对，`hidden` 是唯一显隐条件
     （和页面级四页同一套做法：切栏不重建、不重新取数）。 */
  const panel = (id, ...children) => h('section', {
    key: id,
    className: 'about-col',
    id: 'about-col-' + id,
    'data-about': id,
    role: 'tabpanel',
    'aria-labelledby': 'about-tab-' + id,
    hidden: section !== id,
  }, ...children);

  const switcher = h('div', {
    className: 'segmented about-switch',
    role: 'tablist',
    'aria-label': '关于她的分栏',
  }, visibleSections.map((item) => h('button', {
    key: item.id,
    type: 'button',
    role: 'tab',
    id: 'about-tab-' + item.id,
    'data-about-tab': item.id,
    'aria-controls': 'about-col-' + item.id,
    'aria-selected': String(section === item.id),
    onClick: () => setSection(item.id),
  }, item.label)));

  const hero = h('header', { className: 'about-hero' },
    h(SmileyAvatar, null),
    h('h2', { className: 'about-name' }, 'Diva'),
    switcher);
  /* 任务这栏的表头由 TasksView 自己画（带着真实计数），所以它不带 `.sec` 头。 */
  const factRows = (Array.isArray(factsView?.facts?.facts) ? factsView.facts.facts : []).map(item => {
    const evidenceRows = Array.isArray(item.evidence) ? item.evidence : [];
    const sources = evidenceRows.map(factSourceLabel).filter(text => text !== '').join('；');
    const rawEvidence = evidenceRows.map(evidence => [evidence.kind, evidence.ref].filter(Boolean).join(' · ')).filter(text => text !== '').join('；');
    return h('article', { className: 'panel about-fact', key: item.id, 'data-dl': 'fact-card' },
      h('p', { className: 'about-fact-text' }, item.statement),
      h('div', { className: 'about-fact-foot' },
        h('span', { className: 'about-fact-source', title: rawEvidence }, sources === '' ? '没有出处' : '来自 ' + sources),
        h('div', { className: 'about-fact-actions' },
          h('button', { type: 'button', className: 'dl-btn dl-btn--ghost dl-btn--compact', 'data-dl': 'fact-confirm', disabled: factBusy, onClick: () => actFact(item.id, 'confirm') }, factsView?.feedback?.confirmed?.[item.id] ? '已确认' : '对'),
          h('button', { type: 'button', className: 'dl-btn dl-btn--ghost dl-btn--compact', 'data-dl': 'fact-reject', disabled: factBusy, onClick: () => actFact(item.id, 'reject') }, '不对'),
          h('button', { type: 'button', className: 'dl-btn dl-btn--ghost dl-btn--compact', 'data-dl': 'fact-forget', disabled: factBusy, onClick: () => actFact(item.id, 'forget') }, '别记'))));
  });
  const summaryText = factsView?.facts?.summary?.text ? factsView.facts.summary.text : '';
  const summaryParas = summaryText === '' ? [] : String(summaryText).split(/\n{2,}|\r?\n/).filter((p) => p.trim() !== '');
  const deputyTag = h('span', { className: 'about-profile-tag' }, '副手提炼');
  const essayCard = h('section', { className: 'about-essay-card', 'aria-label': '她眼里的你' },
    h('div', { className: 'about-essay-head' },
      h('h3', { className: 'about-section-title' }, '她眼里的你'),
      h('button', {
        type: 'button',
        className: 'dl-btn dl-btn--ghost dl-btn--compact',
        'data-dl': 'essay-refresh',
        disabled: essayBusy,
        onClick: refreshEssay,
      }, essayBusy ? '整理中…' : '重新整理')),
    essayError !== '' ? h('div', { className: 'about-profile-alert', role: 'alert' }, essayError) : null,
    summaryParas.length > 0
      ? h('div', { className: 'about-essay-body' },
        ...summaryParas.map((para, idx) => h('p', { key: idx, className: 'about-facts-intro' }, para)))
      : null);
  const countDraftLines = (value) => String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '').length;
  const avoidCount = countDraftLines(profileDraft.avoidText);
  const profileChips = [
    ...(profileDraft.who ? [{ kind: 'scalar', field: 'who', text: profileDraft.who, source: profileDraft.sources.who }] : []),
    ...(profileDraft.role ? [{ kind: 'scalar', field: 'role', text: profileDraft.role, source: profileDraft.sources.role }] : []),
    ...(profileDraft.industry ? [{ kind: 'scalar', field: 'industry', text: profileDraft.industry, source: profileDraft.sources.industry }] : []),
    ...(Array.isArray(profileDraft.currentInterests) ? profileDraft.currentInterests : []).map((item, index) => ({
      kind: 'currentInterests', index, text: item.text, source: item.source,
    })),
    ...(Array.isArray(profileDraft.longTermInterests) ? profileDraft.longTermInterests : []).map((item, index) => ({
      kind: 'longTermInterests', index, text: item.text, source: item.source,
    })),
  ];
  const removeProfileChip = (chip) => () => {
    setProfileDraft((prev) => {
      if (chip.kind === 'scalar') {
        return { ...prev, [chip.field]: '', sources: { ...prev.sources, [chip.field]: '' } };
      }
      const list = Array.isArray(prev[chip.kind]) ? prev[chip.kind].filter((_, idx) => idx !== chip.index) : [];
      return { ...prev, [chip.kind]: list };
    });
    if (profileMsg !== '') setProfileMsg('');
    if (profileError !== '') setProfileError('');
  };
  const notesPreview = String(profileDraft.notes ?? '').replace(/\s+/g, ' ').trim();
  const profileSummaryParts = [
    notesPreview !== '' ? (notesPreview.length > 28 ? notesPreview.slice(0, 28) + '…' : notesPreview) : '',
    profileChips.length > 0 ? '标签 ' + profileChips.length : '',
    avoidCount > 0 ? '别推 ' + avoidCount : '',
  ].filter((part) => part !== '');
  const profileSummaryLine = profileSummaryParts.length > 0
    ? profileSummaryParts.join(' · ')
    : '未设置 · 供每日新闻与提醒使用';
  const profileForm = h('details', { className: 'panel about-profile', 'data-dl': 'profile-form', 'aria-label': '日常关注与过滤' },
    h('summary', { className: 'about-profile-summary' },
      h('span', { className: 'about-section-title' }, '日常关注与过滤'),
      h('span', { className: 'about-profile-meta' }, profileSummaryLine)),
    h('div', { className: 'about-profile-body' },
      h('p', { className: 'about-profile-hint' }, '只影响日常新闻选题与提醒，不改动 Laputa 人格（副手会自动只读参考 Laputa 的相处与红线）。'),
      h('label', { className: 'about-profile-field' },
        h('span', { className: 'about-profile-label' }, '想让日常了解的事 / 最近关注'),
        h('textarea', {
          rows: 3,
          'data-dl': 'profile-notes',
          placeholder: '随便写几句就行，比如：最近在做桌面工具、想多看本地模型进展，不需要填表。',
          value: profileDraft.notes,
          onChange: setDraftField('notes'),
        })),
      h('label', { className: 'about-profile-field' },
        h('span', { className: 'about-profile-label' }, '别推什么', profileDraft.listHasDeputy.avoid ? deputyTag : null),
        h('textarea', { rows: 2, 'data-dl': 'profile-avoid', placeholder: '一行一条，永远不会推给你的内容', value: profileDraft.avoidText, onChange: setDraftField('avoidText') })),
      profileChips.length > 0
        ? h('div', { className: 'about-profile-chips', 'aria-label': '已有与副手提炼的标签' },
          ...profileChips.map((chip) => h('span', {
            key: chip.kind + ':' + (chip.field ?? chip.index) + ':' + chip.text,
            className: 'about-profile-chip',
            'data-dl': 'profile-chip',
          },
          chip.text,
          chip.source === 'deputy' ? deputyTag : null,
          h('button', {
            type: 'button',
            className: 'about-profile-chip-x',
            'data-dl': 'profile-chip-remove',
            'aria-label': '移除 ' + chip.text,
            onClick: removeProfileChip(chip),
          }, '×'))))
        : null,
      profileDraft.expiredCount > 0
        ? h('p', { className: 'about-profile-hint' }, `另有 ${profileDraft.expiredCount} 条旧关注已自动过期。`)
        : null,
      profileError !== '' ? h('div', { className: 'about-profile-alert', role: 'alert' }, profileError) : null,
      h('div', { className: 'about-profile-actions' },
        h('button', {
          type: 'button',
          className: 'dl-btn dl-btn--compact',
          'data-dl': 'profile-save',
          disabled: profileBusy,
          onClick: saveProfile,
        }, profileBusy ? '保存中…' : '保存偏好'),
        profileMsg !== '' ? h('span', { className: 'about-profile-ok' }, profileMsg) : null)));
  const insightPanel = panel('insight',
    h('div', { className: 'about-facts' },
      essayCard,
      profileForm,
      summaryText === '' && factRows.length === 0
        ? h('div', { className: 'panel about-card' }, h('p', { className: 'about-note' }, '还没有记下关于你的什么。'))
        : (factRows.length === 0 ? null : h('div', { className: 'about-fact-list' }, ...factRows))));
  /* 一天一篇日记：每篇单独一张卡，日期写在卡头，正文只属于那一天，不把几天的字糊成一段。 */
  const diaryEntries = (Array.isArray(diary) ? diary : []).filter(entry => entry !== null && typeof entry === 'object');
  const diaryCards = diaryEntries.map((entry, index) => {
    const raw = String(entry.text ?? '');
    const prefix = /^\[(\d{4}-\d{2}-\d{2})\]\s*/.exec(raw);
    const date = typeof entry.date === 'string' && entry.date !== ''
      ? entry.date
      : (prefix === null ? '' : prefix[1]);
    const text = raw.replace(/^\[\d{4}-\d{2}-\d{2}\]\s*/, '');
    const paragraphs = text.split(/\n\s*\n/).map(part => part.trim()).filter(part => part !== '');
    return h('article', {
      key: entry.id ?? (date === '' ? 'diary-' + index : date),
      className: 'panel about-diary-card',
      'data-diary-date': date,
    },
      h('time', {
        className: 'about-diary-date',
        dateTime: date === '' ? undefined : date,
      }, date === '' ? '日期不详' : dayHeading(date, new Date())),
      h('div', { className: 'about-diary-text' },
        ...(paragraphs.length === 0
          ? [h('p', null, text)]
          : paragraphs.map((paragraph, at) => h('p', { key: 'p-' + at }, paragraph)))));
  });
  const body = h('div', { className: 'about-body' },
    panel('whisper', aboutPlaceholder(h, ABOUT_WHISPER_TEXT)),
    developerOff ? null : panel('task', h(TasksView, { compact: true, focus, onOpenGoal, onOpenTrace, onAsk })),
    panel('diary', diaryEntries.length === 0
      ? h('div', { className: 'panel about-card' },
        h('p', { className: 'about-note' }, diary === null ? '正在读取日记…' : '还没有日记。'))
      : h('div', { className: 'about-diary-list' }, ...diaryCards)),
    insightPanel);

  return [
    h('div', { key: 'about-stage-bar', className: 'stage-bar' },
      h('div', { className: 'stage-meta' }, h('strong', null, '关于她'))),
    h('div', { key: 'about-pane', className: 'pane', id: 'about-pane' },
      h('div', { className: 'pane-stack about-stack' }, hero, body)),
  ];
}

/** 生活侧没有归属的条目落在「其他想法」这个视图分组里；它不是真目标，不进 goals。 */
const LIFE_OTHER = '__other__';

const LIFE_GOAL_STATUS = { active: '进行中', paused: '已暂停', done: '已完成', blocked: '受阻' };
const LIFE_PERSIST_STATUS = { active: '在跑', paused: '已暂停', closed: '已收起' };
const LIFE_TODO_STATUS = { open: '待办', doing: '在做', done: '已完成', dismissed: '已放下' };

/** 一句话把持久化的策略讲清楚：看什么 / 不看什么 / 什么算重要。没写就直说没写。 */
function lifePolicyLine(item) {
  const policy = item.policy === null || item.policy === undefined ? {} : item.policy;
  const parts = [];
  if (Array.isArray(policy.include) && policy.include.length > 0) parts.push('看：' + policy.include.join('、'));
  if (Array.isArray(policy.exclude) && policy.exclude.length > 0) parts.push('不看：' + policy.exclude.join('、'));
  if (typeof policy.decide === 'string' && policy.decide !== '') parts.push('判断：' + policy.decide);
  return parts.length === 0 ? '还没写策略' : parts.join('；');
}

/** 生活页是排期视图：「月-日 时:分」就够，年份不占位置。 */
function lifeWhen(iso) {
  return typeof iso === 'string' && iso.length >= 16 ? iso.slice(5, 16).replace('T', ' ') : '';
}

/** 拉一次生活页要的四份数据：目标 / 持久化 / 待办 / 安排。形状不对算失败，不按空算。 */
async function loadLife() {
  const result = await assistCall('/state');
  if (result.ok !== true) return { state: 'failed', data: null, error: result.message };
  const body = result.body ?? {};
  if (!Array.isArray(body.goals) || !Array.isArray(body.persists) || !Array.isArray(body.todos)) {
    return { state: 'failed', data: null, error: '接口返回的形状不对：缺 goals / persists / todos。' };
  }
  const schedules = scheduleRowsOf(body);
  if (schedules === null) {
    return { state: 'failed', data: null, error: '接口返回的形状不对：缺 schedules。' };
  }
  return { state: 'ready', data: { goals: body.goals, persists: body.persists, todos: body.todos, schedules }, error: null };
}

/** 「生活」页：想法列表 → 想法详情（持久化 / 待办两段）。
    数据一次拿 `/dsh-assistant/api/state`；「其他想法」是视图分组，不是系统造的目标。
    持久化本阶段只存记录（唤醒器在阶段四），没有排期就照实写「未排期」，不写「下次唤醒」。 */
function LifeView({ onAsk, focus = null }) {
  const { createElement: h, useState, useEffect } = useReact();
  const { view, refresh } = useAssistPage(loadLife);
  const [openId, setOpenId] = useState(null);
  const [note, setNote] = useState(null);

  const focusId = focus !== null && focus !== undefined && typeof focus.id === 'string' ? focus.id : null;
  const focusTab = focus !== null && focus !== undefined && typeof focus.tab === 'string' ? focus.tab : '';
  /* 从任务详情的「关联目标」跳进来（focus.tab === 'life'）时，直接落到那条想法的详情。 */
  useEffect(() => {
    if (focusTab !== 'life' || focusId === null) return;
    setNote(null);
    setOpenId(focusId);
  }, [focusTab, focusId]);

  const data = view.data === null || view.data === undefined
    ? { goals: [], persists: [], todos: [], schedules: [] }
    : view.data;
  const goals = data.goals.filter((goal) => goal.domain === 'life');
  const lifeGoalIds = new Set(goals.map((goal) => goal.id));
  const groups = new Map();
  const bucket = (key) => {
    if (!groups.has(key)) groups.set(key, { persists: [], todos: [] });
    return groups.get(key);
  };
  /* 生活条目只挂到存在的 life 目标；没挂或指向别的目标（已删 / 工作目标）就归「其他想法」，不能消失。 */
  const bucketOf = (item) => (
    typeof item.goalId === 'string' && lifeGoalIds.has(item.goalId) ? item.goalId : LIFE_OTHER
  );
  for (const item of data.persists) {
    if (item.domain !== 'life') continue;
    bucket(bucketOf(item)).persists.push(item);
  }
  for (const item of data.todos) {
    if (item.domain !== 'life') continue;
    bucket(bucketOf(item)).todos.push(item);
  }
  /* 生活页只读展示挂在想法下的提醒；routine / autonomous 等关联安排仍留在任务页。 */
  const reminders = new Map();
  for (const item of data.schedules ?? []) {
    if (item.kind !== 'reminder') continue;
    if (typeof item.goalId !== 'string' || !lifeGoalIds.has(item.goalId)) continue;
    if (!reminders.has(item.goalId)) reminders.set(item.goalId, []);
    reminders.get(item.goalId).push(item);
  }
  const remindersOf = (id) => reminders.get(id) ?? [];
  const countsOf = (id) => ({ ...(groups.get(id) ?? { persists: [], todos: [] }), reminders: remindersOf(id) });
  const ideaMeta = (id) => {
    const counts = countsOf(id);
    const reminderText = counts.reminders.length > 0 ? ' · ' + counts.reminders.length + ' 个提醒' : '';
    return counts.persists.length + ' 条持久化 · ' + counts.todos.length + ' 条待办' + reminderText;
  };

  /* 勾掉一条生活待办：改状态、不删记录；成功重读一次（宿主已经是新状态）。 */
  const settle = async (id) => {
    const result = await assistCall('/todos', { action: 'complete', id });
    if (result.ok !== true) {
      setNote({ tone: 'bad', text: '这条没改成：' + result.message });
      return;
    }
    setNote({ tone: 'ok', text: '已标成做完。' });
    refresh();
  };

  const loading = view.state === 'loading';
  const failed = view.state === 'failed';

  const ideaCard = (id, title, meta, badgeText) => h('li', {
    key: id,
    className: 'life-card',
    'data-dl': 'life-idea',
    'data-idea': id,
    role: 'button',
    tabIndex: 0,
    onClick: () => { setNote(null); setOpenId(id); },
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      setNote(null);
      setOpenId(id);
    },
  },
  h('div', { className: 'life-row' },
    h('strong', { className: 'life-title' }, title),
    badgeText === '' ? null : h('span', { className: 'badge badge--plain' }, badgeText)),
  h('p', { className: 'life-note' }, meta));

  const persistRow = (item) => h('li', {
    key: item.id, className: 'life-card', 'data-dl': 'life-persist', 'data-persist': item.id,
  },
  h('div', { className: 'life-row' },
    h('strong', { className: 'life-title' }, item.title),
    h('span', { className: 'badge badge--plain' }, LIFE_PERSIST_STATUS[item.status] ?? item.status)),
  h('p', { className: 'life-note' }, lifePolicyLine(item)),
  h('div', { className: 'life-meta' },
    h('span', null, item.nextWakeAt === undefined ? '未排期' : '下次 ' + lifeWhen(item.nextWakeAt)),
    h('span', null, item.lastRun === undefined || item.lastRun.at === undefined
      ? '还没跑过'
      : '上次 ' + lifeWhen(item.lastRun.at))));

  const todoRow = (item) => h('li', {
    key: item.id, className: 'life-card', 'data-dl': 'life-todo', 'data-todo': item.id,
  },
  h('div', { className: 'life-row' },
    h('strong', { className: 'life-title' }, item.title),
    item.status === 'open' || item.status === 'doing'
      ? h('button', {
        type: 'button',
        className: 'btn btn--ghost btn--compact',
        'data-dl': 'life-todo-done',
        onClick: () => { void settle(item.id); },
      }, '勾掉')
      : h('span', { className: 'badge badge--plain' }, LIFE_TODO_STATUS[item.status] ?? item.status)),
  item.note ? h('p', { className: 'life-note' }, item.note) : null,
  item.lane === 'agent'
    ? h('div', { className: 'life-meta' }, h('span', null, '她自己的事，不打扰你'))
    : null);

  const reminderRow = (item) => {
    const state = scheduleStateOf(item);
    const meta = SCHEDULE_STATE[state] === undefined ? SCHEDULE_STATE.unknown : SCHEDULE_STATE[state];
    return h('li', {
      key: item.id, className: 'life-card', 'data-dl': 'life-remind', 'data-remind': item.id,
    },
    h('div', { className: 'life-row' },
      h('strong', { className: 'life-title' }, item.title),
      h('span', { className: 'badge badge--plain' }, meta.label)),
    h('p', { className: 'life-note' }, scheduleRuleTextOf(item.rule)),
    h('div', { className: 'life-meta' },
      h('span', null, item.nextRunAt === '' ? '没有下次时间' : '下次 ' + clockLabel(item.nextRunAt))));
  };

  const section = (id, title, rows, emptyText) => h('div', {
    key: id, className: 'sec-group', id: 'group-life-' + id,
  },
  h('div', { className: 'sec', 'data-dl': 'sec' },
    h('h2', null, title),
    h('span', { className: 'sec-count', 'data-dl': 'sec-count' }, rows.length + ' 条')),
  h('div', { className: 'panel' },
    rows.length === 0
      ? h('div', { className: 'empty-state' }, emptyText)
      : h('ul', { className: 'life-list' }, rows)));

  const skeleton = () => h('ul', { className: 'life-list' },
    [0, 1].map((index) => h('li', {
      key: 'life-skel-' + index, className: 'life-card is-placeholder', 'aria-hidden': 'true',
    },
    h('span', { className: 'life-skel life-skel-title' }),
    h('span', { className: 'life-skel life-skel-note' }))));

  const failedBlock = h('div', { className: 'row row--lead', 'data-dl': 'row' },
    h('span', { className: 'ico-tile' }, icon('i-warn', 16)),
    h('div', { className: 'row-main' },
      h('div', { className: 'row-top' },
        h('span', { className: 'badge badge--danger' }, '没读到'),
        h('h3', { className: 'row-title' }, '生活这块没读到')),
      h('p', { className: 'row-why' }, (view.error ?? '宿主没响应')
        + '。已经写下的东西不会因为这次没读到而消失。')),
    h('div', { className: 'row-end' },
      h('div', { className: 'row-end-btns' },
        h('button', {
          type: 'button', className: 'btn btn--secondary btn--compact', onClick: refresh,
        }, '重新读一次'))));

  const detailId = openId === null || openId === undefined ? null : openId;
  const current = detailId === null
    ? null
    : detailId === LIFE_OTHER
      ? { id: LIFE_OTHER, statement: '其他想法', status: 'active' }
      : goals.find((goal) => goal.id === detailId);
  const showDetail = current !== null && current !== undefined;

  const listBody = h('div', { key: 'life-ideas', className: 'sec-group', id: 'group-life-ideas' },
    h('div', { className: 'sec', 'data-dl': 'sec' },
      h('h2', null, '长期想法'),
      h('span', { className: 'sec-count', 'data-dl': 'sec-count' }, goals.length + ' 条')),
    h('div', { className: 'panel' },
      h('ul', { className: 'life-list' }, [
        ...goals.map((goal) => ideaCard(
          goal.id,
          goal.statement,
          ideaMeta(goal.id),
          LIFE_GOAL_STATUS[goal.status] ?? '')),
        ideaCard(
          LIFE_OTHER,
          '其他想法',
          ideaMeta(LIFE_OTHER),
          '零散'),
      ]),
      goals.length === 0
        ? h('div', { className: 'empty-state' }, '还没有长期想法。在对话里说一句「我想长期关注……」，她会把它立成一条。')
        : null));

  const detailBody = showDetail
    ? [
      h('div', { key: 'life-detail-head', className: 'life-detail-head' },
        h('button', {
          type: 'button',
          className: 'btn btn--ghost btn--compact',
          'data-dl': 'life-back',
          onClick: () => { setNote(null); setOpenId(null); },
        }, icon('i-chev-l', 13), h('span', null, '全部想法')),
        h('strong', null, current.statement)),
      section('persist', '持久化', countsOf(current.id).persists.map(persistRow), '这条想法下还没有持久化。'),
      section('todo', '待办', countsOf(current.id).todos.map(todoRow), '这条想法下没有待办。'),
      current.id === LIFE_OTHER
        ? null
        : section('remind', '提醒', countsOf(current.id).reminders.map(reminderRow), '这条想法下还没有提醒。'),
    ]
    : null;

  const noteLine = note === null
    ? null
    : h('p', { className: 'dl-assist-msg', 'data-tone': note.tone ?? '' }, note.text);

  return [
    h('div', { key: 'life-stage-bar', className: 'stage-bar' },
      h('div', { className: 'stage-meta' },
        h('strong', null, '生活'),
        h('span', null, '·'),
        h('span', null, loading ? '读取中' : goals.length + ' 个想法')),
      h('div', { className: 'stage-actions' },
        typeof onAsk === 'function'
          ? h('button', {
            type: 'button',
            className: 'btn btn--ghost btn--compact',
            'data-dl': 'life-ask',
            onClick: () => onAsk('我想长期关注……'),
          }, '跟她提一个想法')
          : null,
        h('button', {
          type: 'button',
          className: 'btn btn--ghost btn--compact',
          'data-dl': 'life-refresh',
          onClick: refresh,
        }, icon('i-refresh', 13), h('span', null, '刷新')))),
    h('div', { key: 'life-pane', className: 'pane', id: 'life-pane' },
      h('div', { className: 'pane-stack life-stack' },
        noteLine,
        failed ? failedBlock : (loading ? skeleton() : (showDetail ? detailBody : listBody)))),
  ];
}

/* ── 今天的界面：问宿主要 worker 写的数据 ──────────────────────────────────

   宿主半边 `index.js` 一条 `GET /dsh-daily/api/today?date=…` 同时下发三样：
   `cards`（今天的结构化卡）、`html`（旧链路的整页 HTML，可空）、`history`
   （更早的日期，倒序，只含有卡的日子）。文件在
   `$DSH_HOME/today/<YYYY-MM-DD>.json` / `.html`。拿不到（还没人写 / 宿主没起）
   就当没有，右栏给一句空态——不给错误提示，因为「今天还没人写」是常态，不是故障。 */
const TODAY_API = '/dsh-daily/api/today';
/* 月视图：`GET /days?month=YYYY-MM` 只回「有文件的日子」与四个计数，正文一律不出。
   于是 42 格里大多数没有数据——那是**空态**（这天没有台账），不是「未接入」。 */
const DAYS_API = '/dsh-daily/api/days';

function todayKey(now) {
  const day = now instanceof Date ? now : new Date();
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return day.getFullYear() + '-' + month + '-' + date;
}

/** 只留「有标题、且有正文或有 nodes」的卡；别的形状当没有。 */
function cardsOf(value) {
  const cards = [];
  if (!Array.isArray(value)) return cards;
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const body = typeof item.body === 'string' ? item.body.trim() : '';
    const nodes = Array.isArray(item.nodes) && item.nodes.length > 0 ? item.nodes : undefined;
    if (title === '' || (body === '' && nodes === undefined)) continue;
    cards.push({
      title, body, nodes,
      ...(typeof item.url === 'string' && /^https?:\/\//i.test(item.url) ? { url: item.url } : {}),
      ...(typeof item.why === 'string' && item.why !== '' ? { why: item.why.slice(0, 300) } : {}),
    });
  }
  return cards;
}

/** 历史：只收「日期像样 + 真有卡」的日子，顺序照宿主给的倒序。 */
function historyOf(value) {
  const days = [];
  if (!Array.isArray(value)) return days;
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue;
    if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
    const cards = cardsOf(item.cards);
    if (cards.length === 0) continue;
    days.push({ date: item.date, cards });
  }
  return days;
}

/** 个人助手的产物：只认白名单字段，别的当没有。`null` = 今天还没扫过。 */
function briefOf(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const attention = [];
  if (Array.isArray(value.attention)) {
    for (const item of value.attention) {
      if (item === null || typeof item !== 'object') continue;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (title === '') continue;
      const source = item.source !== null && typeof item.source === 'object' ? item.source : {};
      attention.push({
        key: typeof item.key === 'string' ? item.key : title,
        title,
        why: typeof item.why === 'string' ? item.why.trim() : '',
        /* 2026-12-19：agent 自己写卡片（title/body）；旧数据只有 why，body 为空串，渲染时退回 why。 */
        body: typeof item.body === 'string' ? item.body.trim() : '',
        severity: item.severity === 'high' ? 'high' : item.severity === 'low' ? 'low' : 'normal',
        sourceType: typeof source.type === 'string' ? source.type : '',
        sourceUrl: typeof source.url === 'string' && /^https:\/\//i.test(source.url) ? source.url : '',
        sourceId: typeof source.id === 'string' ? source.id : '',
        sessionId: typeof source.sessionId === 'string' ? source.sessionId : '',
        evidence: typeof item.evidence === 'string' ? item.evidence : '',
        due: typeof item.due === 'string' ? item.due : '',
      });
    }
  }
  const warnings = [];
  if (Array.isArray(value.warnings)) {
    for (const item of value.warnings) {
      if (item === null || typeof item !== 'object') continue;
      if (typeof item.source !== 'string' || typeof item.reason !== 'string') continue;
      warnings.push({ source: item.source, reason: item.reason });
    }
  }
  return {
    ranAt: typeof value.ranAt === 'string' ? value.ranAt : null,
    attention,
    digestRanAt: typeof value.digestRanAt === 'string' ? value.digestRanAt : null,
    digestError: typeof value.digestError === 'string' ? value.digestError : null,
    digest: Array.isArray(value.digest) ? value.digest
      .filter((item) => item && typeof item.title === 'string' && typeof item.url === 'string' && /^https?:\/\//i.test(item.url))
      .map((item) => ({
        ...item,
        /* 依据是推荐卡的证据：只有 kind/text 能进界面，别的字段不认。 */
        basis: item.basis !== null && typeof item.basis === 'object' && typeof item.basis.kind === 'string'
          ? { kind: item.basis.kind, text: typeof item.basis.text === 'string' ? item.basis.text : '' }
          : null,
      })) : [],
    digestStats: value.digestStats !== null && typeof value.digestStats === 'object'
      ? {
          web: Number.isFinite(Number(value.digestStats.web)) ? Number(value.digestStats.web) : 0,
          topics: Array.isArray(value.digestStats.topics)
            ? value.digestStats.topics.filter((topic) => typeof topic === 'string').slice(0, 3) : [],
        }
      : null,
    warnings,
    error: typeof value.error === 'string' ? value.error : null,
  };
}

/** 更早最近一期：只收有日期的；卡缺字段就按空卡读（0 张也算一期）。 */
function previousOf(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  if (typeof value.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return null;
  return { date: value.date, cards: cardsOf(value.cards) };
}

/** 自动更新状态：只认白名单字段；坏值当没有，不编时间。 */
function scheduleOf(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  return {
    running: value.running === true,
    nextAt: typeof value.nextAt === 'string' && value.nextAt !== '' ? value.nextAt : null,
    at: typeof value.at === 'string' ? value.at : '',
    days: typeof value.days === 'string' ? value.days : '',
    timeZone: typeof value.timeZone === 'string' ? value.timeZone : '',
    enabled: value.enabled !== false,
    paused: value.paused === true,
  };
}

async function fetchToday(date) {
  const scope = typeof window === 'undefined' ? null : window;
  if (scope === null || typeof scope.fetch !== 'function') {
    return { data: null, error: '这个环境里没有 fetch，读不到记录。' };
  }
  try {
    const reply = await scope.fetch(TODAY_API + '?date=' + encodeURIComponent(date), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!reply || reply.ok !== true) {
      return { data: null, error: '宿主回了 ' + String(reply && reply.status ? reply.status : '无响应') + '。' };
    }
    const body = await reply.json();
    if (body === null || typeof body !== 'object' || body.ok !== true) {
      const reason = body && typeof body.error === 'string' ? body.error : '返回的不是约定的形状。';
      return { data: null, error: reason };
    }
    const html = typeof body.html === 'string' && body.html.trim() !== '' ? body.html : null;
    return {
      error: null,
      data: {
        date,
        cards: cardsOf(body.cards),
        news: cardsOf(body.news),
        learn: cardsOf(body.learn),
        diary: body.diary !== null && typeof body.diary === 'object' && typeof body.diary.text === 'string' && body.diary.text.trim() !== ''
          ? { text: body.diary.text.trim().slice(0, 2000), date: typeof body.diary.date === 'string' ? body.diary.date : null, at: typeof body.diary.at === 'string' ? body.diary.at : null }
          : null,
        sections: body.sections !== null && typeof body.sections === 'object'
          ? {
            news: { present: body.sections.news?.present === true, count: Number(body.sections.news?.count) || 0 },
            learn: { present: body.sections.learn?.present === true, count: Number(body.sections.learn?.count) || 0 },
          }
          : null,
        html,
        history: historyOf(body.history),
        brief: briefOf(body.brief),
        schedule: scheduleOf(body.schedule),
        fallback: body.fallback !== null && typeof body.fallback === 'object'
          ? { news: previousOf(body.fallback.news), learn: previousOf(body.fallback.learn) }
          : null,
      },
    };
  } catch (error) {
    const reason = error && typeof error.message === 'string' ? error.message : '请求抛错。';
    return { data: null, error: '请求失败：' + reason };
  }
}

function DailyPage() {
  const { createElement: h, useState, useEffect, useRef } = useReact();
  const developerOff = useDeveloperModeOff();
  const [tab, setTab] = useState('today');
  const tabs = visibleTabsFor(developerOff);
  useEffect(() => {
    if (developerOff && tab === 'work') setTab('today');
  }, [developerOff, tab]);
  const [date, setDate] = useState(todayKey());
  const [today, setToday] = useState({ state: 'loading', data: null, error: null });
  const [reload, setReload] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState(null);
  /* 忽略后立刻从「需要注意」消失；落盘由宿主（daily/ignored.json）负责，刷新也还在。 */
  const [dismissed, setDismissed] = useState(readIgnoredKeys());
  /* 已忽略清单（标题/正文快照 + 可恢复）：宿主是账本，dismissed 只做即时隐藏。
     2026-12-20：每次拉回 /ignored 都用宿主清单校准本地缓存，避免旧的本地 key 把已恢复的条目一直挡住。 */
  const [ignoredEntries, setIgnoredEntries] = useState([]);
  const ignoredEpoch = useRef(0);
  const refreshIgnoredEntries = async () => {
    const epoch = ignoredEpoch.current;
    const reply = await requestJson('/dsh-daily/api/ignored');
    if (reply === null || reply.body?.ok !== true || !Array.isArray(reply.body.items)) return;
    if (ignoredEpoch.current !== epoch) return; /* 期间又点了忽略/恢复：别用旧响应盖掉新状态 */
    const items = reply.body.items.filter(item => item !== null && typeof item === 'object' && typeof item.key === 'string');
    const keys = items.map(item => item.key).filter(key => key !== '');
    setIgnoredEntries(items);
    writeIgnoredKeys(keys);
    setDismissed(keys);
  };
  useEffect(() => { void refreshIgnoredEntries(); }, [reload]);

/* 「归类到完成」：注意项与派生态写忽略清单（宿主 daily/ignored.json，按 key 去重），
   工单走它自己的 stop；失败必须说出来，不静默当成功。
   2026-12-20：POST 时带上卡片标题/正文快照（给「已忽略」入口展示）；本地清单用最新存储叠加，
   不用渲染时的 dismissed 快照——连点多张卡时旧快照会把刚加的 key 冲掉。 */
async function disposeNeed(item, action) {
  const key = typeof item.key === 'string' && item.key !== '' ? item.key : 'attention:' + item.title;
  try {
    const reply = await browserScope().fetch('/dsh-daily/api/ignore', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        key,
        title: typeof item.title === 'string' ? item.title : '',
        body: needBodyOf(item),
        sourceType: typeof item.sourceType === 'string' ? item.sourceType : '',
      }),
    });
    if (reply === null || reply.ok !== true) throw new Error('忽略清单没写成（HTTP ' + (reply === null ? '?' : reply.status) + '）');
    ignoredEpoch.current += 1;
    const current = readIgnoredKeys();
    const next = current.includes(key) ? current : [...current, key];
    writeIgnoredKeys(next);
    setDismissed(next);
    setScanNote({ tone: 'ok', text: '已忽略这条。' });
    void refreshIgnoredEntries();
  } catch (error) {
    setScanNote({ tone: 'bad', text: '没做成：' + (error?.message ?? error) });
  }
}

/* 恢复被忽略的一条：删宿主清单里的 key + 本地缓存，重新拉一次 Today 让它回来。 */
async function restoreIgnored(item) {
  const key = typeof item?.key === 'string' ? item.key : '';
  if (key === '') return;
  try {
    const reply = await browserScope().fetch('/dsh-daily/api/unignore', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    if (reply === null || reply.ok !== true) throw new Error('恢复没写成（HTTP ' + (reply === null ? '?' : reply.status) + '）');
    ignoredEpoch.current += 1;
    const next = readIgnoredKeys().filter(entry => entry !== key);
    writeIgnoredKeys(next);
    setDismissed(next);
    setScanNote({ tone: 'ok', text: '已恢复这条。' });
    await refreshIgnoredEntries();
    setReload((value) => value + 1);
  } catch (error) {
    setScanNote({ tone: 'bad', text: '没做成：' + (error?.message ?? error) });
  }
}


  /* 窄宽度只有一栏：停在哪一栏记在本地，切页签时顺手挪到台账。 */
  const [pane, setPane] = useState(readPane());
  const switchPane = (next) => { setPane(next); writePane(next); };
  /* 宽栏左右分隔条：拖完记在本地；窄栏由容器查询切成单列，分隔条隐藏。 */
  const [chatRatio, setChatRatio] = useState(readChatRatio());
  const [resizing, setResizing] = useState(false);
  const deskRef = useRef(null);

  const startSplitDrag = (event) => {
    if (event !== null && typeof event === 'object' && event.button !== undefined && event.button !== 0) return;
    if (event !== null && typeof event === 'object' && typeof event.preventDefault === 'function') event.preventDefault();
    const desk = deskRef.current;
    if (desk === null || desk === undefined || typeof window === 'undefined') return;
    const rect = typeof desk.getBoundingClientRect === 'function' ? desk.getBoundingClientRect() : null;
    if (rect === null || !(rect.width > 0)) return;
    let nextRatio = chatRatio;
    setResizing(true);
    const move = (moveEvent) => {
      const width = Math.min(
        Math.max(moveEvent.clientX - rect.left, rect.width * CHAT_RATIO_MIN),
        rect.width * CHAT_RATIO_MAX,
      );
      nextRatio = width / rect.width;
      setChatRatio(nextRatio);
    };
    const stop = () => {
      setResizing(false);
      writeChatRatio(nextRatio);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  const nudgeSplit = (delta) => {
    const next = clampChatRatio(chatRatio + delta);
    setChatRatio(next);
    writeChatRatio(next);
  };

  const resetSplit = () => {
    setChatRatio(0.5);
    writeChatRatio(0.5);
  };

  /* 读这一天那块。两条链路共用一次请求：结构化要 cards，旧链路要 html。
     `alive` 挡住竞态：连点刷新时，先回来的旧结果不能盖掉新的。
     失败要把原因留住——和「这天没内容」长得一样就没人知道该重试。 */
  useEffect(() => {
    let alive = true;
    setToday((previous) => ({
      state: previous.data === null ? 'loading' : 'ready',
      data: previous.data,
      error: null,
    }));
    (async () => {
      const result = await fetchToday(date);
      if (!alive) return;
      setToday(result.data === null
        ? { state: 'failed', data: null, error: result.error }
        : { state: 'ready', data: result.data, error: null });
    })();
    return () => { alive = false; };
  }, [reload, date]);

  /* 到点/生成完自己接上：只在「今天」这一页排下一次拉取；生成中每 15 秒问一次，
     等下一次自动更新就在到点后 5 秒问一次。别页签、历史日期、关掉/暂停都不打扰；
     测试里的假 window 没有定时器，就安静跳过。 */
  useEffect(() => {
    if (tab !== 'today' || date !== todayKey() || today.state !== 'ready' || today.data === null) return undefined;
    const schedule = today.data.schedule;
    if (schedule === null || schedule === undefined || schedule.enabled === false || schedule.paused === true) return undefined;
    const scope = typeof window === 'undefined' ? null : window;
    if (scope === null || typeof scope.setTimeout !== 'function' || typeof scope.clearTimeout !== 'function') return undefined;
    let delay = 15_000;
    if (schedule.running !== true) {
      const at = Date.parse(typeof schedule.nextAt === 'string' ? schedule.nextAt : '');
      if (!Number.isFinite(at)) return undefined;
      delay = Math.max(0, at - Date.now()) + 5_000;
    }
    const timer = scope.setTimeout(() => {
      setReload((value) => value + 1);
    }, Math.min(delay, 24 * 60 * 60 * 1000));
    return () => {
      if (typeof scope.clearTimeout === 'function') scope.clearTimeout(timer);
    };
  }, [
    tab, date, reload, today.state,
    today.data?.schedule?.running, today.data?.schedule?.nextAt,
    today.data?.schedule?.enabled, today.data?.schedule?.paused,
  ]);

  /* 总体待办（DV-LIFE-001）：Today「需要注意」的可点条目来自 /dsh-assistant/api/todos。
     与 brief 并行读、各说各话：这一路失败只让那一块说实话，不拖累整页。 */
  const [todos, setTodos] = useState({ state: 'loading', data: null, error: null });
  useEffect(() => {
    let alive = true;
    (async () => {
      const result = await assistCall('/todos?status=open,doing');
      if (!alive) return;
      if (result.ok !== true) {
        setTodos({ state: 'failed', data: null, error: result.message });
        return;
      }
      const rows = result.body !== null && Array.isArray(result.body.todos) ? result.body.todos : null;
      setTodos(rows === null
        ? { state: 'failed', data: null, error: '接口返回的形状不对：没有 todos 数组。' }
        : { state: 'ready', data: rows, error: null });
    })();
    return () => { alive = false; };
  }, [reload, date]);

  /* 「梳理一次」：不等定时，立刻跑一轮。失败要说清楚是哪一步失败，不吞掉。 */
  const scanNow = async (kind) => {
    if (scanning) return;
    setScanning(kind);
    setScanNote(null);
    const result = await runScanOnce(kind);
    setScanning(false);
    if (result === null) {
      setScanNote({ tone: 'bad', text: '没能触发：宿主没响应，或者接口不可达。' });
      pushToast('没能触发：宿主没响应。', 'bad');
      return;
    }
    if (result.ok !== true) {
      const reason = result.skipped === 'busy' ? '上一轮还在跑，稍等一会儿再点。' : '这次没跑：' + String(result.skipped || '未知原因') + '。';
      setScanNote({ tone: 'bad', text: reason });
      pushToast(reason, 'bad');
      setReload((value) => value + 1);
      return;
    }
    if (result.dispatched === true) {
      const text = result.message !== '' ? result.message : '已派给 agent，完成后主会话会通知你。';
      setScanNote({ tone: 'ok', text });
      pushToast(text, 'ok');
      setReload((value) => value + 1);
      return;
    }
    const message = kind === 'digest'
      ? '简报已更新。' + (result.warnings ? '有来源未读到，详见下方。' : '')
      : '梳理完成：' + result.attention + ' 条需要注意，' + result.warnings + ' 条源告警。';
    setScanNote({ tone: 'ok', text: message });
    pushToast(message, 'ok');
    setReload((value) => value + 1);
  };

  /* 右栏没有交互节点：页签在本组件里切，空态 spec 里没有 name 回调。
     `focus` 是同页互跳的落点（工作 ↔ 任务）：切页签只改 state，不开路由、不开窗口；
     用户自己点页签时清掉，免得下次进来还停在旧的高亮上。 */
  const [focus, setFocus] = useState(null);
  const openSchedule = (id) => { setFocus({ tab: 'task', id }); setTab('about'); };
  const openGoal = (id, tab = 'work') => {
    const target = tab === 'life' ? 'life' : 'work';
    setFocus({ tab: target, id });
    setTab(target);
  };

  /* 追溯是弹窗，不是第五个页签：三页里任一条记录点「追溯」就把弹窗压上来，
     关掉回到原来那一页（页面组件不卸载，选中状态不丢）。 */
  const [trace, setTrace] = useState(null);
  /* 浮层开口只有一个：'calendar' / 'cmd' / 追溯，三者互斥——开任何一个先关掉另外两个，
     免得两个 modal 叠在一起（原生 dialog 叠两层时 Esc 只关掉上面那层，下面那层还压着）。 */
  const [dialog, setDialog] = useState(null);
  const openTrace = (entry) => { setDialog(null); setTrace(entry); };
  const closeTrace = () => setTrace(null);
  const openDialog = (kind) => { setTrace(null); setDialog(kind); };
  const closeDialog = () => setDialog(null);
  /* 从月历挑一天：换日期 → 回到 Today → 接管窄宽 pane → 关弹窗（挑完就该看见那天的台账）。 */
  const pickDay = (iso) => {
    setDate(iso);
    setFocus(null);
    setTab('today');
    /* 窄宽度下挑完日期要看见台账，不能挑完还停在对话上（与点页签同一条规矩）。 */
    if (pane === 'chat') switchPane('ledger');
    setDialog(null);
  };

  /* ⌘K / Ctrl+K：全局键只在真宿主注册。假宿主没有 addEventListener，
     这层 guard 让整页照常跑（少了快捷键，多了键）。 */
  useEffect(() => {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined;
    const onKey = (event) => {
      const key = event === null || event === undefined ? '' : event.key;
      if (key === 'k' && (event.metaKey === true || event.ctrlKey === true)) {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        /* 开检索前先收掉追溯：同一时刻只开一层 modal。 */
        setTrace(null);
        setDialog((current) => (current === 'cmd' ? null : 'cmd'));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      if (typeof document.removeEventListener === 'function') document.removeEventListener('keydown', onKey);
    };
  }, []);

  /* 检索条目：只用已经读到的数据（四页签 + Today 的历史日期 + 需要注意）。
     没有工单后端、没有新闻源，就不造那两类条目。 */
  const cmdItems = cmdItemsOf({
    attention: today.data === null || today.data.brief === null
      ? []
      : today.data.brief.attention.filter((item) => !(developerOff && isWorkAttention(item))),
    history: today.data === null ? [] : today.data.history,
    tabs,
  });
  const runCmd = (item) => {
    const id = item !== null && item !== undefined && typeof item.id === 'string' ? item.id : '';
    const colon = id.indexOf(':');
    const kind = colon < 0 ? '' : id.slice(0, colon);
    const key = colon < 0 ? '' : id.slice(colon + 1);
    if (kind === 'day') { pickDay(key); return; }
    setDialog(null);
    /* 换页签也要接管窄宽 pane：点了条目却还停在对话上，等于没跳（与点页签同一条规矩）。
       目标与任务走 openGoal/openSchedule，它们只改页签不接管 pane，必须一并列进来。 */
    if (TAKEOVER_KINDS.has(kind) && pane === 'chat') switchPane('ledger');
    if (kind === 'tab') {
      if (developerOff && key === 'work') return;
      setFocus(null); setTab(key); return;
    }
    if (kind === 'attention') { setFocus(null); setTab('today'); return; }
    if (kind === 'goal') { openGoal(key); return; }
    if (kind === 'task') { openSchedule(key); return; }
    /* 悄悄话整页已经搬到「VIVY工具 › 个人助手」；关于她这一栏只做指路，不冒领数据页。 */
    if (kind === 'whisper') { setFocus(null); setTab('about'); }
  };

  /* 点推荐 / 问 Diva 都只是「替你把话填进输入框」，发不发由人按。
     窄栏下点完还停在台账就看不见输入框，所以顺手切回对话；宽栏两栏都在，看不出差别。 */
  const ask = (text) => {
    deliverUiPick(text);
    if (pane === 'ledger') switchPane('chat');
  };

  /* 四个页面组件只在这里组装一次：四个 stage 全预置，切页签只改 `hidden`，
     组件不卸载也不重挂——读取 effect 的依赖没变，来回切页不会重复问宿主。 */
  const panes = {
    today: h(TodayView, {
      today,
      todos,
      developerOff,
      date,
      onDate: setDate,
      onOpenCalendar: () => openDialog('calendar'),
      onRefresh: () => setReload((value) => value + 1),
      onScan: () => scanNow('scan'),
      onBrief: () => scanNow('digest'),
      scanning,
      scanNote,
      onAsk: ask,
      dismissed,
      onDisposeNeed: disposeNeed,
      ignoredEntries,
      onRestoreIgnored: restoreIgnored,
    }),
    work: h(WorkView, { focus, onOpenSchedule: openSchedule, onOpenTrace: openTrace, onAsk: ask }),
    /* 生活与关于她（2026-12-10）：生活两段先占位；关于她把任务整页压成窄栏，
       悄悄话 / 日记先占位，数据与动作都不在这里新开一套。 */
    life: h(LifeView, { onAsk: ask, focus }),
    about: h(AboutView, { focus, onOpenGoal: openGoal, onOpenTrace: openTrace, onAsk: ask }),
  };

  return h('div', { className: 'dl' },
    h(Sprite, null),
    h('div', { className: 'app-shell' },
      /* 窄宽度切换：母版的 mobile-bar + segmented，只在单栏宽度出现（CSS 负责显隐）。 */
      h('header', { className: 'mobile-bar' },
        h('span', { className: 'brand-wrap' },
          h(BrandHeart, { idPrefix: 'dh-m' }),
          h('span', { className: 'brand-mark' },
            CHAT.brand,
            h('span', { className: 'brand-mark-dot', 'aria-hidden': 'true' }, '.'))),
        h('div', { className: 'segmented', role: 'group', 'aria-label': '视图切换' },
          h('button', {
            type: 'button',
            'data-mobile-switch': 'chat',
            'aria-pressed': String(pane === 'chat'),
            onClick: () => switchPane('chat'),
          }, '对话'),
          h('button', {
            type: 'button',
            'data-mobile-switch': 'ledger',
            'aria-pressed': String(pane === 'ledger'),
            onClick: () => switchPane('ledger'),
          }, '台账'))),
      h('main', {
        ref: deskRef,
        className: 'desk' + (resizing ? ' is-resizing' : ''),
        'data-mobile-pane': pane,
        style: { '--dl-chat-ratio': (chatRatio * 100).toFixed(2) + '%' },
      },
        h(ChatPane, { onOpenCmd: () => openDialog('cmd') }),
        h('div', {
          key: 'splitter',
          className: 'splitter' + (resizing ? ' is-active' : ''),
          role: 'separator',
          'aria-orientation': 'vertical',
          'aria-label': '拖动调整对话与台账的宽度',
          'aria-valuemin': String(Math.round(CHAT_RATIO_MIN * 100)),
          'aria-valuemax': String(Math.round(CHAT_RATIO_MAX * 100)),
          'aria-valuenow': String(Math.round(chatRatio * 100)),
          tabIndex: 0,
          title: '拖动调整左右宽度；双击恢复 50/50',
          onPointerDown: startSplitDrag,
          onDoubleClick: resetSplit,
          onKeyDown: (event) => {
            if (event === null || typeof event !== 'object') return;
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            if (typeof event.preventDefault === 'function') event.preventDefault();
            nudgeSplit(event.key === 'ArrowLeft' ? -0.02 : 0.02);
          },
        }),
        h('section', { className: 'ledger', 'aria-label': '助手台账' },
          h('div', { className: 'tabs', role: 'tablist', 'aria-label': '台账视图' },
            tabs.map((item) => h('button', {
              key: item.id,
              type: 'button',
              role: 'tab',
              className: 'tab',
              id: 'tab-' + item.id,
              'data-tab': item.id,
              'aria-controls': 'stage-' + item.id,
              'data-active': String(tab === item.id),
              'aria-selected': String(tab === item.id),
              onClick: () => {
                setFocus(null);
                setTrace(null);
                setTab(item.id);
                /* 窄宽度下点页签就该看见台账，不该点完还停在对话上。 */
                if (pane === 'chat') switchPane('ledger');
              },
            }, h('span', null, item.label)))),
          /* 四页常驻：母版的 DOM 里四块都在，非当前页只是 hidden。
             切页签不重建组件，读取 effect 也不会重跑；`hidden` 是唯一的显隐条件
             （D6：浮层不再压页面，关掉弹窗不会看到一片空白）。 */
          h('div', { className: 'stages' },
            tabs.map((item) => h('section', {
              key: item.id,
              className: 'stage',
              'data-dl': 'stage',
              'data-stage': item.id,
              id: 'stage-' + item.id,
              role: 'tabpanel',
              'aria-labelledby': 'tab-' + item.id,
              hidden: tab !== item.id,
            }, panes[item.id])))))),
    /* 浮层挂在 `.dl` 根内（token 定义在 `.dl` 上，挂到 body 直下就取不到变量）。
       月历恒挂：壳先就位，内容按 open 决定画不画（关着不取数）。
       追溯按需挂载：内容与取数都依赖 entry，壳跟着内容走。 */
    h(CalendarDialog, {
      open: dialog === 'calendar',
      selected: date,
      today,
      onClose: closeDialog,
      onPick: pickDay,
    }),
    h(CmdPalette, {
      open: dialog === 'cmd',
      items: cmdItems,
      onRun: runCmd,
      onClose: closeDialog,
    }),
    trace === null
      ? null
      : h(TracePanel, { key: trace.type + ':' + trace.id, entry: trace, onClose: closeTrace }),
    h(ToastHost, null),
    h('style', { 'data-plugin': 'dsh-daily' }, CSS));
}

/* ── 左栏图标 ───────────────────────────────────────────────────────────── */

/* 一枚咖啡杯：杯身、把手、三缕热气。画在 24 格上、描边 2 单位，和同一列
   VIVY 分组表头的扳手一个画法；16px 时落在 1.33px，粗细与相邻图标一致。 */
function DailyIcon(props) {
  const size = props && props.size ? props.size : 16;
  const { createElement: h } = useReact();
  return h('svg', {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  h('path', { d: 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1' }),
  h('path', { d: 'M6 2v2' }),
  h('path', { d: 'M10 2v2' }),
  h('path', { d: 'M14 2v2' }));
}

/* ── 注册 ───────────────────────────────────────────────────────────────── */

function apply(ctx) {
  hostCtx = ctx;
  /* 会话服务不写进 `inject`：那样服务一缺，整个插件就停在 pending，用户看到的是
     「日常」从侧栏消失。这里先取一次现成的，迟到的交给 inject 等。 */
  publishSessions(pickupSessions());
  if (typeof ctx.inject === 'function') {
    ctx.inject(['sessions'], (child) => { publishSessions(child.sessions); });
  }

  /* 面板记忆：DSH 的主面板选择只在内存里，刷新、宿主重启、热重载都会把它退回
     会话页。这里记住主人最后停在哪：只把自己这两页接回来；切去会话页或别的
     面板就作废，热重载卸下面板造成的空档不算离开。 */
  let panelRemembered = false;
  let panelAttempted = false;
  const slotsService = ctx.slots;
  const registeredMainKeys = () => {
    try {
      const entries = typeof slotsService?.entries === 'function' ? slotsService.entries('main') : null;
      return Array.isArray(entries)
        ? entries.map((entry) => (entry && entry.options ? entry.options.key : undefined))
        : null;
    } catch {
      return null;
    }
  };
  const rememberPanel = (layout) => {
    if (typeof ctx.effect !== 'function') return;
    ctx.effect(() => {
      /* 只从真实变化开始记：apply 时的初始快照可能只是宿主的空档，不能先把记忆擦掉。 */
      let previous = layout.panelInfo.getSnapshot().activePanelId;
      const remember = () => {
        const id = layout.panelInfo.getSnapshot().activePanelId;
        if (id === previous) return;
        const was = previous;
        previous = id;
        if (id === null && OWN_PANELS.indexOf(was) !== -1) {
          const mainKeys = registeredMainKeys();
          if (mainKeys !== null && mainKeys.indexOf(was) === -1) return;
        }
        writePanelPreference(id);
      };
      return layout.panelInfo.subscribe(remember);
    }, 'dsh-daily: 记住所在面板');
  };
  const layoutNow = () => (typeof ctx.get === 'function' ? ctx.get('layout') : null);
  const settlePanel = (candidate) => {
    const layout = candidate || layoutNow();
    if (!layout || !layout.panelInfo) return;
    if (!panelRemembered) {
      panelRemembered = true;
      rememberPanel(layout);
    }
    if (panelAttempted) return;
    /* 已经选了别的（会话或别的面板）：主人现在要看的是那个，不抢回来；
       同时把旧记忆对齐到当前页，别让下一次热重载拿旧值切页。 */
    const active = layout.panelInfo.getSnapshot().activePanelId;
    if (active !== null) {
      writePanelPreference(active);
      panelAttempted = true;
      return;
    }
    const saved = readPanelPreference();
    if (saved === null) {
      panelAttempted = true;
      return;
    }
    try {
      layout.selectPanel(saved);
      panelAttempted = true;
    } catch {
      /* 那一页还没注册好：等下一次注册回调再试。 */
    }
  };

  /* 主面板：点左栏那一行就切到 key 相同的这一页。 */
  ctx.slots.inject('main', () => {
    const dispose = ctx.slots.register({ name: 'main', key: 'daily' }, DailyPage);
    settlePanel();
    return dispose;
  });
  /* layout 是根入口在 effect 里 provide 的：它到得早或晚都不该漏掉接面板。 */
  if (typeof ctx.inject === 'function') {
    ctx.inject(['layout'], (child) => { settlePanel(child.layout || null); });
  }
  /* 个人助手：同一插件里的第二个主面板 + 第二个左栏入口。order 17 落在
     「上下文洞察」(16) 之后、「插件」(0) 之外——它是 VIVY工具 的成员，
     `sidebar-core.js` 的 TOOL 白名单里认得这个名字。 */
  ctx.slots.inject('main', () => {
    const dispose = ctx.slots.register({ name: 'main', key: 'assistant' }, AssistantPage);
    settlePanel();
    return dispose;
  });
  /* 左栏入口：order -5 落在「相遇」(-10) 与「插件」(0) 之间；
     名字必须在 VIVY 的分组白名单里，否则它会被折进「VIVY心核」。 */
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: 'daily',
    order: -5,
    label: () => '日常',
  }, DailyIcon));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: 'assistant',
    order: 17,
    label: () => '个人助手',
  }, AssistantIcon));
}

    /* 测试探针：这些是纯函数，导出它们不改运行时行为，只让 `tests/daily-client.test.mjs`
       能直接断言「一张卡怎么排、日期写在哪、nodes 留不留」。与 inject/apply 同级的普通
       字段，宿主不会读它。 */
    return {
      apply, inject, name: 'dsh-daily',
      internals: {
        /* 本地记住的三样：折叠分界、没发出去的草稿、上次停在哪一页。 */
        readDraft, writeDraft, draftKey,
        readMasterSession, writeMasterSession,
        readPanelPreference, writePanelPreference, ownPanels: OWN_PANELS,
        foldThread, textBlocks, mainSessionId, splitThread, splitUiFences, FREE_HTML_UI,
        uiDocument, uiThemeVars, uiPickText, deliverUiPick, setUiPickSink, validateSpec,
        renderSpec, splitDshUiFences, parseSpecFence, dayHeading, daySection, todaySpec,
        cardsOf, historyOf, TODAY_EMPTY_TEXT,
        /* 月历翻月的纯函数：只给测试断言用，运行时不经过这里。 */
        shiftMonth, shiftDateByMonths,
        /* 任务卡与推荐：动作矩阵、规则人话、静态推荐清单、运行结果口径。 */
        scheduleActionsOf, scheduleRuleTextOf, runNoteOf,
        KIND_LABEL, LAST_RUN_LABEL, RECOMMENDATIONS,
        /* 生活与关于她（2026-12-10）：组件与占位文案，测试直接断言形状与真话。 */
        AboutView, LifeView, SmileyAvatar,
        ABOUT_WHISPER_TEXT, ABOUT_DIARY_TEXT, ABOUT_SECTIONS, ABOUT_DEFAULT,
        /* 开发者模式：陪伴态隐藏工作页签 / 关于她任务 / Today 工作 attention。 */
        developerModeOff, useDeveloperModeOff, visibleTabsFor, visibleAboutSectionsFor, isWorkAttention,
        /* 工作看板：布局投影、归列规则与组件（测试直接渲染 WorkView）。
           卡片不再是看板文件里的东西，所以没有 makeCard / addCardToBoard 这一组纯函数了。 */
        WorkView, boardOf, countBoardCards, makeColumn,
        projectBoard, layoutOf, workTodoRowsOf, workPersistRowsOf, cardInColumns,
        cardBadgesOf, workSummaryOf, dueStampOf, orderedGoals,
        addColumnToBoard, updateColumnInBoard, removeColumnFromBoard,
        cardsOrderOf, isFoldableColumn, dropIndexFromEvent, needDispositionOf, needAskText,
      },
    };
  },
});

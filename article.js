/**
 * 每日新闻的正文抽取：把 fetch 回来的 HTML / Markdown 洗成卡片块。
 *
 * 纯函数、不联网。只保留「标题、来源/作者/日期、正文块」；不认识的页面形态
 * 就交回空块，由上层只保留标题与原文链接，不编造内容。
 * 正文块：{ kind: 'heading' | 'paragraph' | 'list' | 'quote', text }。
 * 单串上限 2000、默认最多 30 块 / 6000 字，和 today 卡的节点契约同一档。
 */

const MAX_RAW_CHARS = 1_500_000
const MAX_BLOCK_CHARS = 2000
const DEFAULT_MAX_BLOCKS = 30
const DEFAULT_MAX_CHARS = 6000
const MIN_CONTENT_CHARS = 160

const BLOCK_KINDS = new Set(['heading', 'paragraph', 'list', 'quote'])
const CAPTURE_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE'])
const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
/* 这些标签里的内容不是文章正文；整块连内容一起丢。 */
const NOISE_TAGS = ['head', 'script', 'style', 'noscript', 'template', 'svg', 'canvas', 'iframe', 'form', 'nav', 'header', 'footer', 'aside', 'button', 'select', 'textarea']

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–',
  hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', bull: '•',
  copy: '©', reg: '®', trade: '™', times: '×', divide: '÷', euro: '€', pound: '£',
}

const STOP_RE = /^(share|share this|share this article|share this story|more news|related|related articles|related stories|information for press|sign up for our newsletter|subscribe to our newsletter|comments?|reader comments)$/i
const BOILERPLATE_RE = /^(advertisement|sponsored|skip to content|skip to main content|menu|close|search|sign in|log in|print|email|copy link|back to top|home|about|contact|privacy|terms)$/i

/** 卡片能收的正文块类型。 */
export const ARTICLE_BLOCK_KINDS = Object.freeze([...BLOCK_KINDS])

/**
 * 一段文字是否已经以中文为主；中文来源不必再调模型翻译。
 * @param {string} value 任意文本。
 * @returns {boolean} 汉字数量达到下限且不少于拉丁字母数量时为真。
 */
export function looksChinese(value) {
  const text = String(value ?? '')
  const han = (text.match(/[\u3400-\u9fff]/g) ?? []).length
  if (han < 10) return false
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return han >= latin
}

/**
 * 从原始页面提取文章正文。
 * @param {string} raw 页面 HTML 或 Markdown/纯文本。
 * @param {{kind?: 'html'|'text', title?: string, maxBlocks?: number, maxChars?: number}} [options]
 * @returns {{siteName: string, byline: string, publishedAt: string, blocks: Array<{kind: string, text: string}>, truncated: boolean}}
 */
export function extractArticle(raw, options = {}) {
  const value = String(raw ?? '')
  if (value.trim() === '') return emptyArticle()
  const text = value.length > MAX_RAW_CHARS ? value.slice(0, MAX_RAW_CHARS) : value
  let meta = { siteName: '', byline: '', publishedAt: '' }
  let blocks = []
  if (options.kind === 'html') {
    meta = extractMetadata(text)
    blocks = extractHtmlBlocks(text)
  } else {
    blocks = extractMarkdownBlocks(text, options.title)
  }
  blocks = cleanBlocks(blocks)
  const contentChars = blocks.filter(block => block.kind !== 'heading').reduce((sum, block) => sum + block.text.length, 0)
  if (contentChars < MIN_CONTENT_CHARS) return { ...meta, blocks: [], truncated: false }
  const fitted = fitArticleBlocks(blocks, {
    maxBlocks: options.maxBlocks ?? DEFAULT_MAX_BLOCKS,
    maxChars: options.maxChars ?? DEFAULT_MAX_CHARS,
  })
  return { ...meta, blocks: fitted.blocks, truncated: fitted.truncated }
}

/**
 * 把正文块压进卡片的块数/字数/单串限制。
 * @param {Array<{kind?: string, text?: string}>} blocks 正文块。
 * @param {{maxBlocks?: number, maxChars?: number}} [options]
 * @returns {{blocks: Array<{kind: string, text: string}>, truncated: boolean}}
 */
export function fitArticleBlocks(blocks, options = {}) {
  const maxBlocks = Number.isInteger(options.maxBlocks) && options.maxBlocks > 0 ? options.maxBlocks : DEFAULT_MAX_BLOCKS
  const maxChars = Number.isFinite(options.maxChars) && options.maxChars > 0 ? Math.floor(options.maxChars) : DEFAULT_MAX_CHARS
  const out = []
  let used = 0
  let truncated = false
  outer: for (const block of Array.isArray(blocks) ? blocks : []) {
    if (out.length >= maxBlocks) { truncated = true; break }
    if (block === null || typeof block !== 'object' || typeof block.text !== 'string') continue
    const kind = BLOCK_KINDS.has(block.kind) ? block.kind : 'paragraph'
    const text = normalizeText(block.text)
    if (text === '') continue
    for (const piece of splitText(text, MAX_BLOCK_CHARS)) {
      if (out.length >= maxBlocks) { truncated = true; break outer }
      if (used + piece.length > maxChars) {
        const rest = maxChars - used
        if (rest > 0) {
          const clipped = piece.slice(0, rest).trim()
          if (clipped !== '') { out.push({ kind, text: clipped }); used += clipped.length }
        }
        truncated = true
        break outer
      }
      out.push({ kind, text: piece })
      used += piece.length
    }
  }
  return { blocks: out, truncated }
}

function emptyArticle() {
  return { siteName: '', byline: '', publishedAt: '', blocks: [], truncated: false }
}

function normalizeText(value) {
  return String(value ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
}

function decodeEntities(value) {
  return String(value ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => fromCodePoint(Number.parseInt(hex, 16), match))
    .replace(/&#(\d+);/g, (match, decimal) => fromCodePoint(Number.parseInt(decimal, 10), match))
    .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (match, name) => ENTITIES[name] ?? match)
}

function fromCodePoint(code, fallback) {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return fallback
  try { return String.fromCodePoint(code) } catch { return fallback }
}

function parseAttributes(tag) {
  const attrs = {}
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  for (const match of tag.matchAll(pattern)) {
    const name = match[1].toLowerCase()
    if (attrs[name] === undefined) attrs[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '')
  }
  return attrs
}

function isoDate(value) {
  const text = normalizeText(value)
  if (text === '') return ''
  const direct = /^(\d{4}-\d{2}-\d{2})/.exec(text)
  if (direct !== null) return direct[1]
  const ms = Date.parse(text)
  if (!Number.isFinite(ms)) return ''
  try { return new Date(ms).toISOString().slice(0, 10) } catch { return '' }
}

function extractMetadata(html) {
  const metas = new Map()
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseAttributes(match[0])
    const key = (attrs.property || attrs.name || attrs.itemprop || '').trim().toLowerCase()
    if (key === '' || metas.has(key) || typeof attrs.content !== 'string') continue
    metas.set(key, attrs.content)
  }
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  const title = titleMatch === null ? '' : normalizeText(decodeEntities(titleMatch[1].replace(/<[^>]+>/g, ' ')))
  const siteName = normalizeText(decodeEntities(metas.get('og:site_name') ?? metas.get('application-name') ?? ''))
  let byline = normalizeText(decodeEntities(metas.get('author') ?? metas.get('parsely-author') ?? metas.get('byl') ?? ''))
  if (byline === '') {
    const fallback = normalizeText(decodeEntities(metas.get('article:author') ?? ''))
    if (fallback !== '' && !/^https?:\/\//i.test(fallback)) byline = fallback
  }
  let publishedAt = isoDate(metas.get('article:published_time') ?? metas.get('datepublished') ?? metas.get('date') ?? metas.get('pubdate') ?? '')
  if (publishedAt === '') {
    const time = /<time\b[^>]*\bdatetime\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(html)
    if (time !== null) publishedAt = isoDate(time[1] ?? time[2] ?? time[3] ?? '')
  }
  return { title, siteName, byline: byline.slice(0, 120), publishedAt }
}

function stripNoise(html) {
  let out = html.replace(/<!--[\s\S]*?-->/g, ' ')
  for (const tag of NOISE_TAGS) {
    const pattern = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi')
    for (let pass = 0; pass < 4; pass += 1) {
      const next = out.replace(pattern, ' ')
      if (next === out) break
      out = next
    }
  }
  return out
}

function findTagContents(html, tag) {
  const pattern = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, 'gi')
  const found = []
  for (const match of html.matchAll(pattern)) {
    found.push(match[1])
    if (found.length >= 30) break
  }
  return found
}

function extractHtmlBlocks(html) {
  const stripped = stripNoise(html)
  const groups = [
    findTagContents(stripped, 'article'),
    findTagContents(stripped, 'main'),
    findTagContents(stripped, 'body'),
  ]
  if (groups[2].length === 0) groups[2].push(stripped)
  let fallback = []
  for (const group of groups) {
    if (group.length === 0) continue
    let best = []
    for (const content of group) {
      const blocks = blocksFromHtml(content)
      if (contentChars(blocks) > contentChars(best)) best = blocks
    }
    if (contentChars(best) >= MIN_CONTENT_CHARS) return best
    if (fallback.length === 0) fallback = best
  }
  return fallback
}

function blocksFromHtml(html) {
  const blocks = []
  let active = null
  let skippedFirstH1 = false
  const flush = () => {
    if (active === null) return
    const tag = active.tag
    const text = normalizeText(decodeEntities(active.parts.join('')))
    active = null
    if (text === '') return
    if (HEADING_TAGS.has(tag)) {
      if (tag === 'H1' && !skippedFirstH1) { skippedFirstH1 = true; return }
      blocks.push({ kind: 'heading', text })
      return
    }
    if (tag === 'P') blocks.push({ kind: 'paragraph', text })
    else if (tag === 'LI') blocks.push({ kind: 'list', text })
    else if (tag === 'BLOCKQUOTE') blocks.push({ kind: 'quote', text })
  }
  for (const token of html.match(/<[^>]*>|[^<]+/g) ?? []) {
    if (!token.startsWith('<')) {
      if (active !== null) active.parts.push(token)
      continue
    }
    const nameMatch = /^<\s*\/?\s*([A-Za-z][A-Za-z0-9:-]*)/.exec(token)
    if (nameMatch === null) continue
    const name = nameMatch[1].toUpperCase()
    if (/^<\s*\//.test(token)) {
      if (active !== null && active.tag === name) {
        active.depth -= 1
        if (active.depth <= 0) flush()
      }
      continue
    }
    if (active !== null) {
      if (name === 'BR') active.parts.push(' ')
      else if (name === active.tag) active.depth += 1
      continue
    }
    if (CAPTURE_TAGS.has(name)) active = { tag: name, depth: 1, parts: [] }
  }
  flush()
  return blocks
}

function cleanInline(value) {
  return normalizeText(decodeEntities(String(value ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<https?:\/\/[^>]+>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_|~~)/g, '')))
}

function normalizeForMatch(value) {
  return String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

function titleMatches(text, title) {
  const left = normalizeForMatch(text)
  const right = normalizeForMatch(title)
  if (left === '' || right === '') return false
  if (left.length < 6 || right.length < 6) return left === right
  return left === right || left.includes(right) || right.includes(left)
}

function extractMarkdownBlocks(markdown, titleHint) {
  const raw = []
  let buffer = null
  let fenced = false
  const flush = () => {
    if (buffer === null) return
    const text = cleanInline(buffer.lines.join(' '))
    const kind = buffer.kind
    buffer = null
    if (text !== '') raw.push({ kind, text })
  }
  for (const original of String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = original.trimEnd()
    if (/^\s*(```|~~~)/.test(line)) { flush(); fenced = !fenced; continue }
    if (fenced) continue
    if (line.trim() === '') { flush(); continue }
    const trimmed = line.trim()
    if (/^([-*_])(?:\s*\1){2,}\s*$/.test(trimmed)) { flush(); continue }
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(trimmed)
    if (heading !== null) {
      flush()
      const text = cleanInline(heading[2])
      if (text !== '') raw.push({ kind: 'heading', level: heading[1].length, text })
      continue
    }
    const list = /^\s*(?:[-*+]|\d+[.)])\s+(.+)$/.exec(line)
    if (list !== null) {
      flush()
      const text = cleanInline(list[1])
      if (text !== '') raw.push({ kind: 'list', text })
      continue
    }
    const quote = /^\s*>\s?(.*)$/.exec(line)
    if (quote !== null) {
      if (buffer === null || buffer.kind !== 'quote') { flush(); buffer = { kind: 'quote', lines: [] } }
      buffer.lines.push(quote[1])
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(line)) { flush(); continue }
    if (buffer === null || buffer.kind !== 'paragraph') { flush(); buffer = { kind: 'paragraph', lines: [] } }
    buffer.lines.push(trimmed)
  }
  flush()
  let start = 0
  const titleIndex = raw.findIndex(block => block.kind === 'heading' && titleMatches(block.text, titleHint))
  if (titleIndex >= 0) {
    start = titleIndex + 1
  } else {
    const firstH1 = raw.findIndex(block => block.kind === 'heading' && block.level === 1)
    if (firstH1 >= 0) start = firstH1 + 1
    else {
      const firstLong = raw.findIndex(block => block.kind === 'paragraph' && block.text.length >= 120)
      if (firstLong >= 0) start = firstLong
    }
  }
  return raw.slice(start).map(({ kind, text }) => ({ kind, text }))
}

function cleanBlocks(blocks) {
  const out = []
  const seen = new Set()
  for (const block of blocks) {
    if (block === null || typeof block !== 'object' || typeof block.text !== 'string') continue
    const text = normalizeText(block.text)
    if (text === '') continue
    if (STOP_RE.test(text)) break
    if (BOILERPLATE_RE.test(text)) continue
    const kind = BLOCK_KINDS.has(block.kind) ? block.kind : 'paragraph'
    const key = kind + ':' + text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ kind, text })
  }
  return out
}

function contentChars(blocks) {
  return blocks.filter(block => block.kind !== 'heading').reduce((sum, block) => sum + block.text.length, 0)
}

function splitText(text, limit) {
  if (text.length <= limit) return [text]
  const parts = []
  let rest = text
  while (rest.length > limit) {
    let cut = limit
    const floor = Math.max(1, limit - 240)
    for (let index = limit; index > floor; index -= 1) {
      const char = rest[index - 1]
      if (char === undefined) break
      if (/[.!?;。！？；\n]/.test(char) || /\s/.test(char)) { cut = index; break }
    }
    const piece = rest.slice(0, cut).trim()
    if (piece !== '') parts.push(piece)
    rest = rest.slice(cut).trimStart()
  }
  const tail = rest.trim()
  if (tail !== '') parts.push(tail)
  return parts
}

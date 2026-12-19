/**
 * 新闻原文抓取：先用宿主的 web.fetch（代理、凭据与 URL 校验留在 DSH）；
 * 宿主抓不到（跨源跳转如 apex→www 会被拒、内容类型或有别的原因）时退回一次
 * 本机直连。返回形状与 WebFetchResult 一致：{ url, statusCode, body, truncated }。
 * @module dsh-daily/news-fetch
 */

const MAX_PAGE_CHARS = 400_000
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const ACCEPT = 'text/html,application/xhtml+xml,text/*;q=0.9,application/json;q=0.8'

/** 响应类型 → genui 抓取契约里的 kind；认不出来返回 null。 */
function kindOf(contentType) {
  const value = String(contentType ?? '').toLowerCase()
  if (value.includes('html') || value.includes('xhtml')) return 'html'
  if (value.startsWith('text/') || value.includes('json') || value.includes('xml')) return 'text'
  return null
}

/**
 * 取一页新闻原文。宿主能抓就只走宿主；宿主失败才直连一次兜底。
 * @param {string} url http(s) 地址。
 * @param {AbortSignal|undefined} signal 取消信号。
 * @param {{web?: {fetch?: Function}, fetchImpl?: typeof fetch, hostTimeoutMs?: number}} [options] 宿主 web 服务、测试注入。
 * @returns {Promise<{url: string, statusCode: number, body: {kind: 'html'|'text', content: string}, truncated: boolean}>}
 */
export async function fetchNewsPage(url, signal, { web, fetchImpl = globalThis.fetch, hostTimeoutMs = 12_000 } = {}) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new Error('不是可抓取的网页地址')
  if (typeof web?.fetch === 'function') {
    /* 宿主抓取最多等 12 秒：有的 provider 会一直挂到外层 35 秒预算耗尽，
       那样直连兜底就再没机会跑了。超时就放弃宿主，换直连。 */
    const hostSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(hostTimeoutMs)]) : AbortSignal.timeout(hostTimeoutMs)
    try {
      const result = await web.fetch({ url }, hostSignal)
      if (result !== null && typeof result === 'object' && result.statusCode === 200
        && result.body !== null && typeof result.body === 'object' && typeof result.body.content === 'string') {
        return result
      }
    } catch (error) {
      if (signal?.aborted) throw error
    }
  }
  if (typeof fetchImpl !== 'function') throw new Error('网页抓取服务未配置')
  const response = await fetchImpl(url, {
    redirect: 'follow',
    signal,
    headers: { accept: ACCEPT, 'user-agent': BROWSER_UA },
  })
  const contentType = typeof response.headers?.get === 'function' ? response.headers.get('content-type') : ''
  const kind = kindOf(contentType)
  if (kind === null) throw new Error('不支持的页面类型：' + (contentType || '未知'))
  const text = await response.text()
  if (response.status !== 200) throw new Error('网页抓取 HTTP ' + response.status)
  const truncated = text.length > MAX_PAGE_CHARS
  return {
    url: typeof response.url === 'string' && response.url !== '' ? response.url : url,
    statusCode: response.status,
    body: { kind, content: truncated ? text.slice(0, MAX_PAGE_CHARS) : text },
    truncated,
  }
}
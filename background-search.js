/**
 * 后台简报的公开搜索：直接走宿主的 `web` 服务。
 *
 * DSH 0.3 起账号/API Key 的选择在 `deepseekAuth` 与 web 提供器内部完成（对话路由、
 * billing、设置更新都在那边）；这里不再自己实例化 DeepSeek 提供器、也不判断
 * `searchProvider`——宿主选哪个提供器、用哪份凭据，后台搜索就用哪份。
 */
export function createBackgroundSearch(ctx) {
  return async (request, signal) => {
    const web = ctx.get('web')
    if (typeof web?.search !== 'function') throw new Error('公开搜索服务未配置')
    return web.search(request, signal)
  }
}

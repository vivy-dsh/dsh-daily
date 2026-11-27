/** 后台简报显式使用账号认证；复用 DSH 原生提供器，不伪造 Agent/Session。 */
import { pathToFileURL } from 'node:url'

async function loadProvider(kind) {
  const path = process.env[kind === 'messages' ? 'DIVA_DSH_SEARCH_MESSAGES_MODULE' : 'DIVA_DSH_SEARCH_API_MODULE']
  const specifier = path ? pathToFileURL(path).href : kind === 'messages'
    ? '@deepseek-ai/dsh-web-search-deepseek' : '@deepseek-ai/dsh-web-deepseek-api'
  return import(specifier)
}

export function createBackgroundSearch(ctx, {loadProvider: load = loadProvider} = {}) {
  return async (request, signal) => {
    const web = ctx.get('web')
    if (typeof web?.search !== 'function') throw new Error('公开搜索服务未配置')
    // 每次取实时设置；宿主内读取，不把包含密钥的 section 发给模型或浏览器。
    const sections = ctx.get('settings')?.describe() ?? []
    const section = ns => sections.find(row => row.ns === ns)?.value ?? {}
    const provider = section('web').searchProvider
    if (!['deepseek-official', 'deepseek-search-api'].includes(provider)) return web.search(request, signal)
    const messages = provider === 'deepseek-official'
    const config = section(messages ? 'web-search-deepseek' : 'web-deepseek-api')
    const mod = await load(messages ? 'messages' : 'api')
    const ambient = name => ctx.get('launchEnvironment')?.get(name)?.value ?? process.env[name]
    const apiKeyEnv = config.apiKeyEnv ?? 'DEEPSEEK_API_KEY'
    const auth = {
      ...(config.apiKey ? {apiKey:config.apiKey} : {}),
      apiKeyEnv,
      // 由账号服务验证真实目的端点；注销/切换环境立即生效，禁止缓存 token。
      resolveAccountToken: endpoint => ctx.get('deepseekAccount')?.resolveToken(endpoint),
      resolveApiKey: async () => {
        const credentials = ctx.get('credentials')
        return credentials ? (await credentials.resolve(apiKeyEnv))?.value : ambient(apiKeyEnv)
      },
    }
    const options = messages ? {
      ...auth,
      baseURL:config.baseURL ?? ambient('DEEPSEEK_SEARCH_BASE_URL') ?? mod.DEEPSEEK_DEFAULT_BASE_URL,
      model:config.model ?? mod.DEEPSEEK_DEFAULT_MODEL,
      apiVersion:config.apiVersion ?? mod.DEEPSEEK_DEFAULT_API_VERSION,
      maxTokens:config.maxTokens ?? mod.DEEPSEEK_DEFAULT_MAX_TOKENS,
      maxUses:config.maxUses ?? mod.DEEPSEEK_DEFAULT_MAX_USES,
    } : {
      ...auth, baseURL:config.baseURL ?? mod.DEEPSEEK_WEB_API_BASE_URL,
      count:config.count ?? mod.DEEPSEEK_DEFAULT_COUNT,
    }
    const Provider = messages ? mod.DeepSeekSearchProvider : mod.DeepSeekSearchApiProvider
    const result = await new Provider(() => options).search(request, signal)
    const max = request.maxResults
    return max === undefined || result.sources.length <= max ? result : {
      ...result, sources:result.sources.slice(0,max), truncated:true,
    }
  }
}

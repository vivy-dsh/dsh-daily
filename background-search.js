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
    const baseURL = messages
      ? config.baseURL ?? ambient('DEEPSEEK_SEARCH_BASE_URL') ?? mod.DEEPSEEK_DEFAULT_BASE_URL
      : config.baseURL ?? mod.DEEPSEEK_WEB_API_BASE_URL
    /* DSH 0.2.2-rc.5 moved credential selection into a source list on `auth`:
       the provider no longer calls a flat `resolveAccountToken`, it iterates
       `auth.sources` and stops at the first one that yields a credential. Hand
       it the same two sources in the same order the host does — account first,
       then the API key — or it reads `auth.sources` of `undefined` and throws
       before sending anything. */
    const resolveAccountToken = endpoint => ctx.get('deepseekAccount')?.resolveToken(endpoint)
    const resolveApiKey = async () => {
      if (config.apiKey) return config.apiKey
      const credentials = ctx.get('credentials')
      return credentials ? (await credentials.resolve(apiKeyEnv))?.value : ambient(apiKeyEnv)
    }
    /* `key` may be a literal string or `{ resolve }`; the provider calls the
       latter lazily, and only after the account source yielded nothing. A
       literal would force the key to be read up front even for a signed-in
       user, which is both wasted work and a credential read the host never
       performs. */
    const sources = [
      { kind: 'account', baseURL, resolveToken: resolveAccountToken, rejectToken: async () => {} },
      config.apiKey
        ? { kind: 'api-key', key: config.apiKey, baseURL }
        : { kind: 'api-key', key: { resolve: resolveApiKey }, baseURL },
    ]
    /* The two DSH providers take credentials differently in 0.2.2-rc.5:
       `web-search-deepseek` (Messages) still reads a flat
       `resolveAccountToken` / `resolveApiKey` / `apiKeyEnv` triple, while
       `web-deepseek-api` (Search API) reads an ordered `auth.sources` list.
       Giving either one the other's shape fails before any request goes out. */
    const options = messages ? {
      resolveAccountToken,
      resolveApiKey,
      apiKeyEnv,
      baseURL,
      model:config.model ?? mod.DEEPSEEK_DEFAULT_MODEL,
      apiVersion:config.apiVersion ?? mod.DEEPSEEK_DEFAULT_API_VERSION,
      maxTokens:config.maxTokens ?? mod.DEEPSEEK_DEFAULT_MAX_TOKENS,
      maxUses:config.maxUses ?? mod.DEEPSEEK_DEFAULT_MAX_USES,
    } : {
      auth: { sources, missingCredentialMessage: `账户未登录，且没有可用的 ${apiKeyEnv}。` },
      baseURL,
      count:config.count ?? mod.DEEPSEEK_DEFAULT_COUNT,
      requestsPerSecond: 1,
    }
    const Provider = messages ? mod.DeepSeekSearchProvider : mod.DeepSeekSearchApiProvider
    const result = await new Provider(() => options).search(request, signal)
    const max = request.maxResults
    return max === undefined || result.sources.length <= max ? result : {
      ...result, sources:result.sources.slice(0,max), truncated:true,
    }
  }
}

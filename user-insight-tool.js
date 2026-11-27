export function bindUserInsightTool({ ctx, agents, masterId, permitted, run }) {
  let active
  let disposed = false
  let pending = Promise.resolve()
  const isMain = agent => Boolean(agent?.session?.id && agent.session.id === masterId()
    && !agent.session.header?.parentSession && agent.session.header?.origin !== 'subagent'
    && !agent.session.header?.delegationDepth)
  const drop = () => { active?.release(); active = undefined }
  function refresh() {
    const next = pending.then(async () => {
      if (disposed) return
      const allowed = await permitted()
      if (disposed) return
      const main = allowed ? agents.list().find(isMain) : undefined
      if (active && main === active.agent) return
      drop()
      if (!main) return
      const release = main.ctx.tools.register({
        name: 'understand_user',
        description: '当用户明确要求了解、重新了解或更新对其工作的理解时，立即运行个人助手的「了解用户」，返回带来源的观察并更新面板。沿用已启用的 Gmail、勾选的工作区和桌面范围。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
        async execute(_args, { agent, signal }) {
          if (disposed || active?.agent !== agent || !isMain(agent)) throw new Error('仅 Superagent 主会话可调用')
          if (!await permitted()) throw new Error('个人助手未开启主会话调用')
          return run(signal)
        },
      })
      active = { agent: main, release }
    })
    pending = next.catch(() => {})
    return next
  }
  const stopCreated = ctx.on('agent/created', () => { void refresh().catch(() => {}) })
  const stopDisposed = ctx.on('agent/disposed', ({ agent }) => {
    if (active?.agent === agent) drop()
  })
  void refresh().catch(() => {})
  return {
    refresh,
    visible() {
      return Boolean(active && active.agent.ctx.tools.get('understand_user', active.agent))
    },
    dispose() {
      disposed = true
      stopCreated?.()
      stopDisposed?.()
      drop()
    },
  }
}

import { expect, test } from 'claude-code/testing'

const DEFAULTS = 'flows:\n  f:\n    start:\n      prompt: do the work\n      then: [ship]\n    ship:\n      prompt: ship it\n      then: [end]\n'

const PANE = {
  plugin: 'flow',
  component: 'Pane',
  requestId: 'flow',
  props: { title: 'Flow', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

test('the pane shows the steps of the run, the one it stands on and who works it; with no run it says so', async ($, on) => {
  const store = new Map<string, unknown>()
  on('tool.register', (_, e) => ({ value: { tool: `mcp__flow__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  // A shell `cd`, or the directory of the agent whose call this is: never where the project is.
  on('session.cwd', () => ({ value: '/drifted' }))
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/schema/flow.schema.json')) return { value: '{"type":"object"}' }
    if (e.path.endsWith('/defaults.yaml')) return { value: DEFAULTS }
    throw new Error('no such file')
  })
  on('fs.exists', () => ({ value: false }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 1 }))
  on('agent.spawn', () => ({ model: 'opus', result: { agentId: 'a1' } }) as never)

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  const empty = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await empty.find({ type: 'Text' }))?.text).toBe('No flow is running.')
  await empty.unmount()

  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'go' })
  await $.tool.call({ tool: 'mcp__flow__pause' })
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^f/ }))?.text).toBe('f (paused)')
    expect((await ui.find({ type: 'Text', text: /start$/ }))?.text).toBe('▶ start')
    expect((await ui.find({ type: 'Text', text: /ship/ }))?.text).toBe('  ship')
    expect((await ui.find({ type: 'Text', text: /start-1/ }))?.text).toBe('start-1: working')
    await ui.unmount()
  }

  await $.tool.call({ tool: 'mcp__flow__resume' })
  await $.tool.call({ tool: 'mcp__flow__step', id: 'ship' })
  await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })
  const done = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await done.find({ type: 'Text' }))?.text).toBe('No flow is running.')
  await done.unmount()
})

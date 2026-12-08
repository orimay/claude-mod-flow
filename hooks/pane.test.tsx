import { expect, test } from 'claude-code/testing'

const DEFAULTS = 'flows:\n  f:\n    start:\n      prompt: do the work\n      then: [ship]\n    ship:\n      prompt: ship it\n      then: [end]\ntools:\n  shell: { Bash: command }\n'

const PANE = {
  plugin: 'flow',
  component: 'Pane',
  requestId: 'flow',
  props: { title: 'Flow', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

const BAND = { plugin: 'flow', component: 'AbovePrompt', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 3, bodyColumns: 80, scroll: { offset: 0, bodyRows: 3 }, view: {} } } as const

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
  const files = new Map<string, string>()
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/schema/flow.schema.json')) return { value: '{"type":"object"}' }
    if (e.path.endsWith('/defaults.yaml')) return { value: DEFAULTS }
    const text = files.get(e.path)
    if (text === undefined) throw new Error('no such file')
    return { value: text }
  })
  on('fs.exists', () => ({ value: false }))
  on('fs.write', (_, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  const context: (readonly string[] | undefined)[] = []
  on('prompt.submit', (_, e) => (context.push(e.context), { text: e.text }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('clock.now', () => ({ value: 1 }))
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('agent.spawn', () => ({ model: 'opus', result: { agentId: 'a1' } }) as never)

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  const empty = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await empty.find({ type: 'Text' }))?.text).toBe('No flow is running.')
  await empty.unmount()
  // Nothing to show: the band draws no row, and nothing was opened unasked.
  expect((await (await $.ui.mount({ ...BAND, surface: 'vscode' })).find({ type: 'Text', text: /flow/ }))?.text).toBe(undefined)
  expect(opened).toEqual([])

  files.set('/home/me/.claude/work-queue/s1.md', '- [x] AC: it adds :: make add\n- [ ] AC: it subtracts :: make sub\n- [ ] LATER: tidy\n')
  files.set('/work/.claude/questions.md', '# Questions\n\n## Q1 [open] which sign?\nMeanwhile: the rest\n')
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  // A run that starts shows itself: nobody has to know a command.
  expect(opened).toEqual(['flow'])
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'go' })
  await $.tool.call({ tool: 'Bash', command: 'make sub', agentId: 'a1' })
  await $.tool.call({ tool: 'mcp__flow__pause' })
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^f/ }))?.text).toBe('f (paused)')
    expect((await ui.find({ type: 'Text', text: /start$/ }))?.text).toBe('▶ start')
    expect((await ui.find({ type: 'Text', text: /ship/ }))?.text).toBe('  ship')
    expect((await ui.find({ type: 'Text', text: /start-1/ }))?.text).toBe('start-1: working · make sub')
    expect((await ui.find({ type: 'Text', text: /it adds/ }))?.text).toBe('✓ it adds')
    expect((await ui.find({ type: 'Text', text: /it subtracts/ }))?.text).toBe('○ it subtracts')
    expect((await ui.find({ type: 'Text', text: /which sign/ }))?.text).toBe('Q1 which sign?')
    await ui.unmount()
    const band = await $.ui.mount({ ...BAND, surface })
    expect((await band.find({ type: 'Text', text: /flow f/ }))?.text).toBe('flow f › start (paused) · start-1 working · ACs 1/2 · 1 open · 1 question ')
    await band.press({ key: 'board' })
    await band.unmount()
  }

  // A queue changed by hand is on the board after the next tool of the mod.
  files.set('/home/me/.claude/work-queue/s1.md', `${files.get('/home/me/.claude/work-queue/s1.md')}- [ ] AC: it divides :: make div\n`)
  await $.tool.call({ tool: 'mcp__flow__status' })
  const later = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await later.find({ type: 'Text', text: /it divides/ }))?.text).toBe('○ it divides')
  await later.unmount()

  await $.tool.call({ tool: 'mcp__flow__resume' })
  // The person stops and lets go a run from the board itself.
  const held = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await held.press({ key: 'pause' })
  expect((await held.find({ type: 'Text', text: /^f/ }))?.text).toBe('f (paused)')
  await held.press({ key: 'pause' })
  expect((await held.find({ type: 'Text', text: /^f/ }))?.text).toBe('f')
  await held.unmount()
  // A question is answered where it is shown; the session hears the answer with the next prompt, once.
  const asked = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await asked.input({ key: 'answer-1', text: ' minus\n' })
  expect((await asked.find({ type: 'Text', text: /which sign/ }))?.text).toBe(undefined)
  await asked.unmount()
  expect(files.get('/work/.claude/questions.md')).toContain('A: minus')
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'composer' } })
  await $.prompt.submit({ text: 'on', wait: false, origin: { kind: 'composer' } })
  expect(context.map(c => (c ?? []).filter(n => n.includes('Q1')))).toEqual([['Q1 (which sign?) is answered: minus. Act on it; if work went on meanwhile, reconcile it.'], []])
  await $.tool.call({ tool: 'mcp__flow__step', id: 'ship' })
  await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })
  expect(opened).toEqual(['flow', 'flow', 'flow', 'flow', 'flow'])
  const done = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await done.find({ type: 'Text' }))?.text).toBe('No flow is running.')
  expect((await done.find({ type: 'Text', text: /it subtracts/ }))?.text).toBe('○ it subtracts')
  await done.unmount()
})

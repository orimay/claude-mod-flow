import { expect, test } from 'claude-code/testing'

const DEFAULTS = 'flows:\n  f:\n    start:\n      prompt: do the work\n      then: [ship]\n    ship:\n      prompt: ship it\n      then: [end]\ntools:\n  shell: { Bash: command }\n'

const PANE = {
  plugin: 'flow',
  component: 'Pane',
  requestId: 'flow',
  props: { title: 'Flow', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

const BAND = { plugin: 'flow', component: 'AbovePrompt', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 3, bodyColumns: 80, scroll: { offset: 0, bodyRows: 3 }, view: {} } } as const

test('the pane is a board composed of its pieces: header, steps with their agents, ACs, questions, the queue in folding groups; the band collapses it to a line', { timeoutMs: 20_000 }, async ($, on) => {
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
  let isBoardOpen = false
  on('ui.panes', () => ({ value: isBoardOpen ? [{ id: 'flow', title: 'Flow', isShown: true, isFocused: false, isPlaced: true }] : [] }) as never)
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('clock.now', () => ({ value: 1 }))
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('agent.spawn', () => ({ model: 'opus', result: { agentId: 'a1' } }) as never)

  // Before the board is first written the pane is loading, not "no run".
  const early = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await early.find({ type: 'Text', text: /^Loading/ }))?.text).toBe('Loading the board…')
  expect(await early.find({ type: 'Text', text: 'No flow is running' })).toBe(undefined)
  await early.unmount()
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  const empty = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await empty.find({ type: 'Text', text: 'No flow is running' }))?.text).toBe('No flow is running')
  expect((await empty.find({ type: 'Text', text: /flow-board/ }))?.text).toContain('/flow-board')
  expect((await empty.find({ type: 'Button', key: 'flows' }))?.text).toBe('Show flows')
  await empty.unmount()
  // Nothing to show: the band draws no row, and nothing was opened unasked.
  expect((await (await $.ui.mount({ ...BAND, surface: 'vscode' })).find({ type: 'Text', text: /flow/ }))?.text).toBe(undefined)
  expect(opened).toEqual([])

  files.set('/home/me/.claude/work-queue/s1.md', '- [x] AC: it adds :: make add\n- [ ] AC: it subtracts :: make sub\n- [ ] LATER: tidy\n- [?] pick a name\n')
  files.set('/work/.claude/questions.md', '# Questions\n\n## Q1 [open] which sign?\nMeanwhile: the rest\n')
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  // A run that starts shows itself: nobody has to know a command.
  expect(opened).toEqual(['flow'])
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'go' })
  await $.tool.call({ tool: 'Bash', command: 'cd /work && make sub', agentId: 'a1' })
  await $.tool.call({ tool: 'mcp__flow__pause' })
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const text = async (t: string | RegExp) => (await ui.find({ type: 'Text', text: t }))?.text
    // Header: the flow, a status badge and the button that pauses or resumes it.
    expect(await text(/^f$/)).toBe('f')
    expect(await text(/paused$/)).toBe('‖ paused')
    expect((await ui.find({ type: 'Button', key: 'pause' }))?.text).toBe('Resume')
    // The steps, each with a mark of its place; the current one says what it does; its agent under it.
    expect(await text(/^start$/)).toBe('start')
    expect(await text(/^ship$/)).toBe('ship')
    expect(await text('▸')).toBe('▸')
    expect(await text('do the work')).toBe('do the work')
    expect(await text(/^start-1$/)).toBe('start-1')
    expect(await text(/^working$/)).toBe('working')
    expect(await text(/^all worked by/)).toBe('all worked by start-1')
    expect(await text(/^Asked: go$/)).toBe('Asked: go')
    expect(await text(/^make sub$/)).toBe('make sub')
    expect(await ui.find({ text: /^ACs 1\/2$/ })).toBeDefined()
    expect(await text(/^Q1$/)).toBe('Q1')
    expect(await text('which sign?')).toBe('which sign?')
    expect(await text(/OPEN · 2$/)).toBe('▾ OPEN · 2')
    expect(await text(/WAITING ON YOU · 1$/)).toBe('▾ WAITING ON YOU · 1')
    expect(await text(/DONE · 1$/)).toBe('▾ DONE · 1')
    expect(await text('it subtracts')).toBe('it subtracts')
    expect(await text('pick a name')).toBe('pick a name')
    expect(await text('it adds')).toBe('it adds')
    const props = async (t: string) => (await ui.find({ type: 'Text', text: t }))?.props
    expect(await props('it subtracts')).toMatchObject({ maxLines: 2 })
    expect(await props('it adds')).toMatchObject({ maxLines: 1 })
    expect((await ui.find({ type: 'Box' }))?.props).toMatchObject({ overflow: 'hidden' })
    await ui.unmount()
    const band = await $.ui.mount({ ...BAND, surface })
    expect((await band.find({ type: 'Text', text: 'f › start' }))?.text).toBe('f › start')
    expect((await band.find({ type: 'Text', text: '‖ paused' }))?.text).toBe('‖ paused')
    expect((await band.find({ type: 'Button', key: 'board' }))?.text).toBe('▸ Board')
    await band.press({ key: 'board' })
    await band.unmount()
  }

  // A queue changed by hand is on the board after the next tool of the mod.
  files.set('/home/me/.claude/work-queue/s1.md', `${files.get('/home/me/.claude/work-queue/s1.md')}- [ ] AC: it divides :: make div\n`)
  await $.tool.call({ tool: 'mcp__flow__status' })
  const later = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await later.find({ type: 'Text', text: /it divides/ }))?.text).toBe('it divides')
  await later.unmount()

  await $.tool.call({ tool: 'mcp__flow__resume' })
  // The person stops and lets go a run from the board itself.
  const held = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await held.press({ key: 'pause' })
  expect((await held.find({ type: 'Text', text: /paused$/ }))?.text).toBe('‖ paused')
  await held.press({ key: 'pause' })
  expect((await held.find({ type: 'Text', text: /running$/ }))?.text).toBe('● running')
  expect((await held.find({ type: 'Button', key: 'pause' }))?.text).toBe('Pause')
  // An item is shown whole when pressed, and cut again; a group folds.
  await held.press({ key: 'item-2' })
  expect((await held.find({ type: 'Text', text: 'it subtracts' }))?.props.maxLines).toBe(undefined)
  await held.press({ key: 'item-2' })
  expect((await held.find({ type: 'Text', text: 'it subtracts' }))?.props.maxLines).toBe(2)
  await held.press({ key: 'group-OPEN' })
  expect(await held.find({ type: 'Text', text: 'it subtracts' })).toBe(undefined)
  await held.press({ key: 'group-OPEN' })
  await held.unmount()
  // While the board is open the band draws nothing: never both blocks, with the chat between.
  isBoardOpen = true
  const hidden = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await hidden.find({ type: 'Button', key: 'board' })).toBe(undefined)
  await hidden.unmount()
  isBoardOpen = false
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
  expect((await done.find({ type: 'Text', text: 'No flow is running' }))?.text).toBe('No flow is running')
  expect((await done.find({ type: 'Text', text: /it subtracts/ }))?.text).toBe('it subtracts')
  await done.unmount()
})

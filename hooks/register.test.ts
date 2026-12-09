import { expect, test } from 'claude-code/testing'

const DEFAULTS = 'guards:\n  instructions: write {path} for step {step}\nflows:\n  f:\n    start:\n      prompt: do the work\n      instructions: docs/start.md\n      then:\n        - to: retry\n          when: { check: test -f gap }\n        - end\n    retry:\n      prompt: fix\n      then: [end]\n'

test('the flow tools are in the prompt from the start, and a run is kept per project and session', async ($, on) => {
  const tools: { name: string; isDeferred?: unknown }[] = []
  const checks: string[] = []
  const store = new Map<string, unknown>()
  on('tool.register', (_, e) => {
    tools.push(e)
    return { value: { tool: `mcp__flow__${e.name}` } }
  })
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
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  const lines: unknown[] = []
  on('ui.status', (_, e) => (lines.push(e), { value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  let written = false
  on('fs.exists', (_, e) => ({ value: written && e.path === '/work/docs/start.md' }))
  on('process.run', (_, e) => {
    checks.push(`${e.argv.join(' ')} in ${e.init?.cwd}`)
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect(tools.map(t => [t.name, t.isDeferred])).toEqual([
    ['start', false],
    ['step', false],
    ['status', false],
    ['agent', false],
    ['pause', false],
    ['resume', false],
    ['ask', false],
    ['answer', false],
    ['red', false],
    ['prove', false],
    ['judge', false],
    ['found', false],
    ['proven', false],
  ])

  const started = await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  expect(String(started.result)).toContain('Flow "f", step "start": do the work')
  expect([...store.keys()]).toEqual(['run:/work:s1'])

  expect((await $.tool.call({ tool: 'mcp__flow__status' })).result).toContain('- end: write docs/start.md for step start')
  written = true
  checks.length = 0

  const refused = await $.tool.call({ tool: 'mcp__flow__step', id: 'retry' })
  expect(refused.isError).toBe(true)
  expect(String(refused.result)).toContain('"retry" does not hold')
  expect(checks).toEqual(['sh -c test -f gap in /work'])

  expect((await $.tool.call({ tool: 'mcp__flow__status' })).result).toBe('flow "f" at step "start"; exit now: end')
  expect((await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })).result).toBe('Flow "f" is at its end.')
  // The band above the prompt shows where the run stands; the status line does not repeat it.
  expect(lines).toEqual([])
})

const AUTO = 'agents: { auto: true }\ntools:\n  shell: { Bash: command }\n  edit: { Edit: file_path }\nflows:\n  f:\n    start:\n      prompt: do the work\n      instructions: docs/start.md\n      then:\n        - to: ship\n          when: { command: ^pnpm test }\n    ship:\n      prompt: ship it\n      instructions: docs/ship.md\n      then: [end]\n'

test('a step is worked by its agent: the mod spawns it, keeps its calls, and moves the run after its turn', async ($, on) => {
  const store = new Map<string, unknown>()
  const spawned: { name?: string; prompt: string }[] = []
  const sent: unknown[] = []
  const told: string[] = []
  on('ui.open', () => ({ value: { isPlaced: true } }))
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
    if (e.path.endsWith('/defaults.yaml')) return { value: AUTO }
    throw new Error('no such file')
  })
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('agent.spawn', (_, e) => {
    spawned.push({ name: e.name, prompt: e.prompt })
    // The engine reads the started agent's id off the Agent tool's own record.
    return { model: 'opus', result: { agentId: `a${spawned.length}` } } as never
  })
  on('session.send', (_, e) => {
    sent.push([JSON.stringify(e.to).includes('a1'), e.text])
    return { isDelivered: true as const }
  })
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('tool.call', () => ({ result: 'ok' }))
  on('clock.now', () => ({ value: 1 }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })

  const handed = await $.tool.call({ tool: 'mcp__flow__agent', message: 'build the parser' })
  expect(handed.result).toBe('start-1 started in the background; the run moves by itself after its turn')
  expect(spawned.map(s => s.name)).toEqual(['start-1'])
  expect(spawned[0]?.prompt).toContain('Flow "f", step "start": do the work')
  expect(spawned[0]?.prompt).toContain('build the parser')

  expect((await $.tool.call({ tool: 'mcp__flow__agent', message: 'also the lexer' })).result).toBe('start-1 has the message')
  expect(sent).toEqual([[true, 'also the lexer']])
  expect(spawned.length).toBe(1)

  const edit = await $.tool.call({ tool: 'Edit', file_path: 'src/a.ts', old_string: 'a', new_string: 'b' })
  expect(JSON.stringify(edit)).toContain('a step is worked by its agent')
  expect((await $.tool.call({ tool: 'mcp__flow__pause' })).result).toBe('flow "f" paused at step "start": until `resume` nobody works its steps and the session may edit. It is not done.')
  expect((await $.tool.call({ tool: 'Edit', file_path: 'src/a.ts', old_string: 'a', new_string: 'b' })).result).toBe('ok')
  expect((await $.tool.call({ tool: 'mcp__flow__pause' })).result).toBe('flow "f" is already paused at step "start"')
  expect((await $.tool.call({ tool: 'mcp__flow__step', id: 'ship' })).result).toBe('flow "f" is paused at step "start": `resume` first')
  expect((await $.tool.call({ tool: 'mcp__flow__agent', message: 'go on' })).result).toBe('flow "f" is paused at step "start": `resume` first')
  expect((await $.tool.call({ tool: 'mcp__flow__resume' })).result).toBe('flow "f" goes on at step "start": `agent` with what to do, and what changed while it was paused')
  expect((await $.tool.call({ tool: 'mcp__flow__resume' })).result).toBe('flow "f" is not paused')
  const moved = await $.tool.call({ tool: 'mcp__flow__step', id: 'ship', agentId: 'a1' })
  expect(JSON.stringify(moved)).toContain('the exits are the session\'s to take: say what you did and end your turn')
  expect((await $.tool.call({ tool: 'mcp__flow__status' })).result).toContain('at step "start"')

  await $.tool.call({ tool: 'Bash', command: 'pnpm test', agentId: 'a1' })
  await $.turn.complete({ answer: 'parser built, tests pass', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a1' })
  expect(spawned.map(s => s.name)).toEqual(['start-1', 'ship-1'])
  expect(spawned[1]?.prompt).toContain('Flow "f", step "ship": ship it')
  expect(spawned[1]?.prompt).toContain('From start-1:\nparser built, tests pass')
  expect((await $.tool.call({ tool: 'mcp__flow__status' })).result).toBe('flow "f" at step "ship"; exit now: end')

  await $.turn.complete({ answer: 'waiting', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' })
  expect(told).toEqual([])
  await $.turn.complete({ answer: 'shipped', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't2', agentId: 'a2' })
  expect(told).toEqual(['Flow "f" is at its end.\nFrom ship-1:\nshipped'])
})

test('an agent whose turn ends while its own background command runs is still working: nothing is judged or said until its next turn ends', async ($, on) => {
  const store = new Map<string, unknown>()
  const sent: string[] = []
  const told: string[] = []
  on('ui.open', () => ({ value: { isPlaced: true } }))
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
    if (e.path.endsWith('/defaults.yaml')) return { value: AUTO.replace('tools:\n', 'tools:\n  background: { Bash: run_in_background }\n') }
    throw new Error('no such file')
  })
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('agent.spawn', () => ({ model: 'opus', result: { agentId: 'a1' } }) as never)
  on('session.send', (_, e) => {
    sent.push(e.text)
    return { isDelivered: true as const }
  })
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('clock.now', () => ({ value: 1 }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', { tool: 'Bash' }, () => ({ result: 'started' }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'build it' })
  await $.tool.call({ tool: 'Bash', command: 'make', run_in_background: true, agentId: 'a1' })
  await $.turn.complete({ answer: 'waiting on make', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a1' })
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' })
  // Not sent back, and the session hears nothing: the agent waits on its own command.
  expect(sent).toEqual([])
  expect(told).toEqual([])
  // Its command ends and wakes it; the turn that follows is judged.
  await $.turn.start({ text: 'make ended', turnId: 't2', agentId: 'a1' })
  await $.turn.complete({ answer: 'built, untested', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't2', agentId: 'a1' })
  expect(sent.length).toBe(1)
  expect(sent[0]).toContain('no exit of step "start" holds yet')
})

test('an agent that leaves its step undone is sent back once, and a session that stops short of the end is told what the run waits for', async ($, on) => {
  const store = new Map<string, unknown>()
  const sent: string[] = []
  const told: string[] = []
  on('ui.open', () => ({ value: { isPlaced: true } }))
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
    if (e.path.endsWith('/defaults.yaml')) return { value: AUTO }
    throw new Error('no such file')
  })
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('agent.spawn', () => ({ model: 'opus', result: { agentId: 'a1' } }) as never)
  on('session.send', (_, e) => {
    sent.push(e.text)
    return { isDelivered: true as const }
  })
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('clock.now', () => ({ value: 1 }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  await $.turn.complete({ answer: 'started it', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' })
  expect(told).toEqual(['Flow "f" is at step "start", not at `end`. No exit holds yet:\n- ship: {"command":"^pnpm test"}: no such successful call by start-1 after its last edit\nIf it cannot go on, `pause` it and say why.'])
  await $.turn.complete({ answer: 'still here', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm2' })
  expect(told.length).toBe(1)

  await $.tool.call({ tool: 'mcp__flow__agent', message: 'build it' })
  // While the step's agent works, the session's turn ends unprompted: the run is told when the agent is idle.
  await $.turn.complete({ answer: 'waiting', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'mb' })
  expect(told.length).toBe(1)
  await $.turn.complete({ answer: 'shall I test?', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a1' })
  expect(sent).toEqual([
    'no exit of step "start" holds yet:\n- ship: {"command":"^pnpm test"}: no such successful call by start-1 after its last edit\nNobody answers a question asked in your reply. Do everything of your work that is left; if your share is done, or the rest is beyond you, end your turn again and say exactly what is done and what is not.',
  ])
  expect(told.length).toBe(1)
  // Sent back, it works again: still nothing for the session.
  await $.turn.complete({ answer: 'waiting', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'mc' })
  expect(told.length).toBe(1)
  await $.turn.complete({ answer: 'cannot: no pnpm here', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't2', agentId: 'a1' })
  expect(sent.length).toBe(1)
  expect(told[1]).toBe('no exit of step "start" holds yet:\n- ship: {"command":"^pnpm test"}: no such successful call by start-1 after its last edit\nFrom start-1:\ncannot: no pnpm here')

  // Said while the session's own turn runs, it waits for that turn's end, and is said only if the run still stands as it did.
  await $.turn.start({ text: 'look', turnId: 'm3' })
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'again' })
  await $.turn.complete({ answer: 'q?', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't3', agentId: 'a1' })
  await $.turn.complete({ answer: 'no', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't4', agentId: 'a1' })
  expect(told.length).toBe(2)
  await $.turn.complete({ answer: 'looked', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm3' })
  expect(told.length).toBe(3)
  expect(told[2]).toContain('From start-1:\nno')

  await $.turn.start({ text: 'look', turnId: 'm4' })
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'again' })
  await $.turn.complete({ answer: 'q?', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't5', agentId: 'a1' })
  await $.turn.complete({ answer: 'no', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't6', agentId: 'a1' })
  await $.tool.call({ tool: 'mcp__flow__pause' })
  await $.turn.complete({ answer: 'paused it', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm4' })
  expect(told.slice(3).filter(t => t.includes('From start-1'))).toEqual([])
})

const GUARDED =
  "tools:\n  shell: { Bash: command }\n  edit: { Edit: file_path }\nguards:\n  bash:\n    detach: { match: '^(nohup|setsid)( |$)', reason: '`{1}` detaches a process' }\n  edit:\n    dist: { glob: 'dist/**', reason: '{file} is built output' }\n  stray: ['^nohup\\.out$']\nflows:\n  f:\n    start:\n      prompt: do\n      then: [end]\n"

test('a guarded command line or edit is refused before it runs, run or no run, with the reason the config gives', async ($, on) => {
  const ran: string[] = []
  on('ui.open', () => ({ value: { isPlaced: true } }))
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
    if (e.path.endsWith('/defaults.yaml')) return { value: GUARDED }
    throw new Error('no such file')
  })
  on('fs.exists', () => ({ value: false }))
  on('store.get', () => ({ value: undefined, version: 0 }))
  on('tool.call', (_, e) => (ran.push((e as { tool: string }).tool), { result: 'ok' }))
  on('fs.list', (_, e) => ({ value: e.path === '/work' ? [{ name: 'nohup.out', kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false }] : [] }))
  const entered: (readonly string[] | undefined)[] = []
  on('prompt.submit', (_, e) => (entered.push(e.context), { text: e.text }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect((await $.tool.call({ tool: 'Bash', command: 'cd x && nohup sleep 9' })).deny).toBe('`nohup` detaches a process')
  expect((await $.tool.call({ tool: 'Edit', file_path: 'dist/a.css', old_string: 'a', new_string: 'b' })).deny).toBe('dist/a.css is built output (guards.edit.dist)')
  expect((await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a9' })).result).toBe('ok')
  expect(ran).toEqual(['Bash'])

  // Told with the first prompt and not again while the list stands: no hook above can pass it by.
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'composer' } })
  await $.prompt.submit({ text: 'on', wait: false, origin: { kind: 'composer' } })
  expect(entered).toEqual([['Stray captured output from an earlier run. Delete each, or move what matters:\n- /work/nohup.out'], undefined])
})

const ASKING = 'questions: .claude/questions.md\nanswers:\n  - Decide by the best UX.\nguards:\n  answer: only the person answers a question, and {by} is a step agent\n  again: \'"{text}" is already open as {at}; nothing new was recorded.\'\nagents: { auto: true }\nflows:\n  f:\n    start:\n      prompt: do the work\n      then: [end]\n'

test('a question is parked without stopping the work, put to the person once when the session stops, and answered only by them', async ($, on) => {
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  const told: string[] = []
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
    if (e.path.endsWith('/defaults.yaml')) return { value: ASKING }
    const held = files.get(e.path)
    if (held === undefined) throw new Error('no such file')
    return { value: held }
  })
  on('fs.write', (_, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  on('fs.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', () => ({ model: 'opus', result: { agentId: 'a1' } }) as never)
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('clock.now', () => ({ value: 1 }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'go' })

  // What the person settled in advance comes first: nothing is parked that it answers.
  const standing = await $.tool.call({ tool: 'mcp__flow__ask', question: 'Tabs or a list?', agentId: 'a1' })
  expect(standing.result).toBe('Not parked. The person has answered questions of this kind in advance:\n- Decide by the best UX.\nIf one of these settles your question, decide by it and go on, and say in your report what you decided. If none does, ask again with `still: true`.')
  expect(files.size).toBe(0)

  const parked = await $.tool.call({ tool: 'mcp__flow__ask', question: 'Which database?', meanwhile: 'sqlite for now', still: true, agentId: 'a1' })
  expect(parked.result).toBe('Parked as Q1 in .claude/questions.md. Go on with: sqlite for now. It is put to the person when the session stops; mention Q1 when you report.')
  expect(files.get('/work/.claude/questions.md')).toContain('## Q1 [open] Which database?\nMeanwhile: sqlite for now\nBy: start-1\nSession: s1')
  const again = await $.tool.call({ tool: 'mcp__flow__ask', question: 'which database?', still: true, agentId: 'a1' })
  expect(again.result).toBe('"which database?" is already open as Q1; nothing new was recorded.')

  const refused = await $.tool.call({ tool: 'mcp__flow__answer', id: 1, answer: 'postgres', agentId: 'a1' })
  expect(refused.deny).toBe('only the person answers a question, and start-1 is a step agent')

  // While the step's agent works, the session is not interrupted with it.
  await $.turn.complete({ answer: 'waiting', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' })
  expect(told).toEqual([])
  await $.turn.complete({ answer: 'done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a1' })
  told.length = 0
  await $.turn.complete({ answer: 'all done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm2' })
  expect(told).toEqual([
    'Questions were parked for the person while you worked. Put each to them in your reply, in full: what it is and what goes on meanwhile. Add where the work stands. They answer in their own words; you record it with `answer`.\n- Q1 (asked by start-1): Which database? — meanwhile: sqlite for now',
  ])
  await $.turn.complete({ answer: 'asked them', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm3' })
  expect(told).toHaveLength(1)

  expect((await $.tool.call({ tool: 'mcp__flow__status' })).result).toContain('Open questions:\n- Q1 (asked by start-1): Which database? — meanwhile: sqlite for now')
  const answered = await $.tool.call({ tool: 'mcp__flow__answer', id: 1, answer: 'postgres' })
  expect(answered.result).toBe('Q1 (Which database?) is answered: postgres. Act on it; if work went on meanwhile, reconcile it. Agent start-1 asked it: give it the answer with `agent` when its step is worked again.')
  expect((await $.tool.call({ tool: 'mcp__flow__answer', id: 9, answer: 'x' })).isError).toBe(true)

  // A question that holds an item up marks it in the queue; the answer puts every item it held back in work.
  const QUEUE = '/home/me/.claude/work-queue/s1.md'
  files.set(QUEUE, '- [ ] AC: the report is exported :: make export\n- [ ] AC: the mail is sent :: make mail\n')
  const unknown = await $.tool.call({ tool: 'mcp__flow__ask', question: 'CSV or XLSX?', still: true, blocks: 'no such item' })
  expect(unknown.isError).toBe(true)
  expect(unknown.result).toContain('no item matches "no such item":\n1: [ ]')
  expect(files.get('/work/.claude/questions.md')).not.toContain('CSV or XLSX?')
  const holds = await $.tool.call({ tool: 'mcp__flow__ask', question: 'CSV or XLSX?', still: true, blocks: 'exported' })
  expect(holds.result).toBe('Parked as Q2 in .claude/questions.md. That item is not worked until the answer comes; go on with what it does not block. It is put to the person when the session stops; mention Q2 when you report.')
  expect(files.get(QUEUE)).toBe('- [?] AC: the report is exported :: make export\n  - [?] Q2: CSV or XLSX?\n- [ ] AC: the mail is sent :: make mail\n')
  const too = await $.tool.call({ tool: 'mcp__flow__ask', question: 'csv or xlsx?', still: true, blocks: 'mail' })
  expect(too.result).toBe('"CSV or XLSX?" is already open as Q2; that item now waits on it too.')
  expect((await $.tool.call({ tool: 'mcp__flow__ask', question: 'csv or xlsx?', still: true, blocks: 'mail' })).result).toBe('"csv or xlsx?" is already open as Q2; nothing new was recorded.')
  const freed = await $.tool.call({ tool: 'mcp__flow__answer', id: 2, answer: 'CSV' })
  expect(freed.result).toBe('Q2 (CSV or XLSX?) is answered: CSV. "the report is exported" waited on it and is back in work. "the mail is sent" waited on it and is back in work.')
  expect(files.get(QUEUE)).toBe('- [ ] AC: the report is exported :: make export\n  - [x] Q2: CSV or XLSX? A: CSV\n- [ ] AC: the mail is sent :: make mail\n  - [x] Q2: CSV or XLSX? A: CSV\n')
})

const PROVING =
  'tools:\n  shell: { Bash: command }\n  edit: { Edit: file_path }\nshell: { wrappers: [], trivial: [], unwrap: [], inspect: [], temp: [], runners: {} }\nvcs:\n  git: { marker: .git, dirty: git status --porcelain, hint: commit it }\nguards:\n  red: nobody saw its check fail (`red {n}`)\nflows:\n  f:\n    start:\n      prompt: do the work\n      then:\n        - { to: end, when: { check: flow proven } }\n'

test('an AC is proven by its check, seen red first, on a checkpointed tree; the receipt goes stale with the next edit, and `flow proven` is answered by the mod', async ($, on) => {
  const QUEUE = '/home/me/.claude/work-queue/s1.md'
  const files = new Map<string, string>([[QUEUE, '- [ ] AC: the suite passes :: make test\n']])
  const store = new Map<string, unknown>()
  const exits: Record<string, number> = { 'make test': 1 }
  const ran: string[] = []
  let dirty = ''
  let at = 100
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
    if (e.path.endsWith('/defaults.yaml')) return { value: PROVING }
    const text = files.get(e.path)
    if (text === undefined) throw new Error('no such file')
    return { value: text }
  })
  on('fs.write', (_, e) => {
    files.set(e.path, e.text ?? '')
    return { value: undefined }
  })
  on('fs.exists', (_, e) => ({ value: e.path === '/work/.git' }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: at++ }))
  on('process.run', (_, e) => {
    const line = e.argv[2] ?? ''
    ran.push(line)
    const stdout = line === 'git status --porcelain' ? dirty : `ran ${line}`
    return { value: { exitCode: exits[line] ?? 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const told: string[] = []
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => ({ result: 'ok' }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  const unseen = await $.tool.call({ tool: 'mcp__flow__prove', ac: '1' })
  expect(unseen.isError).toBe(true)
  expect(String(unseen.result)).toContain('nobody saw its check fail (`red 1`)')
  expect(String((await $.tool.call({ tool: 'mcp__flow__red', ac: '1' })).result)).toContain('seen red (exit 1)')
  expect((await $.tool.call({ tool: 'mcp__flow__red' })).result).toBe('1: [ ] the suite passes — red (exit 1): ran make test')

  exits['make test'] = 0
  const proven = await $.tool.call({ tool: 'mcp__flow__prove', ac: 'suite' })
  expect(String(proven.result)).toContain('AC "the suite passes" proven, receipt /work/.claude/flow/proof/s1-1-')
  expect(files.get(QUEUE)).toContain('- [x] AC: the suite passes :: make test evidence: /work/.claude/flow/proof/s1-1-')
  expect((await $.tool.call({ tool: 'mcp__flow__proven' })).result).toBe('every AC is proven')

  // The exit asks `flow proven`: the mod answers it itself, and no shell is asked for a `flow` binary.
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  await $.tool.call({ tool: 'mcp__flow__pause' })
  await $.tool.call({ tool: 'Edit', file_path: 'src/a.ts', old_string: 'a', new_string: 'b' })
  await $.tool.call({ tool: 'mcp__flow__resume' })
  const stale = await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })
  expect(stale.isError).toBe(true)
  expect(String(stale.result)).toContain('AC proven before the last edit: the suite passes')
  expect(ran.some(line => line.startsWith('flow '))).toBe(false)

  dirty = ' M src/a.ts\n'
  expect(String((await $.tool.call({ tool: 'mcp__flow__prove', ac: '1' })).result)).toContain('the tree is not checkpointed, so the proof would be of a state no one can return to:\n- /work (git): M src/a.ts — commit it')
  dirty = ''
  expect(String((await $.tool.call({ tool: 'mcp__flow__prove', ac: '1' })).result)).toContain('proven, receipt')
  expect((await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })).result).toBe('Flow "f" is at its end.')

  exits['make gap'] = 1
  expect(String((await $.tool.call({ tool: 'mcp__flow__found', gap: 'the list sorts by date', check: 'make gap' })).result)).toContain('its check fails now (exit 1)')
  expect(String((await $.tool.call({ tool: 'mcp__flow__found', gap: 'the page reads well', judged: true })).result)).toContain('the judging step decides')
  expect(String((await $.tool.call({ tool: 'mcp__flow__judge', ac: 'reads well', saw: 'read it' })).result)).toContain('whoever wrote the work does not judge it')
  expect(files.get(QUEUE)).toContain('- [ ] AC: the list sorts by date :: make gap\n- [ ] AC: the page reads well\n')

  // With no run to hold it, a session that stops on a proof older than its last edit is told so, once.
  await $.turn.complete({ answer: 'done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' })
  expect(told).toEqual([])
  await $.tool.call({ tool: 'Edit', file_path: 'src/a.ts', old_string: 'b', new_string: 'c' })
  await $.turn.complete({ answer: 'done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't2' })
  await $.turn.complete({ answer: 'done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't3' })
  expect(told).toHaveLength(1)
  expect(told[0]).toContain('AC proven before the last edit: the suite passes')
})

const LISTED = PROVING.replace('  edit: { Edit: file_path }\n', '  edit: { Edit: file_path }\n  todo:\n    TodoWrite: { list: todos, text: content, status: status, done: completed }\n').replace('guards:\n', "guards:\n  later: 'LATER:'\n")

test('a task-list entry is done when its AC is proven; an open one holds the end of the run unless the queue keeps it for later, and what is kept is named as owed once', async ($, on) => {
  const QUEUE = '/home/me/.claude/work-queue/s1.md'
  const files = new Map<string, string>([[QUEUE, '- [ ] AC: the suite passes :: make test\n']])
  const store = new Map<string, unknown>()
  const exits: Record<string, number> = { 'make test': 1 }
  const told: string[] = []
  let at = 100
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
    if (e.path.endsWith('/defaults.yaml')) return { value: LISTED }
    const text = files.get(e.path)
    if (text === undefined) throw new Error('no such file')
    return { value: text }
  })
  on('fs.write', (_, e) => {
    files.set(e.path, e.text ?? '')
    return { value: undefined }
  })
  on('fs.exists', () => ({ value: false }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: at++ }))
  on('process.run', (_, e) => ({ value: { exitCode: exits[e.argv[2] ?? ''] ?? 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => ({ result: 'ok' }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  const list = (suite: string, plan: string) => ({ tool: 'TodoWrite', todos: [{ content: 'The suite passes', status: suite, activeForm: 'x' }, { content: 'write the plan', status: plan, activeForm: 'x' }] }) as never
  expect((await $.tool.call(list('pending', 'pending'))).result).toBe('ok')

  const early = await $.tool.call(list('completed', 'pending'))
  expect(String(early.deny)).toContain('not done yet, the list entry names an AC that is not proven:\n')
  await $.tool.call({ tool: 'mcp__flow__red', ac: '1' })
  exits['make test'] = 0
  await $.tool.call({ tool: 'mcp__flow__prove', ac: '1' })
  expect((await $.tool.call(list('completed', 'pending'))).result).toBe('ok')

  // What the author proves alone leaves the list out; the whole of it does not.
  expect((await $.tool.call({ tool: 'mcp__flow__proven', checked: true })).result).toBe('every AC that has a check is proven')
  const open = await $.tool.call({ tool: 'mcp__flow__proven' })
  expect(open.isError).toBe(true)
  expect(String(open.result)).toContain('task list entry open, and no proven AC covers it: write the plan — give it one in /home/me/.claude/work-queue/s1.md')

  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  expect(String((await $.tool.call(list('completed', 'completed'))).deny)).toContain('not done yet: flow "f" runs, and in it an entry is done when a proven AC covers it. No AC covers it:\n- write the plan\n')
  expect((await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })).isError).toBe(true)

  files.set(QUEUE, `${files.get(QUEUE)}- [ ] LATER: write the plan\n`)
  expect((await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })).result).toBe('Flow "f" is at its end.')
  await $.turn.complete({ answer: 'done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' })
  await $.turn.complete({ answer: 'done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't2' })
  expect(told).toEqual(['Work owed after the run, open in /home/me/.claude/work-queue/s1.md:\n- write the plan\nDo each now, or name it to the person as still owed; tick it in the queue when done.'])
})

const HOUSED =
  "agents: { auto: true }\ntools:\n  shell: { Bash: command }\n  edit: { Edit: file_path }\nguards:\n  tree: { ignore: [.git], carry: [] }\nworkspace:\n  '.':\n    clone: ['cp -Rc {from} {dir}', 'cp -R {from} {dir}']\n    mode: test ! -x {from} || chmod +x {to}\n    remove: rm -rf {dir} {dir}.base {dir}.base.json\n    instructions: docs/ws.md\nflows:\n  f:\n    start:\n      prompt: do the work\n      isolated: true\n      then:\n        - to: end\n          when: { check: test -f done.txt }\n"

test('an isolated step is worked in a workspace of the run: a copy outside the project, brought back when the flow ends', async ($, on) => {
  const b64 = (text: string) => (new TextEncoder().encode(text) as unknown as { toBase64(): string }).toBase64()
  const store = new Map<string, unknown>()
  const files = new Map<string, { data: string; at: number }>()
  let now = 1
  const put = (path: string, text: string) => void files.set(path, { data: b64(text), at: now++ })
  const text = (path: string) => {
    const f = files.get(path)
    return f === undefined ? undefined : new TextDecoder().decode((Uint8Array as unknown as { fromBase64(s: string): Uint8Array }).fromBase64(f.data))
  }
  const under = (dir: string) => [...files.keys()].filter(path => path.startsWith(`${dir}/`))
  const spawned: { cwd?: string; prompt: string }[] = []
  const ran: string[] = []
  const told: string[] = []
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
    if (e.path.endsWith('/defaults.yaml')) return { value: HOUSED }
    const held = files.get(e.path)
    if (held === undefined) throw new Error('no such file')
    return { value: e.as === 'bytes' ? { base64: (e.offset ?? 0) > 0 ? '' : held.data } : text(e.path)! }
  })
  on('fs.write', (_, e) => {
    files.set(e.path, { data: e.base64 ?? b64(e.text), at: now++ })
    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    files.delete(e.path)
    return { value: undefined }
  })
  on('fs.copy', (_, e) => {
    files.set(e.to, { ...files.get(e.from)! })
    return { value: undefined }
  })
  on('fs.list', (_, e) => {
    const seen = new Map<string, { name: string; kind: 'file' | 'dir'; size: number; mtimeMs: number; isLink: boolean }>()
    for (const path of under(e.path)) {
      const [name = '', ...rest] = path.slice(e.path.length + 1).split('/')
      seen.set(name, rest.length === 0 ? { name, kind: 'file', size: files.get(path)!.data.length, mtimeMs: files.get(path)!.at, isLink: false } : { name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })
    }
    return { value: [...seen.values()] }
  })
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  // What a shell does with the recipe's commands: this disk has no copy-on-write clone.
  on('process.run', (_, e) => {
    const line = e.argv[2] ?? ''
    const cwd = (e.init as { cwd?: string } | undefined)?.cwd ?? ''
    ran.push(`${line} in ${cwd}`)
    const args = line.split(' ').map(a => a.replaceAll("'", ''))
    const exit = (exitCode: number) => ({ value: { exitCode, stdout: '', stderr: exitCode === 0 ? '' : 'cp: illegal option', isStdoutTruncated: false, isStderrTruncated: false } })
    if (line.startsWith('cp -Rc ')) return exit(1)
    if (line.startsWith('cp -R ')) {
      for (const path of under(args[2]!)) files.set(`${args[3]}${path.slice(args[2]!.length)}`, { ...files.get(path)! })
      return exit(0)
    }
    if (line.startsWith('rm -rf ')) {
      for (const dir of args.slice(2)) for (const path of [dir, ...under(dir)]) files.delete(path)
      return exit(0)
    }
    if (line === 'test -f done.txt') return exit(files.has(`${cwd}/done.txt`) ? 0 : 1)
    if (line === 'test -f whole.txt') return exit(1)
    return exit(0)
  })
  on('agent.spawn', (_, e) => {
    spawned.push({ ...(e.cwd === undefined ? {} : { cwd: e.cwd }), prompt: e.prompt })
    return { model: 'opus', result: { agentId: `a${spawned.length}` } } as never
  })
  on('session.send', () => ({ isDelivered: true as const }))
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('tool.call', () => ({ result: 'ok' }))
  on('clock.now', () => ({ value: 1 }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  put('/work/a.txt', 'one\n')
  put('/work/.git/HEAD', 'ref')
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  expect((await $.tool.call({ tool: 'mcp__flow__agent', message: 'change a.txt' })).result).toBe('start-1 started in the background; the run moves by itself after its turn')

  const dir = spawned[0]?.cwd ?? ''
  expect(dir).toMatch(/^\/home\/me\/\.claude\/flow\/ws\/-work\/s1-\d+$/)
  expect(spawned[0]?.prompt).toContain(`You work in your own workspace, ${dir}. Read docs/ws.md there first: it says how this project is worked in one.`)
  expect(text(`${dir}/a.txt`)).toBe('one\n')
  expect(ran).toEqual([`cp -Rc '/work' '${dir}' in /work`, `cp -R '/work' '${dir}' in /work`])

  // The project's copy is not the agent's to edit; its own is, though it lies under ~/.claude.
  const astray = await $.tool.call({ tool: 'Edit', file_path: '/work/a.txt', old_string: 'one', new_string: 'two', agentId: 'a1' })
  expect(JSON.stringify(astray)).toContain(`this run works in its workspace, and /work/a.txt is the project's copy: edit ${dir}/a.txt.`)
  expect((await $.tool.call({ tool: 'Edit', file_path: 'a.txt', old_string: 'one', new_string: 'two', agentId: 'a1' })).result).toBe('ok')
  put(`${dir}/a.txt`, 'two\n')
  put(`${dir}/done.txt`, 'done\n')
  expect((store.get('edits:/work:s1') as { files: string[] }).files).toEqual([`${dir}/a.txt`])

  // The person changed the same line meanwhile: the flow does not end over their change.
  put('/work/a.txt', 'three\n')
  ran.length = 0
  await $.turn.complete({ answer: 'changed', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a1' })
  expect(ran).toEqual([`test -f done.txt in ${dir}`])
  expect(told.join('\n')).toContain('changed on the same lines in the workspace and in /work since the copy; nothing was landed')
  expect((await $.tool.call({ tool: 'mcp__flow__status' })).result).toContain('at step "start"')
  expect(text('/work/a.txt')).toBe('three\n')

  put('/work/a.txt', 'one\n')
  // What was proven in the workspace is run once more where it landed: a merge can break it.
  put('/home/me/.claude/work-queue/s1.md', '- [x] AC: it is done :: test -f done.txt evidence: 1.json\n- [x] AC: it is whole :: test -f whole.txt evidence: 2.json\n- [ ] AC: open :: test -f open.txt\n')
  const ended = await $.tool.call({ tool: 'mcp__flow__step', id: 'end' })
  expect(ended.result).toBe('Flow "f" is at its end.\nbrought back 2 file(s):\n- a.txt\n- done.txt\nRun again in /work, where the work now is, these proven checks fail; nothing was undone:\n- `test -f whole.txt` (exit 1): cp: illegal option')
  expect(ran.slice(-3, -1)).toEqual(['test -f done.txt in /work', 'test -f whole.txt in /work'])
  expect(text('/work/a.txt')).toBe('two\n')
  expect(text('/work/done.txt')).toBe('done\n')
  expect([...files.keys()].filter(path => path.startsWith('/home/me/.claude/flow/ws/'))).toEqual([])
  expect(ran.at(-1)).toBe(`rm -rf '${dir}' '${dir}'.base '${dir}'.base.json in /work`)
})

test('a flow config that no longer fits is named to the session with how to repair it, and every step agent is told the config is its to keep fitting', async ($, on) => {
  const FITS = 'agents:\n  auto: true\n  effort: low\n  repair: Repair .claude/flow.yaml yourself.\n  rulings: Put nothing off.\ncontext:\n  advise:\n    half: { at: 0.5, say: Half full. }\nflows:\n  f:\n    start:\n      prompt: do the work\n      instructions: .claude/flow/steps/start.md\n      then: [end]\n'
  const store = new Map<string, unknown>()
  const spawned: string[] = []
  on('tool.register', (_, e) => ({ value: { tool: `mcp__flow__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  on('session.cwd', () => ({ value: '/drifted' }))
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('clock.now', () => ({ value: 1 }))
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/schema/flow.schema.json')) return { value: '{"type":"object"}' }
    if (e.path.endsWith('/defaults.yaml')) return { value: FITS }
    if (e.path === '/work/.claude/flow.yaml') return { value: 'flows:\n  f:\n    old:\n      prompt: the old way\n      then: [end]\n' }
    throw new Error('no such file')
  })
  on('fs.exists', () => ({ value: true }))
  on('fs.list', (_, e) => ({ value: e.path === '/work/.claude/flow/steps' ? ['start.md', 'old.md'].map(name => ({ name, kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false })) : [] }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', (_, e) => (spawned.push(e.prompt), { model: 'opus', result: { agentId: 'a1' } }) as never)
  on('tool.call', () => ({ result: 'ok' }))
  const efforts: unknown[] = []
  on('turn.step', async function* (_, e) {
    efforts.push(e.effort)
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 100, tokens: 55, percent: 55 } } }) as never)
  const heard: unknown[] = []
  on('prompt.submit', (_, e) => (heard.push(e.context), { text: e.text }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  const UNFIT = 'The flow config no longer fits:\n- flows.f.old: no exit leads to it\n- .claude/flow/steps/old.md: no step names it as its instructions\nRepair .claude/flow.yaml yourself.'
  expect((await $.tool.call({ tool: 'mcp__flow__status' })).result).toBe(`no flow is running (flows: f)\n${UNFIT}`)
  expect(String((await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })).result)).toContain(UNFIT)
  await $.tool.call({ tool: 'mcp__flow__agent', message: 'go' })
  expect(spawned[0]).toContain('\nRepair .claude/flow.yaml yourself.\nPut nothing off.\n\ngo')
  // The agent's requests go at the configured effort; the session's own are left as they are.
  for (const agentId of ['a1', undefined]) for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'opus', messageCount: 1, ...(agentId === undefined ? {} : { agentId }) })) void _
  expect(efforts).toEqual(['low', undefined])
  // A context level is said once, with a prompt of the person's.
  const prompt = { text: 'hi', wait: false, origin: { kind: 'composer' as const } }
  await $.prompt.submit(prompt)
  await $.prompt.submit(prompt)
  expect(heard).toEqual([['Half full.'], undefined])
})

test('a command that took long in the foreground is sent to the background the next time, where it is not held', async ($, on) => {
  const SLOW = 'tools:\n  shell: { Bash: command }\n  background: { Bash: run_in_background }\nslot:\n  fore: 5\n  say: "`{key}` took {seconds}s: background it."\n'
  const store = new Map<string, unknown>()
  let now = 0
  on('tool.register', (_, e) => ({ value: { tool: `mcp__flow__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  on('session.cwd', () => ({ value: '/drifted' }))
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('clock.now', () => ({ value: now }))
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/schema/flow.schema.json')) return { value: '{"type":"object"}' }
    if (e.path.endsWith('/defaults.yaml')) return { value: SLOW }
    throw new Error('no such file')
  })
  on('fs.exists', () => ({ value: false }))
  on('fs.list', () => ({ value: [] }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('tool.call', () => ({ result: 'ok' }))
  on('tool.run', () => ((now += 6000), { result: 'ok' }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect((await $.tool.call({ tool: 'Bash', command: 'cd /work && bun test' })).result).toBe('ok')
  expect((await $.tool.call({ tool: 'Bash', command: 'bun test' })).deny).toBe('`bun test` took 6s: background it.')
  expect((await $.tool.call({ tool: 'Bash', command: 'bun test', run_in_background: true })).result).toBe('ok')
  // Timed while it runs in the foreground: a background call returns at once and says nothing of the command.
  expect(store.get('timings:/work')).toEqual({ 'bun test': [6], '~bun test': [6] })
})

test('a root that lists `projects` starts a flow in one of them: the run is that project’s, by its config and in its folder', async ($, on) => {
  const store = new Map<string, unknown>()
  const checks: string[] = []
  on('tool.register', (_, e) => ({ value: { tool: `mcp__flow__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/schema/flow.schema.json')) return { value: '{"type":"object"}' }
    if (e.path.endsWith('/defaults.yaml')) return { value: 'flows:\n  f:\n    start:\n      prompt: do the work\n      then: [end]\n' }
    if (e.path === '/work/.claude/flow.yaml') return { value: 'projects: [apps/a, apps/b]\n' }
    if (e.path === '/work/apps/a/.claude/flow.yaml') return { value: 'flows:\n  g:\n    start:\n      prompt: the way of a\n      then:\n        - to: end\n          when: { check: test -f built }\n' }
    throw new Error('no such file')
  })
  on('fs.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 5 }))
  on('process.run', (_, e) => {
    checks.push(`${e.argv.join(' ')} in ${e.init?.cwd}`)
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  const idle = String((await $.tool.call({ tool: 'mcp__flow__status' })).result)
  expect(idle).toContain('This folder holds projects (apps/a, apps/b)')

  const bare = await $.tool.call({ tool: 'mcp__flow__start', flow: 'f' })
  expect(bare.isError).toBe(true)
  expect(String(bare.result)).toContain('`in`: apps/a, apps/b')
  const wrong = await $.tool.call({ tool: 'mcp__flow__start', flow: 'f', in: 'apps/c' })
  expect(wrong.isError).toBe(true)
  expect(store.size).toBe(0)

  const started = await $.tool.call({ tool: 'mcp__flow__start', flow: 'g', in: 'apps/a' })
  expect(String(started.result)).toContain('Flow "g", step "start": the way of a')
  expect(store.has('run:/work/apps/a:s1')).toBe(true)
  await $.tool.call({ tool: 'mcp__flow__status' })
  expect(checks).toEqual(['sh -c test -f built in /work/apps/a'])

  // A run standing in one project is not left behind for another.
  const away = await $.tool.call({ tool: 'mcp__flow__start', flow: 'f', in: '.' })
  expect(away.isError).toBe(true)
  expect(String(away.result)).toContain('flow "g" is at step "start" in /work/apps/a')
  await $.tool.call({ tool: 'mcp__flow__pause' })

  // `.` is the folder itself, with its own flows.
  const here = await $.tool.call({ tool: 'mcp__flow__start', flow: 'f', in: '.' })
  expect(String(here.result)).toContain('Flow "f", step "start": do the work')
  expect(store.has('run:/work:s1')).toBe(true)
})

test('with no run the session is told to start a flow before it edits the work; `entry: null` lets it edit', async ($, on) => {
  let project = 'projects: [apps/a]\n'
  on('tool.register', (_, e) => ({ value: { tool: `mcp__flow__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  on('session.cwd', () => ({ value: '/work' }))
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/schema/flow.schema.json')) return { value: '{"type":"object"}' }
    if (e.path.endsWith('/defaults.yaml')) return { value: `${PROVING}entry:\n  say: 'start a flow ({flows}){in}'\n  in: ' in {projects}'\n` }
    if (e.path === '/work/.claude/flow.yaml') return { value: project }
    throw new Error('no such file')
  })
  on('fs.exists', () => ({ value: false }))
  const store = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('tool.call', () => ({ result: 'ok' }))

  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  const refused = await $.tool.call({ tool: 'Edit', file_path: '/work/apps/a/src/x.ts' })
  expect(refused.deny).toBe('start a flow (f) in apps/a')
  expect((await $.tool.call({ tool: 'Edit', file_path: '/work/.claude/flow.yaml' })).deny).toBe(undefined)
  expect((await $.tool.call({ tool: 'Edit', file_path: '/work/apps/a/src/x.ts', agentId: 'a1' })).deny).toBe(undefined)
  project = 'entry: null\n'
  expect((await $.tool.call({ tool: 'Edit', file_path: '/work/src/x.ts' })).deny).toBe(undefined)
})

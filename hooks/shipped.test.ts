import { expect, test } from 'claude-code/testing'
import { SHIPPED } from './shipped.gen'

// What the plugin ships, read off the disk: these tests hold the real files, not a stand-in.

test('the shipped `fulfill` carries a request from its start through a gap and its retry to the end, with nothing but the defaults', { timeoutMs: 20_000 }, async ($, on) => {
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
  const spawned: { name?: string; cwd?: string; prompt: string }[] = []
  const sent: string[] = []
  const told: string[] = []
  const QUEUE = '/home/me/.claude/work-queue/s1.md'
  const exits: Record<string, number> = { 'make test': 1, 'make gap': 1 }
  on('tool.register', (_, e) => ({ value: { tool: `mcp__flow__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  on('session.cwd', () => ({ value: '/work' }))
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', (_, e) => {
    const own = ['defaults.yaml', 'schema/flow.schema.json'].find(path => e.path.endsWith(`/${path}`) && !e.path.includes('/work/'))
    if (own !== undefined) return { value: SHIPPED[own]! }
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
  on('fs.exists', (_, e) => ({ value: files.has(e.path) || under(e.path).length > 0 }))
  on('store.get', (_, e) => ({ value: store.get(e.key), version: store.has(e.key) ? 1 : 0 }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const ran: string[] = []
  on('process.run', (_, e) => {
    const line = e.argv[2] ?? ''
    const cwd = (e.init as { cwd?: string } | undefined)?.cwd ?? ''
    ran.push(`${line} in ${cwd}`)
    const exit = (exitCode: number, stdout = '') => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    const copy = /cp -Rc? '([^']+)' '([^']+)'$/.exec(line)
    if (copy !== null) {
      for (const path of under(copy[1]!)) files.set(`${copy[2]}${path.slice(copy[1]!.length)}`, { ...files.get(path)! })
      return exit(0)
    }
    if (line.startsWith('rm -rf ')) {
      for (const dir of [...line.matchAll(/'([^']+)'(\.base(?:\.json)?)?/g)].map(m => `${m[1]}${m[2] ?? ''}`)) for (const path of [dir, ...under(dir)]) files.delete(path)
      return exit(0)
    }
    return exit(exits[line] ?? 0, line.startsWith('make ') ? `ran ${line}` : '')
  })
  on('agent.spawn', (_, e) => {
    spawned.push({ name: e.name, ...(e.cwd === undefined ? {} : { cwd: e.cwd }), prompt: e.prompt })
    return { model: 'opus', result: { agentId: `a${spawned.length}` } } as never
  })
  on('session.send', (_, e) => {
    sent.push(e.text)
    return { isDelivered: true as const }
  })
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  on('tool.call', () => ({ result: 'ok' }))
  on('clock.now', () => ({ value: now++ }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  const call = async (input: Record<string, unknown>) => String((await $.tool.call(input as never)).result)
  const turn = (agentId: string, answer: string) => $.turn.complete({ answer, reason: 'answer', durationMs: 1, isAborted: false, turnId: `t${now++}`, agentId })

  put('/work/a.txt', 'one\n')
  put('/work/.git/HEAD', 'ref')
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect(await call({ tool: 'mcp__flow__status' })).toBe('no flow is running (flows: fulfill)')
  expect(await call({ tool: 'mcp__flow__start', flow: 'fulfill' })).toContain('Flow "fulfill", step "start": First read what the project says')
  expect(await call({ tool: 'mcp__flow__agent', message: 'make a.txt say two' })).toBe('start-1 started in the background; the run moves by itself after its turn')
  const dir = spawned[0]?.cwd ?? ''
  expect(dir).toMatch(/^\/home\/me\/\.claude\/flow\/ws\/-work\/s1-\d+$/)
  expect(text(`${dir}/a.txt`)).toBe('one\n')

  // The worker: an AC with a check, seen red, the change, the proof.
  put(QUEUE, '- [ ] AC: a.txt reads two :: make test\n')
  expect(await call({ tool: 'mcp__flow__red', ac: '1', agentId: 'a1' })).toContain('seen red (exit 1)')
  expect(await call({ tool: 'Edit', file_path: 'a.txt', old_string: 'one', new_string: 'two', agentId: 'a1' })).toBe('ok')
  put(`${dir}/a.txt`, 'two\n')
  exits['make test'] = 0
  expect(await call({ tool: 'mcp__flow__prove', ac: '1', agentId: 'a1' })).toContain('proven, receipt')

  // Proven, and still held: what it learnt of the step is written down first, in its own workspace.
  await turn('a1', 'a.txt says two')
  expect(sent.splice(0).join('\n')).toContain('step "start" has no `instructions` file')
  const yaml = (steps: string[]) => `flows:\n  fulfill:\n${steps.map(step => `    ${step}: { instructions: .claude/flow/steps/${step}.md }\n`).join('')}`
  const study = async (agentId: string, step: string, steps: string[]) => {
    for (const file_path of [`.claude/flow/steps/${step}.md`, '.claude/flow.yaml']) expect(await call({ tool: 'Write', file_path, content: '', agentId })).toBe('ok')
    put(`${dir}/.claude/flow/steps/${step}.md`, `how ${step} is done here\n`)
    put(`${dir}/.claude/flow.yaml`, yaml(steps))
  }
  await study('a1', 'start', ['start'])
  await turn('a1', 'a.txt says two')
  expect(spawned.map(s => s.name)).toEqual(['start-1', 'validate-1'])
  expect(spawned[1]?.cwd).toBe(dir)
  expect(spawned[1]?.prompt).toContain('From start-1:\na.txt says two')

  // The tester: sees what was red, finds a gap, and may not touch the work.
  expect(await call({ tool: 'mcp__flow__red', agentId: 'a2' })).toBe('1: [x] a.txt reads two — red (exit 1): ran make test')
  expect(await call({ tool: 'Edit', file_path: 'a.txt', old_string: 'two', new_string: 'three', agentId: 'a2' })).not.toBe('ok')
  expect(await call({ tool: 'mcp__flow__found', gap: 'a.txt ends with a newline', check: 'make gap', agentId: 'a2' })).toContain('its check fails now (exit 1)')
  await study('a2', 'validate', ['start', 'validate'])
  await turn('a2', 'one gap: no newline')
  expect(await call({ tool: 'mcp__flow__status' })).toContain('flow "fulfill" at step "retry"')
  // The worker that built it closes the gap: no third agent.
  expect(sent.splice(0)).toEqual(['From validate-1:\none gap: no newline'])
  expect(spawned).toHaveLength(2)

  exits['make gap'] = 0
  expect(await call({ tool: 'Edit', file_path: 'a.txt', old_string: 'two', new_string: 'two!', agentId: 'a1' })).toBe('ok')
  put(`${dir}/a.txt`, 'two!\n')
  expect(await call({ tool: 'mcp__flow__prove', ac: '1', agentId: 'a1' })).toContain('proven, receipt')
  expect(await call({ tool: 'mcp__flow__prove', ac: '2', agentId: 'a1' })).toContain('proven, receipt')
  await study('a1', 'retry', ['start', 'validate', 'retry'])
  await turn('a1', 'gap closed')
  expect(sent.splice(0)).toEqual(['From start-1:\ngap closed'])
  expect(await call({ tool: 'mcp__flow__status' })).toBe('flow "fulfill" at step "validate"; exit now: end')
  expect(text('/work/a.txt')).toBe('one\n')

  // The end: the work and what was learnt land in the project, the proofs are run there, the workspace goes.
  ran.length = 0
  await turn('a2', 'nothing more found')
  expect(told).toEqual(['Flow "fulfill" is at its end.\nbrought back 5 file(s):\n- .claude/flow.yaml\n- .claude/flow/steps/retry.md\n- .claude/flow/steps/start.md\n- .claude/flow/steps/validate.md\n- a.txt\nFrom validate-1:\nnothing more found'])
  expect(ran.filter(line => line.startsWith('make '))).toEqual(['make test in /work', 'make gap in /work'])
  expect(text('/work/a.txt')).toBe('two!\n')
  expect(text('/work/.claude/flow.yaml')).toBe(yaml(['start', 'validate', 'retry']))
  expect([...files.keys()].filter(path => path.startsWith('/home/me/.claude/flow/'))).toEqual([])
  expect(await call({ tool: 'mcp__flow__status' })).toBe('no flow is running (flows: fulfill)')
})

test('every tool the shipped texts name is one the plugin registers, and every tool it registers is named to the model', async ($, on) => {
  const tools: string[] = []
  on('tool.register', (_, e) => {
    tools.push(e.name)
    return { value: { tool: `mcp__flow__${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  on('session.id', () => ({ value: 's1' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.read', () => {
    throw new Error('no such file')
  })
  on('fs.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('store.get', () => ({ value: undefined, version: 0 }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect(tools.length).toBeGreaterThan(0)

  // "the `x` tool", "`x` tool", "tool `x`": in the config, the skills, the README and every message of the code.
  const named = Object.entries(SHIPPED).flatMap(([path, body]) => [...body.matchAll(/`(\w+)`,? tools?\b|\btools? `(\w+)`/g)].map(m => ({ path, tool: m[1] ?? m[2] ?? '' })))
  expect(named.length).toBeGreaterThan(10)
  expect(named.filter(n => !tools.includes(n.tool))).toEqual([])
  const skills = Object.entries(SHIPPED).filter(([path]) => path.startsWith('skills/')).map(([, body]) => body).join('\n')
  expect(tools.filter(tool => !skills.includes(`\`${tool}\``))).toEqual([])
})

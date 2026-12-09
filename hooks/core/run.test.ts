import { expect, test } from 'claude-code/testing'
import type { Config } from './config'
import { afterTurn, enlist, hand, housed, idle, noteCall, pause, start, status, step, type Ports, type Saved } from './run'

const CONFIG: Config = {
  agents: { auto: true },
  flows: {
    f: {
      start: { prompt: 'do the work', instructions: 'docs/start.md', then: [{ to: 'retry', when: { check: 'test -f gap' } }, { to: 'ship', when: { command: '^pnpm test' } }, 'end'] },
      retry: { prompt: 'fix', max: 1, then: ['start'] },
      ship: { prompt: 'ship it', ask: true, then: ['end'] },
    },
  },
}

const ports = (config: Config = CONFIG, gap = false) => {
  const held: { saved?: Saved; config: Config; gap: boolean; lost: number } = { config, gap, lost: 0 }
  const made: Ports = {
    load: async () => (held.saved === undefined ? undefined : (JSON.parse(JSON.stringify(held.saved)) as Saved)),
    save: async saved => {
      if (held.lost > 0) return held.lost-- < 0
      held.saved = saved
      return true
    },
    config: async () => held.config,
    check: async () => ({ status: held.gap ? 0 : 1, stdout: '' }),
    held: async () => [],
  }
  return { made, held }
}

test('run: a start saves the run with the flow it started with, and says what the first step is', async () => {
  const { made, held } = ports()
  const said = await start(made, 'f')
  expect(said).toEqual({
    ok: true,
    say: 'Flow "f", step "start": do the work\nHow this project does it: read docs/start.md first.\nWorked by its agent, not by you: `agent` with what to do and the facts it needs.\nExits, judged in this order; `step` takes only the first whose condition holds: 1. retry when {"check":"test -f gap"}; 2. ship when {"command":"^pnpm test"}; 3. end.',
  })
  expect(held.saved?.state).toMatchObject({ flow: 'f', step: 'start', run: 1 })
  expect(held.saved?.snapshot).toEqual(CONFIG.flows?.f)
  expect(await start(made, 'f')).toEqual({ ok: false, say: 'flow "f" is at step "start"; take it to `end` first' })
})

test('run: a step is taken only when it is the exit that holds, and the refusal leaves the run where it stood', async () => {
  const { made, held } = ports()
  await start(made, 'f')
  expect(await step(made, 'retry')).toEqual({ ok: false, say: '"retry" does not hold:\n- retry: `test -f gap` exited 1\nThe exit that holds is "end": `step end`.' })
  expect(held.saved?.state.step).toBe('start')

  held.gap = true
  expect((await step(made, 'retry')).say).toContain('Flow "f", step "retry": fix')
  expect(held.saved?.state).toMatchObject({ step: 'retry', entries: { start: 1, retry: 1 } })
})

test('run: a run keeps the exits it started with when the config changes under it, and ends at `end`', async () => {
  const { made, held } = ports()
  await start(made, 'f')
  held.config = { flows: { f: { start: { prompt: 'do it better', then: ['retry'] }, retry: { prompt: 'fix' } } } }
  expect(await status(made)).toBe('flow "f" at step "start"; exit now: end')
  expect(await step(made, 'end')).toEqual({ ok: true, say: 'Flow "f" is at its end.' })
  expect(await status(made)).toBe('no flow is running (flows: f)')
  // A run that ended by itself is asked to end: it has, and that is said.
  expect(await step(made, 'end')).toEqual({ ok: true, say: 'Flow "f" is at its end already.' })
  expect((await step(made, 'retry')).say).toBe('no flow is running; start one first')
  expect((await start(made, 'f')).ok).toBe(true)
  expect(held.saved?.state.run).toBe(2)
})

test('run: with no run, a step says so and status names the flows there are', async () => {
  const { made } = ports()
  expect(await step(made, 'end')).toEqual({ ok: false, say: 'no flow is running; start one first' })
  expect(await status(made)).toBe('no flow is running (flows: f)')
})

test('run: a move that another one overtook is not written over it', async () => {
  const { made, held } = ports()
  await start(made, 'f')
  held.lost = 1
  expect(await step(made, 'end')).toEqual({ ok: false, say: 'the run moved meanwhile: read `status` and ask again' })
  expect(held.saved?.state.step).toBe('start')
})

test('run: the calls of a step\'s agent are kept with the run, and are what its `command` exit is judged on', async () => {
  const { made, held } = ports()
  await start(made, 'f')
  expect(await enlist(made, 'start-1', 'a1')).toBe(true)
  expect(await noteCall(made, 'someone-else', { name: 'Bash', said: '{}', line: 'pnpm test' })).toBe(false)
  held.lost = 1
  expect(await noteCall(made, 'a1', { name: 'Bash', said: '{"command":"pnpm test"}', line: 'pnpm test' })).toBe(true)
  expect(held.saved?.agents).toEqual({ 'start-1': { id: 'a1', run: 1, calls: [{ name: 'Bash', said: '{"command":"pnpm test"}', line: 'pnpm test' }], busy: true } })
  expect(await status(made)).toBe('flow "f" at step "start"; exit now: ship')
})

test('run: after its agent\'s turn the run takes the exit that holds by itself, and stops where a person must agree', async () => {
  const { made, held } = ports()
  await start(made, 'f')
  await enlist(made, 'start-1', 'a1')
  expect(await afterTurn(made, 'someone-else')).toBeUndefined()

  held.gap = true
  expect(await afterTurn(made, 'a1')).toEqual({ from: 'start-1', to: 'retry', done: false, say: expect.stringContaining('Flow "f", step "retry": fix') })
  expect(held.saved?.state.step).toBe('retry')

  await enlist(made, 'retry-1', 'a2')
  expect(await afterTurn(made, 'a1')).toBeUndefined()
  expect(await afterTurn(made, 'a2')).toMatchObject({ from: 'retry-1', to: 'start' })

  held.gap = false
  await noteCall(made, 'a1', { name: 'Bash', said: '{}', line: 'pnpm test' })
  expect(await afterTurn(made, 'a1')).toEqual({ from: 'start-1', held: 'step "ship" is entered only with the person\'s consent: ask them, then `step ship`' })
  expect(held.saved?.state.step).toBe('start')
})

test('run: an agent whose turn left no exit holding is sent back, and a step that keeps its moves for the session is left alone', async () => {
  const flows = { f: { start: { prompt: 'do', instructions: 'i.md', then: [{ to: 'end', when: { command: '^done' } }] } } }
  const auto = ports({ agents: { auto: true }, flows })
  await start(auto.made, 'f')
  await enlist(auto.made, 'start-1', 'a1')
  expect(await afterTurn(auto.made, 'a1')).toEqual({ from: 'start-1', held: 'no exit of step "start" holds yet:\n- end: {"command":"^done"}: no such successful call by start-1 after its last edit', again: true })

  // Sent back once: what it leaves undone a second time is the session's to hear.
  expect(await afterTurn(auto.made, 'a1')).toEqual({ from: 'start-1', held: expect.stringContaining('no exit of step "start" holds yet') })
  expect(await afterTurn(auto.made, 'a1')).toMatchObject({ again: true })

  const manual = ports({ flows })
  await start(manual.made, 'f')
  await enlist(manual.made, 'start-1', 'a1')
  expect(await afterTurn(manual.made, 'a1')).toBeUndefined()
})

test('run: the step is handed to the agent that works it, known by the engine\'s id once it works this run', async () => {
  const { made } = ports({ agents: { auto: true, model: 'opus', effort: 'low' }, flows: CONFIG.flows ?? {} })
  expect(await hand(made)).toBeUndefined()
  await start(made, 'f')
  const fresh = await hand(made)
  expect(fresh).toMatchObject({ name: 'start-1', auto: true, model: 'opus', effort: 'low' })
  expect(fresh).not.toHaveProperty('id')
  expect(JSON.stringify(fresh)).toContain('You are its agent: do the work, then end your turn saying what you did and what is left.')
  expect(JSON.stringify(fresh)).toContain('the step is left by the first whose condition holds')
  await enlist(made, 'start-1', 'a1')
  expect(await hand(made)).toMatchObject({ id: 'a1' })
})

test('run: a session that ends its turn with the run not at its end is told once what the run waits for, and not while an agent works', async () => {
  const { made } = ports({ flows: CONFIG.flows ?? {} })
  expect(await idle(made)).toBeUndefined()
  await start(made, 'f')
  expect(await idle(made)).toBe('Flow "f" is at step "start", not at `end`. Its exit now: `step end`.\nIf it cannot go on, `pause` it and say why.')
  expect(await idle(made)).toBeUndefined()

  await enlist(made, 'start-1', 'a1')
  expect(await idle(made)).toBeUndefined()
  await afterTurn(made, 'a1')
  expect(await idle(made)).toContain('not at `end`')
  expect(await idle(made)).toBeUndefined()

  await pause(made, true, 5)
  expect(await idle(made)).toBe('Flow "f" is paused at step "start", not at `end`. Say why it is paused and what it waits for; `resume` lets it go on.')
  expect(await idle(made)).toBeUndefined()
  await pause(made, false, 6)
  expect((await step(made, 'end')).ok).toBe(true)
  expect(await idle(made)).toBeUndefined()
})

test('run: a step come back to more often than its `max` is not entered: the run is paused there for the person, not looped', async () => {
  const { made, held } = ports(CONFIG, true)
  await start(made, 'f')
  await step(made, 'retry', async () => 5)
  await step(made, 'start', async () => 5)
  expect(await step(made, 'retry', async () => 5)).toEqual({
    ok: false,
    say: 'step "retry" was entered 1 time(s), its `max`. Flow "f" is paused at step "start" so that it does not loop: tell the person what keeps failing and why. They decide what is next; `resume` then.',
  })
  expect(held.saved?.state).toMatchObject({ step: 'start', paused: 5 })

  const auto = ports({ agents: { auto: true }, flows: { f: { start: { prompt: 'p', then: ['again'] }, again: { prompt: 'q', max: 1, then: ['again'] } } } })
  await start(auto.made, 'f')
  await enlist(auto.made, 'start-1', 'a1')
  await afterTurn(auto.made, 'a1', async () => 7)
  await enlist(auto.made, 'again-1', 'a2')
  expect(await afterTurn(auto.made, 'a2', async () => 7)).toEqual({
    from: 'again-1',
    held: 'step "again" was entered 1 time(s), its `max`. Flow "f" is paused at step "again" so that it does not loop: tell the person what keeps failing and why. They decide what is next; `resume` then.',
  })
  expect(auto.held.saved?.state.paused).toBe(7)
})

test('run: a step is not left until its agent read what the step tells it to read', async () => {
  const { made } = ports({ flows: { f: { start: { prompt: 'p', read: ['docs/law.md'], then: ['end'] } } } })
  await start(made, 'f')
  expect(await status(made)).toBe('flow "f" at step "start"; no exit holds yet:\n- end: docs/law.md was not read by start-1 (`read` of step "start")')
  await enlist(made, 'start-1', 'a1')
  await noteCall(made, 'a1', { name: 'Read', said: '{"file_path":"/work/docs/law.md"}' })
  expect(await status(made)).toBe('flow "f" at step "start"; exit now: end')
})

test('run: a run with a workspace ends only once its work is brought back, and what the landing said is told', async () => {
  const { made, held } = ports({ flows: { f: { start: { prompt: 'do', isolated: true, then: ['end'] } } } })
  await start(made, 'f')
  expect((await hand(made)) as unknown).toMatchObject({ isolated: true })
  expect(await housed(made, '/ws/1')).toBe(true)
  const asked: string[] = []
  let clash = true
  made.ending = async ws => {
    asked.push(ws)
    return clash ? { ok: false, say: 'changed on the same lines' } : { ok: true, say: 'brought back 1 file(s):\n- a.txt' }
  }
  expect(await step(made, 'end')).toEqual({ ok: false, say: 'changed on the same lines' })
  expect(held.saved?.ws).toBe('/ws/1')
  expect(held.saved?.state.done).toBeUndefined()
  clash = false
  expect(await step(made, 'end')).toEqual({ ok: true, say: 'Flow "f" is at its end.\nbrought back 1 file(s):\n- a.txt' })
  expect(held.saved?.ws).toBeUndefined()
  expect(asked).toEqual(['/ws/1', '/ws/1'])
})

test('run: a run overtaken right after its work was brought back no longer points at the workspace that is gone', async () => {
  const { made, held } = ports({ flows: { f: { start: { prompt: 'do', isolated: true, then: ['end'] } } } })
  await start(made, 'f')
  await housed(made, '/ws/1')
  made.ending = async () => ({ ok: true, say: 'brought back 1 file(s):\n- a.txt' })
  held.lost = 1
  expect((await step(made, 'end')).ok).toBe(false)
  expect(held.saved?.state.done).toBeUndefined()
  expect(held.saved?.ws).toBeUndefined()
})

test('run: a pass that found something new does not spend the `max` of the step it leads to', async () => {
  const { made, held } = ports({ ...CONFIG, guards: { dry: 'step "{step}": {max} dry pass(es)' } }, true)
  let items = ['a']
  made.items = async () => items
  await start(made, 'f')
  await step(made, 'retry', async () => 5)
  await step(made, 'start', async () => 5)
  items = ['a', 'b']
  expect(await step(made, 'retry', async () => 5)).toMatchObject({ ok: true })
  expect(held.saved?.finds).toMatchObject({ seen: ['a', 'b'], fresh: { retry: 2 } })
  await step(made, 'start', async () => 5)
  expect(await step(made, 'retry', async () => 5)).toMatchObject({ ok: true })
  await step(made, 'start', async () => 5)
  expect(await step(made, 'retry', async () => 5)).toMatchObject({ ok: false, say: expect.stringContaining('step "retry": 1 dry pass(es). Flow "f" is paused') })
})

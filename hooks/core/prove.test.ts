import { expect, test } from 'claude-code/testing'
import type { Config } from './config'
import { found, judge, prove, red, redStates, unproven, type Bench, type Receipt, type Red } from './prove'

const CONFIG = {
  shell: { wrappers: [], trivial: ['^(true|echo)( |$)'], unwrap: [], inspect: ['^(cat|grep|ls)( |$)'], temp: [], runners: {} },
  guards: {
    red: 'no one saw its check fail: `red {n}`',
    seen: { match: '\\b(saw|was)\\b.{0,20}\\bfail', reason: 'that reason says the check failed: run `red {n}`' },
    vague: { claims: '\\b(works|properly)\\b', shows: '\\b(tests?|exits?|prints?)\\b', reason: 'it claims a quality ("{claim}") and names nothing that would show it' },
    again: '"{text}" is already open as {at}; nothing new was recorded',
  },
} as unknown as Config

/** A bench kept in memory: the queue, what each check answers, and what was kept. */
function bench(queue: string, exits: Record<string, number> = {}, over: Partial<Bench> = {}) {
  const kept = { queue, reds: {} as Record<string, Red>, receipts: {} as Record<string, Receipt>, ran: [] as string[], at: 100 }
  const b: Bench = {
    path: 'queue.md',
    session: 's1',
    config: CONFIG,
    queue: async () => kept.queue,
    rewrite: async change => {
      const next = change(kept.queue)
      if (next !== undefined) kept.queue = next
      return next !== undefined
    },
    reds: async () => kept.reds,
    keepRed: async (key, seen) => void (kept.reds[key] = seen),
    receipt: async path => kept.receipts[path],
    keep: async (n, receipt) => {
      kept.receipts[`${n}.json`] = receipt
      return `${n}.json`
    },
    exec: async cmd => {
      kept.ran.push(cmd)
      return { exit: exits[cmd] ?? 0, output: `ran ${cmd}` }
    },
    now: async () => kept.at++,
    dirty: async () => [],
    lastEdit: async () => 0,
    entries: async () => [],
    ...over,
  }
  return { b, kept }
}

test('prove: an AC nobody saw fail is not proven; seen red and then passing, it is ticked with a receipt', async () => {
  const exits: Record<string, number> = { 'make test': 1 }
  const { b, kept } = bench('- [ ] AC: the suite passes :: make test\n', exits)
  expect((await prove(b, '1')).say).toContain('no one saw its check fail: `red 1`')

  expect(await red(b, '1')).toMatchObject({ ok: true })
  exits['make test'] = 0
  const proven = await prove(b, 'suite')
  expect(proven).toMatchObject({ ok: true })
  expect(kept.queue).toBe('- [x] AC: the suite passes :: make test evidence: 1.json\n')
  expect(kept.receipts['1.json']).toMatchObject({ ac: 'the suite passes', cmd: 'make test', exit: 0 })
  expect(await unproven(b)).toEqual([])
})

test('prove: a check that cannot fail, only reads, or fails is refused, and so is an uncheckpointed tree', async () => {
  const { b } = bench('- [ ] AC: a :: true\n- [ ] AC: b :: grep x f\n- [ ] AC: c :: make c\n- [ ] AC: d\n', { 'make c': 2 }, { config: { ...CONFIG, guards: {} } as Config })
  expect((await prove(b, '1')).say).toContain('cannot fail on the work')
  expect((await prove(b, '2')).say).toContain('only reads files')
  expect((await prove(b, '3')).say).toContain('`make c` exited 2')
  expect((await prove(b, '4')).say).toContain('it has no check')
  expect((await prove(b, 'nope')).say).toContain('no AC matches "nope" in queue.md')

  const dirty = bench('- [ ] AC: c :: make c\n', {}, { config: { ...CONFIG, guards: {} } as Config, dirty: async () => ['- /p (git): M a.ts'] })
  expect((await prove(dirty.b, '1')).say).toContain('the tree is not checkpointed')
})

test('prove: the tree check runs after the own check, and its failure holds the proof', async () => {
  const config = { ...CONFIG, guards: { tree: { check: 'make all' } } } as unknown as Config
  const { b, kept } = bench('- [ ] AC: c :: make c\n', { 'make all': 1 }, { config })
  expect((await prove(b, '1')).say).toContain('the tree check `make all` exited 1')
  expect(kept.ran).toEqual(['make c', 'make all'])
  expect(kept.queue).toContain('- [ ] AC: c')
})

test('prove: a check that passed on this very tree is not run again; an edit runs it again', async () => {
  const config = { ...CONFIG, guards: { tree: { check: 'make all' } } } as unknown as Config
  const passed: Record<string, { tree: string; output: string }> = {}
  let tree = 't1'
  const { b, kept } = bench('- [ ] AC: c :: make c\n- [ ] AC: d :: make d\n', {}, { config, state: async () => tree, passed: async () => passed, keepPassed: async (cmd, p) => void (passed[cmd] = p) })
  expect((await prove(b, '1')).ok).toBe(true)
  expect((await prove(b, '2')).ok).toBe(true)
  expect(kept.ran).toEqual(['make c', 'make all', 'make d'])
  expect(passed['make all']).toEqual({ tree: 't1', output: 'ran make all' })
  tree = 't2'
  kept.queue = '- [ ] AC: c :: make c\n'
  expect((await prove(b, '1')).ok).toBe(true)
  expect(kept.ran.slice(3)).toEqual(['make c', 'make all'])
  expect(kept.receipts['1.json']?.output).toBe('ran make c')
  expect((await prove({ ...b, rewrite: async () => true }, '1')).ok).toBe(true)
  expect(kept.receipts['1.json']?.output).toBe('ran make c\n(not run again: no file changed since it passed)')
})

test('red: a check that passes already is not red; `never` takes a reason, but not one that says it failed', async () => {
  const { b, kept } = bench('- [ ] AC: the suite passes :: make test\n- [ ] AC: judged one\n', { gone: 127 })
  expect((await red(b, '1')).say).toContain('passes already')
  expect((await red(b, '2')).say).toContain('it has no check')
  expect((await red(b, '1', { never: 'I saw it fail before' })).say).toContain('that reason says the check failed: run `red 1`')
  expect(await red(b, '1', { never: 'guards what already held' })).toMatchObject({ ok: true })
  expect(Object.values(kept.reds)[0]).toMatchObject({ never: 'guards what already held' })
  expect(await redStates(b)).toBe('1: [ ] the suite passes — never red, its author says: guards what already held\n2: [ ] judged one — no check: judged')

  const lost = bench('- [ ] AC: x :: gone\n', { gone: 127 })
  expect((await red(lost.b, '1')).say).toContain('did not run (exit 127)')
})

test('found: a gap is recorded with a check that fails now, seen red at once; a vague or repeated one is not', async () => {
  const { b, kept } = bench('', { 'make gap': 1 })
  expect((await found(b, 'the list sorts by date', {})).say).toContain('say how it is closed')
  expect((await found(b, 'it works', { check: 'make gap' })).say).toContain('claims a quality ("works")')
  expect((await found(b, 'the list sorts by date', { check: 'make ok' })).say).toContain('passes now')
  expect(await found(b, 'the list sorts by date', { check: 'make gap' })).toMatchObject({ ok: true })
  expect(kept.queue).toBe('- [ ] AC: the list sorts by date :: make gap\n')
  expect(Object.values(kept.reds)[0]).toMatchObject({ exit: 1 })
  expect((await found(b, 'The list  sorts by date', { check: 'make gap' })).say).toBe('"the list sorts by date" is already open as line 1 of queue.md; nothing new was recorded')
  expect(await found(b, 'the page reads well', { isJudged: true })).toMatchObject({ ok: true })
})

test('judge: only an agent that did not write the work judges an AC without a check', async () => {
  const queue = '- [ ] AC: the page reads well\n- [ ] AC: c :: make c\n'
  expect((await judge(bench(queue).b, '1', 'read it')).say).toContain('whoever wrote the work does not judge it')
  expect((await judge(bench(queue, {}, { agent: { name: 'start-1', wrote: 'src/a.ts' } }).b, '1', 'read it')).say).toContain('you edited work files in this session (src/a.ts)')
  const { b, kept } = bench(queue, {}, { agent: { name: 'validate-1' } })
  expect((await judge(b, '2', 'ran it')).say).toContain('it has a check')
  expect((await judge(b, '1', ' ')).say).toContain('say what you ran and what you saw')
  expect(await judge(b, '1', 'opened the page, read it')).toMatchObject({ ok: true })
  expect(kept.queue).toContain('- [x] AC: the page reads well evidence: 1.json')
  expect(kept.receipts['1.json']).toMatchObject({ by: 'validate-1', cmd: '' })
})

test('unproven: open, hand-ticked, stale and waiting ACs each say why; `checked` leaves out what only a verdict settles', async () => {
  const queue = '- [ ] AC: a :: make a\n- [x] AC: b :: make b\n- [x] AC: c :: make c evidence: 3.json\n- [?] AC: d :: make d\n  - [?] Q4: which?\n- [ ] AC: e\n- [ ] AC: it works properly :: make f\n'
  const { b, kept } = bench(queue, {}, { lastEdit: async () => 50 })
  kept.receipts['3.json'] = { ac: 'c', cmd: 'make c', exit: 0, at: 10, output: '' }
  const reasons = (await unproven(b)).map(u => u.reason)
  expect(reasons[0]).toContain('AC open: a — `prove 1`')
  expect(reasons[1]).toContain('AC ticked without a receipt: b')
  expect(reasons[2]).toContain('AC proven before the last edit: c')
  expect(reasons[3]).toContain('AC waits on the user (Q4): d')
  expect(reasons[4]).toContain('it has no check, so an agent that did not write the work judges it')
  expect(reasons[5]).toContain('claims a quality')
  expect((await unproven(b, true)).map(u => u.text)).toEqual(['a', 'b', 'c', 'it works properly'])
})

test('red: a check that is wrong is replaced, with the reason, and the validation reads what it was', async () => {
  const exits: Record<string, number> = { 'old-bin test': 1, 'new-bin test': 0, 'other test': 1 }
  const { b, kept } = bench('- [ ] AC: the suite passes :: old-bin test\n', exits)
  expect((await red(b, '1', { check: 'new-bin test' })).say).toContain('say in `wrong` why')
  expect((await red(b, '1', { check: 'true', wrong: 'old-bin is a stale tool' })).ok).toBe(false)
  expect(kept.queue).toBe('- [ ] AC: the suite passes :: old-bin test\n')

  // The right check passes already: the gap was the check's own.
  expect(await red(b, '1', { check: 'new-bin test', wrong: 'old-bin is a stale tool' })).toMatchObject({ ok: true })
  expect(kept.queue).toBe('- [ ] AC: the suite passes :: new-bin test\n')
  expect(await redStates(b)).toBe('1: [ ] the suite passes — never red, its author says: old-bin is a stale tool (its check was `old-bin test`)')
  expect(await prove(b, '1')).toMatchObject({ ok: true })

  // A proven AC whose check is replaced is open again, and the new check was seen to fail.
  expect(await red(b, '1', { check: 'other test', wrong: 'new-bin skips half' })).toMatchObject({ ok: true })
  expect(kept.queue).toBe('- [ ] AC: the suite passes :: other test\n')
  expect(await redStates(b)).toBe('1: [ ] the suite passes — red (exit 1): ran other test (its check was `new-bin test`: new-bin skips half)')
})

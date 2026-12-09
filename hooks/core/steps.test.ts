import { expect, test } from 'claude-code/testing'
import type { Config, Flow } from './config'
import { advance, effectiveFlow, emptyState, exitsLine, options, tally, type FlowState } from './steps'

const FLOW: Flow = {
  start: { prompt: 'do', then: [{ to: 'check', then: [{ to: 'retry', when: { check: 'test -f gap' } }, 'end'] }] },
  check: { prompt: 'judge' },
  retry: { prompt: 'fix', max: 1, then: [{ to: 'check', then: ['end'] }] },
}
const CONFIG: Config = { flows: { f: FLOW } }

const go = (state: FlowState, ...ids: string[]): FlowState =>
  ids.reduce((s, arg) => {
    const next = advance(s, CONFIG, FLOW, { verb: 'step', arg })
    if ('error' in next) throw new Error(next.error)
    return next.state
  }, state)

const started = () => (advance(emptyState(), CONFIG, undefined, { verb: 'start', arg: 'f' }) as { state: FlowState }).state

test('steps: a start enters `start` as run 1, and an unknown flow names the ones there are', () => {
  expect(started()).toEqual({ flow: 'f', step: 'start', run: 1, entries: { start: 1 }, follow: [] })
  expect(advance(emptyState(), CONFIG, undefined, { verb: 'start', arg: 'g' })).toEqual({ error: 'no flow "g" (flows: f)' })
})

test('steps: a transient step takes its exits from the caller that entered it', () => {
  const at = go(started(), 'check')
  expect(exitsLine(options(at, FLOW))).toBe('1. retry when {"check":"test -f gap"}; 2. end')
  expect(exitsLine(options(go(at, 'retry', 'check'), FLOW))).toBe('1. end')
})

test('steps: a step that does not follow is refused with the exits that do', () => {
  expect(advance(started(), CONFIG, FLOW, { verb: 'step', arg: 'retry' })).toEqual({
    error: '"retry" does not follow "start". Its exits: 1. check (then retry when {"check":"test -f gap"} | end)',
  })
})

test('steps: `end` ends the run, and a second flow starts as run 2 only then', () => {
  const at = go(started(), 'check')
  expect(advance(at, CONFIG, FLOW, { verb: 'start', arg: 'f' })).toEqual({ error: 'flow "f" is at step "check"; take it to `end` first' })
  const done = go(at, 'end')
  expect(done.done).toBe(true)
  expect((advance(done, CONFIG, FLOW, { verb: 'start', arg: 'f' }) as { state: FlowState }).state.run).toBe(2)
})

test('steps: a paused run gives way to a new start, and resumes where it stood', () => {
  const paused = (advance(go(started(), 'check'), CONFIG, FLOW, { verb: 'pause', at: 7 }) as { state: FlowState }).state
  expect(paused).toMatchObject({ step: 'check', paused: 7 })
  expect((advance(paused, CONFIG, FLOW, { verb: 'resume', at: 9 }) as { state: FlowState }).state.paused).toBeUndefined()
  expect('state' in advance(paused, CONFIG, FLOW, { verb: 'start', arg: 'f' })).toBe(true)
})

test('steps: a run keeps the exits, `max` and limits it started with, and takes the rest from the config of now', () => {
  const now: Config = { flows: { f: { ...FLOW, retry: { prompt: 'fix it well', max: 9, then: ['end'] } } } }
  const flow = effectiveFlow(now, started(), FLOW)
  expect(flow?.retry).toMatchObject({ prompt: 'fix it well', max: 1, then: [{ to: 'check', then: ['end'] }] })
})

test('steps: with `guards.dry`, `max` counts only the entries after a pass that found nothing new', () => {
  const dry: Config = { ...CONFIG, guards: { dry: 'step "{step}": {max} dry pass(es)' } }
  const at = { ...go(started(), 'check'), entries: { start: 1, check: 1, retry: 1 } }
  expect(advance(at, dry, FLOW, { verb: 'step', arg: 'retry' }, { retry: 1 })).toMatchObject({ state: { step: 'retry', entries: { retry: 2 } } })
  expect(advance(at, dry, FLOW, { verb: 'step', arg: 'retry' })).toEqual({ error: 'step "retry": 1 dry pass(es)', spent: true })
  expect(advance(at, CONFIG, FLOW, { verb: 'step', arg: 'retry' }, { retry: 1 })).toMatchObject({ spent: true })
})

test('steps: a move finds something when the queue holds an item it did not hold at the move before', () => {
  const first = tally(undefined, ['a'], 'retry')
  expect(first).toMatchObject({ seen: ['a'], fresh: { retry: 1 } })
  expect(tally(first, ['a'], 'retry')).toEqual(first)
  expect(tally(first, ['a', 'b'], 'retry')).toMatchObject({ seen: ['a', 'b'], fresh: { retry: 2 } })
})

test('steps: what a judging step found in its own pass counts for its next entry, though the move out of it saw it first', () => {
  const judged = tally(undefined, ['a'], 'validate')
  const fixing = tally(judged, ['a', 'gap'], 'retry')
  expect(tally(fixing, ['a', 'gap'], 'validate').fresh).toEqual({ validate: 2, retry: 1 })
  const again = tally(tally(fixing, ['a', 'gap'], 'validate'), ['a', 'gap'], 'retry')
  expect(tally(again, ['a', 'gap'], 'validate').fresh).toEqual({ validate: 2, retry: 1 })
})

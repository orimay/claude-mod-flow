import { expect, test } from 'claude-code/testing'
import type { Flow } from './config'
import { exitRefusal, judge, type Call, type Probe } from './exits'
import type { FlowState } from './steps'

const FLOW: Flow = {
  start: {
    prompt: 'do',
    read: ['docs/how.md'],
    then: [{ to: 'retry', when: { check: 'test -f gap' } }, { to: 'ship', when: [{ command: '^pnpm test' }, { call: '^Read .*report' }] }, 'end'],
  },
  retry: { prompt: 'fix', then: ['end'] },
  ship: { prompt: 'ship', then: ['end'] },
}
const AT: FlowState = { flow: 'f', step: 'start', run: 1, entries: { start: 1 }, follow: [] }

const read: Call = { name: 'Read', said: '{"file_path":"docs/how.md"}' }
const edit: Call = { name: 'Edit', said: '{"file_path":"src/a.ts"}', edits: true }
const tested: Call = { name: 'Bash', said: '{"command":"pnpm test"}', line: 'pnpm test' }
const report: Call = { name: 'Read', said: '{"file_path":"out/report.md"}' }

const probe = (turns: Call[][], status = 1, held: string[] = []): Probe => ({
  who: 'start',
  turns,
  held,
  check: async () => ({ status, stdout: status === 0 ? '' : 'no gap\n' }),
})

test('exits: the first exit whose condition holds is the one, and each judged before it says what it lacks', async () => {
  const judged = await judge(AT, FLOW, probe([[read, edit, tested, report]]))
  expect(judged.holds).toBe('ship')
  expect(judged.lacks).toEqual([{ id: 'retry', unmet: ['`test -f gap` exited 1:\nno gap'] }])
  expect((await judge(AT, FLOW, probe([[read]], 0))).holds).toBe('retry')
})

test('exits: a call made before the agent\'s last edit proves the previous state, so it does not count', async () => {
  const judged = await judge(AT, FLOW, probe([[read, tested, report, edit]]))
  expect(judged.holds).toBe('end')
  expect(judged.lacks[1]?.unmet).toEqual([
    '{"command":"^pnpm test"}: no such successful call by start-1 after its last edit',
    '{"call":"^Read .*report"}: no such successful call by start-1 after its last edit',
  ])
})

test('exits: no exit holds while a file the step names in `read` was not read, or while the caller holds the step', async () => {
  const unread = await judge(AT, FLOW, probe([[edit]]))
  expect(unread.holds).toBeUndefined()
  expect(unread.lacks.at(-1)).toEqual({ id: 'end', unmet: ['docs/how.md was not read by start-1 (`read` of step "start")'] })
  expect((await judge(AT, FLOW, probe([[read]], 1, ['no instructions']))).lacks.at(-1)?.unmet).toEqual(['no instructions'])
})

test('exits: a requested exit is refused with the one that holds, or with what every exit lacks', async () => {
  const done = probe([[read, edit, tested, report]])
  expect(await exitRefusal(AT, FLOW, 'ship', done)).toBeUndefined()
  expect(await exitRefusal(AT, FLOW, 'end', done)).toBe('"end" is not the exit now: "ship" comes before it and its condition holds. `step ship`.')
  expect(await exitRefusal(AT, FLOW, 'retry', done)).toBe('"retry" does not hold:\n- retry: `test -f gap` exited 1:\nno gap\nThe exit that holds is "ship": `step ship`.')
  expect(await exitRefusal(AT, FLOW, 'end', probe([[edit]]))).toContain('no exit of step "start" holds yet:\n- retry: docs/how.md was not read')
  expect(await exitRefusal(AT, FLOW, 'nowhere', done)).toBeUndefined()
})

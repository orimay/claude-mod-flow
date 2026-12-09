import { expect, test } from 'claude-code/testing'
import { mirror } from './mirror'
import type { Saved } from './core/run'

test('the run as drawn says what it was asked, what each step does, and per agent its step, its message and the AC it proves', () => {
  const saved: Saved = {
    state: { flow: 'f', step: 'check', run: 1 } as Saved['state'],
    snapshot: {
      start: { prompt: 'Build the change. Then prove it.', description: 'builds it' },
      check: { prompt: 'Try to break it. Record each gap.', agent: 'checker' },
    },
    agents: {
      'start-1': { id: 'a1', run: 1, calls: [], asked: 'add subtraction\nand tests', turns: 2 },
      'checker-1': { id: 'a2', run: 1, busy: true, asked: 'go', calls: [{ name: 'mcp__flow__red', said: '{"ac":"7"}' }, { name: 'Bash', said: '{}', line: 'make sub' }] },
    },
    failed: 'checker-1 was not started: denied',
  }
  const run = mirror(saved)
  expect(run?.request).toBe('add subtraction\nand tests')
  expect(run?.about).toEqual({ start: 'builds it', check: 'Try to break it.' })
  expect(run?.failed).toBe('checker-1 was not started: denied')
  expect(run?.agents).toEqual([
    { name: 'start-1', step: 'start', isBusy: false, turns: 2, doing: 'add subtraction' },
    { name: 'checker-1', step: 'check', isBusy: true, turns: 0, last: 'make sub', doing: 'go', ac: '7' },
  ])
})

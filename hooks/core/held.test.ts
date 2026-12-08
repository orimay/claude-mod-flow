import { expect, test } from 'claude-code/testing'
import type { Flow } from './config'
import { unreplied, unwritten } from './held'

const FLOW: Flow = { start: { prompt: 'do', then: ['end'] }, ship: { prompt: 'ship', instructions: '~/notes/ship.md', then: ['end'] } }
const GUARD = { guards: { instructions: 'step "{step}" has no file: write {path}' } }
const place = { root: '/work', home: '/home/me' }

test('held: a step is not left while it has no `instructions` file, and the guard is data', async () => {
  const seen: string[] = []
  const exists = (found: string[]) => async (path: string) => (seen.push(path), found.includes(path))
  expect(await unwritten(GUARD, FLOW, 'start', place, exists([]))).toEqual(['step "start" has no file: write .claude/flow/steps/start.md'])
  expect(await unwritten(GUARD, FLOW, 'ship', place, exists([]))).toEqual(['step "ship" has no file: write ~/notes/ship.md'])
  expect(await unwritten(GUARD, FLOW, 'ship', place, exists(['/home/me/notes/ship.md']))).toEqual([])
  expect(seen).toEqual(['/home/me/notes/ship.md', '/home/me/notes/ship.md'])
  expect(await unwritten({}, FLOW, 'start', place, exists([]))).toEqual([])
})

test('held: a step is not left while the latest answer of the session asks something back', () => {
  const guard = { guards: { follow: 'Q{id} asks back: {answer}' } }
  const text = ['## Q1 [seen] a?', 'Session: s', 'A: yes', '## Q2 [seen] b?', 'Session: s', 'A: which one? ', '## Q3 [seen] c?', 'Session: other', 'A: fine'].join('\n')
  expect(unreplied(guard, text, 's')).toEqual(['Q2 asks back: which one? '])
  expect(unreplied(guard, text, 'other')).toEqual([])
  expect(unreplied({}, text, 's')).toEqual([])
})

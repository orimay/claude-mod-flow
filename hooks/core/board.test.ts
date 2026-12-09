import { expect, test } from 'claude-code/testing'
import { boardOf, glance, folded } from './board'

const RUN = { flow: 'f', step: 'start', steps: ['start', 'ship'], isPaused: false, agents: [{ name: 'start-1', isBusy: true, turns: 1 }] }
const QUEUE = ['# Queue', '- [x] AC: it adds :: make add', '- [ ] AC: it subtracts :: make sub', '- [ ] AC: it asks', '  - [?] Q2: which sign?', '- [ ] LATER: tidy the readme', '- [x] wrote the plan'].join('\n')
const QUESTIONS = ['# Questions', '', '## Q1 [seen] old one', 'A: yes', '', '## Q2 [open] which sign?', 'Meanwhile: the rest', ''].join('\n')

test('the board holds the run, every queue item with where it stands, and the questions still open', () => {
  const board = boardOf(RUN, QUEUE, QUESTIONS)
  expect(board.run).toEqual(RUN)
  expect(board.items).toEqual([
    { text: 'it adds', state: 'done', isAc: true },
    { text: 'it subtracts', state: 'open', isAc: true },
    { text: 'it asks', state: 'waits', isAc: true },
    { text: 'LATER: tidy the readme', state: 'open', isAc: false },
    { text: 'wrote the plan', state: 'done', isAc: false },
  ])
  expect(board.questions).toEqual([{ id: 2, text: 'which sign?' }])
})

test('the glance is one line: where the run stands, who works, how much is proven, what is asked', () => {
  expect(glance(boardOf(RUN, QUEUE, QUESTIONS))).toBe('flow f › start · start-1 working · ACs 1/3 · 1 open · 1 question')
  expect(glance(boardOf({ ...RUN, isPaused: true, agents: [] }, '', ''))).toBe('flow f › start (paused)')
  expect(glance(boardOf(null, QUEUE, ''))).toBe('ACs 1/3 · 1 open')
})

test('a board with nothing to do has no glance: no run, nothing open, nothing asked', () => {
  expect(glance(boardOf(null, '', ''))).toBe(undefined)
  expect(glance(boardOf(null, '- [x] AC: it adds :: make add\n- [x] done', '## Q1 [seen] old\nA: yes\n'))).toBe(undefined)
})

test('board: the queue shows what is left first, then the latest done, and counts the rest', () => {
  const item = (text: string, state: 'done' | 'open' | 'waits') => ({ text, state, isAc: false })
  const items = [item('a', 'done'), item('b', 'done'), item('c', 'open'), item('d', 'done'), item('e', 'done'), item('f', 'waits')]
  expect(folded(items, 2)).toEqual({ rows: [item('c', 'open'), item('f', 'waits'), item('d', 'done'), item('e', 'done')], more: 2 })
  expect(folded(items.slice(2, 4), 2)).toEqual({ rows: [item('c', 'open'), item('d', 'done')], more: 0 })
})

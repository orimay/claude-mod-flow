import { expect, test } from 'claude-code/testing'
import { boardOf, glance, folded, inWork, readable } from './board'

const RUN = { flow: 'f', step: 'start', steps: ['start', 'ship'], isPaused: false, agents: [{ name: 'start-1', isBusy: true, turns: 1 }] }
const QUEUE = ['# Queue', '- [x] AC: it adds :: make add', '- [ ] AC: it subtracts :: make sub', '- [ ] AC: it asks', '  - [?] Q2: which sign?', '- [ ] LATER: tidy the readme', '- [x] wrote the plan'].join('\n')
const QUESTIONS = ['# Questions', '', '## Q1 [seen] old one', 'A: yes', '', '## Q2 [open] which sign?', 'Meanwhile: the rest', ''].join('\n')

test('the board holds the run, every queue item with where it stands, and the questions still open', () => {
  const board = boardOf(RUN, QUEUE, QUESTIONS)
  expect(board.run).toEqual(RUN)
  expect(board.items).toEqual([
    { line: 2, text: 'it adds', state: 'done', isAc: true },
    { line: 3, text: 'it subtracts', state: 'open', isAc: true },
    { line: 4, text: 'it asks', state: 'waits', isAc: true },
    { line: 6, text: 'LATER: tidy the readme', state: 'open', isAc: false },
    { line: 7, text: 'wrote the plan', state: 'done', isAc: false },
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
  const item = (text: string, state: 'done' | 'open' | 'waits') => ({ line: text.charCodeAt(0), text, state, isAc: false })
  const items = [item('a', 'done'), item('b', 'done'), item('c', 'open'), item('d', 'done'), item('e', 'done'), item('f', 'waits')]
  expect(folded(items, 2)).toEqual({ rows: [item('c', 'open'), item('f', 'waits'), item('d', 'done'), item('e', 'done')], more: 2 })
  expect(folded(items.slice(2, 4), 2)).toEqual({ rows: [item('c', 'open'), item('d', 'done')], more: 0 })
})

test('board: a last call reads as the command itself, without the assignments and `cd … &&` before it', () => {
  expect(readable('C=/Users/me/.vscode/claude cd /w && FOO="a b" make sub')).toBe('make sub')
  expect(readable('cd /w; make sub')).toBe('make sub')
  expect(readable('make X=1 sub')).toBe('make X=1 sub')
  expect(readable('{"file_path":"a.ts"}')).toBe('{"file_path":"a.ts"}')
})

test('an open item is in work by the agent whose latest `prove` or `red` named it, by line or by text', () => {
  const items = [
    { line: 2, text: 'it adds', state: 'open', isAc: true },
    { line: 3, text: 'it subtracts', state: 'open', isAc: true },
    { line: 4, text: 'it divides', state: 'done', isAc: true },
  ] as const
  const agents = [
    { name: 'a-1', isBusy: true, turns: 0, ac: '2' },
    { name: 'b-1', isBusy: true, turns: 0, ac: 'subtracts' },
    { name: 'c-1', isBusy: true, turns: 0, ac: 'divides' },
    { name: 'd-1', isBusy: true, turns: 0 },
  ]
  expect([...inWork([...items], agents)]).toEqual([[2, 'a-1'], [3, 'b-1']])
})

import { expect, test } from 'claude-code/testing'
import { appendItem, block, findItem, parseQueue, settle, tickAc, twoAcs, unblock, type Item } from './queue'

const QUEUE = '- [ ] AC: the page loads :: curl -f localhost\n- [x] AC: it builds :: make evidence: 1.json ok\n- [ ] plain item\n'

test('queue: an AC line gives its text, its check and its receipt', () => {
  const [open, proven, plain] = parseQueue(QUEUE)
  expect(open?.ac).toEqual({ text: 'the page loads', cmd: 'curl -f localhost', receipt: undefined })
  expect(proven?.ac?.receipt).toBe('1.json')
  expect(plain?.text).toBe('plain item')
  expect(plain?.ac).toBeUndefined()
})

test('queue: an item waits on each unanswered question under it, and is open again once the last is answered', () => {
  const item = findItem(QUEUE, 'plain') as Item
  const asked = block(block(QUEUE, item, 1, 'which port?'), item, 2, 'which host?')
  expect(parseQueue(asked)[2]).toMatchObject({ mark: '?', waits: [1, 2] })

  const first = unblock(asked, 1, '8080')
  expect(first?.item?.waits).toEqual([2])
  expect(parseQueue(first?.queue ?? '')[2]?.mark).toBe('?')

  const second = unblock(first?.queue ?? '', 2, 'local')
  expect(parseQueue(second?.queue ?? '')[2]).toMatchObject({ mark: ' ', waits: [] })
  expect(second?.queue).toContain('  - [x] Q1: which port? A: 8080')
  expect(unblock(asked, 7, 'x')).toBeUndefined()
})

test('queue: an AC is ticked where it stands now, and not at all once it is gone', () => {
  const moved = `- [ ] new first\n${QUEUE}`
  expect(tickAc(moved, 'the page loads', '- [x] AC: the page loads :: curl evidence: 2.json')?.split('\n')[1]).toBe('- [x] AC: the page loads :: curl evidence: 2.json')
  expect(tickAc(moved, 'no such AC', '- [x] …')).toBeUndefined()
})

test('queue: a flow that ended settles only the ACs proven with a receipt', () => {
  expect(settle(QUEUE).split('\n').slice(0, 2)).toEqual(['- [ ] AC: the page loads :: curl -f localhost', '- [x] Done: it builds :: make evidence: 1.json ok'])
})

test('queue: an item is found by line number or by a part of its text, and an unclear name lists them all', () => {
  expect((findItem(QUEUE, '3') as Item).text).toBe('plain item')
  expect((findItem(QUEUE, 'AC:') as { say: string }).say).toContain('more than one item matches "AC:"')
})

test('queue: an added item is one line at the end, and a line that lost its break is named', () => {
  expect(appendItem('- [ ] a', 'two\n  lines')).toBe('- [ ] a\n- [ ] two lines\n')
  expect(parseQueue('- [ ] AC: a :: x - [ ] AC: b :: y').map(twoAcs)).toEqual(['two ACs on line 1 of the queue: a line break was lost. Put each on its own line, as it was'])
})

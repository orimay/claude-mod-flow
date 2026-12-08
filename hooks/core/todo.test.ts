import { expect, test } from 'claude-code/testing'
import { claimed, laterItems, noted, openEntries, todoRefusal, type Entry, type TodoShape } from './todo'

const SHAPES: Record<string, TodoShape> = {
  TodoWrite: { list: 'todos', text: 'content', status: 'status', done: 'completed' },
  TaskCreate: { text: ['subject', 'description'], made: '#(\\S+) created' },
  TaskUpdate: { id: 'taskId', text: ['subject', 'description'], status: 'status', done: 'completed', gone: 'deleted' },
}

test('todo: the list is known from the calls: a whole list replaces it, one entry is added, changed or removed', async () => {
  let list: Entry[] = []
  list = noted(list, SHAPES, { name: 'TodoWrite', input: { todos: [{ content: 'ship it', status: 'pending' }] } })
  expect(list).toEqual([{ id: '0', text: 'ship it', done: false }])
  list = noted(list, SHAPES, { name: 'TaskCreate', input: { subject: 'write docs', description: 'the README' }, out: 'Task #7 created' })
  expect(list.at(-1)).toEqual({ id: '7', text: 'write docs the README', done: false })
  list = noted(list, SHAPES, { name: 'TaskUpdate', input: { taskId: '7', status: 'completed' } })
  expect(list.at(-1)).toEqual({ id: '7', text: 'write docs the README', done: true })
  list = noted(list, SHAPES, { name: 'TaskUpdate', input: { taskId: '7', status: 'deleted' } })
  expect(list).toEqual([{ id: '0', text: 'ship it', done: false }])
  expect(noted(list, SHAPES, { name: 'Bash', input: { command: 'ls' } })).toBe(list)
})

test('todo: only what a call newly claims done is judged', async () => {
  const was: Entry[] = [{ id: '0', text: 'old', done: true }]
  expect(claimed(SHAPES, 'TodoWrite', { todos: [{ content: 'old', status: 'completed' }, { content: 'new', status: 'completed' }, { content: 'open', status: 'pending' }] }, was)).toEqual(['new'])
  expect(claimed(SHAPES, 'TaskUpdate', { taskId: '3', status: 'completed' }, [{ id: '3', text: 'the suite passes', done: false }])).toEqual(['the suite passes'])
  expect(claimed(SHAPES, 'Bash', { command: 'ls' }, was)).toEqual([])
})

test('todo: an entry is not done while the AC it names is unproven, nor in a run while no AC covers it', async () => {
  const acs = ['the suite passes']
  const unproven = [{ text: 'the suite passes', reason: 'AC 1 is open' }]
  expect(todoRefusal({ claimed: ['The suite passes'], unproven, acs, path: 'q.md' })).toBe('not done yet, the list entry names an AC that is not proven:\nAC 1 is open')
  expect(todoRefusal({ claimed: ['tidy the notes'], unproven, acs, path: 'q.md' })).toBeUndefined()
  expect(todoRefusal({ claimed: ['tidy the notes'], unproven, acs, path: 'q.md', flow: 'fulfill' })).toBe(
    'not done yet: flow "fulfill" runs, and in it an entry is done when a proven AC covers it. No AC covers it:\n- tidy the notes\nGive each one in q.md (`- [ ] AC: <the entry\'s text> :: <command that fails until it holds>`), and prove it.',
  )
  expect(todoRefusal({ claimed: ['the suite passes'], unproven: [], acs, path: 'q.md', flow: 'fulfill' })).toBeUndefined()
})

test('todo: an open entry holds the end of a run unless a proven AC or a later-work item covers it', async () => {
  const queue = '- [ ] LATER: land the workspace\n- [x] LATER: done before\n- [ ] AC: the suite passes :: make test\n'
  expect(laterItems(queue, 'LATER:')).toEqual(['land the workspace'])
  expect(laterItems(queue, undefined)).toEqual([])
  const list: Entry[] = [
    { id: '0', text: 'The suite passes', done: false },
    { id: '1', text: 'Land the workspace with its own build', done: false },
    { id: '2', text: 'write the plan', done: false },
    { id: '3', text: 'anything', done: true },
  ]
  expect(openEntries(list, ['the suite passes', ...laterItems(queue, 'LATER:')], 'q.md', 'LATER:')).toEqual([
    "task list entry open, and no proven AC covers it: write the plan — give it one in q.md (`- [ ] AC: <the entry's text> :: <check>`) and prove it; if it can only be done after the run ends, or is another job of this session, write `- [ ] LATER: <the entry's text>` there instead; delete the entry only if the person dropped that work",
  ])
})

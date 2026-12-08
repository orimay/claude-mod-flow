import { expect, test } from 'claude-code/testing'
import { answerTo, handAnswers, openLines, park, parseQuestions } from './questions'

test('questions: a parked question gets the next number and keeps who asked, for which session, and what goes on meanwhile', () => {
  const first = park('', { text: 'Which\n  database?', meanwhile: 'sqlite for now', by: 'start-1', session: 's1' })
  expect(first.id).toBe(1)
  const second = park(first.text, { text: 'Ship on Friday?', session: 's1' })
  expect(second.id).toBe(2)
  expect(parseQuestions(second.text)).toEqual([
    { id: 1, state: 'open', text: 'Which database?', meanwhile: 'sqlite for now', by: 'start-1', session: 's1' },
    { id: 2, state: 'open', text: 'Ship on Friday?', session: 's1' },
  ])
})

test('questions: the same words asked while still open are not parked twice', () => {
  const first = park('', { text: 'Which database?', session: 's1' })
  expect(park(first.text, { text: '  which   DATABASE? ', session: 's1' })).toEqual({ text: first.text, id: 1, isAgain: true })
})

test('questions: an answer closes the question and says who asked it; an unknown number is refused', () => {
  const asked = park('', { text: 'Which database?', by: 'start-1', session: 's1' })
  const done = answerTo(asked.text, 1, 'postgres')
  expect(done?.say).toBe('Q1 (Which database?) is answered: postgres. Act on it; if work went on meanwhile, reconcile it. Agent start-1 asked it: give it the answer with `agent` when its step is worked again.')
  expect(parseQuestions(done?.text ?? '')[0]).toMatchObject({ state: 'seen', answer: 'postgres' })
  expect(answerTo(asked.text, 7, 'x')).toBeUndefined()
})

test('questions: an answer written into the file by hand is acted on once', () => {
  const asked = park('', { text: 'Which database?', session: 's1' })
  const byHand = asked.text.replace(/\n$/, '\nA: postgres\n')
  const first = handAnswers(byHand)
  expect(first.said).toEqual(['Q1 (Which database?) is answered: postgres. Act on it; if work went on meanwhile, reconcile it.'])
  expect(handAnswers(first.text).said).toEqual([])
})

test('questions: the open ones of a session are listed with what goes on meanwhile', () => {
  let text = park('', { text: 'Which database?', meanwhile: 'sqlite for now', by: 'start-1', session: 's1' }).text
  text = park(text, { text: 'Ship on Friday?', session: 's1' }).text
  text = park(text, { text: 'Another session?', session: 's2' }).text
  text = answerTo(text, 2, 'yes')?.text ?? ''
  expect(openLines(text, 's1')).toEqual(['Q1 (asked by start-1): Which database? — meanwhile: sqlite for now'])
  expect(openLines(text)).toHaveLength(2)
})

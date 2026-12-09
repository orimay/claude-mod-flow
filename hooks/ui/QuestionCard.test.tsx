import { expect, test } from 'claude-code/testing'
import { QuestionCard } from './QuestionCard'
import { all, fakeUi as ui, find } from './testing'

test('question card: a Q badge beside its text and an Answer field under it, set apart without a border', () => {
  const tree = <QuestionCard ui={ui} question={{ id: 1, text: 'which sign?' }} />
  expect(find(tree, 'Text', 'Q1')?.props).toMatchObject({ color: 'warning', bold: true })
  expect(find(tree, 'Text', 'which sign?')).toBeDefined()
  expect(find(tree, 'Input')?.props).toMatchObject({ key: 'answer-1', submitLabel: 'Answer' })
  expect(all(tree).filter(n => n.props.borderStyle !== undefined)).toEqual([])
})

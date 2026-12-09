import { expect, test } from 'claude-code/testing'
import { Notice } from './Notice'
import { fakeUi as ui, find } from './testing'

test('notice: a problem the run has, with a mark and in the warning colour', () => {
  const tree = <Notice ui={ui} text="start-1 was not started: denied" />
  expect(find(tree, 'Text', '!')?.props.color).toBe('warning')
  expect(find(tree, 'Text', 'start-1 was not started: denied')).toBeDefined()
})

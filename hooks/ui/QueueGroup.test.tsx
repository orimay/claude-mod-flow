import { expect, test } from 'claude-code/testing'
import { QueueGroup } from './QueueGroup'
import { SPACE, TONE } from './tokens'
import { all, byKey, fakeUi as ui, find } from './testing'

test('queue group: a caption with its count over its rows; pressed, it folds to the caption', () => {
  const pressed: string[] = []
  const open = <QueueGroup ui={ui} title="OPEN" count={2} isOpen onToggle={k => pressed.push(k)}>{[<ui.Text>row</ui.Text>]}</QueueGroup>
  expect(find(open, 'Text', '▾ OPEN · 2')?.props).toMatchObject({ size: 'caption', color: TONE.secondary })
  expect(find(open, 'Text', 'row')).toBeDefined()
  expect(all(open)[0]?.props).toMatchObject({ rowGap: SPACE.row })
  ;(byKey(open, 'group-OPEN')?.props.onPress as () => void)()
  expect(pressed).toEqual(['group-OPEN'])
  const shut = <QueueGroup ui={ui} title="OPEN" count={2} isOpen={false} onToggle={() => undefined}>{[<ui.Text>row</ui.Text>]}</QueueGroup>
  expect(find(shut, 'Text', '▸ OPEN · 2')).toBeDefined()
  expect(find(shut, 'Text', 'row')).toBe(undefined)
})

test('queue group: says who works its items when no item names one, and counts the rows it leaves out', () => {
  const tree = <QueueGroup ui={ui} title="DONE" count={5} isOpen onToggle={() => undefined} note="all worked by start-1" more={2}>{[<ui.Text>row</ui.Text>]}</QueueGroup>
  expect(find(tree, 'Text', 'all worked by start-1')?.props.color).toBe(TONE.secondary)
  expect(find(tree, 'Text', /\+2 more done$/)).toBeDefined()
})

test('queue group: the row of the rest left out is pressed to list them', () => {
  const pressed: string[] = []
  const tree = <QueueGroup ui={ui} title="DONE" count={5} isOpen onToggle={k => pressed.push(k)} more={2}>{[]}</QueueGroup>
  ;(byKey(tree, 'more-DONE')?.props.onPress as () => void)()
  expect(pressed).toEqual(['more-DONE'])
})

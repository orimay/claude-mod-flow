import { expect, test } from 'claude-code/testing'
import { QueueItem } from './QueueItem'
import { MARK_CELLS, SPACE, TONE } from './tokens'
import { all, byKey, fakeUi as ui, find } from './testing'

const ITEM = { line: 3, text: 'it subtracts', state: 'open', isAc: true } as const

test('queue item: its mark and its text share one row, the text in the column after the mark, spaced by a named step', () => {
  const tree = <QueueItem ui={ui} item={ITEM} lines={2} isOpen={false} onToggle={() => undefined} />
  const row = all(tree)[0]
  expect(row?.props).toMatchObject({ flexDirection: 'row', columnGap: SPACE.inline })
  expect(find(tree, 'Box')?.props).toMatchObject({ flexDirection: 'row' })
  expect(all(tree).find(n => n.type === 'Box' && n.props.width === MARK_CELLS)).toBeDefined()
  expect(find(tree, 'Text', '○')).toBeDefined()
  expect(find(tree, 'Text', 'it subtracts')?.props).toMatchObject({ maxLines: 2, color: TONE.primary })
})

test('queue item: pressed, it shows its whole text, and pressed again cuts it back', () => {
  const pressed: string[] = []
  const shut = <QueueItem ui={ui} item={ITEM} lines={2} isOpen={false} onToggle={k => pressed.push(k)} />
  ;(byKey(shut, 'item-3')?.props.onPress as () => void)()
  expect(pressed).toEqual(['item-3'])
  const open = <QueueItem ui={ui} item={ITEM} lines={2} isOpen onToggle={() => undefined} />
  expect(find(open, 'Text', 'it subtracts')?.props.maxLines).toBe(undefined)
})

test('queue item: the item in work carries a mark of its own and its agent by name; a done one is tertiary', () => {
  const worked = <QueueItem ui={ui} item={ITEM} lines={2} isOpen={false} onToggle={() => undefined} worker="start-1" />
  expect(find(worked, 'Text', '▶')).toBeDefined()
  expect(find(worked, 'Text', /start-1/)).toBeDefined()
  const done = <QueueItem ui={ui} item={{ ...ITEM, state: 'done' }} lines={1} isOpen={false} onToggle={() => undefined} />
  expect(find(done, 'Text', '✓')).toBeDefined()
  expect(find(done, 'Text', 'it subtracts')?.props).toMatchObject({ color: TONE.tertiary, maxLines: 1 })
})

test('queue item: a cue shows it expands (▸) and collapses (▾)', () => {
  expect(find(<QueueItem ui={ui} item={ITEM} lines={2} isOpen={false} onToggle={() => undefined} />, 'Text', /^▸/)).toBeDefined()
  expect(find(<QueueItem ui={ui} item={ITEM} lines={2} isOpen onToggle={() => undefined} />, 'Text', /^▾/)).toBeDefined()
})

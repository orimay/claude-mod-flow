import { expect, test } from 'claude-code/testing'
import { EmptyState } from './EmptyState'
import { TONE } from './tokens'
import { all, byKey, fakeUi as ui, find } from './testing'

test('empty state: a quiet mark, a headline, what shows here and how a run starts, and an action; no border', () => {
  let pressed = 0
  const none = <EmptyState ui={ui} kind="none" onAction={() => void pressed++} />
  expect(find(none, 'Text', '◇')?.props.color).toBe(TONE.tertiary)
  expect(find(none, 'Text', 'No flow is running')?.props).toMatchObject({ bold: true, color: TONE.primary })
  expect(find(none, 'Text', /request/)?.props.color).toBe(TONE.secondary)
  expect(find(none, 'Text', /\/flow-board/)).toBeDefined()
  ;(byKey(none, 'flows')?.props.onPress as () => void)()
  expect(pressed).toBe(1)
  expect(all(none).filter(n => n.props.borderStyle !== undefined)).toEqual([])
})

test('empty state: loading and a config that does not load each say so, apart from no run', () => {
  expect(find(<EmptyState ui={ui} kind="loading" onAction={() => undefined} />, 'Text', /^Loading/)).toBeDefined()
  expect(find(<EmptyState ui={ui} kind="loading" onAction={() => undefined} />, 'Text', 'No flow is running')).toBe(undefined)
  const broken = <EmptyState ui={ui} kind="error" error="flow.yaml: bad key" onAction={() => undefined} />
  expect(find(broken, 'Text', 'The flow config does not load')).toBeDefined()
  expect(find(broken, 'Text', 'flow.yaml: bad key')).toBeDefined()
})

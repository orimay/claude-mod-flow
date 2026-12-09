import { expect, test } from 'claude-code/testing'
import { AgentRow } from './AgentRow'
import { MARK_CELLS, TONE } from './tokens'
import { all, byKey, fakeUi as ui, find, textOf } from './testing'

const AGENT = { name: 'start-1', isBusy: true, turns: 1, last: 'cd /work && make sub', doing: 'add subtraction' }

test('agent row: its name, whether it works, what it was asked, and its last call made readable, cut to a row until pressed', () => {
  const pressed: string[] = []
  const shut = <AgentRow ui={ui} agent={AGENT} isOpen={false} onToggle={k => pressed.push(k)} />
  expect(find(shut, 'Text', 'start-1')?.props.bold).toBe(true)
  expect(find(shut, 'Text', 'working')).toBeDefined()
  expect(find(shut, 'Text', 'add subtraction')?.props.color).toBe(TONE.secondary)
  expect(find(shut, 'Text', 'make sub')?.props).toMatchObject({ maxLines: 1, color: TONE.tertiary })
  ;(byKey(shut, 'call-start-1')?.props.onPress as () => void)()
  expect(pressed).toEqual(['call-start-1'])
  const open = <AgentRow ui={ui} agent={AGENT} isOpen onToggle={() => undefined} />
  expect(find(open, 'Text', 'make sub')?.props.maxLines).toBe(undefined)
  expect(find(<AgentRow ui={ui} agent={{ ...AGENT, isBusy: false }} isOpen={false} onToggle={() => undefined} />, 'Text', '1 turn')).toBeDefined()
})

test('agent row: its mark in the mark column, before its name, like every other row', () => {
  const tree = <AgentRow ui={ui} agent={AGENT} isOpen={false} onToggle={() => undefined} />
  const texts = all(tree).filter(n => n.type === 'Text').map(n => textOf(n))
  expect(texts.indexOf('●')).toBeLessThan(texts.indexOf('start-1'))
  expect(all(tree).find(n => n.type === 'Box' && n.props.width === MARK_CELLS)).toBeDefined()
  expect(find(tree, 'Text', /^▸/)).toBeDefined()
})

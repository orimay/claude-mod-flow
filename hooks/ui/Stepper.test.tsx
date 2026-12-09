import { expect, test } from 'claude-code/testing'
import { Stepper } from './Stepper'
import { TONE } from './tokens'
import { byKey, fakeUi as ui, find } from './testing'

const RUN = {
  flow: 'f',
  step: 'check',
  steps: ['start', 'check', 'ship'],
  isPaused: false,
  request: 'add subtraction',
  about: { start: 'builds it', check: 'tries to break it', ship: 'lands it' },
  agents: [{ name: 'check-1', step: 'check', isBusy: true, turns: 0, doing: 'go' }],
}

test('stepper: says the request, marks each step without colour, and puts each agent under the step it works', () => {
  const tree = <Stepper ui={ui} run={RUN} toggled={new Set()} onToggle={() => undefined} />
  expect(find(tree, 'Text', /add subtraction/)?.props.color).toBe(TONE.secondary)
  expect(find(tree, 'Text', '✓')).toBeDefined()
  expect(find(tree, 'Text', /^▸/)).toBeDefined()
  expect(find(tree, 'Text', 'check')?.props).toMatchObject({ bold: true, color: TONE.primary })
  expect(find(tree, 'Text', 'ship')?.props.color).toBe(TONE.tertiary)
  expect(find(tree, 'Text', 'check-1')).toBeDefined()
  // The current step says what it does; the others on demand.
  expect(find(tree, 'Text', 'tries to break it')).toBeDefined()
  expect(find(tree, 'Text', 'lands it')).toBe(undefined)
  const pressed: string[] = []
  ;(byKey(<Stepper ui={ui} run={RUN} toggled={new Set()} onToggle={k => pressed.push(k)} />, 'step-ship')?.props.onPress as () => void)()
  expect(pressed).toEqual(['step-ship'])
  expect(find(<Stepper ui={ui} run={RUN} toggled={new Set(['step-ship'])} onToggle={() => undefined} />, 'Text', 'lands it')).toBeDefined()
})

test('stepper: a step name carries the cue that it opens what it does', () => {
  const tree = <Stepper ui={ui} run={RUN} toggled={new Set()} onToggle={() => undefined} />
  expect(byKey(tree, 'step-ship') && find(byKey(tree, 'step-ship'), 'Text', /^▸/)).toBeDefined()
  expect(find(byKey(tree, 'step-check'), 'Text', /^▾/)).toBeDefined()
})

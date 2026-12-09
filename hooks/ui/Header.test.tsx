import { expect, test } from 'claude-code/testing'
import { Header } from './Header'
import { TONE } from './tokens'
import { byKey, fakeUi as ui, find } from './testing'

test('header: the flow as heading, its state in words with a mark, and the button that pauses or resumes it', () => {
  const run = { flow: 'f', step: 's', steps: ['s'], isPaused: true, agents: [] }
  const paused = <Header ui={ui} run={run} />
  expect(find(paused, 'Text', 'f')?.props).toMatchObject({ size: 'heading', color: TONE.primary })
  expect(find(paused, 'Text', '‖ paused')?.props.color).toBe('warning')
  expect(byKey(paused, 'pause')?.props).toMatchObject({ label: 'Resume', variant: 'primary' })
  const running = <Header ui={ui} run={{ ...run, isPaused: false }} />
  expect(find(running, 'Text', '● running')).toBeDefined()
  expect(byKey(running, 'pause')?.props.label).toBe('Pause')
})

test('header: carries the control that collapses the board back into the band', () => {
  let pressed = 0
  const tree = <Header ui={ui} run={{ flow: 'f', step: 's', steps: ['s'], isPaused: false, agents: [] }} onCollapse={() => void pressed++} />
  expect(byKey(tree, 'board')?.props.label).toBe('▾ Board')
  ;(byKey(tree, 'board')?.props.onPress as () => void)()
  expect(pressed).toBe(1)
})

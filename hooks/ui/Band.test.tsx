import { expect, test } from 'claude-code/testing'
import { Band } from './Band'
import { TONE } from './tokens'
import { byKey, fakeUi as ui, find } from './testing'

const SUMMARY = { lead: 'f › start', isPaused: true, counts: ['ACs 1/2', '2 open'] }

test('band: flow and step lead, paused in the warning colour, the counts quieter, and a button that says what it does to the board', () => {
  const open = <Band ui={ui} summary={SUMMARY} isBoardOpen onToggle={() => undefined} />
  expect(find(open, 'Text', 'f › start')?.props).toMatchObject({ bold: true, color: TONE.primary })
  expect(find(open, 'Text', '‖ paused')?.props.color).toBe('warning')
  expect(find(open, 'Text', /ACs 1\/2 · 2 open/)?.props.color).toBe(TONE.secondary)
  expect(byKey(open, 'board')?.props.label).toBe('▾ Board')
  const shut = <Band ui={ui} summary={SUMMARY} isBoardOpen={false} onToggle={() => undefined} />
  expect(byKey(shut, 'board')?.props.label).toBe('▸ Board')
  // Said where the board is closed: the run goes on, and the command that brings it back.
  expect(find(shut, 'Text', /runs on.*\/flow-board/)).toBeDefined()
  expect(find(open, 'Text', /runs on/)).toBe(undefined)
})

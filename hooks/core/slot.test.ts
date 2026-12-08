import { expect, test } from 'claude-code/testing'
import { expected, keyOf, record, slotReason } from './slot'

const SH = { wrappers: ['env'], trivial: [], unwrap: [], inspect: [], temp: [], runners: {} }
const SLOT = { fore: 5, say: '`{key}` took {seconds}s before: run it in the background.' }

test('a command is known by what it runs, wherever it runs it', () => {
  expect(keyOf('cd /work && FOO=1 env bun test a.ts', SH)).toBe('bun test a.ts')
  expect(keyOf('cd /work', SH)).toBe('')
})

test('its usual time is the median of its last five runs, else of the same command with other arguments', () => {
  let t = {}
  for (const s of [1, 9, 2, 8, 3, 7]) t = record(t, 'bun test a.ts', s)
  expect(expected(t, 'bun test a.ts')).toBe(7)
  expect(expected(t, 'bun test b.ts')).toBe(7)
  expect(expected(t, 'bun run build')).toBeUndefined()
  expect(record(t, '', 3)).toBe(t)
})

test('a command that took long before is refused in the foreground, and only there', () => {
  const t = record({}, 'bun test', 68.2)
  expect(slotReason(SLOT, t, 'bun test', false)).toBe('`bun test` took 68.2s before: run it in the background.')
  expect(slotReason(SLOT, t, 'bun test', true)).toBeUndefined()
  expect(slotReason(SLOT, record({}, 'ls', 0.1), 'ls', false)).toBeUndefined()
  expect(slotReason(SLOT, {}, 'never ran', false)).toBeUndefined()
  expect(slotReason(undefined, t, 'bun test', false)).toBeUndefined()
})

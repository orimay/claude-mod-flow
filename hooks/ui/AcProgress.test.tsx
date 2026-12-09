import { expect, test } from 'claude-code/testing'
import { AcProgress } from './AcProgress'
import { fakeUi as ui, find } from './testing'

test('AC progress: how many ACs are proven of all, as a bar with its figure', () => {
  expect(find(<AcProgress ui={ui} done={1} total={2} />, 'Progress')?.props).toMatchObject({ label: 'ACs', value: 1, max: 2, valueText: '1/2' })
})

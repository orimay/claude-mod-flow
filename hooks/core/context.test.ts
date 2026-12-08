import { expect, test } from 'claude-code/testing'
import { advise } from './context'

const context = {
  reflect: 'Save what was learnt.',
  advise: { half: { at: 0.5, say: 'Half full.' }, full: { at: 0.8, say: 'Nearly full.', reflect: true } },
}

test('a level is said once when the context passes it, the fullest one passed, with the learn pass where it asks', () => {
  expect(advise(context, 30, [])).toEqual({ said: [] })
  expect(advise(context, 55, [])).toEqual({ say: 'Half full.', said: ['half'] })
  expect(advise(context, 60, ['half'])).toEqual({ said: ['half'] })
  expect(advise(context, 85, ['half'])).toEqual({ say: 'Nearly full.\nSave what was learnt.', said: ['half', 'full'] })
  expect(advise(context, 90, [])).toEqual({ say: 'Nearly full.\nSave what was learnt.', said: ['half', 'full'] })
})

test('a compacted context is advised again, and no reading or no levels says nothing', () => {
  expect(advise(context, 20, ['half', 'full'])).toEqual({ said: [] })
  expect(advise(context, undefined, ['half'])).toEqual({ said: ['half'] })
  expect(advise(undefined, 90, [])).toEqual({ said: [] })
})

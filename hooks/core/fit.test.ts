import { expect, test } from 'claude-code/testing'
import type { Config } from './config'
import { unfit } from './fit'

const merged: Config = {
  agents: { repair: 'Repair the config yourself.' },
  flows: {
    ship: {
      start: { prompt: 'build', instructions: '.claude/flow/steps/start.md', then: [{ to: 'check', then: ['review'] }] },
      check: { prompt: 'check' },
      review: { prompt: 'look', agent: 'helper', then: ['end'] },
      helper: { prompt: 'help' },
      deploy: { prompt: 'old way', then: ['end'] },
    },
    fulfill: { start: { prompt: 'do', then: ['end'] }, retry: { prompt: 'again', then: ['end'] } },
  },
}

test('fit: what the project config holds and nothing uses is named with how to repair it; a config that fits says nothing', () => {
  // The project's own layer: `fulfill.retry` is the defaults', not its to remove.
  const own: Config = { flows: { ship: merged.flows!.ship! } }
  const files = ['start.md', 'deploy.md', 'notes.txt']
  expect(unfit(merged, own, ['/p/.claude/flow.yaml: flows.ship.start.then: must be a list'], files)).toBe(
    [
      'The flow config no longer fits:',
      '- /p/.claude/flow.yaml: flows.ship.start.then: must be a list',
      '- flows.ship.deploy: no exit leads to it',
      '- .claude/flow/steps/deploy.md: no step names it as its instructions',
      'Repair the config yourself.',
    ].join('\n'),
  )
  expect(unfit(merged, { flows: { ship: { start: merged.flows!.ship!.start! } } }, [], ['start.md'])).toBeUndefined()
  expect(unfit(merged, undefined, [], [])).toBeUndefined()
})

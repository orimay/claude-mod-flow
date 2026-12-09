import { expect, test } from 'claude-code/testing'
import type { Config } from './config'
import { gateRefusal, isBookkeeping } from './gate'
import { enlist, start, step, type Ports, type Saved } from './run'

const CONFIG: Config = {
  flows: {
    f: {
      start: { prompt: 'do', instructions: 'i.md', deny: ['WebSearch', 'mcp__.*__send'], then: ['validate'] },
      validate: { prompt: 'check', instructions: 'v.md', write: ['test/**', '*.md'], then: ['end'] },
    },
  },
}
const AT = { root: '/work', home: '/home/me' }

const ports = () => {
  const held: { saved?: Saved } = {}
  const made: Ports = {
    load: async () => (held.saved === undefined ? undefined : (JSON.parse(JSON.stringify(held.saved)) as Saved)),
    save: async saved => {
      held.saved = saved
      return true
    },
    config: async () => CONFIG,
    check: async () => ({ status: 0, stdout: '' }),
    held: async () => [],
  }
  return { made, held }
}

test('gate: while a step runs the session does not edit the work, only the flow\'s own files', async () => {
  const { made, held } = ports()
  expect(await gateRefusal(made, AT, { tool: 'Edit', file: '/work/src/a.ts' })).toBeUndefined()
  await start(made, 'f')
  expect(await gateRefusal(made, AT, { tool: 'Edit', file: 'src/a.ts' })).toBe(
    'flow "f" is at step "start", and a step is worked by its agent: `agent` with what to do. The session only relays and takes the exits.',
  )
  expect(await gateRefusal(made, AT, { tool: 'Edit', file: '/work/.claude/flow.yaml' })).toBeUndefined()
  expect(await gateRefusal(made, AT, { tool: 'Edit', file: '~/.claude/notes.md' })).toBeUndefined()
  expect(await gateRefusal(made, AT, { tool: 'Edit', file: '/work/.claude/../src/a.ts' })).toContain('worked by its agent')
  expect(await gateRefusal(made, AT, { tool: 'Bash' })).toBeUndefined()
  held.saved = { ...held.saved!, state: { ...held.saved!.state, paused: 1 } }
  expect(await gateRefusal(made, AT, { tool: 'Edit', file: 'src/a.ts' })).toBeUndefined()
})

test('gate: a step\'s agent is refused the tools its step denies and the files outside what it may write', async () => {
  const { made } = ports()
  await start(made, 'f')
  await enlist(made, 'start-1', 'a1')
  expect(await gateRefusal(made, AT, { agentId: 'a1', tool: 'WebSearch' })).toBe('step "start" refuses WebSearch to its agent (`deny`): report what you found instead')
  expect(await gateRefusal(made, AT, { agentId: 'a1', tool: 'mcp__chat__send' })).toContain('refuses mcp__chat__send')
  expect(await gateRefusal(made, AT, { agentId: 'a1', tool: 'mcp__chat__sender' })).toBeUndefined()
  expect(await gateRefusal(made, AT, { agentId: 'a1', tool: 'Edit', file: 'src/a.ts' })).toBeUndefined()

  await step(made, 'validate')
  await enlist(made, 'validate-1', 'a2')
  expect(await gateRefusal(made, AT, { agentId: 'a2', tool: 'Edit', file: 'src/a.ts' })).toBe(
    'the agent of step "validate" writes only test/**, *.md (`write`), and src/a.ts is none of them. Show what is wrong with a file you may write (a test, a probe) and report it; the work itself is another step\'s to change.',
  )
  expect(await gateRefusal(made, AT, { agentId: 'a2', tool: 'Edit', file: '/work/test/deep/x.test.ts' })).toBeUndefined()
  expect(await gateRefusal(made, AT, { agentId: 'a2', tool: 'Edit', file: 'notes.md' })).toBeUndefined()
  expect(await gateRefusal(made, AT, { agentId: 'a2', tool: 'Edit', file: '/elsewhere/ws/test/x.test.ts' })).toBeUndefined()
  expect(await gateRefusal(made, AT, { agentId: 'a2', tool: 'Edit', file: '/work/.claude/flow/steps/validate.md' })).toBeUndefined()
  // An agent named after another step keeps that step's rules while the run stands elsewhere.
  expect(await gateRefusal(made, AT, { agentId: 'a1', tool: 'WebSearch' })).toContain('step "start" refuses WebSearch')
  expect(await gateRefusal(made, AT, { agentId: 'someone', tool: 'Edit', file: 'src/a.ts' })).toBeUndefined()
})

test('gate: with no live run the session does not edit the work: a request goes through a flow', async () => {
  const { made, held } = ports()
  const entry = { say: 'no flow is running: `start` one for the request ({flows}){in}', in: ', `in`: {projects} or `.`' }
  const config = async () => ({ ...CONFIG, entry })
  const gated = { ...made, config }
  expect(await gateRefusal(gated, AT, { tool: 'Edit', file: 'src/a.ts' })).toBe('no flow is running: `start` one for the request (f)')
  expect(await gateRefusal(gated, AT, { tool: 'Edit', file: 'src/a.ts' }, ['app', 'lib'])).toBe('no flow is running: `start` one for the request (f), `in`: app, lib or `.`')
  // The flow's own files, and files of no project, stay the session's to write.
  expect(await gateRefusal(gated, AT, { tool: 'Edit', file: '/work/.claude/flow.yaml' })).toBeUndefined()
  expect(await gateRefusal(gated, AT, { tool: 'Edit', file: '/work/.claude/flow/steps/start.md' })).toBeUndefined()
  expect(await gateRefusal(gated, AT, { tool: 'Edit', file: '~/.claude/notes.md' })).toBeUndefined()
  expect(await gateRefusal(gated, AT, { tool: 'Write', file: '/private/tmp/scratch/x.md' })).toBeUndefined()
  // An agent's call, a call with no file, and a config without `entry` are not held.
  expect(await gateRefusal(gated, AT, { agentId: 'a1', tool: 'Edit', file: 'src/a.ts' })).toBeUndefined()
  expect(await gateRefusal(gated, AT, { tool: 'Bash' })).toBeUndefined()
  expect(await gateRefusal(made, AT, { tool: 'Edit', file: 'src/a.ts' })).toBeUndefined()
  // A paused run lets the session edit; an ended one holds it again.
  await start(gated, 'f')
  held.saved = { ...held.saved!, state: { ...held.saved!.state, paused: 1 } }
  expect(await gateRefusal(gated, AT, { tool: 'Edit', file: 'src/a.ts' })).toBeUndefined()
  held.saved = { ...held.saved!, state: { ...held.saved!.state, paused: undefined, done: true } }
  expect(await gateRefusal(gated, AT, { tool: 'Edit', file: 'src/a.ts' })).toContain('no flow is running')
})

test('gate: the files of a workspace are work, though they lie under the person\'s `.claude`', () => {
  expect(isBookkeeping(AT, '/home/me/.claude/flow.yaml')).toBe(true)
  expect(isBookkeeping(AT, '/work/.claude/flow.yaml')).toBe(true)
  expect(isBookkeeping(AT, '/home/me/.claude/flow/ws/-work/s1-1/src/a.ts')).toBe(false)
  expect(isBookkeeping(AT, '/work/src/a.ts')).toBe(false)
})

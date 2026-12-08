import { expect, test } from 'claude-code/testing'
import { layer, loadConfig, recipeState, unstudied, validate } from './config'

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    slot: { type: 'object', properties: { fore: { type: 'integer', minimum: 1 }, count: { type: 'integer' } } },
    flows: {
      type: 'object',
      additionalProperties: {
        type: 'object',
        additionalProperties: { type: 'object', required: ['prompt'], properties: { prompt: { type: 'string' }, then: { type: 'array' } } },
      },
    },
  },
}

const files = (held: Record<string, string>) => async (path: string) => held[path]

test('config: a later layer wins key by key, and `null` removes a key', async () => {
  const { config, errors } = await loadConfig(files({ s: JSON.stringify(SCHEMA), a: 'slot: { fore: 5, count: 1 }', c: 'slot: { fore: 9, count: null }' }), 's', ['a', 'b', 'c'])
  expect(errors).toEqual([])
  expect(config).toEqual({ slot: { fore: 9 } })
})

test('config: an invalid layer is left out and named with its path', async () => {
  const { config, errors } = await loadConfig(files({ s: JSON.stringify(SCHEMA), a: 'slot: { fore: 5 }', b: 'slot: { fore: 0 }\nnope: 1' }), 's', ['a', 'b'])
  expect(config).toEqual({ slot: { fore: 5 } })
  expect(errors).toEqual(['b: slot.fore: must be at least 1', 'b: nope: unknown key (known: slot, flows)'])
})

test('config: text that is not YAML is reported, the base stays', () => {
  const { config, errors } = layer(SCHEMA, { slot: { fore: 5 } }, 'a: [1')
  expect(config).toEqual({ slot: { fore: 5 } })
  expect(errors[0]).toMatch(/^not YAML: /)
})

test('config: an exit to a step the flow lacks is an error, as is a transient step with no continuation', () => {
  const flows = { f: { start: { prompt: 'p', then: ['gone', 'check'] }, check: { prompt: 'c' } } }
  expect(validate(SCHEMA, { flows })).toEqual([
    'flows.f.start.then[0]: unknown step "gone"',
    'flows.f.start.then[1]: "check" is transient (it has no `then`); write `- { to: check, then: [<what follows>] }`',
  ])
})

test('config: a transient step takes its continuation from the caller', () => {
  const flows = { f: { start: { prompt: 'p', then: [{ to: 'check', then: ['end'] }] }, check: { prompt: 'c' } } }
  expect(validate(SCHEMA, { flows })).toEqual([])
})

test('config: a workspace recipe is usable with `create` or `clone`, and one that makes a workspace says how it is removed', () => {
  expect(recipeState(undefined)).toBe('unknown')
  expect(recipeState({ create: 'x {dir}', remove: 'y' })).toBe('usable')
  expect(recipeState({ clone: ['cp -R {from} {dir}'], remove: 'y' })).toBe('usable')
  expect(recipeState({ reason: 'one database for all' })).toBe('impossible')
  expect(recipeState({ clone: ['cp'], disabled: true })).toBe('off')
  expect(unstudied({})).toContain("`workspace['.']` has no recipe yet")
  expect(unstudied({ workspace: { '.': { reason: 'no' } } })).toBeUndefined()
  expect(unstudied({ workspace: { '.': { clone: ['cp'], remove: 'rm' } } })).toBeUndefined()
  expect(validate({ type: 'object' }, { workspace: { '.': { clone: ['cp'] }, lib: { create: 'x' } } })).toEqual(['workspace..: a recipe with `clone` needs `remove`', 'workspace.lib: a recipe with `create` needs `remove`'])
})

test('a recorded `reason` wins over the commands a lower layer left: the project cannot be worked apart', () => {
  expect(recipeState({ clone: ['cp -R {from} {dir}'], reason: 'one licence seat per machine' })).toBe('impossible')
  expect(recipeState({ clone: ['cp -R {from} {dir}'] })).toBe('usable')
  expect(recipeState({ disabled: true, reason: 'x' })).toBe('off')
  expect(recipeState({})).toBe('unknown')
})

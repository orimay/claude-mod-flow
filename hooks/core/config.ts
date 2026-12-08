import { parse as parseYaml } from '../vendor/yaml.js'
import { merge } from './layers'

export type Cond = { command: string } | { call: string } | { check: string }
/** When an exit applies: always, on one condition, or on all of several. */
export type When = true | Cond | Cond[]
/** An entry of `then`: a step id (always applies), or an exit with its condition and, for a
 * transient step, what follows it. */
export type Next = string | { to: string; when?: When; then?: Next[] }

/** A step, as far as the core reads it; every other key is data for the part that uses it. */
export type Step = {
  prompt: string
  instructions?: string
  then?: Next[]
  max?: number
  /** The step is worked by another step's agent, which keeps what it learnt there. */
  agent?: string
  [key: string]: unknown
}

export type Flow = Record<string, Step>

export type Recipe = { disabled?: boolean; create?: string; clone?: string[]; mode?: string; setup?: string[]; finish?: string[]; remove?: string; instructions?: string; reason?: string; [key: string]: unknown }

/** A recipe is usable with `create` or `clone`, off by the person's `disabled`, impossible with a
 * `reason`, and unknown until someone studies the repo. */
export function recipeState(recipe: Recipe | undefined): 'off' | 'usable' | 'impossible' | 'unknown' {
  if (recipe?.disabled === true) return 'off'
  // A recorded reason wins over the commands a lower layer left: the defaults always hold a `clone`.
  if (recipe?.reason !== undefined) return 'impossible'
  return recipe?.create !== undefined || recipe?.clone !== undefined ? 'usable' : 'unknown'
}

/** Why an isolated step may not be left yet: nobody recorded how the project is worked in parallel,
 * or why it cannot be. */
export function unstudied(config: Config): string | undefined {
  if (recipeState(config.workspace?.['.']) !== 'unknown') return undefined
  return "this step wants a workspace of its own and `workspace['.']` has no recipe yet. Study how the project can be worked in parallel (a tool you do not know: its own help, its docs, the web) and record the recipe, or the `reason` it cannot be done (flow-config skill). `disabled` is the person's switch, not yours"
}

/** The merged config. The core reads only these keys; the schema holds the rest. */
export type Config = {
  flows?: Record<string, Flow>
  workspace?: Record<string, Recipe>
  [key: string]: unknown
}

export const CONFIG_PATH = '.claude/flow.yaml'
export const END = 'end'

type Schema = Record<string, unknown>

const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v)

/** The subset of JSON Schema that `flow.schema.json` uses, so the file the editor reads is the
 * one the mod enforces. */
function check(root: Schema, value: unknown, ref: Schema, path: string, errors: string[]): void {
  const deref = (node: Schema): Schema =>
    typeof node.$ref === 'string' ? ((root.definitions as Record<string, Schema>)[node.$ref.replace('#/definitions/', '')] ?? {}) : node
  const node = deref(ref)
  const at = path === '' ? '(root)' : path
  if (Array.isArray(node.oneOf)) {
    const options = (node.oneOf as Schema[]).map(deref)
    const fitting = options.find(o => o.type === typeOf(value))
    if (fitting === undefined) errors.push(`${at}: expected ${options.map(o => o.type).join(' or ')}, got ${typeOf(value)}`)
    else check(root, value, fitting, path, errors)
    return
  }
  if (Array.isArray(node.enum)) {
    if (!node.enum.includes(value)) errors.push(`${at}: expected one of ${node.enum.join(' | ')}, got ${JSON.stringify(value)}`)
    return
  }
  const type = node.type as string | undefined
  const actual = typeOf(value)
  if (type !== undefined && actual !== type && !(type === 'number' && actual === 'integer')) {
    errors.push(`${at}: expected ${type}, got ${actual}`)
    return
  }
  if (node.format === 'regex') {
    try {
      new RegExp(value as string)
    } catch (e) {
      errors.push(`${at}: not a regex (${(e as Error).message})`)
    }
  }
  if (typeof node.minimum === 'number' && (value as number) < node.minimum) errors.push(`${at}: must be at least ${node.minimum}`)
  if (type === 'array') {
    const items = value as unknown[]
    if (typeof node.minItems === 'number' && items.length < node.minItems) errors.push(`${at}: needs at least ${node.minItems} item(s)`)
    if (node.items !== undefined) items.forEach((item, i) => check(root, item, node.items as Schema, `${path}[${i}]`, errors))
  }
  if (type === 'object') {
    const object = value as Record<string, unknown>
    const keys = Object.keys(object)
    const properties = (node.properties ?? {}) as Record<string, Schema>
    for (const key of (node.required ?? []) as string[]) if (!(key in object)) errors.push(`${at}: missing \`${key}\``)
    if (typeof node.minProperties === 'number' && keys.length < node.minProperties) errors.push(`${at}: needs ${node.minProperties} key(s)`)
    if (typeof node.maxProperties === 'number' && keys.length > node.maxProperties) errors.push(`${at}: takes ${node.maxProperties} key(s), got ${keys.join(', ')}`)
    for (const key of keys) {
      const child = path === '' ? key : `${path}.${key}`
      const own = properties[key]
      if (own !== undefined) check(root, object[key], own, child, errors)
      else if (node.additionalProperties === false) errors.push(`${child}: unknown key (known: ${Object.keys(properties).join(', ')})`)
      else if (typeof node.additionalProperties === 'object') check(root, object[key], node.additionalProperties as Schema, child, errors)
    }
  }
}

/** The name a step's agents carry: the step's own id, or the step whose agent it shares. */
export const worker = (flow: Flow, id: string): string => flow[id]?.agent ?? id

/** A step with no `then` of its own: reusable, its caller names what follows. */
export const isTransient = (step: Step) => step.then === undefined

/** The id an entry leads to, the conditions it applies on, and the continuation it carries
 * when the target is transient. */
export function target(next: Next): { id: string; when: Cond[]; follow?: Next[] } {
  if (typeof next === 'string') return { id: next, when: [] }
  const when = next.when === undefined || next.when === true ? [] : Array.isArray(next.when) ? next.when : [next.when]
  return { id: next.to, when, follow: next.then }
}

function checkNext(flow: Flow, next: Next, path: string, depth: number, errors: string[]): void {
  const { id, follow } = target(next)
  if (follow === undefined) {
    if (id === END) return
    if (flow[id] === undefined) errors.push(`${path}: unknown step "${id}"`)
    else if (isTransient(flow[id])) errors.push(`${path}: "${id}" is transient (it has no \`then\`); write \`- { to: ${id}, then: [<what follows>] }\``)
    return
  }
  const at = `${path}.then`
  if (id === END || flow[id] === undefined) errors.push(`${path}: unknown step "${id}"`)
  else if (!isTransient(flow[id])) errors.push(`${path}: "${id}" has its own \`then\`; a caller cannot give it one`)
  if (depth > 2) errors.push(`${at}: nested deeper than two levels`)
  checkExits(flow, follow, at, depth + 1, errors)
}

/** One list of exits: each leads somewhere real, and no step is named twice (a transition
 * names only the step, so two exits to it could not be told apart). */
function checkExits(flow: Flow, exits: Next[], path: string, depth: number, errors: string[]): void {
  const seen = new Set<string>()
  exits.forEach((n, i) => {
    const { id } = target(n)
    if (seen.has(id)) errors.push(`${path}[${i}]: "${id}" is already an exit of this list`)
    seen.add(id)
    checkNext(flow, n, `${path}[${i}]`, depth, errors)
  })
}

/** Rules a schema cannot say: references between steps, transient steps, recipe completeness. */
function checkMeaning(config: Config, errors: string[]): void {
  for (const [name, flow] of Object.entries(config.flows ?? {})) {
    const base = `flows.${name}`
    if (flow.start !== undefined && isTransient(flow.start)) errors.push(`${base}.start: needs a \`then\``)
    for (const [id, step] of Object.entries(flow)) {
      if (id === END) errors.push(`${base}.end: \`end\` is built in and cannot be defined`)
      checkExits(flow, step.then ?? [], `${base}.${id}.then`, 1, errors)
    }
  }
  for (const [repo, recipe] of Object.entries(config.workspace ?? {})) {
    const base = `workspace.${repo}`
    if ((recipe.create !== undefined || recipe.clone !== undefined) && recipe.remove === undefined) errors.push(`${base}: a recipe with \`${recipe.create !== undefined ? 'create' : 'clone'}\` needs \`remove\``)
  }
}

/** Every problem of a merged config, each as `<path>: <what is wrong>`. */
export function validate(schema: Schema, value: unknown): string[] {
  const errors: string[] = []
  check(schema, value ?? {}, schema, '', errors)
  if (errors.length === 0) checkMeaning((value ?? {}) as Config, errors)
  return errors
}

/** One layer laid on `base`. An invalid layer is left out and reported, so a typo never
 * switches the guards into an unknown state. */
export function layer(schema: Schema, base: Config, text: string): { config: Config; errors: string[] } {
  let value: unknown
  try {
    value = parseYaml(text) ?? {}
  } catch (e) {
    return { config: base, errors: [`not YAML: ${(e as Error).message}`] }
  }
  const merged = merge(base, value)
  const errors = validate(schema, merged)
  return { config: errors.length === 0 ? (merged as Config) : base, errors }
}

/** Reads a file's text, `undefined` when it is not there. */
export type ReadText = (path: string) => Promise<string | undefined>

/** The layers at `paths`, lowest first, laid one on another; a path with no file is skipped.
 * The first is the plugin's defaults, the rest the user's and the project's. */
export async function loadConfig(read: ReadText, schemaPath: string, paths: string[]): Promise<{ config: Config; errors: string[] }> {
  const schema = JSON.parse((await read(schemaPath)) ?? '{}') as Schema
  let config: Config = {}
  const errors: string[] = []
  for (const path of paths) {
    const text = await read(path)
    if (text === undefined) continue
    const next = layer(schema, config, text)
    config = next.config
    errors.push(...next.errors.map(e => `${path}: ${e}`))
  }
  return { config, errors }
}

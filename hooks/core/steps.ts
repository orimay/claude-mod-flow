import { END, type Config, type Flow, type Next, isTransient, target } from './config'

/** Where a run of a flow stands. */
export type FlowState = {
  flow?: string
  step?: string
  done?: boolean
  /** When the run was paused: its steps are nobody's until it is resumed. */
  paused?: number
  /** Which run of a flow in this session this is: agents and their evidence belong to one run. */
  run?: number
  /** Entries into each step in this run. */
  entries: Record<string, number>
  /** What follows each transient step the flow is inside, innermost last. */
  follow: Next[][]
}

export const emptyState = (): FlowState => ({ entries: {}, follow: [] })

export type Move = { verb: 'start'; arg: string } | { verb: 'step'; arg: string } | { verb: 'pause'; at: number } | { verb: 'resume'; at: number }

/** The running flow: the current config, with what a run may not loosen taken from its start. */
export function effectiveFlow(config: Config, state: FlowState, snapshot: Flow | undefined): Flow | undefined {
  if (state.flow === undefined) return undefined
  const current = config.flows?.[state.flow] ?? {}
  const flow: Flow = { ...snapshot, ...current }
  for (const [id, was] of Object.entries(snapshot ?? {})) flow[id] = { ...(current[id] ?? was), deny: was.deny, write: was.write, then: was.then, max: was.max }
  return flow
}

const label = (next: Next): string => {
  const { id, when, follow } = target(next)
  const cond = when.length === 0 ? '' : ` when ${when.map(c => JSON.stringify(c)).join(' and ')}`
  return `${id}${cond}${follow === undefined ? '' : ` (then ${follow.map(label).join(' | ')})`}`
}

/** A list of exits as one line, in the order they are judged. */
export const exitsLine = (open: Next[]): string => (open.length === 0 ? 'nothing' : open.map((n, i) => `${i + 1}. ${label(n)}`).join('; '))

/** The entries the flow may take from where it stands. */
export function options(state: FlowState, flow: Flow): Next[] {
  const step = state.step === undefined ? undefined : flow[state.step]
  if (step === undefined) return []
  return step.then ?? state.follow.at(-1) ?? []
}

export type Advance = { state: FlowState } | { error: string; spent?: boolean }

/** What the run's moves found: the queue's items as the last move saw them, and for each step
 * how many of the moves into it came after a pass that added one. */
export type Finds = { seen: string[]; fresh: Record<string, number>; at?: Record<string, string[]> }

/** The finds with a move into `to` counted, the queue holding `items` now. */
export function tally(was: Finds | undefined, items: string[], to: string): Finds {
  const seen = was?.seen ?? []
  // New since the move into this same step before: what a judging step found in its own pass was
  // already seen by the move out of it, and is still what its next pass came back for.
  const since = was?.at?.[to] ?? seen
  const isNew = items.some(t => !since.includes(t))
  return { seen: [...new Set([...seen, ...items])], fresh: isNew ? { ...was?.fresh, [to]: (was?.fresh[to] ?? 0) + 1 } : (was?.fresh ?? {}), at: { ...was?.at, [to]: items } }
}

/** Apply one move to a run. `fresh`: per step, the entries that do not count against its `max`. */
export function advance(state: FlowState, config: Config, flow: Flow | undefined, move: Move, fresh: Record<string, number> = {}): Advance {
  if (move.verb === 'pause') return { state: { ...state, paused: move.at } }
  if (move.verb === 'resume') return { state: { ...state, paused: undefined } }
  if (move.verb === 'start') {
    const names = Object.keys(config.flows ?? {})
    if (config.flows?.[move.arg] === undefined) return { error: `no flow "${move.arg}" (flows: ${names.join(', ') || 'none'})` }
    // A paused run gives way: a run keeps the exits it started with, so the flow that fits the
    // request after all is a new start.
    if (state.flow !== undefined && state.done !== true && state.paused === undefined) return { error: `flow "${state.flow}" is at step "${state.step}"; take it to \`end\` first` }
    return { state: { flow: move.arg, step: 'start', run: (state.run ?? 0) + 1, entries: { start: 1 }, follow: [] } }
  }
  if (state.flow === undefined || state.done === true || state.step === undefined || flow === undefined) return { error: 'no flow is running; start one first' }
  const id = move.arg
  const open = options(state, flow)
  const entry = open.find(n => target(n).id === id)
  if (entry === undefined) return { error: `"${id}" does not follow "${state.step}". Its exits: ${exitsLine(open)}` }
  const max = flow[id]?.max
  const entered = (state.entries[id] ?? 0) + 1
  const dry = (config.guards as { dry?: unknown } | undefined)?.dry
  if (max !== undefined && typeof dry === 'string' && entered - (fresh[id] ?? 0) > max) return { error: dry.replace('{step}', id).replace('{max}', String(max)), spent: true }
  if (max !== undefined && typeof dry !== 'string' && entered > max) return { error: `step "${id}" was entered ${max} time(s), its \`max\``, spent: true }
  const current = flow[state.step]
  const follow = current !== undefined && isTransient(current) ? state.follow.slice(0, -1) : [...state.follow]
  const carried = target(entry).follow
  if (carried !== undefined) follow.push(carried)
  return { state: { flow: state.flow, step: id, run: state.run, done: id === END, entries: { ...state.entries, [id]: entered }, follow } }
}

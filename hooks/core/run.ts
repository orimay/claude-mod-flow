import { END, worker, type Config, type Flow, type Next, type Step } from './config'
import { exitRefusal, judge, lacksText, type Call, type Probe } from './exits'
import { advance, effectiveFlow, emptyState, exitsLine, options, tally, type Finds, type FlowState } from './steps'

/** An agent that works a step of the run, and the successful calls it made. */
export type Agent = {
  id: string
  run: number
  calls: Call[]
  /** The message it was last given. */
  asked?: string
  /** It has a message and has not ended the turn that answers it. */
  busy?: true
  /** Turns it ended in this run. */
  turns?: number
  /** It was sent back to work it left undone, and has not moved the run since. */
  back?: true
}

/** A run as it is kept: where it stands, the flow it started with, and its agents by name. */
export type Saved = {
  state: FlowState
  snapshot?: Flow
  agents?: Record<string, Agent>
  /** What the session was last told at the end of a turn that left the run short of its end. */
  nudged?: string
  /** The workspace the run's isolated steps work in, once one of them was handed out. */
  ws?: string
  /** What its moves found, where `guards.dry` counts only the dry ones against a `max`. */
  finds?: Finds
  /** Why the step's agent could not be started; gone once one is. */
  failed?: string
}

/** What a run needs from outside. The mod gives the engine's store, files and processes; a test
 * gives plain values. */
export type Ports = {
  load: () => Promise<Saved | undefined>
  /** Writes the run over the one `load` last read; `false` when another write came between. */
  save: (saved: Saved) => Promise<boolean>
  config: () => Promise<Config>
  /** Runs a `check` command where the run's work is. */
  check: (command: string) => Promise<{ status: number | null; stdout: string }>
  /** What holds every exit of the step: a missing `instructions` file, an unstudied recipe. */
  held: (state: FlowState, flow: Flow) => Promise<string[]>
  /** Brings the work of the run's workspace back and removes it; a refusal holds the end. */
  ending?: (ws: string) => Promise<Said>
  /** The texts of the queue's items now: a move that meets a new one found something. */
  items?: () => Promise<string[]>
}

export type Said = { ok: boolean; say: string }

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : [])

/** What a step is, for whoever enters it: the session that hands it out, or (`mine`) the agent
 * that works it. */
export function brief(flowName: string, id: string, step: Step | undefined, follow: Next[], mine = false): string {
  if (id === END || step === undefined) return `Flow "${flowName}" is at its end.`
  const lines = [`Flow "${flowName}", step "${id}": ${step.prompt}`]
  if (step.instructions !== undefined) lines.push(`How this project does it: read ${step.instructions} first.`)
  else lines.push('No `instructions` yet: study how this project does this step and write them before working it.')
  const read = list(step.read)
  if (read.length > 0) lines.push(`${mine ? 'Read first' : 'Its agent reads first'}: ${read.join(', ')}. The step is not left until ${mine ? 'you' : 'it'} did.`)
  const who = worker({ [id]: step }, id)
  if (mine) lines.push('You are its agent: do the work, then end your turn saying what you did and what is left.')
  else lines.push(`Worked by ${who === id ? 'its agent' : `the agent of step "${who}", which knows that work`}, not by you: \`agent\` with what to do and the facts it needs.`)
  const deny = list(step.deny)
  const whose = mine ? 'You are' : 'Its agent is'
  if (deny.length > 0) lines.push(`${whose} refused: ${deny.join(', ')}.`)
  if (step.write !== undefined) lines.push(`${mine ? 'You write' : 'Its agent writes'} only: ${list(step.write).join(', ') || 'nothing'}. The work itself is another step's to change.`)
  lines.push(`Exits, judged in this order; ${mine ? 'the step is left by' : '\`step\` takes only'} the first whose condition holds: ${exitsLine(step.then ?? follow)}.`)
  return lines.join('\n')
}

const entered = (state: FlowState, flow: Flow, mine = false): string => brief(state.flow ?? '', state.step ?? END, flow[state.step ?? ''], options(state, flow), mine)

const base = (name: string) => name.replace(/-\d+$/, '')

/** What judging reads: the calls of the agents that work the step in this run. */
async function probeOf(ports: Ports, saved: Saved | undefined, state: FlowState, flow: Flow): Promise<Probe> {
  const who = worker(flow, state.step ?? '')
  const turns = Object.entries(saved?.agents ?? {})
    .filter(([name, agent]) => base(name) === who && agent.run === state.run)
    .map(([, agent]) => agent.calls)
  return { who, turns, held: await ports.held(state, flow), check: ports.check }
}

/** The run reaches its end: the work of its workspace is brought back first. `saved` without the
 * workspace and what the landing said, or why the run stays. */
async function leave(ports: Ports, saved: Saved, next: FlowState): Promise<{ saved: Saved; say: string } | { held: string }> {
  if (next.done !== true || saved.ws === undefined || ports.ending === undefined) return { saved, say: '' }
  const landed = await ports.ending(saved.ws)
  if (!landed.ok) return { held: landed.say }
  const { ws: _, ...rest } = saved
  return { saved: rest, say: `\n${landed.say}` }
}

/** The work was brought back and the save of the run's end was overtaken: the run goes on, and no
 * longer points at the workspace that is gone. */
const unhoused = async (ports: Ports, before: Saved | undefined, after: Saved): Promise<void> =>
  void (before?.ws !== undefined && after.ws === undefined && (await amend(ports, ({ ws: _, ...rest }) => rest)))

const pausedSay = (state: FlowState) => `flow "${state.flow}" is paused at step "${state.step}": \`resume\` first`

const OVERTAKEN: Said = { ok: false, say: 'the run moved meanwhile: read `status` and ask again' }

/** Start a run of flow `name`. */
export async function start(ports: Ports, name: string): Promise<Said> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const next = advance(saved?.state ?? emptyState(), config, undefined, { verb: 'start', arg: name })
  if ('error' in next) return { ok: false, say: next.error }
  const snapshot = config.flows?.[name] ?? {}
  if (!(await ports.save({ state: next.state, snapshot }))) return OVERTAKEN
  return { ok: true, say: entered(next.state, snapshot) }
}

/** The time now, asked for only where a run is paused. */
type Now = () => Promise<number>

/** What is said where a step's `max` is spent: the run is paused there, so nobody loops it. */
const spentSay = (error: string, state: FlowState) =>
  `${error}. Flow "${state.flow}" is paused at step "${state.step}" so that it does not loop: tell the person what keeps failing and why. They decide what is next; \`resume\` then.`

/** Take exit `id` of the step the run stands on, when it is the one that holds. */
export async function step(ports: Ports, id: string, now: Now = async () => 0): Promise<Said> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const state = saved?.state ?? emptyState()
  const flow = effectiveFlow(config, state, saved?.snapshot)
  if (state.done === true && id === 'end' && state.flow !== undefined) return { ok: true, say: `Flow "${state.flow}" is at its end already.` }
  if (flow === undefined || state.done === true) return { ok: false, say: 'no flow is running; start one first' }
  if (state.paused !== undefined) return { ok: false, say: pausedSay(state) }
  const refusal = await exitRefusal(state, flow, id, await probeOf(ports, saved, state, flow))
  if (refusal !== undefined) return { ok: false, say: refusal }
  const finds = tally(saved?.finds, (await ports.items?.()) ?? [], id)
  const next = advance(state, config, flow, { verb: 'step', arg: id }, finds.fresh)
  if ('error' in next) {
    if (next.spent !== true) return { ok: false, say: next.error }
    return (await ports.save({ ...saved, state: { ...state, paused: await now() } })) ? { ok: false, say: spentSay(next.error, state) } : OVERTAKEN
  }
  const left = await leave(ports, saved ?? { state }, next.state)
  if ('held' in left) return { ok: false, say: left.held }
  if (!(await ports.save({ ...left.saved, state: next.state, finds }))) return (await unhoused(ports, saved, left.saved), OVERTAKEN)
  return { ok: true, say: `${entered(next.state, flow)}${left.say}` }
}

/** Where the run stands, in one line; what every exit lacks under it when none holds. */
export async function status(ports: Ports): Promise<string> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const state = saved?.state ?? emptyState()
  const flow = effectiveFlow(config, state, saved?.snapshot)
  if (flow === undefined || state.done === true) return `no flow is running (flows: ${Object.keys(config.flows ?? {}).join(', ') || 'none'})`
  const judged = await judge(state, flow, await probeOf(ports, saved, state, flow))
  const at = `flow "${state.flow}" at step "${state.step}"${state.paused === undefined ? '' : ' (paused)'}`
  return judged.holds === undefined ? `${at}; no exit holds yet:\n${lacksText(judged.lacks) || '- (the step has none)'}` : `${at}; exit now: ${judged.holds}`
}

/** Pause the run (`on`) or let it go on. Paused, its steps are nobody's and the session may
 * edit: a run that cannot go on as it is (a broken tool, a wrong plan) is stopped where it stands. */
export async function pause(ports: Ports, on: boolean, at: number): Promise<Said> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const state = saved?.state ?? emptyState()
  if (saved === undefined || state.flow === undefined || state.done === true) return { ok: false, say: 'no flow is running' }
  if (on === (state.paused !== undefined)) return { ok: true, say: on ? `flow "${state.flow}" is already paused at step "${state.step}"` : `flow "${state.flow}" is not paused` }
  const next = advance(state, config, undefined, on ? { verb: 'pause', at } : { verb: 'resume', at })
  if ('error' in next) return { ok: false, say: next.error }
  if (!(await ports.save({ ...saved, state: next.state }))) return OVERTAKEN
  return {
    ok: true,
    say: on
      ? `flow "${state.flow}" paused at step "${state.step}": until \`resume\` nobody works its steps and the session may edit. It is not done.`
      : `flow "${state.flow}" goes on at step "${state.step}": \`agent\` with what to do, and what changed while it was paused`,
  }
}

/** Change the run as it stands now, again while another write comes between. */
async function amend(ports: Ports, change: (saved: Saved) => Saved | undefined): Promise<boolean> {
  for (let tries = 0; tries < 8; tries++) {
    const saved = await ports.load()
    const next = saved === undefined ? undefined : change(saved)
    if (saved === undefined || next === undefined) return false
    if (await ports.save(next)) return true
  }
  return false
}

/** Agent `name` (`<worker>-<n>`) works the run from now on, under the engine's `id`. */
export const enlist = (ports: Ports, name: string, id: string, asked?: string): Promise<boolean> =>
  amend(ports, ({ failed: _, ...saved }) => ({ ...saved, agents: { ...saved.agents, [name]: { id, run: saved.state.run ?? 0, calls: [], busy: true, ...(asked === undefined ? {} : { asked }) } } }))

/** The step's agent could not be started, for `why`. */
export const unstarted = (ports: Ports, why: string): Promise<boolean> => amend(ports, saved => ({ ...saved, failed: why }))

/** The run's isolated steps work in `ws` from now on. */
export const housed = (ports: Ports, ws: string): Promise<boolean> => amend(ports, saved => ({ ...saved, ws }))

/** Agent `name` was given a message: it works until its turn ends. */
export const told = (ports: Ports, name: string, asked?: string): Promise<boolean> =>
  amend(ports, saved => (saved.agents?.[name] === undefined ? undefined : { ...saved, agents: { ...saved.agents, [name]: { ...saved.agents[name], busy: true, ...(asked === undefined ? {} : { asked }) } } }))

/** A successful call of the agent with the engine's `id`: kept when it is one of the run's. */
export const noteCall = (ports: Ports, id: string, call: Call): Promise<boolean> =>
  amend(ports, saved => {
    const found = Object.entries(saved.agents ?? {}).find(([, agent]) => agent.id === id && agent.run === saved.state.run)
    if (found === undefined) return undefined
    const [name, agent] = found
    return { ...saved, agents: { ...saved.agents, [name]: { ...agent, calls: [...agent.calls, call] } } }
  })

/** Who works the step the run stands on: the agent's name, the engine's id when it already works
 * this run, the step as the agent is told it, and how it runs. `undefined` with no run. */
export async function hand(ports: Ports): Promise<{ name: string; id?: string; brief: string; auto: boolean; isolated: boolean; model?: string; effort?: string } | { paused: string } | undefined> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const state = saved?.state ?? emptyState()
  const flow = effectiveFlow(config, state, saved?.snapshot)
  if (flow === undefined || state.done === true || state.step === undefined) return undefined
  if (state.paused !== undefined) return { paused: pausedSay(state) }
  const name = `${worker(flow, state.step)}-1`
  const known = saved?.agents?.[name]
  const set = { ...(config.agents as { auto?: unknown; model?: unknown; effort?: unknown } | undefined), ...flow[state.step] }
  return {
    name,
    ...(known !== undefined && known.run === state.run ? { id: known.id } : {}),
    brief: entered(state, flow, true),
    auto: set.auto === true,
    isolated: flow[state.step]?.isolated === true,
    ...(typeof set.model === 'string' ? { model: set.model } : {}),
    ...(typeof set.effort === 'string' ? { effort: set.effort } : {}),
  }
}

/** `again`: what holds it is work its own agent left undone, so the agent is sent back. */
export type Moved = { from: string } & ({ to: string; done: boolean; say: string } | { held: string; again?: true })

/** After a turn of the agent with the engine's `id`: take the exit that holds, unless the step
 * keeps its moves for the session (`auto: false`). `undefined` when the turn is not the step's. */
export async function afterTurn(ports: Ports, id: string, now: Now = async () => 0): Promise<Moved | undefined> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const state = saved?.state ?? emptyState()
  const flow = effectiveFlow(config, state, saved?.snapshot)
  if (saved === undefined || flow === undefined || state.done === true || state.step === undefined) return undefined
  const found = Object.entries(saved.agents ?? {}).find(([, agent]) => agent.id === id && agent.run === state.run)
  if (found === undefined) return undefined
  const [name, agent] = found
  const { busy: _, back, ...rested } = { ...agent, turns: (agent.turns ?? 0) + 1 }
  /** The agent's turn is over, whatever comes of it; `again` sends it back, once. */
  const rest = (next: FlowState = state, again = false, from: Saved = saved) => ports.save({ ...from, state: next, agents: { ...saved.agents, [name]: again ? { ...rested, busy: true, back: true } : rested } })
  const stays = async (moved: Moved) => ((await rest()) ? moved : { from: name, held: OVERTAKEN.say })

  if (base(name) !== worker(flow, state.step)) return (await rest(), undefined)
  if (state.paused !== undefined) return stays({ from: name, held: 'the flow is paused; `resume` lets it go on' })
  if ((flow[state.step]?.auto ?? (config.agents as { auto?: unknown } | undefined)?.auto) !== true) return (await rest(), undefined)
  const judged = await judge(state, flow, await probeOf(ports, saved, state, flow))
  if (judged.holds === undefined) {
    const held = `no exit of step "${state.step}" holds yet:\n${lacksText(judged.lacks) || '- (the step has none)'}`
    if (back === true) return stays({ from: name, held })
    return (await rest(state, true)) ? { from: name, held, again: true } : { from: name, held: OVERTAKEN.say }
  }
  const to = judged.holds
  const finds = tally(saved.finds, (await ports.items?.()) ?? [], to)
  const next = advance(state, config, flow, { verb: 'step', arg: to }, finds.fresh)
  if ('error' in next) {
    if (next.spent !== true) return stays({ from: name, held: next.error })
    return (await rest({ ...state, paused: await now() })) ? { from: name, held: spentSay(next.error, state) } : { from: name, held: OVERTAKEN.say }
  }
  if (flow[to]?.ask === true) return stays({ from: name, held: `step "${to}" is entered only with the person's consent: ask them, then \`step ${to}\`` })
  const left = await leave(ports, saved, next.state)
  if ('held' in left) return stays({ from: name, held: left.held })
  if (!(await rest(next.state, false, { ...left.saved, finds }))) return (await unhoused(ports, saved, left.saved), { from: name, held: OVERTAKEN.say })
  return { from: name, to, done: next.state.done === true, say: `${entered(next.state, flow)}${left.say}` }
}

/** The session ended a turn. A started flow ends at `end`, not wherever a turn ran out: with no
 * agent of the run at work, the session is told what the run waits for. Once for each state of
 * the run, so that a session with nothing left to do is not kept awake. */
export async function idle(ports: Ports): Promise<string | undefined> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const state = saved?.state ?? emptyState()
  const flow = effectiveFlow(config, state, saved?.snapshot)
  if (saved === undefined || flow === undefined || state.done === true || state.step === undefined) return undefined
  const mine = Object.values(saved.agents ?? {}).filter(agent => agent.run === state.run)
  if (mine.some(agent => agent.busy === true)) return undefined
  const key = JSON.stringify([state.run, state.step, state.entries, state.paused, mine.map(agent => agent.turns ?? 0)])
  if (saved.nudged === key || !(await ports.save({ ...saved, nudged: key }))) return undefined
  const at = `Flow "${state.flow}" is ${state.paused === undefined ? 'at' : 'paused at'} step "${state.step}", not at \`end\`.`
  if (state.paused !== undefined) return `${at} Say why it is paused and what it waits for; \`resume\` lets it go on.`
  const judged = await judge(state, flow, await probeOf(ports, saved, state, flow))
  const next = judged.holds === undefined ? `No exit holds yet:\n${lacksText(judged.lacks) || '- (the step has none)'}` : `Its exit now: \`step ${judged.holds}\`.`
  return `${at} ${next}\nIf it cannot go on, \`pause\` it and say why.`
}

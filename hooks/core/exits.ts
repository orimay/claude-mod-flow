import { target, type Cond, type Flow, type Next } from './config'
import { options, type FlowState } from './steps'

/** One successful tool call of an agent, as the caller read it from the agent's conversation. */
export type Call = {
  name: string
  /** Its input as JSON text, cut where it grows long: what a `call` condition is matched on. */
  said: string
  /** The command line, when the call ran one. */
  line?: string
  /** The call changed a file of the work (not the flow's own bookkeeping). */
  edits?: boolean
}

/** What judging needs from outside: who works the step, what they did, and how a check runs. */
export type Probe = {
  /** The step's worker: the agents `<who>-<n>` work it. */
  who: string
  /** The successful calls of each of those agents in this run, in order. */
  turns: Call[][]
  /** Runs a `check` command where the run's work is. */
  check: (command: string) => Promise<{ status: number | null; stdout: string }>
  /** What holds every exit of the step, found by the caller: a missing `instructions` file, a
   * workspace recipe nobody studied. */
  held: string[]
}

export type Exits = {
  open: Next[]
  /** The first exit whose conditions hold: the only one a transition may take. */
  holds?: string
  /** What each exit judged before it lacks. */
  lacks: { id: string; unmet: string[] }[]
}

/** What the step tells its agent to read (`read`) and no call of it names: read at any time of
 * the run counts, since what was read before the work is what the work was done by. */
function unread(flow: Flow, id: string, probe: Probe): string[] {
  const wanted = (flow[id]?.read as string[] | undefined) ?? []
  const said = probe.turns.flat().map(c => c.said)
  return wanted.filter(path => !said.some(s => s.includes(path))).map(path => `${path} was not read by ${probe.who}-1 (\`read\` of step "${id}")`)
}

/** The conditions the step does not meet. `command` and `call` are judged on its agents' own
 * calls after their last edit: evidence older than the last change proves the previous state. */
export async function unmet(conds: Cond[], probe: Probe): Promise<string[]> {
  const runs = probe.turns.map(calls => calls.slice(calls.findLastIndex(c => c.edits === true) + 1))
  const missing: string[] = []
  for (const need of conds) {
    if ('check' in need) {
      const r = await probe.check(need.check)
      if (r.status !== 0) missing.push(`\`${need.check}\` ${r.status === null ? 'could not run' : `exited ${r.status}`}${r.stdout.trim() === '' ? '' : `:\n${r.stdout.trim()}`}`)
      continue
    }
    const met = runs.some(calls =>
      calls.some(c => ('call' in need ? new RegExp(need.call).test(`${c.name} ${c.said}`) : c.line !== undefined && new RegExp(need.command).test(c.line))),
    )
    if (!met) missing.push(`${JSON.stringify(need)}: no such successful call by ${probe.who}-1 after its last edit`)
  }
  return missing
}

/** Judge the exits of the step the flow stands on, in the order written. */
export async function judge(state: FlowState, flow: Flow, probe: Probe): Promise<Exits> {
  const open = options(state, flow)
  const lacks: Exits['lacks'] = []
  const first = [...probe.held, ...unread(flow, state.step ?? '', probe)]
  for (const next of open) {
    const { id, when } = target(next)
    const missing = [...first, ...(await unmet(when, probe))]
    if (missing.length === 0) return { open, holds: id, lacks }
    lacks.push({ id, unmet: missing })
  }
  return { open, lacks }
}

export const lacksText = (lacks: Exits['lacks']) => lacks.map(l => `- ${l.id}: ${l.unmet.join('; ')}`).join('\n')

/** Why exit `id` cannot be taken now, when `id` is one of the exits. */
export async function exitRefusal(state: FlowState, flow: Flow, id: string, probe: Probe): Promise<string | undefined> {
  const judged = await judge(state, flow, probe)
  if (judged.holds === id || !judged.open.some(n => target(n).id === id)) return undefined
  if (judged.holds === undefined) return `no exit of step "${state.step}" holds yet:\n${lacksText(judged.lacks)}`
  const own = judged.lacks.find(l => l.id === id)
  return own === undefined
    ? `"${id}" is not the exit now: "${judged.holds}" comes before it and its condition holds. \`step ${judged.holds}\`.`
    : `"${id}" does not hold:\n${lacksText([own])}\nThe exit that holds is "${judged.holds}": \`step ${judged.holds}\`.`
}

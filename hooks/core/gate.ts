import { worker, type Flow, type Step } from './config'
import type { Ports, Saved } from './run'
import { effectiveFlow, emptyState } from './steps'

/** Where paths are read from: the project, and the person's home. */
export type Place = { root: string; home: string }

/** A tool call about to run: whose it is (absent: the session's), and the file it would change. */
export type Asked = { agentId?: string; tool: string; file?: string }

/** `path` from `base`, with `~/`, `.` and `..` worked out. */
export function absolute(place: Place, path: string): string {
  const from = path.startsWith('~/') ? `${place.home}/${path.slice(2)}` : path.startsWith('/') ? path : `${place.root}/${path}`
  const parts: string[] = []
  for (const part of from.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '' && part !== '.') parts.push(part)
  }
  return `/${parts.join('/')}`
}

/** Where the workspaces of runs are kept: outside every project, so no project's tools see them. */
export const wsHome = (home: string) => `${home}/.claude/flow/ws`

/** The flow's own records and config, the person's and the project's: anyone writes them. The
 * files of a workspace are work, though they lie under the person's `.claude`. */
export const isBookkeeping = (place: Place, abs: string) => (abs.startsWith(`${place.home}/.claude/`) && !abs.startsWith(`${wsHome(place.home)}/`)) || abs.startsWith(`${place.root}/.claude/`)

const plain = (text: string) => text.replace(/[.+^${}()|[\]\\]/g, '\\$&')

const glob = (pattern: string) =>
  new RegExp(
    `^${pattern
      .split(/(\*\*\/|\*\*|\*|\?|\{[^{}/]*\})/)
      .map(piece =>
        piece === '**/' ? '(?:.*/)?' : piece === '**' ? '.*' : piece === '*' ? '[^/]*' : piece === '?' ? '[^/]' : /^\{.*\}$/.test(piece) ? `(?:${piece.slice(1, -1).split(',').map(plain).join('|')})` : plain(piece),
      )
      .join('')}$`,
  )

/** A pattern is read from the project; one with no root of its own also floats, since a
 * workspace outside the project has no path from the project's root. */
export function mayWrite(place: Place, abs: string, globs: string[]): boolean {
  if (isBookkeeping(place, abs)) return true
  return globs.some(g => {
    const own = g.startsWith('/') || g.startsWith('~/')
    return glob(absolute(place, g)).test(abs) || (!own && glob(`**/${g}`).test(abs))
  })
}

/** The step an agent of the run works: the one the run stands on when it is that step's worker,
 * else the step it is named after. */
export function stepOf(saved: Saved | undefined, flow: Flow, agentId: string): { name: string; id: string; step: Step | undefined } | undefined {
  const state = saved?.state
  const name = Object.entries(saved?.agents ?? {}).find(([, agent]) => agent.id === agentId && agent.run === state?.run)?.[0]
  if (name === undefined || state?.step === undefined) return undefined
  const named = name.replace(/-\d+$/, '')
  const id = worker(flow, state.step) === named ? state.step : named
  return { name, id, step: flow[id] }
}

/** Why the call is refused, when the run refuses it: a step's agent keeps to its step's `deny`
 * and `write`, and the session leaves the work to the step's agent. With no live run the session
 * starts a flow before it edits the work (`entry`); `projects` are those the folder lists. */
export async function gateRefusal(ports: Ports, place: Place, asked: Asked, projects: string[] = []): Promise<string | undefined> {
  const [saved, config] = [await ports.load(), await ports.config()]
  const state = saved?.state ?? emptyState()
  const flow = effectiveFlow(config, state, saved?.snapshot)
  const abs = asked.file === undefined ? undefined : absolute(place, asked.file)
  if (flow === undefined || state.done === true || state.step === undefined) {
    const entry = config.entry as { say?: string; in?: string } | null | undefined
    if (asked.agentId !== undefined || abs === undefined || entry?.say === undefined) return undefined
    // The flow's own files, and files of no project (a scratchpad, the person's notes), stay free.
    if (isBookkeeping(place, abs) || !abs.startsWith(`${place.root}/`)) return undefined
    const into = projects.length === 0 ? '' : (entry.in ?? '').replace('{projects}', projects.join(', '))
    return entry.say.replace('{flows}', Object.keys(config.flows ?? {}).join(', ') || 'none').replace('{in}', into)
  }

  if (asked.agentId === undefined) {
    if (state.paused !== undefined || abs === undefined || isBookkeeping(place, abs)) return undefined
    return `flow "${state.flow}" is at step "${state.step}", and a step is worked by its agent: \`agent\` with what to do. The session only relays and takes the exits.`
  }

  const mine = stepOf(saved, flow, asked.agentId)
  if (mine === undefined) return undefined
  const { id, step } = mine
  const deny = (step?.deny as string[] | undefined) ?? []
  if (deny.some(d => new RegExp(`^(?:${d})$`).test(asked.tool))) return `step "${id}" refuses ${asked.tool} to its agent (\`deny\`): report what you found instead`
  const write = step?.write as string[] | undefined
  if (abs !== undefined && write !== undefined && !mayWrite(place, abs, write))
    return `the agent of step "${id}" writes only ${write.join(', ')} (\`write\`), and ${asked.file} is none of them. Show what is wrong with a file you may write (a test, a probe) and report it; the work itself is another step's to change.`
  return undefined
}

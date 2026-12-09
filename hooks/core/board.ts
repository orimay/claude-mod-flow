/** What the person sees of the work without asking: the run, the queue and the questions parked
 * for them, as one value the pane and the band above the prompt both draw. */
import type { Board, Run } from '../../types'
import { openOf } from './questions'
import { parseQueue } from './queue'

export function boardOf(run: Run | null, queue: string, questions: string, error?: string): Board {
  return {
    run,
    items: parseQueue(queue).map(item => ({ line: item.line + 1, text: item.ac?.text ?? item.text, state: item.mark === 'x' ? 'done' : item.waits.length > 0 || item.mark === '?' ? 'waits' : 'open', isAc: item.ac !== undefined })),
    questions: openOf(questions).map(q => ({ id: q.id, text: q.text })),
    ...(error === undefined ? {} : { error }),
  }
}

/** The board as the band leads with it: the flow and its step, whether it is paused, and the
 * counts; nothing when there is no run, nothing open and nothing asked. */
export type Summary = { lead?: string; isPaused: boolean; counts: string[] }

export function summary({ run, items, questions }: Board): Summary | undefined {
  const acs = items.filter(i => i.isAc)
  const open = items.filter(i => !i.isAc && i.state !== 'done').length
  const isLeft = acs.some(i => i.state !== 'done') || open > 0
  const counts = [
    ...(run?.agents ?? []).filter(a => a.isBusy).map(a => `${a.name} working`),
    acs.length > 0 && isLeft ? `ACs ${acs.filter(i => i.state === 'done').length}/${acs.length}` : undefined,
    open > 0 ? `${open} open` : undefined,
    questions.length > 0 ? `${questions.length} question${questions.length === 1 ? '' : 's'}` : undefined,
  ].filter(p => p !== undefined)
  if (run === null && counts.length === 0) return undefined
  return { ...(run === null ? {} : { lead: `${run.flow} › ${run.step}` }), isPaused: run?.isPaused === true, counts }
}

/** The board in one line, or nothing when there is no run, nothing open and nothing asked. */
export function glance(board: Board): string | undefined {
  const s = summary(board)
  if (s === undefined) return undefined
  return [s.lead === undefined ? undefined : `flow ${s.lead}${s.isPaused ? ' (paused)' : ''}`, ...s.counts].filter(p => p !== undefined).join(' · ')
}

/** The queue as the pane lists it: what is left, then the latest `keep` done; `more` counts the
 * done ones left out, so a long history does not bury the work. */
export function folded(items: Board['items'], keep: number): { rows: Board['items']; more: number } {
  const done = items.filter(i => i.state === 'done')
  return { rows: [...items.filter(i => i.state !== 'done'), ...done.slice(-keep)], more: Math.max(0, done.length - keep) }
}

const LEAD = /^(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+|cd\s+(?:"[^"]*"|'[^']*'|\S+)\s*(?:&&|;)\s*)/

/** A last call as the board shows it: the command itself, without the assignments and the
 * `cd … &&` before it. */
export function readable(call: string): string {
  let rest = call.trim()
  for (let cut = rest.replace(LEAD, ''); cut !== rest; cut = rest.replace(LEAD, '')) rest = cut
  return rest
}

/** Which open item each agent works: the one its latest `prove` or `red` named, by line or text. */
export function inWork(items: Board['items'], agents: Run['agents']): Map<number, string> {
  const at = new Map<number, string>()
  for (const agent of agents) {
    const item = agent.ac === undefined ? undefined : items.find(i => i.state !== 'done' && (String(i.line) === agent.ac || i.text.includes(agent.ac ?? '')))
    if (item !== undefined) at.set(item.line, agent.name)
  }
  return at
}

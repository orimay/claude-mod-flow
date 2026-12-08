/** What the person sees of the work without asking: the run, the queue and the questions parked
 * for them, as one value the pane and the band above the prompt both draw. */
import type { Board, Run } from '../../types'
import { openOf } from './questions'
import { parseQueue } from './queue'

export function boardOf(run: Run | null, queue: string, questions: string): Board {
  return {
    run,
    items: parseQueue(queue).map(item => ({ text: item.ac?.text ?? item.text, state: item.mark === 'x' ? 'done' : item.waits.length > 0 || item.mark === '?' ? 'waits' : 'open', isAc: item.ac !== undefined })),
    questions: openOf(questions).map(q => ({ id: q.id, text: q.text })),
  }
}

/** The board in one line, or nothing when there is no run, nothing open and nothing asked. */
export function glance({ run, items, questions }: Board): string | undefined {
  const acs = items.filter(i => i.isAc)
  const open = items.filter(i => !i.isAc && i.state !== 'done').length
  const isLeft = acs.some(i => i.state !== 'done') || open > 0
  const parts = [
    run === null ? undefined : `flow ${run.flow} › ${run.step}${run.isPaused ? ' (paused)' : ''}`,
    ...(run?.agents ?? []).filter(a => a.isBusy).map(a => `${a.name} working`),
    acs.length > 0 && isLeft ? `ACs ${acs.filter(i => i.state === 'done').length}/${acs.length}` : undefined,
    open > 0 ? `${open} open` : undefined,
    questions.length > 0 ? `${questions.length} question${questions.length === 1 ? '' : 's'}` : undefined,
  ].filter(p => p !== undefined)
  return parts.length === 0 ? undefined : parts.join(' · ')
}

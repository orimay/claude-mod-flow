import type { Config, Flow } from './config'
import { absolute, type Place } from './gate'
import { parseQuestions } from './questions'

/** `{name}` in a guard's text, filled from `values`. */
export const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole)

/** The step has no `instructions` file: what its agent learned of how this project does the step
 * is written down before the step is left, so the next agent does not relearn it. The refusal is
 * `guards.instructions`; with none, steps are left on their prompts alone. */
export async function unwritten(config: Config, flow: Flow, id: string, place: Place, exists: (path: string) => Promise<boolean>): Promise<string[]> {
  const guard = (config.guards as { instructions?: unknown } | undefined)?.instructions
  const step = flow[id]
  if (typeof guard !== 'string' || step === undefined) return []
  if (step.instructions !== undefined && (await exists(absolute(place, step.instructions)))) return []
  return [fill(guard, { step: id, path: step.instructions ?? `.claude/flow/steps/${id}.md` })]
}

/** The person's latest answer in this session asks something back: the step waits on a reply to
 * it. The refusal is `guards.follow`. An old run's answer does not hold a later one. */
export function unreplied(config: Config, questions: string, session: string): string[] {
  const guard = (config.guards as { follow?: unknown } | undefined)?.follow
  if (typeof guard !== 'string') return []
  const last = parseQuestions(questions).filter(q => q.answer !== undefined && q.session === session).at(-1)
  if (last?.answer === undefined || !last.answer.trim().endsWith('?')) return []
  return [fill(guard, { id: String(last.id), answer: last.answer })]
}

/** A flow config that no longer fits its project: what is wrong with a layer, and what the
 * project's own layer holds that nothing uses any more. Whoever reads it repairs it. */
import { type Config, type Flow, type Next, target } from './config'

/** Where the step instructions of a project are kept. */
export const STEPS_DIR = '.claude/flow/steps'

/** The steps of `flow` an exit leads to from `start`, the continuations it carries included. */
function reachable(flow: Flow): Set<string> {
  const seen = new Set<string>()
  const walk = (next: Next[]) => {
    for (const n of next) {
      const { id, follow } = target(n)
      walk(follow ?? [])
      enter(id)
    }
  }
  function enter(id: string): void {
    const step = flow[id]
    if (seen.has(id) || step === undefined) return
    seen.add(id)
    walk(step.then ?? [])
    if (step.agent !== undefined) enter(step.agent)
  }
  enter('start')
  return seen
}

/** What to repair, with how (`agents.repair`), or undefined when the config fits. `own` is the
 * project's own layer: only what it wrote is its to remove. `files` are the names in `STEPS_DIR`. */
export function unfit(config: Config, own: Config | undefined, errors: string[], files: string[]): string | undefined {
  const found = [...errors]
  for (const [name, steps] of Object.entries(own?.flows ?? {})) {
    const flow = config.flows?.[name]
    if (flow === undefined) continue
    const used = reachable(flow)
    for (const id of Object.keys(steps ?? {})) if (!used.has(id)) found.push(`flows.${name}.${id}: no exit leads to it`)
  }
  const named = new Set(Object.values(config.flows ?? {}).flatMap(flow => Object.values(flow).map(step => step.instructions)))
  for (const file of files) if (file.endsWith('.md') && !named.has(`${STEPS_DIR}/${file}`)) found.push(`${STEPS_DIR}/${file}: no step names it as its instructions`)
  if (found.length === 0) return undefined
  const repair = (config.agents as { repair?: string } | undefined)?.repair
  return ['The flow config no longer fits:', ...found.map(f => `- ${f}`), ...(repair === undefined ? [] : [repair])].join('\n')
}

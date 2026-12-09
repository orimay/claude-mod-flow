import type { Run } from '../types'
import type { Saved } from './core/run'

/** The flow tools whose `ac` input names the AC an agent works. */
const NAMES_AC = /__(?:prove|red)$/

/** What is drawn of a saved run; nothing once it is at its end. */
export function mirror(saved: Saved): Run | null {
  const { state } = saved
  if (state.flow === undefined || state.step === undefined || state.done === true) return null
  const flow = saved.snapshot ?? {}
  const steps = Object.keys(flow)
  const stepOf = (name: string) => steps.find(id => (flow[id]?.agent ?? id) === name.replace(/-\d+$/, ''))
  const agents = Object.entries(saved.agents ?? {})
    .filter(([, agent]) => agent.run === state.run)
    .map(([name, agent]) => {
      const call = agent.calls.at(-1)
      const last = (call?.line ?? call?.name)?.replace(/\s+/g, ' ').slice(0, 60)
      const named = agent.calls.findLast(c => NAMES_AC.test(c.name))
      const ac = named === undefined ? undefined : acOf(named.said)
      const step = stepOf(name)
      const doing = agent.asked?.split('\n')[0]?.trim()
      return {
        name,
        ...(step === undefined ? {} : { step }),
        isBusy: agent.busy === true,
        turns: agent.turns ?? 0,
        ...(last === undefined ? {} : { last }),
        ...(doing === undefined || doing === '' ? {} : { doing }),
        ...(ac === undefined ? {} : { ac }),
      }
    })
  const request = Object.entries(saved.agents ?? {}).find(([name, agent]) => agent.run === state.run && stepOf(name) === steps[0])?.[1].asked
  return {
    flow: state.flow,
    step: state.step,
    steps,
    isPaused: state.paused !== undefined,
    ...(request === undefined ? {} : { request }),
    about: Object.fromEntries(steps.map(id => [id, typeof flow[id]?.description === 'string' ? flow[id].description : (/^.*?[.!?](?=\s|$)/s.exec(flow[id]?.prompt ?? '')?.[0] ?? flow[id]?.prompt ?? '')])),
    ...(saved.failed === undefined ? {} : { failed: saved.failed }),
    agents,
  }
}

const acOf = (said: string): string | undefined => {
  try {
    const ac = (JSON.parse(said) as { ac?: unknown }).ac
    return typeof ac === 'string' || typeof ac === 'number' ? String(ac) : undefined
  } catch {
    return undefined
  }
}

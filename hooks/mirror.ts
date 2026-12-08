import type { Run } from '../types'
import type { Saved } from './core/run'

/** What is drawn of a saved run; nothing once it is at its end. */
export function mirror(saved: Saved): Run | null {
  const { state } = saved
  if (state.flow === undefined || state.step === undefined || state.done === true) return null
  return {
    flow: state.flow,
    step: state.step,
    steps: Object.keys(saved.snapshot ?? {}),
    isPaused: state.paused !== undefined,
    agents: Object.entries(saved.agents ?? {})
      .filter(([, agent]) => agent.run === state.run)
      .map(([name, agent]) => {
        const call = agent.calls.at(-1)
        const last = (call?.line ?? call?.name)?.replace(/\s+/g, ' ').slice(0, 60)
        return { name, isBusy: agent.busy === true, turns: agent.turns ?? 0, ...(last === undefined ? {} : { last }) }
      }),
  }
}

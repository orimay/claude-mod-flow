/** Long commands run in the background, so none holds whoever runs it. Nothing is listed as long:
 * every foreground command is timed, and one that took long before is refused there. */
import { parseBranches, stripHeredocs, textOf, type ShellConfig } from './shell'

export type Slot = { fore: number; say: string }
/** Command → the seconds its last runs took. */
export type Timings = Record<string, number[]>

/** What a command line runs, wherever it runs it: its branches without `cd`. */
export function keyOf(cmd: string, sh: ShellConfig): string {
  return parseBranches(stripHeredocs(cmd))
    .map(b => textOf(b, sh))
    .filter(t => t !== '' && !/^cd( |$)/.test(t))
    .join(' && ')
}

/** The same command with other arguments: the first two words of each branch. */
const family = (key: string) => `~${key.split(' && ').map(t => t.split(' ').slice(0, 2).join(' ')).join(' && ')}`

/** Keeps the last five times of a command, under itself and under its family. */
export function record(timings: Timings, key: string, seconds: number): Timings {
  if (key === '') return timings
  const out = { ...timings }
  for (const k of new Set([key, family(key)])) out[k] = [...(out[k] ?? []), Math.round(seconds * 10) / 10].slice(-5)
  return out
}

/** How long a command usually takes: the median of its own past runs, else of its family's. */
export function expected(timings: Timings, key: string): number | undefined {
  const times = timings[key] ?? timings[family(key)]
  return times === undefined || times.length === 0 ? undefined : [...times].sort((a, b) => a - b)[Math.floor((times.length - 1) / 2)]
}

/** Why a command may not run in the foreground: it took `fore` seconds or more before. */
export function slotReason(slot: Slot | undefined, timings: Timings, key: string, background: boolean): string | undefined {
  if (slot === undefined || background || key === '') return undefined
  const usual = expected(timings, key)
  return usual === undefined || usual < slot.fore ? undefined : slot.say.replaceAll('{key}', key).replaceAll('{seconds}', String(usual))
}

/** What the session is told as its context fills: data, so a project words and places its own levels. */
export type Advice = { advise?: Record<string, { at: number; say: string; reflect?: boolean }>; reflect?: string }

/** The fullest level `percent` passed and nobody said yet, with the learn pass where the level asks
 * for it; `said` is every level passed, so each is said once. A context below every level (fresh,
 * or compacted) starts over; no reading says nothing and forgets nothing. */
export function advise(context: Advice | undefined, percent: number | undefined, said: string[]): { say?: string; said: string[] } {
  if (percent === undefined) return { said }
  const passed = Object.entries(context?.advise ?? {})
    .filter(([, level]) => percent >= level.at * 100)
    .sort(([, a], [, b]) => a.at - b.at)
  const fresh = passed.filter(([name]) => !said.includes(name)).at(-1)?.[1]
  const names = passed.map(([name]) => name)
  if (fresh === undefined) return { said: names }
  return { say: fresh.reflect === true && context?.reflect !== undefined ? `${fresh.say}\n${context.reflect}` : fresh.say, said: names }
}

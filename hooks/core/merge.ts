/** A three-way merge of text by lines: both sides' changes against their common base, kept
 * together when they touch different lines; where they touch the same ones, the overlap. */

interface Hunk {
  /** The base lines [from, to) this side replaced, and what it put there. */
  from: number
  to: number
  lines: string[]
}

export interface Overlap {
  /** 1-based base lines both sides changed, and what each put there. */
  from: number
  to: number
  ours: string[]
  theirs: string[]
}

const split = (text: string) => (text === '' ? [] : text.split(/(?<=\n)/))

/** The base lines a side replaced, in order. Past this size the whole file is one change. */
function hunks(base: string[], side: string[]): Hunk[] {
  const n = base.length
  const m = side.length
  if (n * m > 25_000_000) return [{ from: 0, to: n, lines: side }]
  // Longest common subsequence, from the ends.
  const len = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i]![j] = base[i] === side[j] ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!)
  const out: Hunk[] = []
  let i = 0
  let j = 0
  let open: Hunk | undefined
  while (i < n || j < m) {
    if (i < n && j < m && base[i] === side[j]) {
      if (open) out.push(open)
      open = undefined
      i++
      j++
      continue
    }
    open ??= { from: i, to: i, lines: [] }
    if (j < m && (i === n || len[i]![j + 1]! >= len[i + 1]![j]!)) open.lines.push(side[j++]!)
    else open.to = ++i
  }
  if (open) out.push(open)
  return out
}

/** The merged text, or the overlaps that keep it from being one. */
export function merge3(base: string, ours: string, theirs: string): { text: string } | { overlaps: Overlap[] } {
  const b = split(base)
  const all = [...hunks(b, split(ours)).map(h => ({ ...h, side: 0 })), ...hunks(b, split(theirs)).map(h => ({ ...h, side: 1 }))].sort((x, y) => x.from - y.from || x.to - y.to)
  const out: string[] = []
  const overlaps: Overlap[] = []
  let at = 0
  for (let k = 0; k < all.length; ) {
    // The changes that meet: one side's hunks never do (a common line is between them), so what
    // meets here is both sides at one place.
    const group = [all[k++]!]
    let to = group[0]!.to
    while (k < all.length && all[k]!.from <= to) {
      to = Math.max(to, all[k]!.to)
      group.push(all[k++]!)
    }
    const from = group[0]!.from
    out.push(...b.slice(at, from))
    at = to
    const [ours, theirs] = [group.filter(g => g.side === 0), group.filter(g => g.side === 1)]
    // One side alone changed here, or both made the very same change.
    const one = ours.length === 0 ? theirs : theirs.length === 0 ? ours : undefined
    const [a, b2] = [ours[0], theirs[0]]
    const same = ours.length === 1 && theirs.length === 1 && a!.from === b2!.from && a!.to === b2!.to && a!.lines.join('') === b2!.lines.join('')
    if (one !== undefined || same) {
      const own = one ?? ours
      let pos = from
      for (const h of own) {
        out.push(...b.slice(pos, h.from), ...h.lines)
        pos = h.to
      }
      out.push(...b.slice(pos, to))
      continue
    }
    // Each side's text of the whole range.
    const text = (hs: typeof group) => {
      const r: string[] = []
      let pos = from
      for (const h of hs) {
        r.push(...b.slice(pos, h.from), ...h.lines)
        pos = h.to
      }
      return [...r, ...b.slice(pos, to)]
    }
    overlaps.push({ from: from + 1, to, ours: text(ours), theirs: text(theirs) })
  }
  out.push(...b.slice(at))
  return overlaps.length > 0 ? { overlaps } : { text: out.join('') }
}

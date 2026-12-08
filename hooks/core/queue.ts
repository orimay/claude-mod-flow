/** The work queue, as text: every function takes the file's text and answers the new text, so
 * the caller writes it with the version it read and two sessions never overwrite each other.
 * An AC is an item `- [ ] AC: <text> :: <check command>`; proving it ticks it and appends the
 * receipt. An AC with no check yet stays open until it has one. */
export type Item = {
  /** Index into the text's lines. */
  line: number
  mark: ' ' | 'x' | '?'
  text: string
  ac?: { text: string; cmd: string; receipt?: string }
  /** The questions it waits on: the indented `- [?] Q<n>: …` lines under it not yet `[x]`.
   * While there is one, the item is not worked. */
  waits: number[]
}

const ITEM = /^- \[( |x|\?)\] (.*)$/
const AC = /^AC: (.*?)(?: :: (.*?))?(?: evidence: (\S+\.json)\b.*)?$/
const BLOCKER = /^\s+- \[( |x|\?)\] Q(\d+): /

export function parseQueue(text: string): Item[] {
  const items: Item[] = []
  text.split('\n').forEach((raw, line) => {
    const m = ITEM.exec(raw)
    if (m === null) {
      const b = BLOCKER.exec(raw)
      if (b !== null && b[1] !== 'x') items.at(-1)?.waits.push(Number(b[2]))
      return
    }
    const text = m[2] ?? ''
    const ac = AC.exec(text)
    items.push({ line, mark: m[1] as Item['mark'], text, ac: ac === null ? undefined : { text: ac[1] ?? '', cmd: ac[2] ?? '', receipt: ac[3] }, waits: [] })
  })
  return items
}

/** A line that holds a second AC: a hand edit ate the line break, and what it reads as is neither. */
export const twoAcs = (item: Item): string | undefined =>
  / - \[.\] AC: /.test(item.text) ? `two ACs on line ${item.line + 1} of the queue: a line break was lost. Put each on its own line, as it was` : undefined

/** An open item added at the end. */
export const appendItem = (queue: string, text: string): string =>
  `${queue}${queue === '' || queue.endsWith('\n') ? '' : '\n'}- [ ] ${text.replace(/\s*\n\s*/g, ' ')}\n`

const setLine = (queue: string, line: number, text: string): string => {
  const lines = queue.split('\n')
  lines[line] = text
  return lines.join('\n')
}

/** The AC with this text ticked where it stands now: a check runs for minutes, and the queue
 * may have changed under it. `undefined` when the AC is no longer there. */
export function tickAc(queue: string, text: string, line: string): string | undefined {
  const at = parseQueue(queue).find(i => i.ac?.text === text)?.line
  return at === undefined ? undefined : setLine(queue, at, line)
}

/** A flow ended: the ACs it ticked with a receipt are settled. They stay as done work and are
 * no longer ACs, so edits made after the flow do not ask for their proof again. */
export function settle(queue: string): string {
  const lines = queue.split('\n')
  for (const item of parseQueue(queue)) if (item.mark === 'x' && item.ac?.receipt !== undefined) lines[item.line] = (lines[item.line] ?? '').replace('] AC: ', '] Done: ')
  return lines.join('\n')
}

const setMark = (line: string | undefined, mark: string) => (line ?? '').replace(/\[.\]/, `[${mark}]`)

/** The one item `which` names: its line number in the queue, or a part of its text. */
export function findItem(queue: string, which: string): Item | { say: string } {
  const all = parseQueue(queue)
  const matches = all.filter(i => String(i.line + 1) === which || i.text.includes(which))
  const [only] = matches
  if (only !== undefined && matches.length === 1) return only
  return { say: `${matches.length === 0 ? 'no' : 'more than one'} item matches "${which}":\n${all.map(i => `${i.line + 1}: [${i.mark}] ${i.text}`).join('\n') || '(empty)'}` }
}

/** Question `id` made a blocker of `item`: the item is marked `[?]` and gets the question under it. */
export function block(queue: string, item: Item, id: number, text: string): string {
  const lines = queue.split('\n')
  lines[item.line] = setMark(lines[item.line], '?')
  let at = item.line + 1
  while (at < lines.length && /^\s+\S/.test(lines[at] ?? '')) at++
  lines.splice(at, 0, `  - [?] Q${id}: ${text}`)
  return lines.join('\n')
}

/** The first unticked blocker `id` ticked with its answer. The item it blocked is open again once
 * nothing else blocks it. `undefined` when no unticked blocker has that id. */
export function unblock(queue: string, id: number, answer: string): { queue: string; item?: { text: string; waits: number[] } } | undefined {
  const lines = queue.split('\n')
  const at = lines.findIndex(l => {
    const blocker = BLOCKER.exec(l)
    return blocker?.[2] === String(id) && blocker[1] !== 'x'
  })
  if (at < 0) return undefined
  lines[at] = `${setMark(lines[at], 'x').replace(/ A: .*$/, '')} A: ${answer}`
  const item = parseQueue(lines.join('\n')).findLast(i => i.line < at)
  if (item !== undefined && item.waits.length === 0 && item.mark === '?') lines[item.line] = setMark(lines[item.line], ' ')
  return { queue: lines.join('\n'), item: item === undefined ? undefined : { text: item.ac?.text ?? item.text, waits: item.waits } }
}

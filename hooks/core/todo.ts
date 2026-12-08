import { parseQueue } from './queue'
import { re } from './shell'

/** How a tool keeps a task list: the input holding the list (absent: the input is the one
 * entry), the field or fields of an entry's text, the field of its status, the status that
 * claims it done. One that changes an entry names it by `id` and removes it with the status
 * `gone`; one that adds an entry has its id read from the tool's answer by `made`. */
export type TodoShape = { list?: string; text: string | string[]; status?: string; done?: string; id?: string; gone?: string; made?: string }

export type Entry = { id: string; text: string; done: boolean }

type Input = Record<string, unknown>

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()
const covers = (entry: string, texts: string[]) => texts.some(t => plain(entry).includes(plain(t)))
const shapeOf = (shapes: Record<string, TodoShape>, name: string) => (Object.hasOwn(shapes, name) ? shapes[name] : undefined)

/** The entries a call carries: each with its text and whether it is claimed done. */
function entriesOf(shape: TodoShape, input: Input): { text: string; done: boolean }[] {
  const list = shape.list === undefined ? [input] : input[shape.list]
  if (!Array.isArray(list)) return []
  return (list as Input[]).filter(Boolean).map(entry => ({
    text: [shape.text]
      .flat()
      .map(f => String(entry[f] ?? ''))
      .join(' '),
    done: shape.status !== undefined && entry[shape.status] === shape.done,
  }))
}

/** The list after a call that went through; the same list when the call keeps none. */
export function noted(list: Entry[], shapes: Record<string, TodoShape>, call: { name: string; input: Input; out?: string; id?: string }): Entry[] {
  const shape = shapeOf(shapes, call.name)
  if (shape === undefined) return list
  const entries = entriesOf(shape, call.input)
  if (shape.list !== undefined) return entries.map((e, i) => ({ id: String(i), ...e }))
  const [first] = entries
  if (first === undefined) return list
  if (shape.id === undefined) return [...list, { id: (shape.made === undefined ? undefined : re(shape.made).exec(call.out ?? '')?.[1]) ?? call.id ?? String(list.length), ...first }]
  const at = list.findIndex(e => e.id === String(call.input[shape.id ?? '']))
  const was = list[at]
  if (was === undefined) return list
  const status = shape.status === undefined ? undefined : call.input[shape.status]
  if (status !== undefined && status === shape.gone) return list.toSpliced(at, 1)
  const hasText = [shape.text].flat().some(f => call.input[f] !== undefined)
  return list.with(at, { id: was.id, text: hasText ? first.text : was.text, done: status === undefined ? was.done : first.done })
}

/** The texts a call newly claims done: a list sent whole repeats what was done before. */
export function claimed(shapes: Record<string, TodoShape>, name: string, input: Input, was: Entry[]): string[] {
  if (shapeOf(shapes, name) === undefined) return []
  const after = noted(was, shapes, { name, input })
  return after.filter(e => e.done && e.text.trim() !== '' && !was.some(w => w.done && w.text === e.text)).map(e => e.text)
}

/** Why what a call claims done is not: the list shows the work, the queue proves it. In a run an
 * entry no AC covers is not done either: what was promised is proven or not done. */
export function todoRefusal(a: { claimed: string[]; unproven: { text: string; reason: string }[]; acs: string[]; path: string; flow?: string }): string | undefined {
  const open = a.unproven.filter(u => a.claimed.some(c => covers(c, [u.text])))
  if (open.length > 0) return `not done yet, the list entry names an AC that is not proven:\n${open.map(u => u.reason).join('\n')}`
  if (a.flow === undefined) return undefined
  const bare = a.claimed.filter(c => !covers(c, a.acs))
  return bare.length === 0
    ? undefined
    : `not done yet: flow "${a.flow}" runs, and in it an entry is done when a proven AC covers it. No AC covers it:\n${bare.map(c => `- ${c.trim()}`).join('\n')}\nGive each one in ${a.path} (\`- [ ] AC: <the entry's text> :: <command that fails until it holds>\`), and prove it.`
}

/** The texts of the open queue items that record work owed after the run. */
export function laterItems(queue: string, mark: string | undefined): string[] {
  if (mark === undefined) return []
  return parseQueue(queue)
    .filter(i => i.mark === ' ' && i.text.startsWith(mark))
    .map(i => i.text.slice(mark.length).trim())
    .filter(t => t !== '')
}

/** The entries not done that nothing in `covered` covers: work the list still promises. */
export function openEntries(list: Entry[], covered: string[], path: string, mark: string | undefined): string[] {
  const later = mark === undefined ? '' : `; if it can only be done after the run ends, or is another job of this session, write \`- [ ] ${mark} <the entry's text>\` there instead`
  return list
    .filter(e => !e.done && !covers(e.text, covered))
    .map(e => `task list entry open, and no proven AC covers it: ${e.text.trim()} — give it one in ${path} (\`- [ ] AC: <the entry's text> :: <check>\`) and prove it${later}; delete the entry only if the person dropped that work`)
}

/** Proof of the queue's ACs. An AC with a check is proven by its check, run after someone saw it
 * fail; one without is proven by the verdict of an agent that did not write the work. Each proof
 * is a receipt, and the AC is ticked with it. */
import { laterItems, openEntries, todoRefusal, type Entry } from './todo'
import type { Config } from './config'
import { appendItem, parseQueue, tickAc, twoAcs, type Item } from './queue'
import { clampOutput, isInspectOnly, isNoOpCheck, re, unreportedRun, vacuousCheck, type ShellConfig } from './shell'

export type Receipt = {
  ac: string
  cmd: string
  exit: number
  /** Epoch ms the check finished. */
  at: number
  output: string
  /** The agent whose verdict this is, for an AC without a check. */
  by?: string
}

/** That a check was seen to fail, or why its author says it cannot. A check no one saw fail may
 * pass without the work, and then proves nothing. */
export type Red = { at: number; exit?: number; output?: string; never?: string; swap?: { was: string; why: string } }

/** What proving needs from outside. The mod gives files, the store and processes; a test gives
 * plain values. */
export type Bench = {
  /** The queue's file, as it is shown. */
  path: string
  session: string
  config: Config
  queue: () => Promise<string>
  /** Writes the queue changed from its newest text; `false` when the change answers nothing. */
  rewrite: (change: (queue: string) => string | undefined) => Promise<boolean>
  reds: () => Promise<Record<string, Red>>
  keepRed: (key: string, seen: Red) => Promise<void>
  receipt: (path: string) => Promise<Receipt | undefined>
  /** Keeps the receipt of the AC on line `n`; answers the file it is in. */
  keep: (n: number, receipt: Receipt) => Promise<string>
  /** Runs a check where the run's work is. */
  exec: (command: string) => Promise<{ exit: number; output: string }>
  now: () => Promise<number>
  /** The repos the session edited that hold work no checkpoint covers. */
  dirty: () => Promise<string[]>
  /** Epoch ms of the session's last edit of the work. */
  lastEdit: () => Promise<number>
  /** The session's task list, as its calls left it. */
  entries: () => Promise<Entry[]>
  /** The agent of the run that calls, and a work file it edited, if any. */
  agent?: { name: string; wrote?: string }
  /** The work's files as one word that changes when one of them does; with it, the checks that
   * passed, by command: one that passed on this very tree is not run again. */
  state?: () => Promise<string>
  passed?: () => Promise<Record<string, Passed>>
  keepPassed?: (command: string, passed: Passed) => Promise<void>
}

export type Passed = { tree: string; output: string }

export type Said = { ok: boolean; say: string }

type Guards = {
  red?: string
  seen?: { match: string; reason: string }
  vague?: { claims: string; shows: string; reason: string }
  again?: string
  tree?: { check?: string }
}
const guards = (config: Config) => (config.guards ?? {}) as Guards
const shell = (config: Config) => config.shell as ShellConfig

const acs = async (b: Bench) => parseQueue(await b.queue()).filter(i => i.ac !== undefined)
const waiting = (item: Item) => (item.waits.length === 0 ? '' : ` (${item.waits.map(n => `Q${n}`).join(', ')})`)
export const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()

/** Why this AC text is no AC yet: it claims a quality and names nothing that would show it. */
export function vague(b: Bench, text: string, n?: number): string | undefined {
  const guard = guards(b.config).vague
  if (guard === undefined) return undefined
  const claim = new RegExp(guard.claims, 'i').exec(text)
  if (claim === null || new RegExp(guard.shows, 'i').test(text)) return undefined
  return `AC "${text}"${n === undefined ? '' : ` (line ${n} of ${b.path})`}: ${guard.reason.replaceAll('{claim}', claim[0])}`
}

/** Why the queue is not proven: an open AC, or a ticked one whose receipt is missing, failed, or
 * older than the last edit (it proves the previous state). `isChecked` looks only at the ACs
 * that have a check: what the author can prove alone. */
export async function unproven(b: Bench, isChecked = false): Promise<{ text: string; reason: string; isOpen?: boolean; isBlocked?: boolean }[]> {
  const last = await b.lastEdit()
  const out: { text: string; reason: string; isOpen?: boolean; isBlocked?: boolean }[] = []
  for (const item of await acs(b)) {
    const ac = item.ac ?? { text: '', cmd: '' }
    if (isChecked && ac.cmd === '') continue
    const n = item.line + 1
    const how = ac.cmd === '' ? `it has no check, so an agent that did not write the work judges it: \`judge ${n}\` with what it ran and saw` : `\`prove ${n}\``
    const say = (reason: string, kind: { isOpen?: boolean; isBlocked?: boolean } = {}) => void out.push({ text: ac.text, reason, ...kind })
    const broken = twoAcs(item) ?? vague(b, ac.text, n)
    if (broken !== undefined) say(broken)
    // What waits on the person is not the author's to prove, and is not done either.
    else if (item.waits.length > 0 || item.mark === '?') {
      if (!isChecked) say(`AC waits on the user${waiting(item)}: ${ac.text}`, { isBlocked: true })
    } else if (item.mark === ' ') say(`AC open: ${ac.text} — ${how}`, { isOpen: true })
    else {
      const receipt = ac.receipt === undefined ? undefined : await b.receipt(ac.receipt)
      if (receipt === undefined || receipt.exit !== 0) say(`AC ticked without a receipt: ${ac.text} — not by hand; ${how}`)
      else if (receipt.at < last) say(`AC ${ac.cmd === '' ? 'judged' : 'proven'} before the last edit: ${ac.text} — again; ${how}`)
    }
  }
  return out
}

/** The one AC `which` names: its line number in the queue file, or a part of its text. */
async function pick(b: Bench, which: string): Promise<Item | { say: string }> {
  const all = await acs(b)
  // A number that is an AC's line names that line, whatever digits other ACs hold in their text.
  const byLine = all.filter(i => String(i.line + 1) === which)
  const matches = byLine.length === 1 ? byLine : all.filter(i => i.ac?.text.includes(which))
  const [only] = matches
  if (only !== undefined && matches.length === 1) {
    const two = twoAcs(only)
    return two === undefined ? only : { say: two }
  }
  return { say: `${matches.length === 0 ? 'no' : 'more than one'} AC matches "${which}" in ${b.path}. ACs:\n${all.map(i => `${i.line + 1}: [${i.mark}] ${i.ac?.text}`).join('\n') || '(none; write `- [ ] AC: <text> :: <check command>`)'}` }
}

const BLOCKED = (item: Item) => `it waits on the user${waiting(item)} and is not worked until they answer. Work what is not blocked`

/** Why a command cannot serve as a check, whatever the work is. */
function unfit(cmd: string, sh: ShellConfig): string | undefined {
  if (isNoOpCheck(cmd, sh)) return `\`${cmd}\` cannot fail on the work; write a check that can`
  return vacuousCheck(cmd, sh) ?? (isInspectOnly(cmd, sh) ? `\`${cmd}\` only reads files; a check runs the work (a test, the built thing)` : undefined)
}

// Another check for the same AC is another claim.
const redKey = (b: Bench, text: string, cmd: string) => `${b.session}\n${text}\n${cmd}`

/** Run a check that is meant to fail now. A shell that could not start it saw nothing. */
async function failing(b: Bench, cmd: string): Promise<{ exit: number; output: string } | { say: string }> {
  const bad = unfit(cmd, shell(b.config))
  if (bad !== undefined) return { say: bad }
  const r = await b.exec(cmd)
  return r.exit === 126 || r.exit === 127 ? { say: `\`${cmd}\` did not run (exit ${r.exit}), so nothing was seen:\n${clampOutput(r.output, 20)}` } : r
}

/** See one AC's check fail before the work is done (test-first), or record why it cannot. */
export async function red(b: Bench, which: string, opts: { never?: string; check?: string; wrong?: string } = {}): Promise<Said> {
  const item = await pick(b, which)
  if ('say' in item) return { ok: false, say: item.say }
  const { text, cmd } = item.ac ?? { text: '', cmd: '' }
  const n = item.line + 1
  const refuse = (why: string) => ({ ok: false, say: `AC "${text}" not seen red: ${why}` })
  if (opts.check !== undefined) return swap(b, item, opts.check, opts.wrong ?? '')
  if (cmd === '') return refuse('it has no check, so there is nothing to see fail; the judging step decides it')
  if (opts.never !== undefined) {
    const why = opts.never.trim()
    if (why === '') return refuse('say why its check cannot fail before the change')
    const seen = guards(b.config).seen
    if (seen !== undefined && re(seen.match, 'i').test(why)) return refuse(seen.reason.replaceAll('{n}', String(n)))
    await b.keepRed(redKey(b, text, cmd), { at: await b.now(), never: why })
    return { ok: true, say: `AC "${text}" recorded as never red: ${why}. The validation judges that reason.` }
  }
  const r = await failing(b, cmd)
  if ('say' in r) return refuse(r.say)
  if (r.exit === 0) return refuse(`\`${cmd}\` passes already, so it does not test the work. Make it fail for the reason the AC names; if it guards what already holds, say so: \`red ${n}\` with \`never\``)
  await b.keepRed(redKey(b, text, cmd), { at: await b.now(), exit: r.exit, output: clampOutput(r.output) })
  return { ok: true, say: `AC "${text}" seen red (exit ${r.exit}):\n${clampOutput(r.output, 20)}\nIt counts only if this is the failure the AC names, not a typo or a missing file: the validation reads it.` }
}

/** Replace an AC's check that is itself wrong (a stale tool, a path that is not there). The new
 * one is run at once; where it passes, the gap was the check's own, and the reason stands for the
 * failure no one can see. What the check was is kept for the validation. */
async function swap(b: Bench, item: Item, check: string, wrong: string): Promise<Said> {
  const { text, cmd } = item.ac ?? { text: '', cmd: '' }
  const n = item.line + 1
  const refuse = (why: string) => ({ ok: false, say: `AC "${text}" keeps its check: ${why}` })
  const why = wrong.trim()
  if (why === '') return refuse('say in `wrong` why its check is wrong; the validation judges the reason')
  if (item.waits.length > 0) return refuse(BLOCKED(item))
  const r = await failing(b, check)
  if ('say' in r) return refuse(r.say)
  if (!(await b.rewrite(queue => tickAc(queue, text, `- [ ] AC: ${text} :: ${check}`)))) return refuse(`it is no longer in ${b.path}`)
  const kept = { at: await b.now(), swap: { was: cmd, why } }
  await b.keepRed(redKey(b, text, check), r.exit === 0 ? { ...kept, never: why } : { ...kept, exit: r.exit, output: clampOutput(r.output) })
  return { ok: true, say: `AC "${text}" has the check \`${check}\` now; it ${r.exit === 0 ? `passes already, so \`prove ${n}\` closes it` : `fails (exit ${r.exit})`}. The validation judges the reason: ${why}` }
}

const lastLine = (output: string) => output.trim().split('\n').at(-1)?.trim() ?? ''

/** Each AC with what was seen of its check failing: what the validation reads. */
export async function redStates(b: Bench): Promise<string> {
  const reds = await b.reds()
  return (await acs(b))
    .map(item => {
      const { text, cmd } = item.ac ?? { text: '', cmd: '' }
      const seen = cmd === '' ? undefined : reds[redKey(b, text, cmd)]
      const state = cmd === '' ? 'no check: judged' : seen === undefined ? 'NOT seen red' : seen.never !== undefined ? `never red, its author says: ${seen.never}` : `red (exit ${seen.exit}): ${lastLine(seen.output ?? '')}`
      const was = seen?.swap === undefined ? '' : ` (its check was \`${seen.swap.was}\`${seen.never === undefined ? `: ${seen.swap.why}` : ''})`
      return `${item.line + 1}: [${item.mark}] ${text} — ${state}${was}`
    })
    .join('\n')
}

/** Record a gap as an open AC. Its check is run at once: one that passes shows no gap. */
export async function found(b: Bench, gap: string, how: { check?: string; isJudged?: boolean }): Promise<Said> {
  const { check, isJudged = false } = how
  // How the gap ends is said on purpose: by a check that fails until it is closed, or by a verdict.
  if (check === undefined && !isJudged) return { ok: false, say: 'not recorded: say how it is closed: `check`, a command that fails until it is closed, or `judged` when only a verdict of the judging step can tell' }
  if (check !== undefined && isJudged) return { ok: false, say: 'not recorded: `check` or `judged`, one or the other: a gap with a check is closed by its check' }
  const unclear = vague(b, gap)
  if (unclear !== undefined) return { ok: false, say: `not recorded: ${unclear}` }
  const again = guards(b.config).again
  const open = again === undefined ? undefined : (await acs(b)).find(i => i.mark === ' ' && plain(i.ac?.text ?? '') === plain(gap))
  if (again !== undefined && open !== undefined) return { ok: false, say: again.replaceAll('{text}', open.ac?.text ?? '').replaceAll('{at}', `line ${open.line + 1} of ${b.path}`) }
  const r = check === undefined ? undefined : await failing(b, check)
  if (r !== undefined && 'say' in r) return { ok: false, say: `not recorded: ${r.say}` }
  if (r?.exit === 0) return { ok: false, say: `not recorded: \`${check}\` passes now, so it does not show the gap. Give a check that fails until the gap is closed, or none and the judging step decides` }
  await b.rewrite(queue => appendItem(queue, `AC: ${gap}${check === undefined ? '' : ` :: ${check}`}`))
  const ac = (await acs(b)).at(-1)?.ac
  if (r !== undefined && ac !== undefined) await b.keepRed(redKey(b, ac.text, ac.cmd), { at: await b.now(), exit: r.exit, output: clampOutput(r.output) })
  return { ok: true, say: `recorded as an open AC in ${b.path}${r === undefined ? '; with no check, the judging step decides when it holds' : `; its check fails now (exit ${r.exit})`}` }
}

const UNCHECKPOINTED = (what: string, dirty: string[]) => `the tree is not checkpointed, so the ${what} would be of a state no one can return to:\n${dirty.join('\n')}`

/** Judge one AC that no command can check: the verdict of an agent that did not write the
 * work, with what it ran and saw, is the receipt. A gap is not a verdict: `found`. */
export async function judge(b: Bench, which: string, saw: string): Promise<Said> {
  const item = await pick(b, which)
  if ('say' in item) return { ok: false, say: item.say }
  const { text, cmd } = item.ac ?? { text: '', cmd: '' }
  const refuse = (why: string) => ({ ok: false, say: `AC "${text}" not judged: ${why}` })
  if (item.waits.length > 0) return refuse(BLOCKED(item))
  if (cmd !== '') return refuse(`it has a check, and the check proves it: \`prove ${item.line + 1}\``)
  if (b.agent === undefined) return refuse('whoever wrote the work does not judge it. A step whose agent did not write it does, or give the AC a check')
  // What its step lets it write (a test that shows a gap) is not the work.
  if (b.agent.wrote !== undefined) return refuse(`you edited work files in this session (${b.agent.wrote}), and whoever wrote the work does not judge it`)
  if (saw.trim() === '') return refuse('say what you ran and what you saw')
  const dirty = await b.dirty()
  if (dirty.length > 0) return refuse(UNCHECKPOINTED('verdict', dirty))
  const file = await b.keep(item.line + 1, { ac: text, cmd: '', exit: 0, at: await b.now(), output: clampOutput(saw), by: b.agent.name })
  if (!(await b.rewrite(queue => tickAc(queue, text, `- [x] AC: ${text} evidence: ${file}`)))) return refuse(`it is no longer in ${b.path}`)
  return { ok: true, say: `AC "${text}" judged to hold, receipt ${file}` }
}

/** Prove one AC: run its check on a checkpointed tree and tick it with the receipt. */
export async function prove(b: Bench, which: string): Promise<Said> {
  const item = await pick(b, which)
  if ('say' in item) return { ok: false, say: item.say }
  const { text, cmd } = item.ac ?? { text: '', cmd: '' }
  const n = item.line + 1
  const sh = shell(b.config)
  const refuse = (why: string) => ({ ok: false, say: `AC "${text}" not proven: ${why}` })
  if (item.waits.length > 0) return refuse(BLOCKED(item))
  const unclear = vague(b, text, n)
  if (unclear !== undefined) return { ok: false, say: unclear }
  if (cmd === '') return refuse(`it has no check. Add \` :: <command that fails until it holds>\` to line ${n} of ${b.path}; if no command can tell, leave it open for the judging step (\`judge\`)`)
  const bad = unfit(cmd, sh)
  if (bad !== undefined) return refuse(bad)
  const guard = guards(b.config).red
  if (guard !== undefined && (await b.reds())[redKey(b, text, cmd)] === undefined) return refuse(guard.replaceAll('{n}', String(n)))
  const dirty = await b.dirty()
  if (dirty.length > 0) return refuse(UNCHECKPOINTED('proof', dirty))

  const before = await b.state?.()
  const again = async (command: string) => {
    const kept = before === undefined ? undefined : (await b.passed?.())?.[command]
    if (kept !== undefined && kept.tree === before) return { exit: 0, output: `${kept.output}\n(not run again: no file changed since it passed)` }
    const r = await b.exec(command)
    // Kept under the state the run left: a run may write files of its own.
    if (r.exit === 0 && b.state !== undefined && unreportedRun(command, r.output, sh) === undefined) await b.keepPassed?.(command, { tree: await b.state(), output: clampOutput(r.output) })
    return r
  }
  const own = await again(cmd)
  if (own.exit !== 0) return refuse(`\`${cmd}\` exited ${own.exit}:\n${clampOutput(own.output, 40)}`)
  const silent = unreportedRun(cmd, own.output, sh)
  if (silent !== undefined) return refuse(silent)
  const tree = guards(b.config).tree?.check
  if (tree !== undefined) {
    const whole = await again(tree)
    if (whole.exit !== 0) return refuse(`its own check passed, but the tree check \`${tree}\` exited ${whole.exit}:\n${clampOutput(whole.output, 40)}`)
  }
  const file = await b.keep(n, { ac: text, cmd, exit: 0, at: await b.now(), output: clampOutput(own.output) })
  if (!(await b.rewrite(queue => tickAc(queue, text, `- [x] AC: ${text} :: ${cmd} evidence: ${file}`)))) return refuse(`its check passed, but it is no longer in ${b.path} (the queue changed while the check ran)`)
  return { ok: true, say: `AC "${text}" proven, receipt ${file}` }
}

/** Whether the queue is proven: there are ACs, and none is open or stale. */
/** The open entries of the task list that neither a proven AC nor a later-work item covers. */
async function listed(b: Bench, open: { text: string }[]): Promise<string[]> {
  const mark = (b.config.guards as { later?: string } | undefined)?.later
  const not = new Set(open.map(u => u.text))
  const done = (await acs(b)).map(i => i.ac?.text ?? '').filter(t => !not.has(t))
  return openEntries(await b.entries(), [...done, ...laterItems(await b.queue(), mark)], b.path, mark)
}

/** Why a task-list call that claims entries done is refused, if it is. */
export async function claimRefusal(b: Bench, claimed: string[], flow: string | undefined): Promise<string | undefined> {
  return todoRefusal({ claimed, unproven: await unproven(b), acs: (await acs(b)).map(i => i.ac?.text ?? ''), path: b.path, ...(flow === undefined ? {} : { flow }) })
}

export async function proven(b: Bench, isChecked = false): Promise<Said> {
  if ((await acs(b)).length === 0) return { ok: false, say: `no AC in ${b.path}: nothing is proven. Write \`- [ ] AC: <what must be true> :: <command that fails when it is not>\`; leave the check out only where no command can tell` }
  const open = await unproven(b, isChecked)
  // What the author can prove alone is asked with `checked`; the whole of it includes the list.
  const reasons = [...open.map(u => u.reason), ...(isChecked ? [] : await listed(b, open))]
  return reasons.length === 0 ? { ok: true, say: `every AC${isChecked ? ' that has a check' : ''} is proven` } : { ok: false, say: reasons.join('\n') }
}

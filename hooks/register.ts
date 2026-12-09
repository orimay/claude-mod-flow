import { atom, update, type EngineInterface, type Register } from 'claude-code'
import { CONFIG_PATH, loadConfig, unstudied, type Config } from './core/config'
import type { Call } from './core/exits'
import { absolute, gateRefusal, isBookkeeping, stepOf, wsHome, type Place } from './core/gate'
import { bashReason, editReason, strays } from './core/guards'
import { advise, type Advice } from './core/context'
import { STEPS_DIR, unfit } from './core/fit'
import { unreplied, unwritten } from './core/held'
import type { Board } from '../types'
import { boardOf, glance } from './core/board'
import { ACT, answerTo, handAnswers, openLines, openOf, park, written } from './core/questions'
import { block, findItem, parseQueue, unblock } from './core/queue'
import { claimRefusal, found, judge, prove, proven, red, redStates, unproven, type Bench, type Passed, type Receipt, type Red } from './core/prove'
import { claimed, laterItems, noted, type Entry, type TodoShape } from './core/todo'
import type { ShellConfig } from './core/shell'
import { keyOf, record, slotReason, type Slot, type Timings } from './core/slot'
import { effectiveFlow, emptyState } from './core/steps'
import { dirtyRepos, type VcsKind } from './core/vcs'
import { mirror } from './mirror'
import { PANE, TITLE, register as pane } from './pane'
import { afterTurn, enlist, hand, housed, idle, noteCall, pause, start, status, step, told, unstarted, type Ports, type Saved, type Said } from './core/run'
import { bring, house, treeState, wsDir } from './workspace'

type Engine = EngineInterface

/** The work as the session's surfaces draw it; the pane and the band read the same value. Each
 * module names it itself: the engine lists what a module reads and writes from its own source.
 * Change the tag when `Board` changes: it declines what an earlier version stored, which outlives a reload. */
const shown = atom({ plugin: 'flow', key: 'board' } as const, { run: null, items: [], questions: [], isLoading: true } as Board, { shape: 'board-2' })

/** The tools the model drives a run with. Their schemas sit in the prompt from the start: a flow
 * the model has to search for is a flow it does not start. */
const TOOLS = [
  {
    name: 'start',
    description: 'Starts a run of a flow: the steps a request of that kind goes through here. Answers what the first step is.',
    inputSchema: {
      type: 'object',
      properties: {
        flow: { type: 'string', description: 'The name of the flow, as `status` lists them.' },
        in: { type: 'string', description: 'Where the folder lists `projects`: the one the run is in, or `.` for the folder itself.' },
      },
      required: ['flow'],
    },
  },
  {
    name: 'step',
    description: 'Takes an exit of the step the run stands on. Only the first exit whose condition holds is taken; a refusal says what each exit lacks.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The step to enter, or `end`.' } }, required: ['id'] },
  },
  {
    name: 'status',
    description: 'Says where the run stands and which exit holds now; with no run, the flows there are.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'agent',
    description: 'Hands the step the run stands on to its agent, with what to do and the facts it needs: starts the agent, or tells the one already working it.',
    inputSchema: { type: 'object', properties: { message: { type: 'string', description: 'What to do and the facts it needs; it already knows the step.' } }, required: ['message'] },
  },
  {
    name: 'pause',
    description: 'Pauses the run where it stands, when it cannot go on as it is (a broken tool, a wrong plan): until `resume` nobody works its steps and the session may edit.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'resume',
    description: 'Lets a paused run go on from the step it stands on.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'ask',
    description: 'Parks a question only the person can settle, without stopping the work: it is put to them when the session stops. Go on with everything it does not block.',
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'The question, with enough to answer it cold: what it is, why it matters, the options.' },
        meanwhile: { type: 'string', description: 'What the work goes on with until the answer comes.' },
        still: { type: 'boolean', description: 'Park it although answers given in advance were shown: none of them settles it.' },
        blocks: { type: 'string', description: 'The queue item that cannot be worked until the answer comes: its line number, or part of its text.' },
      },
      required: ['question'],
    },
  },
  {
    name: 'answer',
    description: "Records the person's answer to a parked question, in their words.",
    inputSchema: { type: 'object', properties: { id: { type: 'integer', description: 'The number of the question.' }, answer: { type: 'string' } }, required: ['id', 'answer'] },
  },
  {
    name: 'red',
    description: "Before the change: runs an AC's check and records that it fails (test-first). With no AC, says what was seen of each.",
    inputSchema: {
      type: 'object',
      properties: {
        ac: { type: 'string', description: "The AC: its line number in the queue, or a part of its text." },
        never: { type: 'string', description: 'Why its check cannot fail before the change, where it guards what already holds; the validation judges the reason.' },
        check: { type: 'string', description: 'A command to replace its check with, where the check itself is wrong (a stale tool, a path that is not there). Run at once; needs `wrong`.' },
        wrong: { type: 'string', description: 'Why the check it has is wrong; the validation judges the reason.' },
      },
    },
  },
  {
    name: 'prove',
    description: "Runs an AC's check on the checkpointed work and ticks the AC with the receipt.",
    inputSchema: { type: 'object', properties: { ac: { type: 'string', description: 'The AC: its line number in the queue, or a part of its text.' } }, required: ['ac'] },
  },
  {
    name: 'judge',
    description: 'Ticks an AC no command can check, on the verdict of an agent that did not write the work.',
    inputSchema: {
      type: 'object',
      properties: { ac: { type: 'string', description: 'The AC: its line number in the queue, or a part of its text.' }, saw: { type: 'string', description: 'What you ran and what you saw.' } },
      required: ['ac', 'saw'],
    },
  },
  {
    name: 'found',
    description: 'Records a gap as an open AC of the run. Its check is run at once and must fail now.',
    inputSchema: {
      type: 'object',
      properties: {
        gap: { type: 'string', description: 'What must be true and is not, as something seen, run, read or measured.' },
        check: { type: 'string', description: 'A command that fails until the gap is closed.' },
        judged: { type: 'boolean', description: "No command can tell: the judging step's verdict closes it." },
      },
      required: ['gap'],
    },
  },
  {
    name: 'proven',
    description: 'Says whether the queue is proven: there are ACs, and none is open or stale.',
    inputSchema: { type: 'object', properties: { checked: { type: 'boolean', description: 'Look only at the ACs that have a check: what their author can prove alone.' } } },
  },
] as const

/** Where the session's own folder keeps which of its `projects` its run is in. */
const inKey = async ($: Engine) => `in:${await $.session.root()}:${await $.session.id()}`

/** The project the session works: its own folder, or the one of its `projects` a flow was started in. */
async function rootOf($: Engine): Promise<string> {
  const base = await $.session.root()
  const sub = (await $.store.get(await inKey($), { isVersioned: true })).value
  return typeof sub === 'string' && sub !== '' && sub !== '.' ? `${base}/${sub}` : base
}

/** The `projects` the session's own folder lists, whatever project its run is in. */
async function projectsOf($: Engine): Promise<string[]> {
  const read = (path: string) => $.fs.read(path).catch(() => undefined)
  const { config } = await loadConfig(read, `${$.plugin.root}/schema/flow.schema.json`, [`${await $.session.root()}/${CONFIG_PATH}`])
  return Array.isArray(config.projects) ? (config.projects as string[]) : []
}

/** The project's own layer and step files, where the run's work is: in a workspace the copy its
 * agents write, which lands with the work; a step's agent can then write what its step is held for. */
async function configOf($: Engine): Promise<{ config: Config; errors: string[] }> {
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
  const root = await workOf($)
  const read = (path: string) => $.fs.read(path).catch(() => undefined)
  return loadConfig(read, `${$.plugin.root}/schema/flow.schema.json`, [`${$.plugin.root}/defaults.yaml`, `${home}/.claude/flow.yaml`, `${root}/${CONFIG_PATH}`])
}

/** What in the flow config needs repair, with how; undefined when it fits its project. */
async function fitOf($: Engine): Promise<string | undefined> {
  const { config, errors } = await configOf($)
  const root = await workOf($)
  const read = (path: string) => $.fs.read(path).catch(() => undefined)
  // The project's own layer alone: only what it wrote is its to remove.
  const own = (await read(`${root}/${CONFIG_PATH}`)) === undefined ? undefined : (await loadConfig(read, `${$.plugin.root}/schema/flow.schema.json`, [`${root}/${CONFIG_PATH}`])).config
  const files = await $.fs.list(`${root}/${STEPS_DIR}`).catch(() => [])
  return unfit(config, own, errors, files.filter(f => f.kind === 'file').map(f => f.name))
}

/** A run belongs to one session in one project: two sessions in a project run side by side. */
const placeOf = async ($: Engine): Promise<Place> => ({ root: await rootOf($), home: (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? '' })

const runKey = async ($: Engine) => `run:${await rootOf($)}:${await $.session.id()}`

/** Where the run's work is: its workspace once it has one, else the project. */
/** The run's workspace while it is still there: one that is gone (removed by hand, or by a landing whose save was
 * overtaken) is no place to work, and the run falls back to the project until a step opens a new one. */
const standing = async ($: Engine, ws: string | undefined) => (ws !== undefined && (await $.fs.list(ws).catch(() => [])).length > 0 ? ws : undefined)
const workOf = async ($: Engine) => (await standing($, ((await $.store.get(await runKey($), { isVersioned: true })).value as Saved | undefined)?.ws)) ?? (await rootOf($))

async function ports($: Engine): Promise<Ports> {
  const key = await runKey($)
  let version = 0
  return {
    load: async () => {
      const held = await $.store.get(key, { isVersioned: true })
      version = held.version
      return held.value as Saved | undefined
    },
    // A host that keeps no versions answers nothing: the write landed.
    save: async saved => {
      const isSet = ((await $.store.set(key, saved, { ifVersion: version })) as { isSet: boolean } | undefined)?.isSet ?? true
      // Where the run stands stays on screen: nobody has to ask.
      if (isSet) await redraw($, saved)
      return isSet
    },
    config: async () => (await configOf($)).config,
    check: async command => {
      // An exit that asks whether the queue is proven is answered here: the mod needs no `flow` on the PATH.
      const asks = PROVEN.exec(command.trim())
      if (asks !== null) {
        const said = await proven(await bench($, undefined), asks[1] !== undefined)
        return { status: said.ok ? 0 : 1, stdout: said.say }
      }
      return $.process.run(['sh', '-c', command], { cwd: await workOf($) }).then(
        r => ({ status: r.exitCode, stdout: r.stdout }),
        () => ({ status: null, stdout: '' }),
      )
    },
    held: async (state, flow) => {
      const { config } = await configOf($)
      const study = flow[state.step ?? '']?.isolated === true ? unstudied(config) : undefined
      return [
        ...(await unwritten(config, flow, state.step ?? '', { ...(await placeOf($)), root: await workOf($) }, path => $.fs.exists(path).catch(() => false))),
        ...unreplied(config, (await asked($)).text, await $.session.id()),
        ...(study === undefined ? [] : [study]),
      ]
    },
    items: async () => parseQueue((await $.fs.read(await queueOf($, await $.session.id())).catch(() => '')) ?? '').map(i => i.text),
    ending: async ws => {
      // A workspace that is gone has nothing to bring: the run ends on the work where it was done.
      if ((await standing($, ws)) === undefined) return { ok: true, say: `the run's workspace ${ws} is gone, so nothing was brought back from it: the work is where it was done` }
      const queue = parseQueue((await $.fs.read(await queueOf($, await $.session.id())).catch(() => '')) ?? '')
      return bring($, await placeOf($), (await configOf($)).config, ws, queue.flatMap(i => (i.mark === 'x' && i.ac !== undefined && i.ac.cmd !== '' ? [i.ac.cmd] : [])))
    },
  }
}

const PROVEN = /^flow proven( --checked)?$/

/** What the session edited of the work: when last, which files, and for each agent of the run a
 * work file it wrote (one its step's `write` does not hand it). */
type Edits = { last: number; files: string[]; by: Record<string, string> }
const editsKey = async ($: Engine) => `edits:${await rootOf($)}:${await $.session.id()}`
const listKey = async ($: Engine) => `todo:${await rootOf($)}:${await $.session.id()}`
/** How long this project's commands took, kept across sessions. */
const timingsKey = async ($: Engine) => `timings:${await rootOf($)}`
/** A shell call as the slot sees it: what it runs, how long that took before, and where it runs. */
async function timedOf($: Engine, config: Config, tool: string, input: Record<string, unknown>) {
  const tools = (config.tools ?? {}) as { shell?: Record<string, string>; background?: Record<string, string> }
  const slot = config.slot as Slot | undefined
  const line = input[tools.shell?.[tool] ?? '']
  const key = slot === undefined || typeof line !== 'string' ? '' : keyOf(line, { wrappers: [], trivial: [], unwrap: [], inspect: [], temp: [], runners: {}, ...(config.shell as Partial<ShellConfig> | undefined) })
  const timings = key === '' ? {} : (((await $.store.get(await timingsKey($), { isVersioned: true })).value as Timings | undefined) ?? {})
  return { slot, key, timings, isBackground: input[tools.background?.[tool] ?? ''] === true }
}
const listOf = async ($: Engine): Promise<Entry[]> => ((await $.store.get(await listKey($), { isVersioned: true })).value as Entry[] | undefined) ?? []
const editsOf = async ($: Engine): Promise<Edits> => ((await $.store.get(await editsKey($), { isVersioned: true })).value as Edits | undefined) ?? { last: 0, files: [], by: {} }

/** What proving reads and writes: the session's queue, the receipts beside the run's records,
 * and the checks, run where the work is. */
async function bench($: Engine, agentId: string | undefined): Promise<Bench> {
  const [{ config }, place, session] = [await configOf($), await placeOf($), await $.session.id()]
  const path = `${place.home}/.claude/work-queue/${session}.md`
  const queue = async () => (await $.fs.read(path).catch(() => '')) ?? ''
  const redsKey = `red:${place.root}`
  const reds = async () => ((await $.store.get(redsKey, { isVersioned: true })).value as Record<string, Red> | undefined) ?? {}
  const work = await workOf($)
  const passedKey = `passed:${place.root}`
  const exec = (command: string, cwd = work) =>
    $.process.run(['sh', '-c', command], { cwd }).then(
      r => ({ exit: r.exitCode ?? 1, output: `${r.stdout}${r.stderr}` }),
      (error: unknown) => ({ exit: 127, output: String(error) }),
    )
  const name = await nameOf(await ports($), agentId)
  const wrote = agentId === undefined ? undefined : (await editsOf($)).by[agentId]
  return {
    path,
    session,
    config,
    queue,
    rewrite: async change => {
      const next = change(await queue())
      if (next !== undefined) await $.fs.write(path, next)
      return next !== undefined
    },
    reds,
    keepRed: async (key, seen) => void (await $.store.set(redsKey, { ...(await reds()), [key]: seen })),
    receipt: async file =>
      $.fs.read(file).then(
        text => JSON.parse(text) as Receipt,
        () => undefined,
      ),
    keep: async (n, receipt) => {
      const file = `${place.root}/.claude/flow/proof/${session}-${n}-${receipt.at}.json`
      await $.fs.write(file, JSON.stringify(receipt, null, 2))
      return file
    },
    exec,
    state: () => treeState($, config, work),
    passed: async () => ((await $.store.get(passedKey, { isVersioned: true })).value as Record<string, Passed> | undefined) ?? {},
    keepPassed: async (command, passed) => void (await $.store.set(passedKey, { ...(((await $.store.get(passedKey, { isVersioned: true })).value as Record<string, Passed> | undefined) ?? {}), [command]: passed })),
    now: async () => $.clock.now(),
    dirty: async () =>
      // A workspace is no repo to checkpoint: its work is brought back whole when the flow ends.
      dirtyRepos((await editsOf($)).files.filter(file => !file.startsWith(`${wsHome(place.home)}/`)), (config.vcs ?? {}) as Record<string, VcsKind>, file => $.fs.exists(file).catch(() => false), (command, cwd) => exec(command, cwd).then(r => ({ status: r.exit === 127 ? null : r.exit, stdout: r.output }))),
    lastEdit: async () => (await editsOf($)).last,
    entries: () => listOf($),
    ...(name === undefined ? {} : { agent: { name, ...(wrote === undefined ? {} : { wrote }) } }),
  }
}

/** The file the questions for the person are kept in, as the config names it, and its text. */
async function asked($: Engine) {
  const [{ config }, place] = [await configOf($), await placeOf($)]
  const shown = typeof config.questions === 'string' ? config.questions : '.claude/questions.md'
  const path = absolute(place, shown)
  return { config, shown, path, text: (await $.fs.read(path).catch(() => '')) ?? '' }
}

/** Draws the board anew from the run, the queue and the questions as they stand. */
async function redraw($: Engine, saved?: Saved) {
  const run = saved ?? ((await $.store.get(await runKey($), { isVersioned: true })).value as Saved | undefined)
  const queue = (await $.fs.read(await queueOf($, await $.session.id())).catch(() => '')) ?? ''
  const { errors } = await configOf($)
  const board = boardOf(run === undefined ? null : mirror(run), queue, (await asked($)).text, errors.join('; ') || undefined)
  await update($, shown, () => board)
  return board
}

const queueOf = async ($: Engine, session: string) => `${(await placeOf($)).home}/.claude/work-queue/${session}.md`

/** Every item of the asker's queue that waited on question `id` gets the answer; says where each stands now. */
async function free($: Engine, said: string, q: { id: number; session?: string; answer?: string } | undefined): Promise<string> {
  if (q?.session === undefined) return said
  const path = await queueOf($, q.session)
  let queue = (await $.fs.read(path).catch(() => '')) ?? ''
  const lines: string[] = []
  for (let freed = unblock(queue, q.id, q.answer ?? ''); freed !== undefined; freed = unblock(queue, q.id, q.answer ?? '')) {
    queue = freed.queue
    if (freed.item !== undefined) lines.push(freed.item.waits.length === 0 ? `"${freed.item.text}" waited on it and is back in work.` : `"${freed.item.text}" still waits on ${freed.item.waits.map(n => `Q${n}`).join(', ')}.`)
  }
  if (lines.length === 0) return said
  await $.fs.write(path, queue)
  return said.replace(ACT, lines.join(' '))
}

/** The answers written into the questions file by hand or on the board, not yet acted on: each
 * is said once, and what waited on it in a queue is back in work. */
async function handSaid($: Engine): Promise<string[]> {
  const held = await asked($)
  const byHand = handAnswers(held.text)
  if (byHand.said.length > 0) await $.fs.write(held.path, byHand.text)
  const said: string[] = []
  for (const [i, line] of byHand.said.entries()) said.push(await free($, line, byHand.settled[i]))
  return said
}

const guard = (config: Config, id: string) => (config.guards as Record<string, unknown> | undefined)?.[id] as string | undefined

/** The name an agent of the run works under. */
const nameOf = async (run: Ports, agentId: string | undefined) => (agentId === undefined ? undefined : Object.entries((await run.load())?.agents ?? {}).find(([, agent]) => agent.id === agentId)?.[0])

/** A working session is not interrupted with questions. When it stops and nobody works the
 * run, the questions parked for it are put to the person, each once. */
async function relay($: Engine, run: Ports): Promise<string | undefined> {
  if (Object.values((await run.load())?.agents ?? {}).some(agent => agent.busy === true)) return undefined
  const session = await $.session.id()
  const key = `asked:${await rootOf($)}:${session}`
  const told = ((await $.store.get(key, { isVersioned: true })).value as number[] | undefined) ?? []
  const { text } = await asked($)
  const fresh = openOf(text, session).filter(q => !told.includes(q.id))
  if (fresh.length === 0) return undefined
  await $.store.set(key, [...told, ...fresh.map(q => q.id)])
  const lines = openLines(text, session, q => fresh.includes(q) || fresh.some(f => f.id === q.id))
  return `Questions were parked for the person while you worked. Put each to them in your reply, in full: what it is and what goes on meanwhile. Add where the work stands. They answer in their own words; you record it with \`answer\`.\n${lines.map(line => `- ${line}`).join('\n')}`
}

/** With no run to hold it to its exits, a session that stops on a ticked AC whose proof is older
 * than its last edit is told so, once for each such state. Open ACs are the queue's own matter. */
async function stale($: Engine, run: Ports): Promise<string | undefined> {
  const state = (await run.load())?.state
  if (state?.flow !== undefined && state.done !== true) return undefined
  const reasons = (await unproven(await bench($, undefined)))
    .filter(u => u.isOpen !== true && u.isBlocked !== true)
    .map(u => u.reason)
    .join('\n')
  const key = `stale:${await rootOf($)}:${await $.session.id()}`
  if (((await $.store.get(key, { isVersioned: true })).value ?? '') === reasons) return undefined
  await $.store.set(key, reasons)
  return reasons === '' ? undefined : reasons
}

/** Once no run holds the session, the queue's later-work items are named as owed, each once.
 * They kept the run from waiting on what only happens after it; they are not forgotten. */
async function owed($: Engine, run: Ports): Promise<string | undefined> {
  const state = (await run.load())?.state
  if (state?.flow !== undefined && state.done !== true) return undefined
  const session = await $.session.id()
  const path = await queueOf($, session)
  const key = `owed:${await rootOf($)}:${session}`
  const said = ((await $.store.get(key, { isVersioned: true })).value as string[] | undefined) ?? []
  const items = laterItems((await $.fs.read(path).catch(() => '')) ?? '', guard(await run.config(), 'later')).filter(t => !said.includes(t))
  if (items.length === 0) return undefined
  await $.store.set(key, [...said, ...items])
  return `Work owed after the run, open in ${path}:\n${items.map(t => `- ${t}`).join('\n')}\nDo each now, or name it to the person as still owed; tick it in the queue when done.`
}

/** The effort each started step agent runs at: its requests are sent with it. */
const efforts = new Map<string, string>()

/** What the filling context asks of the session, each level said once until the context is cut. */
async function advice($: Engine): Promise<string | undefined> {
  const percent = await $.session.usage().then(u => u.context.percent, () => undefined)
  const key = `advised:${await rootOf($)}:${await $.session.id()}`
  const was = ((await $.store.get(key, { isVersioned: true })).value as string[] | undefined) ?? []
  const now = advise((await configOf($)).config.context as Advice | undefined, percent, was)
  if (now.said.join() !== was.join()) await $.store.set(key, now.said)
  return now.say
}

/** A refusal is the call's error: the model reads it as one, and so does whoever lists the calls. */
const answer = (said: Said) => (said.ok ? { result: said.say } : { result: said.say, isError: true as const })

const NO_RUN: Said = { ok: false, say: 'no flow is running; start one first' }

/** Give `message` to the agent of the step the run stands on: told when it already works the
 * run, started otherwise. */
async function give($: Engine, run: Ports, message: string): Promise<Said> {
  const to = await hand(run)
  if (to === undefined) return NO_RUN
  if ('paused' in to) return { ok: false, say: to.paused }
  if (to.id !== undefined && (await $.session.send({ to: { agentId: to.id }, text: message })).isDelivered) {
    await told(run, to.name, message)
    return { ok: true, say: `${to.name} has the message` }
  }
  // An isolated step works in the run's workspace: the project's tree stays the person's.
  const saved = await run.load()
  const place = await placeOf($)
  const home = !to.isolated ? { note: '' } : await house($, place, await run.config(), (await standing($, saved?.ws)) ?? wsDir(place, await $.session.id(), saved?.state.run ?? 0))
  if ('failed' in home) return { ok: false, say: home.failed }
  if (home.dir !== undefined && saved?.ws !== home.dir) await housed(run, home.dir)
  // The config is every step agent's to keep fitting the project: a refactor changes how a step is done.
  const { repair, rulings } = ((await run.config()).agents ?? {}) as { repair?: string; rulings?: string }
  const made = await $.agent.spawn({ prompt: `${to.brief}${home.note}${[repair, rulings].map(told => (told === undefined ? '' : `\n${told}`)).join('')}\n\n${message}`, name: to.name, description: `flow: ${to.name}`, ...(to.model === undefined ? {} : { model: to.model }), ...(home.dir === undefined ? {} : { cwd: home.dir }) })
  if (made.agentId === undefined) {
    const say = `${to.name} was not started: ${made.deny ?? 'the engine gave it no id'}`
    await unstarted(run, say)
    return { ok: false, say }
  }
  await enlist(run, to.name, made.agentId, message)
  if (to.effort !== undefined) efforts.set(made.agentId, to.effort)
  return { ok: true, say: `${to.name} started in the background${to.auto ? '; the run moves by itself after its turn' : ''}` }
}

/** Tells the session. Where none is there to hear (a headless run whose last turn ended) the engine
 * refuses the prompt: the run has moved all the same, and `status` says where it stands. */
const heard = ($: Engine, text: string) => $.prompt.submit({ text }).then(() => undefined, () => undefined)

/** An agent works its step; where the run goes next is judged on what it did, not on its ask. */
const AGENTS_REPORT = "the exits are the session's to take: say what you did and end your turn"

/** What an agent that ended its turn with its step undone is sent back with. */
const STEP_UNDONE = (held: string) =>
  `${held}\nNobody answers a question asked in your reply. Do everything of your work that is left; if your share is done, or the rest is beyond you, end your turn again and say exactly what is done and what is not.`

/** The longest input kept with a call: a `call` condition is matched on it, a file's text is not. */
const SAID_MAX = 2000

export const register: Register = (on, options) => {
  /** Agents whose background command runs: a turn they end meanwhile is no report. */
  const waiting = new Set<string>()
  pane(on, options)
  // A question is answered where it is shown: the answer is written as by hand, and said to the
  // session with the person's next prompt.
  on('ui.input', { plugin: 'flow' }, async ($, e, next) => {
    const id = /^answer-(\d+)$/.exec(e.element)?.[1]
    if (e.kind !== 'submit' || id === undefined) return next(e)
    const held = await asked($)
    const text = written(held.text, Number(id), e.value)
    if (text !== undefined) await $.fs.write(held.path, text)
    await redraw($).catch(() => undefined)
    return next(e)
  })
  // The board's own button: the person stops a run, or lets it go on, without asking the model.
  on('ui.press', { plugin: 'flow', element: 'pause' }, async ($, e, next) => {
    const held = await (await ports($)).load()
    await pause(await ports($), held?.state.paused === undefined, await $.clock.now())
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'flow-mod', description: 'Opens the pane of the run, and shows the flows the merged config holds and what is wrong with a layer.' })
    await $.command.register({ name: 'flow-board', description: 'Opens the board of the run beside the chat.' })
    for (const tool of TOOLS) await $.tool.register({ ...tool, isDeferred: false })
    const started = await next(e)
    // Work left from before shows itself: a run short of its end, items open, a question waiting.
    const board = await redraw($).catch(() => undefined)
    if (board !== undefined && glance(board) !== undefined) void $.ui.open({ id: PANE, title: TITLE })
    return started
  })

  // The board follows the queue and the questions as the mod's own tools change them.
  on('tool.call', { tool: /^mcp__flow__/ }, async ($, e, next) => {
    const done = await next(e)
    await redraw($).catch(() => undefined)
    return done
  })

  // Output a run left at a repo root is named to the session with a prompt of the person's, once
  // while the list stands. Not a system prompt section: a plugin above may pass `prompt.compose` by.
  let strayTold: string | undefined
  on('prompt.submit', async ($, e, next) => {
    await redraw($).catch(() => undefined)
    if (e.isMeta || e.command !== undefined) return next(e)
    const found = await strays((await configOf($)).config, await placeOf($), dir => $.fs.list(dir).catch(() => []))
    const notes = [found === strayTold ? undefined : found, await advice($), ...(await handSaid($).catch(() => []))].filter(n => n !== undefined)
    strayTold = found
    return next(notes.length === 0 ? e : { ...e, context: [...(e.context ?? []), ...notes] })
  })

  // A step agent's requests go at the effort its step, or `agents.effort`, sets.
  on('turn.step', async function* ($, e, next) {
    const effort = e.agentId === undefined ? undefined : efforts.get(e.agentId)
    return yield* next(effort === undefined ? e : { ...e, effort: effort as NonNullable<typeof e.effort> })
  })

  on('command.run', { command: 'flow-board' }, async $ => {
    void $.ui.open({ id: PANE, title: TITLE })
    return { text: 'The board is open; the run goes on when it is closed.' }
  })

  on('command.run', { command: 'flow-mod' }, async $ => {
    const { config, errors } = await configOf($)
    const flows = Object.entries(config.flows ?? {}).map(([name, flow]) => `${name}: ${Object.keys(flow).join(' → ')}`)
    void $.ui.open({ id: PANE, title: TITLE })
    return { text: [`flows: ${flows.join('; ') || 'none'}`, ...errors].join('\n') }
  })

  // Answered at `tool.call`, ahead of the permission check: these change the run's own record
  // and nothing of the person's, so a prompt for each would only teach them to click through.
  for (const tool of ['mcp__flow__start', 'mcp__flow__step', 'mcp__flow__agent', 'mcp__flow__pause', 'mcp__flow__resume'] as const)
    on('tool.call', { tool }, async (_, e, next) => (e.agentId === undefined ? next(e) : { deny: AGENTS_REPORT }))
  on('tool.call', { tool: 'mcp__flow__start' }, async ($, e) => {
    const [projects, into] = [await projectsOf($), (e as { in?: string }).in]
    if (projects.length > 0 ? into === undefined || (into !== '.' && !projects.includes(into)) : into !== undefined && into !== '.')
      return answer({ ok: false, say: projects.length > 0 ? `this folder holds projects, and a flow runs in one of them. Name it as \`in\`: ${projects.join(', ')}; or \`.\` for work that belongs to none` : 'this folder lists no `projects` in its .claude/flow.yaml: start the flow without `in`' })
    // A run left standing in another project would keep its workspace for good.
    const [now, held] = [await rootOf($), (await (await ports($)).load())?.state]
    if (projects.length > 0 && now !== `${await $.session.root()}${into === '.' ? '' : `/${into}`}` && held?.flow !== undefined && held.done !== true && held.paused === undefined)
      return answer({ ok: false, say: `flow "${held.flow}" is at step "${held.step}" in ${now}; take it to \`end\` first, or \`pause\` it to give it up` })
    const was = (await $.store.get(await inKey($), { isVersioned: true })).value
    if (projects.length > 0) await $.store.set(await inKey($), into)
    const said = await start(await ports($), 'flow' in e ? e.flow : '')
    if (!said.ok && projects.length > 0) await $.store.set(await inKey($), was ?? '.')
    const fit = await fitOf($)
    // A run that starts shows itself: nobody has to know a command.
    if (said.ok) void $.ui.open({ id: PANE, title: TITLE })
    return answer(fit === undefined ? said : { ...said, say: `${said.say}\n${fit}` })
  })
  on('tool.call', { tool: 'mcp__flow__step' }, async ($, e) => {
    const said = await step(await ports($), 'id' in e ? e.id : '', () => $.clock.now())
    return answer(said)
  })
  on('tool.call', { tool: 'mcp__flow__status' }, async $ => {
    const said = [await status(await ports($))]
    // An answer written into the file by hand is acted on the first time anyone looks.
    said.push(...(await handSaid($)))
    const open = openLines((await asked($)).text, await $.session.id())
    if (open.length > 0) said.push(`Open questions:\n${open.map(line => `- ${line}`).join('\n')}`)
    const fit = await fitOf($)
    if (fit !== undefined) said.push(fit)
    const projects = await projectsOf($)
    if (projects.length > 0) said.push(`This folder holds projects (${projects.join(', ')}): \`start\` names one as \`in\`, and the run is that project's, by its config. Now: ${(await rootOf($)).slice((await $.session.root()).length + 1) || '.'}`)
    return { result: said.join('\n') }
  })
  on('tool.call', { tool: 'mcp__flow__ask' }, async ($, e) => {
    const input = e as unknown as { question: string; meanwhile?: string; still?: boolean; blocks?: string }
    const held = await asked($)
    const standing = Array.isArray(held.config.answers) ? (held.config.answers as string[]) : []
    if (standing.length > 0 && input.still !== true)
      return {
        result: `Not parked. The person has answered questions of this kind in advance:\n${standing.map(a => `- ${a}`).join('\n')}\nIf one of these settles your question, decide by it and go on, and say in your report what you decided. If none does, ask again with \`still: true\`.`,
      }
    const session = await $.session.id()
    const queuePath = await queueOf($, session)
    const queue = input.blocks === undefined ? '' : ((await $.fs.read(queuePath).catch(() => '')) ?? '')
    const item = input.blocks === undefined ? undefined : findItem(queue, input.blocks)
    if (item !== undefined && 'say' in item) return { result: item.say, isError: true as const }
    const by = await nameOf(await ports($), e.agentId)
    const again = guard(held.config, 'again')
    const parked = park(held.text, { text: input.question, session, ...(input.meanwhile === undefined ? {} : { meanwhile: input.meanwhile }), ...(by === undefined ? {} : { by }) }, again === undefined)
    if (parked.isAgain === true) {
      if (item === undefined || item.waits.includes(parked.id)) return { result: (again ?? '').replaceAll('{text}', input.question).replaceAll('{at}', `Q${parked.id}`) }
      const open = openOf(held.text).find(q => q.id === parked.id)?.text ?? input.question
      await $.fs.write(queuePath, block(queue, item, parked.id, open))
      return { result: `"${open}" is already open as Q${parked.id}; that item now waits on it too.` }
    }
    await $.fs.write(held.path, parked.text)
    if (item !== undefined) await $.fs.write(queuePath, block(queue, item, parked.id, input.question.replace(/\s+/g, ' ').trim()))
    return { result: `Parked as Q${parked.id} in ${held.shown}. ${item !== undefined ? 'That item is not worked until the answer comes; go on with what it does not block' : input.meanwhile === undefined ? 'Go on with what it does not block' : `Go on with: ${input.meanwhile}`}. It is put to the person when the session stops; mention Q${parked.id} when you report.` }
  })
  on('tool.call', { tool: 'mcp__flow__answer' }, async ($, e) => {
    const input = e as unknown as { id: number; answer: string }
    const held = await asked($)
    const only = guard(held.config, 'answer')
    if (only !== undefined && e.agentId !== undefined) return { deny: only.replaceAll('{by}', (await nameOf(await ports($), e.agentId)) ?? 'this agent') }
    const done = answerTo(held.text, input.id, input.answer)
    if (done === undefined) return { result: `No question Q${input.id} in ${held.shown}.`, isError: true as const }
    await $.fs.write(held.path, done.text)
    return { result: await free($, done.say, { id: input.id, answer: input.answer.replace(/\s+/g, ' ').trim(), ...openOf(held.text).filter(q => q.id === input.id).map(q => (q.session === undefined ? {} : { session: q.session }))[0] }) }
  })
  on('tool.call', { tool: 'mcp__flow__red' }, async ($, e) => {
    const input = e as unknown as { ac?: string; never?: string; check?: string; wrong?: string }
    const b = await bench($, e.agentId)
    return input.ac === undefined ? { result: (await redStates(b)) || `no AC in ${b.path}` } : answer(await red(b, input.ac, { ...(input.never === undefined ? {} : { never: input.never }), ...(input.check === undefined ? {} : { check: input.check }), ...(input.wrong === undefined ? {} : { wrong: input.wrong }) }))
  })
  on('tool.call', { tool: 'mcp__flow__prove' }, async ($, e) => answer(await prove(await bench($, e.agentId), (e as unknown as { ac: string }).ac)))
  on('tool.call', { tool: 'mcp__flow__judge' }, async ($, e) => {
    const input = e as unknown as { ac: string; saw: string }
    return answer(await judge(await bench($, e.agentId), input.ac, input.saw))
  })
  on('tool.call', { tool: 'mcp__flow__found' }, async ($, e) => {
    const input = e as unknown as { gap: string; check?: string; judged?: boolean }
    return answer(await found(await bench($, e.agentId), input.gap, { ...(input.check === undefined ? {} : { check: input.check }), isJudged: input.judged === true }))
  })
  on('tool.call', { tool: 'mcp__flow__proven' }, async ($, e) => answer(await proven(await bench($, e.agentId), (e as unknown as { checked?: boolean }).checked === true)))
  on('tool.call', { tool: 'mcp__flow__pause' }, async $ => answer(await pause(await ports($), true, await $.clock.now())))
  on('tool.call', { tool: 'mcp__flow__resume' }, async $ => answer(await pause(await ports($), false, await $.clock.now())))
  on('tool.call', { tool: 'mcp__flow__agent' }, async ($, e) => answer(await give($, await ports($), 'message' in e ? e.message : '')))

  // A foreground command is timed while it runs, past its permission check: waiting for the person is not the command's time.
  on('tool.run', async ($, e, next) => {
    const { tool, agentId: _, ...input } = e as unknown as { tool: string; agentId?: string } & Record<string, unknown>
    const timed = await timedOf($, (await configOf($)).config, tool, input)
    if (timed.key === '' || timed.isBackground) return next(e)
    const from = await $.clock.now()
    const done = await next(e)
    if (done.deny === undefined) await $.store.set(await timingsKey($), record(timed.timings, timed.key, ((await $.clock.now()) - from) / 1000))
    return done
  })

  // What an agent of the run did is read here, as it happens: its exits are judged on it.
  // Before it runs, a call is held to the step: the session leaves the work to the step's agent,
  // and the agent keeps to its step's `deny` and `write`.
  on('tool.call', async ($, e, next) => {
    const run = await ports($)
    const { tool, agentId: _, ...input } = e as unknown as { tool: string; agentId?: string } & Record<string, unknown>
    const config = await run.config()
    const tools = (config.tools ?? {}) as { shell?: Record<string, string>; edit?: Record<string, string>; todo?: Record<string, TodoShape>; background?: Record<string, string> }
    const file = input[tools.edit?.[tool] ?? '']
    const line = input[tools.shell?.[tool] ?? '']
    // An agent of an isolated step reads its paths from the run's workspace.
    const project = await placeOf($)
    const held = await run.load()
    const heldFlow = effectiveFlow(config, held?.state ?? emptyState(), held?.snapshot)
    const housedIn = e.agentId !== undefined && heldFlow !== undefined && stepOf(held, heldFlow, e.agentId)?.step?.isolated === true ? await standing($, held?.ws) : undefined
    const place = housedIn === undefined ? project : { ...project, root: housedIn }
    if (housedIn !== undefined && typeof file === 'string') {
      const abs = absolute(place, file)
      if (abs.startsWith(`${project.root}/`) && !isBookkeeping(project, abs))
        return { deny: `this run works in its workspace, and ${abs} is the project's copy: edit ${housedIn}${abs.slice(project.root.length)}. The work is brought back to the project when the flow ends.` }
    }
    // What the config's guards refuse, they refuse to anyone, run or no run.
    const exists = (path: string) => $.fs.exists(path).catch(() => false)
    const guarded = typeof line === 'string' ? await bashReason(line, place.root, config, place, exists) : typeof file === 'string' ? await editReason(file, config, place, exists) : undefined
    if (guarded !== undefined) return { deny: guarded }
    const refusal = await gateRefusal(run, place, { tool, ...(e.agentId === undefined ? {} : { agentId: e.agentId }), ...(typeof file === 'string' ? { file } : {}) }, await projectsOf($))
    if (refusal !== undefined) return { deny: refusal }
    // The list shows the work; the queue proves it. Whoever claims an entry done is held to that.
    const shapes = tools.todo ?? {}
    const claims = claimed(shapes, tool, input, await listOf($))
    if (claims.length > 0) {
      const state = (await run.load())?.state
      const early = await claimRefusal(await bench($, e.agentId), claims, state?.flow !== undefined && state.done !== true ? state.flow : undefined)
      if (early !== undefined) return { deny: early }
    }
    // A command that took long before goes to the background, so it holds nobody.
    const timed = await timedOf($, config, tool, input)
    const slow = slotReason(timed.slot, timed.timings, timed.key, timed.isBackground)
    if (slow !== undefined) return { deny: slow }
    const done = await next(e)
    if (done.deny !== undefined || done.isError === true) return done
    // An agent that sent a command to the background works on until it is woken by its end.
    if (e.agentId !== undefined && input[tools.background?.[tool] ?? ''] === true) waiting.add(e.agentId)
    const saved = await run.load()
    if (e.agentId === undefined && Object.hasOwn(shapes, tool)) await $.store.set(await listKey($), noted(await listOf($), shapes, { name: tool, input, ...(typeof done.result === 'string' ? { out: done.result } : {}) }))
    // An edit of the work dates every proof before it, whoever made it.
    if (typeof file === 'string' && !isBookkeeping(place, absolute(place, file))) {
      const [abs, was] = [absolute(place, file), await editsOf($)]
      const flow = effectiveFlow(config, saved?.state ?? emptyState(), saved?.snapshot)
      const mine = e.agentId === undefined || flow === undefined ? undefined : stepOf(saved, flow, e.agentId)
      // What its step hands it to write (a test that shows a gap) is not the work.
      const isWork = e.agentId !== undefined && mine?.step?.write === undefined
      await $.store.set(await editsKey($), { last: await $.clock.now(), files: was.files.includes(abs) ? was.files : [...was.files, abs], by: isWork && e.agentId !== undefined ? { ...was.by, [e.agentId]: was.by[e.agentId] ?? file } : was.by })
    }
    if (e.agentId === undefined) return done
    if (!Object.values(saved?.agents ?? {}).some(agent => agent.id === e.agentId)) return done
    const call: Call = { name: tool, said: JSON.stringify(input).slice(0, SAID_MAX), ...(typeof line === 'string' ? { line } : {}), ...(typeof file === 'string' && !isBookkeeping(place, absolute(place, file)) ? { edits: true } : {}) }
    await noteCall(run, e.agentId, call)
    return done
  })

  // After a turn of the step's agent the run takes the exit that holds, and the next step's
  // agent gets what the last one said. Where it stays, the session is told why.
  // What an agent's turn left to say while the session's own turn runs would reach the session
  // after that turn, when the run may stand elsewhere: it waits for the turn's end, and is said
  // only if the run still stands as it did.
  let busy = false
  let kept: { text: string; at: string } | undefined
  const stands = async (run: Ports) => JSON.stringify((await run.load())?.state)
  on('turn.start', async (_, e, next) => {
    if (e.agentId === undefined) busy = true
    else waiting.delete(e.agentId)
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    await redraw($).catch(() => undefined)
    if (e.agentId === undefined) busy = false
    if (e.isAborted) return done
    const run = await ports($)
    if (e.agentId === undefined) {
      const late = kept !== undefined && kept.at === (await stands(run)) ? kept.text : undefined
      kept = undefined
      // A started flow ends at `end`, not wherever the session's turn ran out.
      const put = late ?? (await idle(run)) ?? (await relay($, run)) ?? (await stale($, run)) ?? (await owed($, run))
      if (put !== undefined) await heard($, [put, await advice($)].filter(n => n !== undefined).join('\n'))
      return done
    }
    // Its turn ended on a background command of its own: it is still working, nothing is judged yet.
    if (waiting.has(e.agentId)) return done
    const moved = await afterTurn(run, e.agentId, () => $.clock.now())
    if (moved === undefined) return done
    const said = `From ${moved.from}:\n${e.answer}`
    const tell = async (text: string) => (busy ? void (kept = { text: `${text}\n${said}`, at: await stands(run) }) : heard($, `${text}\n${said}`))
    if ('again' in moved) {
      const back = await give($, run, `${STEP_UNDONE(moved.held)}`)
      if (!back.ok) await tell(`${moved.held}\n${back.say}`)
    } else if ('held' in moved) await tell(moved.held)
    else if (moved.done) await tell(moved.say)
    else {
      const given = await give($, run, said)
      if (!given.ok) await tell(`${moved.say}\n${given.say}`)
    }
    return done
  })
}

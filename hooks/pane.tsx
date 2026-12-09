import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { Board } from '../types'
import { folded, inWork, summary } from './core/board'
import { AcProgress } from './ui/AcProgress'
import { Band } from './ui/Band'
import { EmptyState } from './ui/EmptyState'
import { Header } from './ui/Header'
import { Notice } from './ui/Notice'
import { QuestionCard } from './ui/QuestionCard'
import { QueueGroup } from './ui/QueueGroup'
import { QueueItem } from './ui/QueueItem'
import { Stepper } from './ui/Stepper'
import { isShown, SPACE } from './ui/tokens'

export const PANE = 'flow'
export const TITLE = 'Flow'
/** The done items the pane lists by name; the rest are counted. */
const DONE_SHOWN = 3

/** The value `register.ts` writes, under the same tag; loading until it first does. */
const shown = atom({ plugin: 'flow', key: 'board' } as const, { run: null, items: [], questions: [], isLoading: true } as Board, { shape: 'board-2' })
/** The board's pieces the person flipped from their default (shown or hidden), by key. */
const toggled = atom({ plugin: 'flow', key: 'toggled' } as const, [] as string[])

/** The work beside the chat, composed of its pieces: the run (header, steps with their agents),
 * the ACs, the questions, then the queue: open, waiting on the person, done.
 * The press of `pause` and an answer typed under a question are acted on in `register.ts`. */
export const register: Register = on => {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box } = ui
    const board = await read($, shown)
    const flipped = new Set(await read($, toggled))
    const onToggle = (key: string) => void update($, toggled, keys => (keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key]))
    const { run, items, questions } = board
    const flows = () => void $.command.run({ command: 'flow-mod' }).catch(() => undefined)
    const open = items.filter(i => i.state === 'open')
    const waits = items.filter(i => i.state === 'waits')
    const done = folded(items.filter(i => i.state === 'done'), flipped.has('more-DONE') ? Infinity : DONE_SHOWN)
    const acs = items.filter(i => i.isAc)
    const workers = inWork(items, run?.agents ?? [])
    const item = (i: Board['items'][number], lines: number) => (
      <QueueItem ui={ui} item={i} lines={lines} isOpen={isShown(flipped, `item-${i.line}`, false)} onToggle={onToggle} worker={workers.get(i.line)} />
    )
    // Before an agent names the item it proves, the step's agents work all the open ones.
    const crew = (run?.agents ?? []).filter(a => a.step === run?.step).map(a => a.name)
    const note = workers.size === 0 && crew.length > 0 ? `all worked by ${crew.join(', ')}` : undefined
    const group = (title: string, count: number, rows: ReturnType<typeof item>[], isDefault = true, extra: { note?: string; more?: number } = {}) => (
      <QueueGroup ui={ui} title={title} count={count} isOpen={isShown(flipped, `group-${title}`, isDefault)} onToggle={onToggle} {...extra}>{rows}</QueueGroup>
    )

    return (
      <Box flexDirection="column" rowGap={SPACE.group} overflow="hidden">
        {run === null ? (
          <EmptyState ui={ui} kind={board.isLoading === true ? 'loading' : board.error !== undefined ? 'error' : 'none'} error={board.error} onAction={flows} />
        ) : (
          <Box flexDirection="column" rowGap={SPACE.row}>
            <Header ui={ui} run={run} onCollapse={() => void $.ui.close({ id: PANE }).catch(() => undefined)} />
            {run.failed !== undefined && <Notice ui={ui} text={run.failed} />}
            {board.error !== undefined && <Notice ui={ui} text={board.error} />}
            <Stepper ui={ui} run={run} toggled={flipped} onToggle={onToggle} />
          </Box>
        )}
        {acs.length > 0 && <AcProgress ui={ui} done={acs.filter(i => i.state === 'done').length} total={acs.length} />}
        {questions.length > 0 && (
          <Box flexDirection="column" rowGap={SPACE.row}>
            {questions.map(q => <QuestionCard ui={ui} question={q} />)}
          </Box>
        )}
        {open.length > 0 && group('OPEN', open.length, open.map(i => item(i, 2)), true, note === undefined ? {} : { note })}
        {waits.length > 0 && group('WAITING ON YOU', waits.length, waits.map(i => item(i, 2)))}
        {done.rows.length > 0 && group('DONE', done.rows.length + done.more, done.rows.map(i => item(i, 1)), open.length + waits.length > 0, { more: done.more })}
      </Box>
    )
  })

  // The board collapsed to one line above the prompt, while there is anything on it and the pane
  // is closed; its control expands it. Open or not is the engine's own record.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const said = e.props.hasSurvey ? undefined : summary(await read($, shown))
    if (said === undefined) return next(e)
    // Expanded, the board is the pane alone: its header holds the control that collapses it.
    if ((await $.ui.panes().catch(() => [])).some(p => p.id === PANE)) return next(e)
    return <Band ui={$.ui.resolve(e)} summary={said} isBoardOpen={false} onToggle={() => void $.ui.open({ id: PANE, title: TITLE }).catch(() => undefined)} />
  })
}

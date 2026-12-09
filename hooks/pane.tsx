import { atom, read } from 'claude-code'
import type { Register } from 'claude-code'
import type { Board } from '../types'
import { folded, glance } from './core/board'

export const PANE = 'flow'
export const TITLE = 'Flow'
/** The done items the pane lists by name; the rest are counted. */
const DONE_SHOWN = 3
const MARK = { done: '✓', open: '○', waits: '?' } as const

/** The value `register.ts` writes, under the same tag. */
const shown = atom({ plugin: 'flow', key: 'board' } as const, { run: null, items: [], questions: [] } as Board, { shape: 'board-1' })

/** The work beside the chat: the run's steps in the order written, the one it stands on and who
 * works it; the queue, each item with where it stands; the questions parked for the person.
 * The press of `pause` and an answer typed under a question are acted on in `register.ts`. */
export const register: Register = on => {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const { run, items, questions } = await read($, shown)
    const queue = folded(items, DONE_SHOWN)

    return (
      <Box flexDirection="column">
        {run === null ? (
          <Text dimColor>No flow is running.</Text>
        ) : (
          <Box flexDirection="column">
            <Text bold>{`${run.flow}${run.isPaused ? ' (paused)' : ''}`}</Text>
            {run.steps.map(id => (
              <Text dimColor={id !== run.step}>{`${id === run.step ? '▶' : ' '} ${id}`}</Text>
            ))}
            {run.agents.map(agent => (
              <Text dimColor={!agent.isBusy}>{`${agent.name}: ${agent.isBusy ? 'working' : `${agent.turns} turn(s)`}${agent.last === undefined ? '' : ` · ${agent.last}`}`}</Text>
            ))}
            <Button key="pause" label={run.isPaused ? 'Resume' : 'Pause'} onPress={() => undefined} />
          </Box>
        )}
        {questions.length > 0 && <Text bold>Questions for you</Text>}
        {questions.map(q => (
          <Box flexDirection="column">
            <Text>{`Q${q.id} ${q.text}`}</Text>
            <Input key={`answer-${q.id}`} placeholder="Your answer" submitLabel="answer" onSubmit={() => undefined} />
          </Box>
        ))}
        {items.length > 0 && <Text bold>Queue</Text>}
        {queue.rows.map(item => (
          <Text dimColor={item.state === 'done'}>{`${MARK[item.state]} ${item.text}`}</Text>
        ))}
        {queue.more > 0 && <Text dimColor>{`${MARK.done} ${queue.more} more done`}</Text>}
      </Box>
    )
  })

  // The same board in one line above the prompt, while there is anything on it.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const line = e.props.hasSurvey ? undefined : glance(await read($, shown))
    if (line === undefined) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box>
        <Text dimColor>{`${line} `}</Text>
        <Button key="board" label="Board" onPress={() => void $.ui.open({ id: PANE, title: TITLE })} />
      </Box>
    )
  })
}

import { atom, read } from 'claude-code'
import type { Register } from 'claude-code'
import type { Run } from '../types'

export const PANE = 'flow'

/** The value `register.ts` writes, under the same tag. */
const shown = atom({ plugin: 'flow', key: 'run' } as const, null as Run | null, { shape: 'run-1' })

/** The run beside the chat: its steps in the order written, the one it stands on, who works it. */
export const register: Register = on => {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const run = await read($, shown)
    if (run === null) return <Text dimColor>No flow is running.</Text>

    return (
      <Box flexDirection="column">
        <Text bold>{`${run.flow}${run.isPaused ? ' (paused)' : ''}`}</Text>
        {run.steps.map(id => (
          <Text dimColor={id !== run.step}>{`${id === run.step ? '▶' : ' '} ${id}`}</Text>
        ))}
        {run.agents.map(agent => (
          <Text dimColor={!agent.isBusy}>{`${agent.name}: ${agent.isBusy ? 'working' : `${agent.turns} turn(s)`}`}</Text>
        ))}
      </Box>
    )
  })
}

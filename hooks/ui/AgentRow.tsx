import type { Run } from '../../types'
import { readable } from '../core/board'
import { MARK_CELLS, SPACE, TONE, type Toggle, type Ui } from './tokens'

/** An agent: its name and whether it works, what it was asked, and its last call, whole when pressed. */
export function AgentRow({ ui, agent, isOpen, onToggle }: { ui: Ui; agent: Run['agents'][number]; isOpen: boolean; onToggle: Toggle }) {
  const { Box, Button, Text } = ui
  const key = `call-${agent.name}`
  return (
    <Box flexDirection="row" columnGap={SPACE.inline}>
      <Box width={MARK_CELLS} flexShrink={0}>
        <Text color={agent.isBusy ? 'success' : TONE.tertiary}>{agent.isBusy ? '●' : '○'}</Text>
      </Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        <Box flexDirection="row" columnGap={SPACE.inline}>
          <Text bold color={TONE.primary}>{agent.name}</Text>
          <Text color={TONE.secondary}>{agent.isBusy ? 'working' : `${agent.turns} turn${agent.turns === 1 ? '' : 's'}`}</Text>
        </Box>
        {agent.doing !== undefined && <Text color={TONE.secondary} wrap="truncate-end" maxLines={1}>{agent.doing}</Text>}
        {agent.last !== undefined && (
          <Button key={key} plain onPress={() => onToggle(key)}>
            <Text color={TONE.tertiary}>{isOpen ? '▾ ' : '▸ '}</Text>
            <Text color={TONE.tertiary} wrap="wrap" maxLines={isOpen ? undefined : 1}>{readable(agent.last)}</Text>
          </Button>
        )}
      </Box>
    </Box>
  )
}

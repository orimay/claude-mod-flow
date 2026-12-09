import type { Summary } from '../core/board'
import { SPACE, TONE, type Ui } from './tokens'

/** The run in one line above the prompt: flow and step first, paused in its colour, the counts
 * quieter, and the button that opens or closes the board. */
export function Band({ ui, summary, isBoardOpen, onToggle }: { ui: Ui; summary: Summary; isBoardOpen: boolean; onToggle: () => void }) {
  const { Box, Button, Text } = ui
  const rest = [...summary.counts, ...(isBoardOpen ? [] : ['runs on with the board closed; /flow-board opens it'])].join(' · ')
  return (
    <Box flexDirection="row" columnGap={SPACE.inline}>
      {summary.lead !== undefined && <Text bold color={TONE.primary}>{summary.lead}</Text>}
      {summary.isPaused && <Text color="warning">‖ paused</Text>}
      {rest !== '' && (
        <Box flexShrink={1}>
          <Text color={TONE.secondary} wrap="truncate-end" maxLines={1}>{rest}</Text>
        </Box>
      )}
      <Button key="board" label={isBoardOpen ? '▾ Board' : '▸ Board'} onPress={onToggle} />
    </Box>
  )
}

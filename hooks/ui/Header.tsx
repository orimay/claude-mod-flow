import type { Run } from '../../types'
import { SPACE, TONE, type Ui } from './tokens'

/** The run's header: the flow, its state in a word with a mark, Pause or Resume, and the
 * control that collapses the board back into the band. */
export function Header({ ui, run, onCollapse }: { ui: Ui; run: Run; onCollapse?: () => void }) {
  const { Box, Button, Text } = ui
  return (
    <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={SPACE.inline}>
      <Box flexDirection="row" columnGap={SPACE.inline} flexShrink={1}>
        <Text size="heading" bold color={TONE.primary} wrap="truncate-end" maxLines={1}>{run.flow}</Text>
        <Text color={run.isPaused ? 'warning' : 'success'}>{run.isPaused ? '‖ paused' : '● running'}</Text>
      </Box>
      <Box flexDirection="row" columnGap={SPACE.inline}>
        <Button key="pause" label={run.isPaused ? 'Resume' : 'Pause'} variant={run.isPaused ? 'primary' : 'secondary'} onPress={() => undefined} />
        {onCollapse !== undefined && <Button key="board" label="▾ Board" onPress={onCollapse} />}
      </Box>
    </Box>
  )
}

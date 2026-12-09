import type { Board } from '../../types'
import { MARK_CELLS, SPACE, TONE, type Toggle, type Ui } from './tokens'

type Item = Board['items'][number]

/** One queue item: its mark, then its text cut to `lines` until pressed; the item in work names its agent. */
export function QueueItem({ ui, item, lines, isOpen, onToggle, worker }: { ui: Ui; item: Item; lines: number; isOpen: boolean; onToggle: Toggle; worker?: string }) {
  const { Box, Button, Text } = ui
  const key = `item-${item.line}`
  const [mark, color] = item.state === 'done' ? ['✓', TONE.tertiary] : item.state === 'waits' ? ['?', 'warning'] : worker !== undefined ? ['▶', 'claude'] : ['○', TONE.secondary]
  return (
    <Box flexDirection="row" columnGap={SPACE.inline}>
      <Box width={MARK_CELLS} flexShrink={0}>
        <Text color={color}>{mark}</Text>
      </Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        <Button key={key} plain onPress={() => onToggle(key)}>
          <Text color={TONE.tertiary}>{isOpen ? '▾ ' : '▸ '}</Text>
          <Text color={item.state === 'done' ? TONE.tertiary : TONE.primary} wrap="wrap" maxLines={isOpen ? undefined : lines}>
            {item.text}
          </Text>
        </Button>
        {worker !== undefined && <Text size="caption" color={TONE.secondary}>{`in work · ${worker}`}</Text>}
      </Box>
    </Box>
  )
}

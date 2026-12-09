import type { RenderNode } from 'claude-code'
import { SPACE, TONE, type Toggle, type Ui } from './tokens'

/** A queue group: its caption and count, pressed to fold it, who works its items when no row
 * says, its rows, and how many it leaves out. */
export function QueueGroup({ ui, title, count, isOpen, onToggle, note, more = 0, children }: { ui: Ui; title: string; count: number; isOpen: boolean; onToggle: Toggle; note?: string; more?: number; children?: RenderNode[] }) {
  const { Box, Button, Text } = ui
  const key = `group-${title}`
  return (
    <Box flexDirection="column" rowGap={SPACE.row}>
      <Button key={key} plain onPress={() => onToggle(key)}>
        <Text size="caption" bold color={TONE.secondary}>{`${isOpen ? '▾' : '▸'} ${title} · ${count}`}</Text>
      </Button>
      {isOpen && note !== undefined && <Text size="caption" color={TONE.secondary}>{note}</Text>}
      {isOpen && children}
      {isOpen && more > 0 && (
        <Button key={`more-${title}`} plain onPress={() => onToggle(`more-${title}`)}>
          <Text color={TONE.tertiary}>{`▸ +${more} more done`}</Text>
        </Button>
      )}
    </Box>
  )
}

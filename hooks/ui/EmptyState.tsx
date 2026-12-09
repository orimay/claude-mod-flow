import { SPACE, TONE, type Ui } from './tokens'

/** The board with no run on it: still loading, no run, or a config that does not load. */
export function EmptyState({ ui, kind, error, onAction }: { ui: Ui; kind: 'loading' | 'none' | 'error'; error?: string; onAction: () => void }) {
  const { Box, Button, Text } = ui
  if (kind === 'loading') return <Text color={TONE.secondary}>Loading the board…</Text>
  const [mark, headline, help] =
    kind === 'error'
      ? ['!', 'The flow config does not load', error ?? '']
      : ['◇', 'No flow is running', 'A request is worked through a flow: its steps, their agents and the queue show here. Ask for work and the session starts one; /flow-board brings this board back.']
  return (
    <Box flexDirection="column" alignItems="center" rowGap={SPACE.row}>
      <Text color={kind === 'error' ? 'warning' : TONE.tertiary}>{mark}</Text>
      <Text bold color={TONE.primary}>{headline}</Text>
      <Text color={TONE.secondary} wrap="wrap">{help}</Text>
      <Button key="flows" label="Show flows" onPress={onAction} />
    </Box>
  )
}

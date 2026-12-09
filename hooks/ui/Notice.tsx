import { MARK_CELLS, SPACE, TONE, type Ui } from './tokens'

/** A problem of the run the person should see: an agent not started, a config that does not load. */
export function Notice({ ui, text }: { ui: Ui; text: string }) {
  const { Box, Text } = ui
  return (
    <Box flexDirection="row" columnGap={SPACE.inline}>
      <Box width={MARK_CELLS} flexShrink={0}>
        <Text color="warning" bold>!</Text>
      </Box>
      <Box flexShrink={1}>
        <Text color={TONE.primary} wrap="wrap">{text}</Text>
      </Box>
    </Box>
  )
}

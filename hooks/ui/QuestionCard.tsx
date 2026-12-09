import { MARK_CELLS, SPACE, TONE, type Ui } from './tokens'

/** A question parked for the person: its badge beside its text, the field that answers it under it. */
export function QuestionCard({ ui, question }: { ui: Ui; question: { id: number; text: string } }) {
  const { Box, Input, Text } = ui
  return (
    <Box flexDirection="row" columnGap={SPACE.inline}>
      <Box minWidth={MARK_CELLS} flexShrink={0}>
        <Text color="warning" bold>{`Q${question.id}`}</Text>
      </Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} rowGap={SPACE.row}>
        <Text color={TONE.primary} wrap="wrap">{question.text}</Text>
        <Input key={`answer-${question.id}`} placeholder="Your answer" submitLabel="Answer" onSubmit={() => undefined} />
      </Box>
    </Box>
  )
}

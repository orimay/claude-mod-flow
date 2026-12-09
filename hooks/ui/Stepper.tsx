import type { Run } from '../../types'
import { AgentRow } from './AgentRow'
import { isShown, MARK_CELLS, SPACE, TONE, type Toggle, type Ui } from './tokens'

/** The flow's steps, one per row: what the run was asked, a mark for each step's place (passed,
 * current, later), what a step does (the current one's shown, the others when pressed), and the
 * agents under the step they work. */
export function Stepper({ ui, run, toggled, onToggle }: { ui: Ui; run: Run; toggled: ReadonlySet<string>; onToggle: Toggle }) {
  const { Box, Button, Text } = ui
  const at = run.steps.indexOf(run.step)
  return (
    <Box flexDirection="column" rowGap={SPACE.row}>
      {run.request !== undefined && <Text color={TONE.secondary} wrap="truncate-end" maxLines={1}>{`Asked: ${run.request.split('\n')[0]}`}</Text>}
      {run.steps.map((id, i) => {
        const key = `step-${id}`
        const about = run.about?.[id]
        return (
          <Box flexDirection="row" columnGap={SPACE.inline}>
            <Box width={MARK_CELLS} flexShrink={0}>
              <Text color={i === at ? 'claude' : TONE.tertiary}>{i < at ? '✓' : i === at ? '▸' : '·'}</Text>
            </Box>
            <Box flexDirection="column" flexGrow={1} flexShrink={1}>
              <Button key={key} plain onPress={() => onToggle(key)}>
                <Text color={TONE.tertiary}>{isShown(toggled, key, i === at) ? '▾ ' : '▸ '}</Text>
                <Text bold={i === at} color={i === at ? TONE.primary : i < at ? TONE.secondary : TONE.tertiary}>{id}</Text>
              </Button>
              {about !== undefined && about !== '' && isShown(toggled, key, i === at) && <Text color={TONE.secondary} wrap="wrap">{about}</Text>}
              {run.agents
                .filter(agent => agent.step === id)
                .map(agent => (
                  <AgentRow ui={ui} agent={agent} isOpen={isShown(toggled, `call-${agent.name}`, false)} onToggle={onToggle} />
                ))}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

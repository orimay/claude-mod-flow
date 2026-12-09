import type { Ui } from './tokens'

/** How many of the ACs are proven. */
export function AcProgress({ ui, done, total }: { ui: Ui; done: number; total: number }) {
  const { Progress } = ui
  return <Progress label="ACs" value={done} max={total} valueText={`${done}/${total}`} />
}

/** The run as the pane draws it: where it stands among its steps, and who works it. */
export type Run = {
  flow: string
  step: string
  steps: string[]
  isPaused: boolean
  agents: { name: string; isBusy: boolean; turns: number }[]
}

declare module 'claude-code' {
  interface PluginState {
    flow: { run: Shaped<Run | null> }
  }
  /** The mod's own tools, so a hook on one reads its input typed. */
  interface McpToolInputs {
    mcp__flow__start: { flow: string }
    mcp__flow__step: { id: string }
    mcp__flow__status: Record<string, never>
    mcp__flow__agent: { message: string }
    mcp__flow__pause: Record<string, never>
    mcp__flow__resume: Record<string, never>
    mcp__flow__ask: { question: string; meanwhile?: string; still?: boolean; blocks?: string }
    mcp__flow__answer: { id: number; answer: string }
    mcp__flow__red: { ac?: string; never?: string }
    mcp__flow__prove: { ac: string }
    mcp__flow__judge: { ac: string; saw: string }
    mcp__flow__found: { gap: string; check?: string; judged?: boolean }
    mcp__flow__proven: { checked?: boolean }
  }
}

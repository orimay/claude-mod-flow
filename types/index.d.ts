/** The run as the board draws it: where it stands among its steps, and who works it. */
export type Run = {
  flow: string
  step: string
  steps: string[]
  isPaused: boolean
  /** What the run was asked: the message its first step's agent was given. */
  request?: string
  /** Each step's job: its config `description`, or its prompt's first sentence. */
  about?: Record<string, string>
  /** Why the step's agent could not be started. */
  failed?: string
  /** `step`: the step it works; `last`: the command line or the tool of its latest call;
   * `doing`: the message it works on; `ac`: the AC its latest `prove` or `red` named. */
  agents: { name: string; step?: string; isBusy: boolean; turns: number; last?: string; doing?: string; ac?: string }[]
}

/** What is drawn of the work: the run, the queue's items and the questions still open. */
export type Board = {
  run: Run | null
  /** `line`: its line in the queue file, from 1, as the `prove` tool names an AC. */
  items: { line: number; text: string; state: 'open' | 'done' | 'waits'; isAc: boolean }[]
  questions: { id: number; text: string }[]
  /** Nothing was drawn yet: the run is not known to be absent. */
  isLoading?: true
  /** A config that does not load: what is wrong with it. */
  error?: string
}

declare module 'claude-code' {
  interface PluginState {
    flow: { board: Shaped<Board>; toggled: string[] }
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

# validate: how this plugin's work is proven false

1. Read .claude/flow/steps/start.md: the test commands and what a test can reach.
2. The `red` tool with no AC first: a check that failed for a reason other than its AC names is a gap.
3. Run `claude plugin test .` and `claude plugin validate .`; `bunx tsc -p . --noEmit` in the background while reading the work.
4. A claim "test X shows safeguard Y": read the assertion, or neuter the code it names in a scratch copy; a test that passes without the safeguard is a gap.
5. A message the model reads is part of the work: read each changed one cold, as the agent that gets it.
6. You write only tests; gaps go through the `found` tool.
7. A change to the mod's UI is held to the `ui-design-mastery` skill: each principle it breaks is a gap. A check that names the workspace's path is a gap too.
8. The mod's UI is held to the skills named in `start.md` 10: a board piece that is not its own single-job component, a mark on a different row than its text, or a part whose meaning a first-time reader cannot tell (what a step is, which open item is worked now and by whom, what closing the pane does and how it reopens) is a gap.

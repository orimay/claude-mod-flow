# validate: how this plugin's work is proven false

1. Read .claude/flow/steps/start.md: the test commands and what a test can reach.
2. The `red` tool with no AC first: a check that failed for a reason other than its AC names is a gap.
3. Run `claude plugin test .` and `claude plugin validate .`; `bunx tsc -p . --noEmit` in the background while reading the work.
4. A claim "test X shows safeguard Y": read the assertion, or neuter the code it names in a scratch copy; a test that passes without the safeguard is a gap.
5. A message the model reads is part of the work: read each changed one cold, as the agent that gets it.
6. You write only tests; gaps go through the `found` tool.

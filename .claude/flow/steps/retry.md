# retry: closing what validation found

1. The `red` tool with no AC lists what was seen red. Read the validator's test before trusting it: it can be wrong itself. Fix it, then show it failing for the right reason before fixing the code.
2. Run the checks as .claude/flow/steps/start.md says, in the workspace.
3. After the fix: `bun scripts/shipped.ts`, then the whole suite.

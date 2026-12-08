# start: how this plugin's work is done

1. Read README.md and defaults.yaml: every list, pattern, command and refusal text lives in defaults.yaml; the code under hooks/ holds mechanisms only. A new key goes into defaults.yaml and schema/flow.schema.json, and is removable with `name: null`.
2. `hooks/core/` is pure logic over ports, each file with its test beside it; `hooks/register.ts` wires it to the engine; `hooks/workspace.ts` makes and lands workspaces.
3. Tests: `claude plugin test .` (about 4s; Claude Code 2.1.335 or later). Check `claude --version` first: under an older one the hooks module does not load (`"fs.remove" is not an event`) and every test that loads it fails, which says nothing of the work. Then use a newer binary by its path (an editor extension ships one) in every command and check. Checks: `claude plugin validate .` and `bunx tsc -p . --noEmit` (slow: in the background).
4. A test imports from `'claude-code/testing'`, answers every port it needs with `on(...)` before the first call on `$`, and has no disk.
5. After changing defaults.yaml, the schema, a skill, README.md or a hooks source: `bun scripts/shipped.ts`, or `hooks/shipped.test.ts` tests stale texts.
6. Test-first: write the test, see it fail for the reason its AC names (the `red` tool), then change the code.
7. Do not commit, describe or push.

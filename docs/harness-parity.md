# Harness parity

The 69 safeguards of the retired harness that the CLI plugin carried (its own map, one row per harness test, is in this repository's history), against this mod. Rows are grouped by the CLI test that showed them; the number is how many harness safeguards that test stood for. A carried group names the mod test (in `hooks/`) that shows it. Not carried: the reason.

| CLI test | N | Verdict | Mod test, or reason |
| --- | --- | --- | --- |
| `agentStop: a step agent may not stop … before its step is done`; `agent: a turn that left its step undone is sent back, once` | 2 | carried | `register`: an agent that leaves its step undone is sent back once, and a session that stops short of the end is told what the run waits for |
| `exits: an isolated step is not left while nobody studied how its repo is worked in parallel` | 2 | carried | `config`: a workspace recipe is usable with `create` or `clone` …; `register`: held by `unstudied`. The default `clone` recipe makes every project usable from the start |
| `agents: the isolated steps of one flow run work in one workspace, named by the run`; `ws: while a run has a workspace, its agents edit the workspace copy` | 2 | carried | `register`: an isolated step is worked in a workspace of the run … |
| `ws: the end of a run runs the recipe's finish commands and remove, and keeps the workspace when one fails` | 1 | carried | `run`: a run with a workspace ends only once its work is brought back … |
| `ws: once the work is back, every proven AC check runs again in the project …` | 1 | carried | `register`: an isolated step is worked in a workspace … (the proven checks run in `/work` after the land) |
| `ws: a copy inside the tree it copies brings back what changed in it, and only that` | 1 | carried | `ws`: a copy brings back what changed in it, and only that (the copy lies outside the tree) |
| `ws: a recipe is tried before a run relies on it: two workspaces …` | 3 | not carried | The built-in `clone` needs no trial: the mod makes the copy and lands it itself, and ten `ws` tests hold that. A project's own `create` recipe is tried by hand and recorded as `proof` (flow-config skill); a failing `create` leaves the step in place with the command's output |
| `judge: an AC without a check is ticked by the verdict of an agent that did not write the work` | 2 | carried | `prove`: judge: only an agent that did not write the work judges an AC without a check |
| `prove: refuses what cannot fail, ticks with a receipt, goes stale on an edit` | 4 | carried | `prove`: an AC nobody saw fail is not proven …; `register`: an AC is proven by its check, seen red first … |
| `prove: the tick lands on the AC it proved, wherever the queue moved it` | 1 | carried | `queue`: an AC is ticked where it stands now, and not at all once it is gone |
| `red: an AC is proven only once its check was seen to fail …` | 1 | carried | `prove`: red: a check that passes already is not red … |
| `found: a gap already open in the queue is not recorded twice` | 2 | carried | `prove`: found: … a vague or repeated one is not |
| `queue: an AC without a check is open and cannot be proven until it has one` | 1 | carried | `prove`: unproven: open, hand-ticked, stale and waiting ACs each say why |
| `checks: no-op, inspect-only, vacuous, silent runner`; `… only reads version-control history …`; `… filter matched no tests …` | 5 | carried | `shell` (three tests, on the shipped patterns); `prove`: a check that cannot fail, only reads, or fails is refused |
| `checkpoint: edited repos must be clean, unknown is not clean`; `vcs: nearest marker, dirty command, unknown is not clean` | 2 | carried | `vcs`: each repo that holds an edited file is asked once …; `prove`: … and so is an uncheckpointed tree |
| `tree: a changed, added or removed file is told without a VCS …` | 3 | carried | `prove`: a check that passed on this very tree is not run again; an edit runs it again; `ws`: a time that moved alone is no change |
| `questions: park, answer in a prompt, digest once`; `… one that blocks an item holds it …`; `ask: the same question … not parked twice`; `answer: only the user records an answer` | 7 | carried | `questions` (five tests); `queue`: an item waits on each unanswered question under it; `register`: a question is parked without stopping the work … answered only by them |
| `exits: a step is not left while the user's latest answer asks something back` | 1 | carried | `held`: a step is not left while the latest answer of the session asks something back |
| `exits: a check command decides, the last exit is the fallback` | 1 | carried | `exits`: the first exit whose condition holds is the one … |
| `steps: transitions, exit conditions, max, transient step, main-session edits` | 1 | carried | `gate`: while a step runs the session does not edit the work …; `steps` (eight tests) |
| `write: a step that writes only tests may not touch the work, wherever its tree is` | 1 | carried | `gate`: a step's agent is refused the tools its step denies and the files outside what it may write |
| `context: each advice once, the learn pass once …` | 1 | carried | `context` (two tests) |
| `defaults: a project with no flow of its own still has fulfill …` | 3 | carried | `defaults.yaml` holds `fulfill` with a `validate` step that writes only tests; the shipped file is held to the schema by `claude plugin validate`. No mod test runs the shipped flow end to end |
| `tools: the source names no tool …` | 3 | carried | `shipped.test.ts`: every tool the shipped texts name (config, skills, README, the code's messages) is one the plugin registers, and every registered tool is named in a skill. Engine tool names are data (`tools` in `defaults.yaml`) |
| `config edits: invalid is reported at the edit, pinned entries stay` | 1 | changed | `config`: an invalid layer is left out and named with its path; `fit`: named at `start` and `status`, not at the edit. `pinned` is gone: `agents.repair` tells agents a reachable step the person wrote stays |
| `recipes: kept only with a probe that passes …` (two CLI tests) | 4 | not carried | A recipe is a file the step's `read` holds its agent to; a probe that keeps one is an AC with a check (plan §14.27) |
| `slot: commands run in the background …; only the measured-quick stay in front` | 1 | carried | `slot` (three tests); `register`: a command that took long in the foreground is sent to the background the next time |
| `slot: what is stuck is told by processor time and output`; `flow run stops the idle and the endless`; `one holder at a time …`; `leaves no process behind`; `runs: flow run lists what runs …` | 12 | not carried | The engine runs background commands and gives no event when one ends, so the mod cannot watch, queue or stop them (plan §14.27). The engine's own task list and stop are what the person has |

Carried 49, changed 1, not carried 19: 69.

Added here and not in the CLI: a start in one of a folder's `projects` by the `in` input (`register`), `reason` winning over a lower layer's commands (`config`), the three-way merge of a file changed on both sides (`ws`).

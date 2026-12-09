---
name: flow-config
description: Read, extend or repair the flow config - flows and steps, the workspace recipe, guards, VCS kinds, tools, thresholds. Use when a step has no instructions, the workspace recipe is missing or fails, a guard misfires, no flow fits a request, or the user wants the flow to behave differently.
---

# Flow config

Nothing the plugin knows is in its code. Every list, pattern, command and threshold is data, in three layers:

1. `defaults.yaml` in the plugin: read it to see what exists; every entry is commented there.
2. `~/.claude/flow.yaml`: the user's, for every project.
3. `<project>/.claude/flow.yaml`: this project's.

A later layer is laid on the earlier: maps merge key by key, lists and scalars are replaced, `name: null` removes an entry. `schema/flow.schema.json` in the plugin describes every key. A layer that breaks the schema is skipped whole; `start` and `status` name it, with a step no exit leads to and a file under `.claude/flow/steps/` no step uses. Call `status` after every edit of the config.

What holds for every project of the user goes to `~/.claude/flow.yaml`; what is one project's way, to the project.

## A folder that holds projects

A folder of several projects lists them in its own `.claude/flow.yaml`: `projects: [apps/a, packages/b]`, paths from the folder. Each project keeps its own `.claude/flow.yaml` and step instructions, and works the same when opened by itself.

- There `start` names the project as `in`; `in: .` runs the flow at the folder itself. A start without `in` is refused with the list.
- The run is the project's: its config (defaults < the user's < the project's file), its workspace, its guards. The folder's file adds nothing to it; it holds `projects` and what concerns the folder alone.
- A run standing in one project is taken to `end`, or paused, before a flow starts in another.

## What can be changed

| Section | Holds |
| --- | --- |
| `flows` | Named flows. A step has `prompt`, `instructions`, `read`, `then` (exits with conditions), `max`, `deny`, `write`, `isolated`, `agent`, `model`, `effort`, `ask`, `auto` |
| `workspace` | `'.'`: how the project is worked apart from the user's tree (`clone` with `mode`, or `create` / `setup` / `finish`; `remove`, `instructions`, `proof`), or the `reason` it cannot be, or `disabled: true` |
| `tools` | Which tools edit files or run shell commands, and the input field holding the path or command; `background`, the input that sends a shell call to the background; `todo`, the task-list tools. Add an MCP tool here and every guard covers it |
| `vcs` | Kinds of repo: `marker`, a `dirty` command (prints what is not checkpointed), a `hint` |
| `shell` | Regexes that classify commands: wrappers, no-ops, inspect-only, test runners and the summary each must print |
| `guards` | `bash` and `edit` rules (pattern and reason), `stray` root files, `tree` (what is not the work, what is carried all the same), and the texts of the refusals: `red`, `seen`, `vague`, `instructions`, `answer`, `again`, `follow`, `dry`, `background`, `later` |
| `agents` | `model` and `effort` of step agents, `auto` (the run moves by itself), `repair` (what every agent is told about keeping the config fit), `rulings` (what every agent is told about findings and the person's rulings: dealt with at once) |
| `context` | What the session is told as its context fills, and the learn pass |
| `questions`, `answers` | Where parked questions live; the user's standing answers |
| `slot` | When a shell command counts as long and goes to the background |

## Rules

- A guard that misfires is fixed by editing its entry, never by rewording a command to slip past it.
- A running flow keeps the `then`, `deny`, `write` and `max` it started with; a change to them takes effect on its next run.
- When the work changes how a step is done, repair the project's layer and the step's instructions, and remove what nothing uses any more (a step no exit reaches, instructions no step names). A reachable step the user wrote stays: name it in your report instead.
- `disabled` and `answers` are the user's: never set them yourself.

## Studying a step

A step without `instructions` says what it is for, not how this project does it. Before working it:

1. Find how the project does it: the exact commands, their order, what counts as done, how it usually goes wrong. Run them; record only what you saw work.
2. Write that to `.claude/flow/steps/<step>.md`: ordered, one meaning per sentence, each claim with the command that showed it.
3. Set the step's `instructions` to the file in the project's `.claude/flow.yaml`.

The step is not left until that file exists (`guards.instructions`). Write it from what the work showed you, at the end of your first turn at the latest. In a workspace, write both files there: they are brought back with the work (`guards.tree.carry`).

A validating step's instructions say where this project's work tends to break and what was shown to catch it. They do not prescribe the form of the proof: the tester's job is to show the work false, and it picks the means, be it a test, a probe, a measurement, a reading, a second opinion on a poem.

`read` lists files the step's agent must read before it works (the project's rules, a skill): no exit holds until it has.

## A request no flow fits

Flows are data, and a flow that meets a request its steps mean nothing for is extended, not endured.

- Before a start: add a flow for that kind of request under `flows` in the project's config, with the steps that kind of work really has (research: gather, then challenge the findings; a release: build, verify, publish). Keep the pair "one agent makes, another tries to show it false" wherever a result can be wrong.
- One step that some requests do not need: give the step before it an exit that goes around, on a condition, written before the plain exit.

  ```yaml
  then:
    - { to: end, when: { check: test ! -e package.json } }   # nothing to build here
    - build
  ```

- In a run: a run keeps the exits it started with. A step's agent that finds its step does not fit the request calls `pause`, writes the flow or the exit that does fit into the config, and reports that. The main session then starts the fitting flow; the ACs in the queue stay.

## Exits

`then` lists a step's exits. They are judged in the order written, and only the first whose `when` holds can be taken; when none holds, the step cannot be left and a stop is refused. So order them from the most demanding to the fallback, and leave the last without `when` only if leaving that way is always right.

```yaml
then:
  - { to: end, when: { check: flow proven } }   # nothing open: done
  - retry                                       # otherwise
```

- An entry is a step id (always holds) or `{ to: <id>, when: <condition> }`.
- `when` is `true`, one condition, or a list that must all hold.
- Conditions: `{command: <regex>}` (a shell command the step's agent ran successfully after its last edit), `{call: <regex>}` (any tool call of its, matched as `<tool> <input JSON>`), `{check: <command>}` (exit 0, run when the exit is judged). As a check, `flow proven` means every AC is proven and `flow proven --checked` means every AC that has a check is, which is all the author of the work can show alone. These two are answered by the plugin itself; no such program has to be installed.
- `max` counts the entries after a pass that added nothing to the queue; a pass that found something new is progress and is not counted.
- An agent that may not edit the work records what it found with `found`: an open AC, so the queue is not proven until it is closed.
- An AC without a check is ticked only by `judge`, from a step's agent that edited no work file. Its verdict goes stale on the next edit, like any receipt. So a flow that takes such ACs needs a step that judges, entered on `flow proven --checked` and left to `end` on `flow proven`.
- `ask: true` enters a step only after the user says yes; `auto: false` keeps the move out of a step for the main session.

## Studying a workspace

The user's tree holds the user's project with the user's changes. An `isolated` step is worked in a workspace, one per run, made when the step is first handed to its agent; what changed there is brought back when the run ends, then the workspace is removed.

The default recipe needs no VCS. `clone` lists commands tried in order until one copies the whole tree (`{from}` to `{dir}`); at the end the files changed in the copy are brought back, a file changed on both sides is merged, and where the same lines changed nothing is brought back and the lines are named. `mode` runs for each file brought back (`{from}` `{to}`).

Where the project has a VCS with a second working tree of its own (jj workspace, git worktree), that is cheaper and keeps history. To replace the default:

1. Read the tool's own help and docs, search the web for how it gives a second working tree, and try that in a throwaway copy of the project. A tool met for the first time is studied, not guessed at.
2. `create`: the command, run in the project; `{dir}` is where the workspace goes, `{name}` its name. Set `clone: null`, or `clone` wins.
3. `setup`: commands run in the workspace that make it work there (install, build, generated files). Find what must be per-workspace (ports, data stores, lock files).
4. `finish`: commands run in the project when the run ends, that bring the work back. One that fails keeps the workspace and says why.
5. `remove`: teardown. Record `create` only with `remove`.
6. Try it by hand before recording: make two workspaces, see that each holds the tree as it stands (uncommitted and untracked files included), write a file in one, see it absent in the other and in the project, run `finish`, see the file back, `remove` both. Write what you saw as `proof`.
7. What an agent has to know to work there (what never to touch from inside, the order of landing) goes in a file named in the recipe's `instructions`: every agent housed in a workspace is told to read it first.

When it cannot be done, write `reason` with what was tried: the steps then work in the shared tree and their agents are told so.

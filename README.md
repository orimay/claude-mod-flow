# flow

A request goes through a flow: a chain of steps, each with its own agent, its instructions, the files it may write, and exits that are taken only when their conditions hold. A step that is not done is not left, and a session that stops short of the end is told what the run waits for.

Everything is data. Flows, steps, guards and tool names are read from three layers, each over the one before:

1. `defaults.yaml` in this plugin
2. `~/.claude/flow.yaml`
3. `<project>/.claude/flow.yaml`

`schema/flow.schema.json` describes the file; a layer that breaks it is reported and skipped.

A config that no longer fits the project is the model's to repair. `start` and `status` name what is wrong (a layer that breaks the schema, a step no exit leads to, a file under `.claude/flow/steps/` no step uses), and every step agent is told to fix the project's layer when the work changes how a step must be done.

## Install

```
/plugin install flow --marketplace orimay/claude-mod-flow
```

Where `/plugin` is not offered (an editor extension), from a shell:

```
claude plugin install flow --marketplace orimay/claude-mod-flow
```

`--marketplace` adds the marketplace (this repository) when it is not added yet. The same in two steps:

```
/plugin marketplace add orimay/claude-mod-flow
/plugin install flow@flow
```

## Use

The model drives a run with `start`, `step`, `status`, `agent`, `pause` and `resume`. Ask for the work; the session starts the fitting flow and hands each step to its agent. With no live run the session's edit of a project file is refused until it starts one (`entry`); the flow's own files, files outside the project and a paused run stay free, and `entry: null` in a `flow.yaml` turns it off.

- Three skills tell the model how: `fulfill` (carrying a request through a flow), `flow-config` (reading, extending and repairing the config), `ask-later` (parking a question).
- The board shows the work without asking: a header with the flow, its status and the Pause button; what the run was asked; its steps, each marked passed, current or later, the current one saying what it does (press another for its own), with the agents working it under it; the ACs as a progress bar; the questions parked for you; the queue grouped as open, waiting on you and done, the item in work marked with its agent's name. Press an item or a last call to read it whole, a group's caption to fold it. It opens beside the chat when a run starts, and when a session starts with work left. Its button pauses a run or lets it go on, and a question is answered in the field under it: the session hears the answer with your next message.
- A line above the prompt is the board collapsed (`<flow> › <step> · ACs 3/7 · 1 question`) while anything is open and the board is closed; its `▸ Board` button expands it, and `▾ Board` in the board's header collapses it back. The run goes on with the board closed.
- `/flow-board` opens the board; `/flow-mod` opens it too, and lists the flows the merged config holds.
- `ask` parks a question only you can settle in `.claude/questions.md` without stopping the work; the questions are put to you when the session stops, and `answer` records what you say. `answers` in the config holds what you settled in advance: a question one of them answers is never parked.
- `pause` stops a run that cannot go on as it is; `resume` lets it go on. A step entered more times than its `max` pauses the run and says what keeps failing; an entry after a pass that added an item to the queue is not counted, so a loop that still finds things goes on.

A folder that holds several projects lists them as `projects` in its own `.claude/flow.yaml`; `start` then names the one a run is in, and the run goes by that project's config.

## Proof

The work is a queue of ACs, each with a check that can fail. `red` runs a check before the change and records that it fails; given `check` and `wrong`, it replaces a check that is itself wrong, and the validation judges the reason; `prove` runs it on the checkpointed work and ticks the AC; `found` records a gap; `judge` ticks an AC no command can check. `proven` says whether the queue is proven, and the default flow ends only then.

## Workspaces

Your tree stays yours while a run works. A step marked `isolated` is worked in a copy of the project under `~/.claude/flow/ws/`, made when the step is handed to its agent, and what changed there is brought back when the run ends. A file changed on both sides is merged; where the same lines changed, nothing is brought back and the lines are named.

`workspace['.']` in the config is the recipe: `clone` (commands tried in order to copy the tree) or the project's own `create` / `finish` (a second working tree of its VCS), and `remove`. `disabled: true` switches it off; `reason` records why the project cannot be worked in parallel, and wins over any commands. `instructions` names a file every agent housed in a workspace reads first.

## Guards

`guards` in the config refuse a command line or an edit before it runs, with the reason written there, whether a flow runs or not. Captured output left at a repository root is named to the session at its start.

## Long commands

Every foreground shell command is timed. One that took `slot.fore` seconds or more before is refused in the foreground and runs in the background, so it holds neither the session nor an agent. Nothing is listed as long; a command never measured runs where it was sent.

## Context

`context.advise` holds what the session is told as its context fills (by default at half, and near full with a pass that saves what was learnt), each level once until the context is cut.

## Development

`claude plugin test .` runs the tests. A test has no disk, so the shipped texts reach it through `hooks/shipped.gen.ts`: run `bun scripts/shipped.ts` after changing `defaults.yaml`, the schema, a skill, this file or a hooks source (`--check` fails when it is stale).

## Requirements

Claude Code 2.1.335 or later, with mods enabled.

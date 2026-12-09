---
name: fulfill
description: Carry a request to proven completion through the project's step flow (build, validate, retry). Use when the user asks to implement, fix or finish something and wants it verified, or says "fulfill".
---

# Fulfill

A flow is a list of steps in the config. Each step is worked by its own agent; you start the run, hand each step over, take the exits and relay results. The tools refuse what is out of order, and a refusal says what is missing: supply it, do not work around it.

1. `status`. It lists the flows and names what is wrong with the config; fix that first (flow-config skill).
2. Pick the flow by the kind of request. `fulfill` builds a thing and has a tester try to break it; that fits code, and equally a text, a design or a plan. A request no flow fits (research with no artifact, a review, a release, a decision) gets a flow of its own first, in the project's `.claude/flow.yaml` (flow-config skill, "A request no flow fits"). Never push a request through steps that mean nothing for it.
3. Write the request's acceptance criteria into the work queue, one per line. `proven` names the queue's file.
   `- [ ] AC: <what must be true> :: <command that fails when it is not>`
   The command runs the work (a test, the built thing). Reading a file or grepping for text is not a check.
   Where no command can tell (how it reads, how it looks, whether a poem scans), write the AC without `:: <command>`. You cannot tick it: the validating step's agent judges it with `judge`, and records every gap it finds with `found`.
   Every AC says what is seen, run, read or measured when it holds, so that a tester can show it false. "Works correctly", "looks good", "is better" are refused: they name nothing. When the request does not say what would show it, choose the measure that best serves it and name it; `ask` only when that choice is the user's alone.
4. `start` with the flow's name. The answer is the first step's brief. In a folder that lists `projects`, `start` also takes `in`: the project the request belongs to, or `.` for work that belongs to none. The run is then that project's: its config, its step instructions, its workspace.
5. `agent` with what to do and the facts the step's agent needs. It works in the background; a later `agent` call tells the same one more. After its turn the run takes the exit that holds by itself, unless the step keeps its moves for you (`auto: false`) or asks for the user's consent (`ask: true`).
6. An AC is ticked only by `prove`, after `red` saw its check fail: it runs the check on checkpointed work and writes the receipt. Never tick one by hand. With a task list tool, keep one entry per open queue item; an entry marked done before its AC is proven is refused.
7. `step` takes an exit. Only the first exit whose condition holds can be taken; `status` names it.
8. A step's `max` counts only the passes that found nothing new. When it is spent the run is paused: tell the user what keeps failing and why, and do not loop. `pause` does the same by hand when a run cannot go on as it is (a broken tool, a wrong plan); `resume` lets it go on from the step it stands on once the cause is gone.
9. The run is finished at `end`. A turn that ends earlier is told what the run waits for. An item that cannot be decided without the user is blocked on a question (`ask` with `blocks`), the rest is worked.

10. A finding or a ruling is dealt with in the pass that met it, never left for later: later work is built on it. A ruling of the person on how the work is done (a skill to follow, a rule, a preference) is written at once where the next work reads it (the project's rules file, the step instructions, the flow config), before anything else is done; a gap you can close now, you close now. What would meet any project is not this project's alone: fix it at the widest layer you can write (the mod's own source and defaults where they are here, else ~/.claude/flow.yaml), so no other project and no other machine meets it. Pass a ruling given mid-run to the step's agent too (`agent`).

A step with no `instructions` has not been studied here yet: its agent's first job is to study how this project does that step and record it (flow-config skill).

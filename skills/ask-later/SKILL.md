---
name: ask-later
description: Park a question for the user without stopping the work. Use only when a decision cannot be made without the user: the item it blocks waits, everything else goes on.
---

# Ask later

`ask` with `question` and `blocks` (a queue line, or part of the item's text): the item cannot be done without the answer.
`ask` with `question` and `meanwhile`: the work goes on along what `meanwhile` says.

- Where the config holds standing `answers` (the user's own words), `ask` shows them and parks nothing. If one settles the question, decide by it, go on, and name it in your report. If none does, repeat the call with `still: true`: then it is parked.
- First decide what you can: by the standing answers, the request, the code. Ask only what is left.
- One decision per question, with enough context to answer cold: what it is, why it matters, the options, your recommendation.
- A blocked item is marked `- [?]` in the queue with the question under it. While any of its questions is open it is not worked: `prove` and `judge` refuse it. Work everything it does not block.
- Never stop to ask. The questions are put to the user when the main session stops; a working session is not interrupted.
- The user answers in their own words. The main session recognises which question it answers and records it with `answer`. An `A:` line in the questions file (`questions` in the config) does the same. When every question under an item is answered, the item is open again.
- A step is not left while the user's latest answer asks something back: put your reply into a new question.

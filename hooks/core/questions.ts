/** The questions parked for the person, as text: every function takes the file's text and
 * answers the new text. A question is asked without stopping the work, and answered whenever
 * the person gets to it. */
export type Question = {
  id: number
  /** `open`, `answered` (written into the file by hand, not yet acted on), or `seen`. */
  state: string
  text: string
  /** What the work goes on with until the answer comes. */
  meanwhile?: string
  answer?: string
  /** The step's agent that asked, and the session it works for. */
  by?: string
  session?: string
}

const HEAD = /^## Q(\d+) \[(\w+)\] (.*)$/
const FIELDS = { 'Meanwhile: ': 'meanwhile', 'By: ': 'by', 'Session: ': 'session', 'A: ': 'answer' } as const

export function parseQuestions(text: string): Question[] {
  const out: Question[] = []
  for (const line of text.split('\n')) {
    const head = HEAD.exec(line)
    const last = out.at(-1)
    if (head !== null) out.push({ id: Number(head[1]), state: head[2] ?? '', text: head[3] ?? '' })
    else if (last !== undefined) for (const [lead, field] of Object.entries(FIELDS)) if (line.startsWith(lead)) last[field] = line.slice(lead.length)
  }
  // An answer written into the file by hand answers the question.
  for (const q of out) if (q.state === 'open' && q.answer !== undefined) q.state = 'answered'
  return out
}

export const formatQuestions = (questions: Question[]) =>
  `# Questions\n\nAnswer in the chat in your own words, or write an \`A:\` line here.\n\n${questions
    .map(q => [`## Q${q.id} [${q.state}] ${q.text}`, ...Object.entries(FIELDS).flatMap(([lead, field]) => (q[field] === undefined ? [] : [`${lead}${q[field]}`]))].join('\n'))
    .join('\n\n')}\n`

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim()
const same = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()

/** Park a question. The same words still open (case and spacing aside) are not parked twice,
 * unless repeats are kept. */
export function park(text: string, asked: { text: string; meanwhile?: string; by?: string; session?: string }, isRepeatKept = false): { text: string; id: number; isAgain?: true } {
  const questions = parseQuestions(text)
  const open = isRepeatKept ? undefined : questions.find(q => q.state === 'open' && same(q.text) === same(asked.text))
  if (open !== undefined) return { text, id: open.id, isAgain: true }
  const id = Math.max(0, ...questions.map(q => q.id)) + 1
  const question: Question = { id, state: 'open', text: oneLine(asked.text) }
  if (asked.meanwhile !== undefined) question.meanwhile = oneLine(asked.meanwhile)
  if (asked.by !== undefined) question.by = asked.by
  if (asked.session !== undefined) question.session = asked.session
  return { text: formatQuestions([...questions, question]), id }
}

/** What an answer says when nothing in a queue waited on it. */
export const ACT = 'Act on it; if work went on meanwhile, reconcile it.'

function settle(q: Question): string {
  q.state = 'seen'
  const by = q.by === undefined ? '' : ` Agent ${q.by} asked it: give it the answer with \`agent\` when its step is worked again.`
  return `Q${q.id} (${q.text}) is answered: ${q.answer}. ${ACT}${by}`
}

/** Record the person's answer to question `id`; nothing for a number the file does not hold. */
export function answerTo(text: string, id: number, said: string): { text: string; say: string } | undefined {
  const questions = parseQuestions(text)
  const q = questions.find(x => x.id === id)
  if (q === undefined) return undefined
  q.answer = oneLine(said)
  const say = settle(q)
  return { text: formatQuestions(questions), say }
}

/** Write the person's answer under question `id` as they would by hand: it is said to the session
 * the next time anyone looks. Nothing for a number the file does not hold open, or a blank answer. */
export function written(text: string, id: number, said: string): string | undefined {
  const questions = parseQuestions(text)
  const q = questions.find(x => x.id === id && x.state === 'open')
  if (q === undefined || oneLine(said) === '') return undefined
  q.answer = oneLine(said)
  return formatQuestions(questions)
}

/** Answers written into the file by hand, not yet acted on: each is said once. */
export function handAnswers(text: string): { text: string; said: string[]; settled: Question[] } {
  const questions = parseQuestions(text)
  const settled = questions.filter(q => q.state === 'answered')
  const said = settled.map(settle)
  return said.length === 0 ? { text, said, settled } : { text: formatQuestions(questions), said, settled }
}

/** The open questions, a session's or everyone's, each with what goes on meanwhile. */
export const openOf = (text: string, session?: string) => parseQuestions(text).filter(q => q.state === 'open' && (session === undefined || q.session === session))

export const openLines = (text: string, session?: string, only?: (q: Question) => boolean) =>
  openOf(text, session)
    .filter(q => only?.(q) ?? true)
    .map(q => `Q${q.id}${q.by === undefined ? '' : ` (asked by ${q.by})`}: ${q.text} — ${q.meanwhile === undefined ? 'nothing goes on meanwhile' : `meanwhile: ${q.meanwhile}`}`)

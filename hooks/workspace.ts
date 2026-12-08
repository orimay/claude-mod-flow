/** The workspace of a run on the engine's files and processes: made by the project's recipe when
 * an isolated step is first handed out, brought back and removed when the flow ends. */
import type { EngineInterface } from 'claude-code'
import { recipeState, type Config } from './core/config'
import { wsHome, type Place } from './core/gate'
import { fill } from './core/held'
import type { Said } from './core/run'
import { copyTree, land, readTree, type Disk } from './core/ws'

/** Bytes are read in pieces whose base64 joins with no padding between. */
const PIECE = 3 * 1024 * 1024

/** A value as one word of a shell line. */
const word = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`
const filled = (command: string, values: Record<string, string>) => fill(command, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, word(v)])))

function run($: EngineInterface, command: string, cwd: string) {
  return $.process.run(['sh', '-c', command], { cwd }).then(
    r => ({ ok: r.exitCode === 0, output: `${r.stdout}${r.stderr}`.trim() }),
    (error: unknown) => ({ ok: false, output: String(error) }),
  )
}

/** The engine's files as a workspace reads and writes them. `mode` is the recipe's command for it. */
function diskOf($: EngineInterface, cwd: string, mode?: string): Disk {
  return {
    list: dir =>
      $.fs.list(dir).then(
        entries => entries.map(e => ({ name: e.name, kind: e.kind, size: e.size, mtimeMs: e.mtimeMs })),
        () => [],
      ),
    bytes: async path => {
      let all = ''
      for (let offset = 0; ; offset += PIECE) {
        const piece = await $.fs.read(path, { as: 'bytes', offset, length: PIECE }).catch(() => undefined)
        if (piece === undefined) return offset === 0 ? undefined : all
        all += piece.base64
        if (piece.base64.length < (PIECE / 3) * 4) return all
      }
    },
    write: async (path, data) => void (await $.fs.write(path, data)),
    remove: async path => void (await $.fs.remove(path).catch(() => undefined)),
    copy: async (from, to) => void (await $.fs.copy(from, to)),
    ...(mode === undefined ? {} : { mode: async (from: string, to: string) => void (await run($, filled(mode, { from, to }), cwd)) }),
  }
}

/** One workspace for a run: each step sees what the step before left, and two runs never share one. */
export const wsDir = (place: Place, session: string, run: number) => `${wsHome(place.home)}/${place.root.replace(/[^A-Za-z0-9]+/g, '-')}/${session}-${run}`

const tree = (config: Config) => {
  const set = (config.guards as { tree?: { ignore?: string[]; carry?: string[] } } | undefined)?.tree
  return { ignore: set?.ignore ?? [], carry: set?.carry ?? [] }
}

/** The files under `root` as one word: it changes when one of them is added, removed or written. */
export async function treeState($: EngineInterface, config: Config, root: string): Promise<string> {
  const files = [...(await readTree(diskOf($, root), root, tree(config).ignore))].sort(([a], [b]) => (a < b ? -1 : 1))
  let [h1, h2] = [0xdeadbeef, 0x41c6ce57]
  for (const ch of files.map(f => f.join('\0')).join('\n')) {
    const c = ch.codePointAt(0) ?? 0
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  return `${files.length}:${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`
}

/** Where an isolated step works: the workspace at `dir`, made now when it is not there; the
 * project itself (`note` says why) where its recipe gives none. */
export async function house($: EngineInterface, place: Place, config: Config, dir: string): Promise<{ dir?: string; note: string } | { failed: string }> {
  const recipe = config.workspace?.['.']
  const state = recipeState(recipe)
  if (state === 'off') return { note: '' }
  if (state === 'impossible') return { note: `\nThe project cannot be worked in a workspace of its own (${recipe?.reason}): you work in the shared tree, so touch only what you were asked to.` }
  if (state === 'unknown')
    return { note: "\nThis step wants a workspace of its own and `workspace['.']` has no recipe yet. First study how the project can be worked in parallel (a tool you do not know: its own help, its docs, the web) and record the recipe, or the `reason` it cannot be done (flow-config skill). Until then you work in the shared tree." }
  const note = `\nYou work in your own workspace, ${dir}.${recipe?.instructions === undefined ? '' : ` Read ${recipe.instructions} there first: it says how this project is worked in one.`}`
  const values = { from: place.root, dir, name: dir.slice(dir.lastIndexOf('/') + 1) }
  const disk = diskOf($, place.root)
  if ((await disk.list(dir)).length > 0) return { dir, note }
  let failed = ''
  if (recipe?.clone !== undefined) {
    const { ignore, carry } = tree(config)
    failed = await copyTree(disk, place.root, dir, ignore, carry, async () => {
      let last = 'the recipe has no `clone` command'
      for (const command of recipe.clone ?? []) {
        const r = await run($, filled(command, values), place.root)
        if (r.ok) return ''
        last = `\`${command}\`: ${r.output}`
      }
      return `no \`clone\` command of the recipe copied the tree; the last, ${last}`
    })
  } else {
    for (const [command, cwd] of [[recipe?.create ?? '', place.root], ...(recipe?.setup ?? []).map(c => [c, dir])] as [string, string][]) {
      const r = failed === '' ? await run($, filled(command, values), cwd) : { ok: true, output: '' }
      if (!r.ok) failed = `\`${command}\`: ${r.output}`
    }
  }
  return failed === '' ? { dir, note } : { failed: `the workspace was not made: ${failed}\nFix the recipe (flow-config skill) and ask again.` }
}

/** The flow ends: what changed in the workspace is brought back to the project, the `proven`
 * checks are run there once more, then the workspace is removed. A refusal keeps both as they are. */
export async function bring($: EngineInterface, place: Place, config: Config, dir: string, proven: string[] = []): Promise<Said> {
  const recipe = config.workspace?.['.']
  const values = { from: place.root, dir, name: dir.slice(dir.lastIndexOf('/') + 1) }
  let say = ''
  if (recipe?.clone !== undefined) {
    const { ignore, carry } = tree(config)
    const landed = await land(diskOf($, place.root, recipe.mode), dir, place.root, ignore, carry)
    if (!landed.ok) return landed
    say = landed.say
  } else
    for (const command of recipe?.finish ?? []) {
      const r = await run($, filled(command, values), place.root)
      if (!r.ok) return { ok: false, say: `the work of the workspace ${dir} was not brought back: \`${command}\`: ${r.output}` }
      say = [say, r.output].filter(s => s !== '').join('\n')
    }
  // What was proven in the workspace is run once more where it landed: a merge with the project's
  // own changes can break it. A failure is said, and nothing is undone.
  const broken: string[] = []
  for (const check of new Set(proven)) {
    const r = await $.process.run(['sh', '-c', check], { cwd: place.root }).then(
      r => ({ exit: r.exitCode, output: `${r.stdout}${r.stderr}`.trim() }),
      (error: unknown) => ({ exit: -1, output: String(error) }),
    )
    if (r.exit !== 0) broken.push(`- \`${check}\` (exit ${r.exit}): ${r.output.split('\n').slice(-5).join('\n')}`)
  }
  if (broken.length > 0) say = `${say}\nRun again in ${place.root}, where the work now is, these proven checks fail; nothing was undone:\n${broken.join('\n')}`
  if (recipe?.remove !== undefined) {
    const r = await run($, filled(recipe.remove, values), place.root)
    if (!r.ok) say = `${say}\nthe workspace ${dir} was not removed: ${r.output}`
  }
  return { ok: true, say }
}

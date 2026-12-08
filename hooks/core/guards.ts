import type { Config } from './config'
import { absolute, mayWrite, type Place } from './gate'
import { fill } from './held'
import { commandOf, hasBackgroundJob, parseBranches, re, stripHeredocs, textOf, type ShellConfig } from './shell'

type Exists = (path: string) => Promise<boolean>

type Guards = {
  bash?: Record<string, { match: string; in?: string; reason: string }>
  background?: string
  edit?: Record<string, { glob: string; exists?: string; reason: string }>
}

const NO_SHELL: ShellConfig = { wrappers: [], trivial: [], unwrap: [], inspect: [], temp: [], runners: {} }

/** Whether `dir` or a directory above it holds `name`. */
async function isUnder(dir: string, name: string, exists: Exists): Promise<boolean> {
  for (let at = dir; ; at = at.slice(0, at.lastIndexOf('/'))) {
    if (await exists(`${at}/${name}`)) return true
    if (at === '') return false
  }
}

/** The reason a command line is refused by `guards.bash` or `guards.background`. Each branch is
 * judged where it runs: `cd x` moves the following branches, `-C x` moves its own. A line handed
 * to another shell (`shell.unwrap`) is judged as the line it is. */
export async function bashReason(line: string, cwd: string, config: Config, place: Place, exists: Exists): Promise<string | undefined> {
  const guards = (config.guards ?? {}) as Guards
  const shell = { ...NO_SHELL, ...(config.shell as Partial<ShellConfig> | undefined) }
  const from = (dir: string, path: string) => absolute({ ...place, root: dir }, path)
  const judge = async (cmd: string, start: string): Promise<string | undefined> => {
    let dir = start
    for (const branch of parseBranches(cmd)) {
      const [name, ...args] = commandOf(branch, shell)
      if (name === 'cd' && args[0] !== undefined && !args[0].includes('$')) dir = from(dir, args[0])
      const text = textOf(branch, shell)
      if (text === '') continue
      const at = args.indexOf('-C')
      const target = at >= 0 ? args[at + 1] : undefined
      const where = target === undefined ? dir : from(dir, target)
      for (const rule of Object.values(guards.bash ?? {})) {
        const m = re(rule.match).exec(text)
        if (m === null || (rule.in !== undefined && !(await isUnder(where, rule.in, exists)))) continue
        return fill(rule.reason, Object.fromEntries(m.map((group, i) => [String(i), group ?? ''])))
      }
      for (const source of shell.unwrap) {
        const inner = re(source).exec(text)?.[1]
        const reason = inner === undefined ? undefined : await judge(inner, dir)
        if (reason !== undefined) return reason
      }
    }
    return guards.background !== undefined && hasBackgroundJob(cmd) ? guards.background : undefined
  }
  return judge(stripHeredocs(line), cwd)
}

/** The reason an edit of `file` is refused by `guards.edit`. `{file}` `{dir}` `{name}` `{stem}`
 * in a rule are the edited file's. */
export async function editReason(file: string, config: Config, place: Place, exists: Exists): Promise<string | undefined> {
  const abs = absolute(place, file)
  const name = abs.slice(abs.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  const vars = { file, dir: abs.slice(0, abs.lastIndexOf('/')), name, stem: dot > 0 ? name.slice(0, dot) : name }
  for (const [id, rule] of Object.entries(((config.guards ?? {}) as Guards).edit ?? {})) {
    if (!mayWrite({ root: place.root, home: '\0' }, abs, [rule.glob])) continue
    if (rule.exists !== undefined && !(await exists(absolute(place, fill(rule.exists, vars))))) continue
    return `${fill(rule.reason, vars)} (guards.edit.${id})`
  }
  return undefined
}

/** Captured output left at a repo root (a redirect to a file named `2`, a forgotten log): the
 * files there whose names `guards.stray` matches, as the session is told of them. */
export async function strays(config: Config, place: Place, list: (dir: string) => Promise<{ name: string; kind: string }[]>): Promise<string | undefined> {
  const stray = ((config.guards as { stray?: string[] } | undefined)?.stray ?? []).map(source => re(source))
  if (stray.length === 0) return undefined
  const found: string[] = []
  for (const dir of new Set([place.root, ...Object.keys(config.workspace ?? {}).map(repo => absolute(place, repo))]))
    for (const entry of await list(dir)) if (entry.kind === 'file' && stray.some(s => s.test(entry.name))) found.push(`${dir}/${entry.name}`)
  return found.length === 0 ? undefined : `Stray captured output from an earlier run. Delete each, or move what matters:\n${found.map(f => `- ${f}`).join('\n')}`
}

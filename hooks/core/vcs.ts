/** Checkpoints, whatever keeps them: a `vcs` kind is a marker that names a repo's root, the
 * command that says what is not checkpointed there, and a hint how to checkpoint it. */
export type VcsKind = { marker: string; dirty: string; hint?: string }

type Exists = (path: string) => Promise<boolean>
type Run = (command: string, cwd: string) => Promise<{ status: number | null; stdout: string }>

const parent = (path: string) => path.slice(0, path.lastIndexOf('/'))

/** The repo a file belongs to: the nearest directory above it holding a configured marker.
 * Where one directory holds several, the first configured wins. */
async function repoOf(file: string, vcs: Record<string, VcsKind>, exists: Exists): Promise<{ dir: string; vcs: string; kind: VcsKind } | undefined> {
  for (let dir = parent(file); dir !== ''; dir = parent(dir)) for (const [name, kind] of Object.entries(vcs)) if (await exists(`${dir}/${kind.marker}`)) return { dir, vcs: name, kind }
  return undefined
}

/** The repos holding these files that hold work no checkpoint covers, each as one line. A repo
 * whose `dirty` command failed is unknown, and unknown is never reported as clean. */
export async function dirtyRepos(files: string[], vcs: Record<string, VcsKind>, exists: Exists, run: Run): Promise<string[]> {
  const repos = new Map<string, { dir: string; vcs: string; kind: VcsKind }>()
  for (const file of files) {
    const repo = await repoOf(file, vcs, exists)
    if (repo !== undefined) repos.set(repo.dir, repo)
  }
  const out: string[] = []
  for (const repo of repos.values()) {
    const r = await run(repo.kind.dirty, repo.dir)
    const lines = r.stdout.split('\n').map(l => l.trim()).filter(l => l !== '')
    const state = r.status !== 0 ? undefined : lines.length <= 3 ? lines.join('; ') : `${lines.slice(0, 3).join('; ')}; … (${lines.length} line(s))`
    if (state === '') continue
    out.push(`- ${repo.dir} (${repo.vcs}): ${state ?? `could not ask ${repo.vcs} (\`${repo.kind.dirty}\` failed)`}${repo.kind.hint === undefined ? '' : ` — ${repo.kind.hint}`}`)
  }
  return out
}

/** A workspace with no VCS and no tool but this one: a copy of the tree, and the files a run
 * changed in it brought back. The disk is a port, so the same logic holds wherever files are. */
import { merge3 } from './merge'

/** Path from the root → `size:mtimeMs`. */
export type Tree = Map<string, string>
export type DiskEntry = { name: string; kind: 'file' | 'dir' | 'other'; size: number; mtimeMs: number }

/** The disk as a workspace needs it. Bytes travel as base64. */
export interface Disk {
  /** A directory's entries; none when it is missing. */
  list(dir: string): Promise<DiskEntry[]>
  /** A file's bytes; undefined when it is missing. */
  bytes(path: string): Promise<string | undefined>
  /** Writes a file and the directories above it. */
  write(path: string, data: string | { base64: string }): Promise<void>
  /** Removes a file; a missing one is no error. */
  remove(path: string): Promise<void>
  /** Copies one file, whatever its size. */
  copy(from: string, to: string): Promise<void>
  /** Gives `to` the mode `from` has, where the disk can: an executable made in a workspace is one in the project. */
  mode?(from: string, to: string): Promise<void>
}

type Base = {
  /** The tree the copy was taken from, and the copy itself, as they were then. */
  home: [string, string][]
  copy: [string, string][]
}

/** The record of a file whose stat moved while a copy or land ran: it matches no real stat. */
const STIRRED = 'stirred while the copy or land ran'
/** Past this many base64 characters a write is refused by the engine: such a file is copied. */
const BIG = 4_000_000
const basePath = (dir: string) => `${dir}.base.json`
/** The copy's files as they were when it was made: what each side changed is told against them. */
const baseFiles = (dir: string) => `${dir}.base`

type Bytes = { toBase64(): string }
const toBytes = (base64: string) => (Uint8Array as unknown as { fromBase64(s: string): Uint8Array }).fromBase64(base64)
const b64 = (text: string) => (new TextEncoder().encode(text) as unknown as Bytes).toBase64()
/** Its text, when it is text: no NUL, and UTF-8 that encodes back to the very same bytes. */
function textOf(base64: string): string | undefined {
  const bytes = toBytes(base64)
  if (bytes.includes(0)) return undefined
  const text = new TextDecoder().decode(bytes)
  // A decoder may drop a leading byte-order mark: it is the file's all the same.
  return [text, `\uFEFF${text}`].find(t => b64(t) === base64)
}

/** Every file under `root`, by its path from there. `ignore` holds entry names skipped at any
 * depth (dependencies, build output, VCS and bookkeeping directories). */
export async function readTree(disk: Disk, root: string, ignore: string[]): Promise<Tree> {
  const skip = new Set(ignore)
  const tree: Tree = new Map()
  const walk = async (dir: string, rel: string) => {
    for (const entry of await disk.list(dir)) {
      if (skip.has(entry.name)) continue
      const name = rel === '' ? entry.name : `${rel}/${entry.name}`
      if (entry.kind === 'dir') await walk(`${dir}/${entry.name}`, name)
      else if (entry.kind === 'file') tree.set(name, `${entry.size}:${entry.mtimeMs}`)
    }
  }
  await walk(root, '')
  return tree
}

/** The files that differ between two states: added, removed or changed. */
export function changed(before: Tree, after: Tree): string[] {
  const out: string[] = []
  for (const [name, state] of after) if (before.get(name) !== state) out.push(name)
  for (const name of before.keys()) if (!after.has(name)) out.push(name)
  return out.sort()
}

/** The tree, and under it the `carry` paths that an ignored name would hide. */
async function carried(disk: Disk, root: string, ignore: string[], carry: string[]): Promise<Tree> {
  const tree = await readTree(disk, root, ignore)
  for (const path of carry) {
    const cut = path.lastIndexOf('/')
    const entry = (await disk.list(cut < 0 ? root : `${root}/${path.slice(0, cut)}`)).find(e => e.name === path.slice(cut + 1))
    if (entry?.kind === 'file') tree.set(path, `${entry.size}:${entry.mtimeMs}`)
    else if (entry?.kind === 'dir') for (const [file, state] of await readTree(disk, `${root}/${path}`, ignore)) tree.set(`${path}/${file}`, state)
  }
  return tree
}

/** Make `dir` a workspace of the tree at `from`. `clone` copies the tree, whole (what a run needs
 * to build and test is not known), and answers what failed, or ''. */
export async function copyTree(disk: Disk, from: string, dir: string, ignore: string[], carry: string[], clone: () => Promise<string>): Promise<string> {
  if ((await disk.list(dir)).length > 0) return `${dir} exists`
  // The tree's stats before the copy and after it: a file whose stat moved meanwhile may have been
  // copied with either bytes, so its record matches no stat and the next land merges it against
  // the bytes kept: a project edit made during the copy is never taken for the copy's own.
  const pre = await carried(disk, from, ignore, carry)
  const failed = await clone()
  if (failed !== '') return failed
  const tree = await carried(disk, dir, ignore, carry)
  for (const file of tree.keys()) await disk.copy(`${dir}/${file}`, `${baseFiles(dir)}/${file}`)
  const home = await carried(disk, from, ignore, carry)
  for (const [file, state] of home) if (pre.get(file) !== state) home.set(file, STIRRED)
  await disk.write(basePath(dir), JSON.stringify({ home: [...home], copy: [...tree] } satisfies Base))
  return ''
}

const quote = (lines: string[]) => (lines.length === 0 ? '    (nothing)' : lines.map(l => `    | ${l.replace(/\n$/, '')}`).join('\n'))

/** Bring back to `to` the files that changed in the copy at `dir`. A file changed at home too is
 * merged against the copy's base when the two changed different lines, or alike; where they
 * changed the same lines, nothing is landed, and the overlap is named. */
export async function land(disk: Disk, dir: string, to: string, ignore: string[], carry: string[] = []): Promise<{ ok: boolean; say: string }> {
  const record = await disk.bytes(basePath(dir))
  if (record === undefined) return { ok: false, say: `${dir} is not a workspace made here: nothing says what changed in it` }
  const base = JSON.parse(textOf(record) ?? '{}') as Base
  // Both sides as the land found them: a stat that moves after this is the land's own write or
  // an edit made while it ran, and only the bytes tell which.
  const dirAt = await carried(disk, dir, ignore, carry)
  const toAt = await carried(disk, to, ignore, carry)
  const stirred = changed(new Map(base.copy), dirAt)
  const moved = new Set(changed(new Map(base.home), toAt))
  // What each file in the project becomes: its bytes, or undefined for gone.
  const plan = new Map<string, string | undefined>()
  // The bytes each side had when they were read: the new base, and what the project must still hold when written.
  const read = new Map<string, { ours: string | undefined; theirs: string | undefined }>()
  const clash: string[] = []
  const threeway: string[] = []
  for (const file of stirred) {
    const ours = await disk.bytes(`${dir}/${file}`)
    const was = await disk.bytes(`${baseFiles(dir)}/${file}`)
    const theirs = await disk.bytes(`${to}/${file}`)
    read.set(file, { ours, theirs })
    // Its stat moved, its bytes are the base's (a checkout, a touch): the workspace changed nothing.
    if (ours === was || ours === theirs) continue
    if (!moved.has(file) || theirs === was) {
      plan.set(file, ours)
      continue
    }
    if (ours === undefined || theirs === undefined) {
      clash.push(`- ${file}: ${ours === undefined ? 'removed in the workspace, changed' : 'changed in the workspace, removed'} in the project`)
      continue
    }
    if (was === undefined) {
      clash.push(`- ${file}: added on both sides, so both sides changed it as a whole`)
      continue
    }
    const texts = [was, ours, theirs].map(textOf)
    if (texts.some(t => t === undefined)) {
      clash.push(`- ${file}: not text, and changed on both sides: keep one side's bytes in both`)
      continue
    }
    const r = merge3(texts[0]!, texts[1]!, texts[2]!)
    if ('text' in r) {
      plan.set(file, b64(r.text))
      threeway.push(file)
    } else
      for (const o of r.overlaps)
        clash.push(`- ${file}: ${o.from > o.to ? `after line ${o.to}` : o.from === o.to ? `line ${o.from}` : `lines ${o.from}-${o.to}`} of the base; workspace has:\n${quote(o.ours)}\n  project has:\n${quote(o.theirs)}`)
  }
  if (clash.length > 0) return { ok: false, say: `changed on the same lines in the workspace and in ${to} since the copy; nothing was landed:\n${clash.join('\n')}\nMake those lines the same on both sides (in ${dir}) and land again; changes to other lines merge by themselves.` }
  /** A file taken whole from the workspace may be past what one write carries: it is copied. */
  const put = (dst: string, bytes: string, file: string) => (bytes.length > BIG && !threeway.includes(file) ? disk.copy(`${dir}/${file}`, dst) : disk.write(dst, { base64: bytes }))
  // A project file edited after it was read is not written over: it stays as the project has it,
  // and its records stay as they were, so the next land judges it again.
  const late: string[] = []
  for (const [file, bytes] of plan) {
    const dst = `${to}/${file}`
    if ((await disk.bytes(dst)) !== read.get(file)!.theirs) {
      plan.delete(file)
      late.push(file)
      continue
    }
    if (bytes === undefined) await disk.remove(dst)
    else {
      await put(dst, bytes, file)
      await disk.mode?.(`${dir}/${file}`, dst)
      if (threeway.includes(file)) await disk.write(`${dir}/${file}`, { base64: bytes })
    }
  }
  // The base is the bytes this land judged by, not what the workspace holds by now.
  for (const file of stirred) {
    if (late.includes(file)) continue
    const dst = `${baseFiles(dir)}/${file}`
    const bytes = threeway.includes(file) ? plan.get(file) : read.get(file)!.ours
    if (bytes === undefined) await disk.remove(dst)
    else await put(dst, bytes, file)
  }
  // Landed twice, it brings nothing twice: what landed is the base of both sides now. A project
  // file whose bytes are not the kept ones (a change that did not land) keeps its old entry, so it
  // stays a project change at the next land: the record of a side and the bytes kept agree.
  const home = await carried(disk, to, ignore, carry)
  const before = new Map(base.home)
  const keepOld = (tree: Tree, was: Map<string, string>, file: string) => {
    const old = was.get(file)
    if (old === undefined) tree.delete(file)
    else tree.set(file, old)
  }
  for (const file of moved) {
    if (plan.has(file) || (await disk.bytes(`${to}/${file}`)) === (await disk.bytes(`${baseFiles(dir)}/${file}`))) continue
    keepOld(home, before, file)
  }
  // A stat that moved while the land ran, where the bytes are not the ones it wrote, is an edit made
  // meanwhile: its record matches no stat, so the next land judges it by its bytes.
  for (const file of new Set([...home.keys(), ...toAt.keys()]))
    if (plan.has(file) ? (await disk.bytes(`${to}/${file}`)) !== plan.get(file) : !moved.has(file) && home.get(file) !== toAt.get(file)) home.set(file, STIRRED)
  const copyNow = await carried(disk, dir, ignore, carry)
  const was = new Map(base.copy)
  for (const file of late) keepOld(copyNow, was, file)
  for (const file of new Set([...copyNow.keys(), ...dirAt.keys()]))
    if (late.includes(file)) continue
    else if (threeway.includes(file) ? (await disk.bytes(`${dir}/${file}`)) !== plan.get(file) : copyNow.get(file) !== dirAt.get(file)) copyNow.set(file, STIRRED)
  for (const file of late) keepOld(home, before, file)
  await disk.write(basePath(dir), JSON.stringify({ home: [...home], copy: [...copyNow] } satisfies Base))
  const files = [...plan.keys()]
  const lateSay = late.length === 0 ? '' : `\nchanged in ${to} while landing, so not written; land again to judge them:\n${late.map(f => `- ${f}`).join('\n')}`
  return { ok: true, say: `${files.length === 0 ? 'nothing changed in the workspace' : `brought back ${files.length} file(s):\n${files.map(f => `- ${f}${threeway.includes(f) ? " (merged with the project's changes)" : ''}`).join('\n')}`}${lateSay}` }
}

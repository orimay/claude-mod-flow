import { expect, test } from 'claude-code/testing'
import { merge3 } from './merge'
import { copyTree, land, type Disk } from './ws'

const b64 = (text: string) => (new TextEncoder().encode(text) as unknown as { toBase64(): string }).toBase64()
const IGNORE = ['node_modules']

/** A disk in memory: every write moves the clock, a copy keeps the file's time. */
function memory() {
  const files = new Map<string, { data: string; size: number; at: number }>()
  let now = 1
  const on: { read?: (path: string) => void; copied?: (from: string) => void } = {}
  const put = (path: string, text: string) => void files.set(path, { data: b64(text), size: text.length, at: now++ })
  const disk: Disk = {
    list: async dir => {
      const seen = new Map<string, { name: string; kind: 'file' | 'dir'; size: number; mtimeMs: number }>()
      for (const [path, f] of files) {
        if (!path.startsWith(`${dir}/`)) continue
        const [name = '', ...rest] = path.slice(dir.length + 1).split('/')
        seen.set(name, rest.length === 0 ? { name, kind: 'file', size: f.size, mtimeMs: f.at } : { name, kind: 'dir', size: 0, mtimeMs: 0 })
      }
      return [...seen.values()]
    },
    bytes: async path => {
      const data = files.get(path)?.data
      on.read?.(path)
      return data
    },
    write: async (path, data) => void files.set(path, typeof data === 'string' ? { data: b64(data), size: data.length, at: now++ } : { data: data.base64, size: data.base64.length, at: now++ }),
    remove: async path => void files.delete(path),
    copy: async (from, to) => {
      files.set(to, { ...files.get(from)! })
      on.copied?.(from)
    },
  }
  const text = (path: string) => {
    const f = files.get(path)
    return f === undefined ? undefined : new TextDecoder().decode((Uint8Array as unknown as { fromBase64(s: string): Uint8Array }).fromBase64(f.data))
  }
  /** What a platform's copy command does: the whole tree, ignored names too. */
  const clone = (from: string, dir: string) => async () => {
    for (const path of [...files.keys()]) if (path.startsWith(`${from}/`)) await disk.copy(path, `${dir}${path.slice(from.length)}`)
    return ''
  }
  const make = (from: string, dir: string) => copyTree(disk, from, dir, IGNORE, [], clone(from, dir))
  return { disk, files, put, text, on, make, touch: (path: string) => void (files.get(path)!.at = now++) }
}

test('merge: changes to different lines are kept together; to the same lines, the overlap is named', () => {
  expect(merge3('a\nb\nc\n', 'A\nb\nc\n', 'a\nb\nC\n')).toEqual({ text: 'A\nb\nC\n' })
  expect(merge3('a\nb\n', 'x\nb\n', 'y\nb\n')).toEqual({ overlaps: [{ from: 1, to: 1, ours: ['x\n'], theirs: ['y\n'] }] })
})

test('ws: a copy brings back what changed in it, and only that', async () => {
  const m = memory()
  m.put('/p/a.txt', 'a\n')
  m.put('/p/gone.txt', 'old\n')
  m.put('/p/same.txt', 'same\n')
  m.put('/p/node_modules/x/i.js', 'dep\n')
  expect(await m.make('/p', '/w/1')).toBe('')
  expect(m.text('/w/1/node_modules/x/i.js')).toBe('dep\n')
  expect(await m.make('/p', '/w/1')).toBe('/w/1 exists')
  const stamp = m.files.get('/p/same.txt')!.at
  m.put('/w/1/a.txt', 'A\n')
  m.put('/w/1/sub/new.txt', 'new\n')
  m.put('/w/1/node_modules/x/i.js', 'built\n')
  m.files.delete('/w/1/gone.txt')
  const r = await land(m.disk, '/w/1', '/p', IGNORE)
  expect(r.ok).toBe(true)
  expect(r.say).toBe('brought back 3 file(s):\n- a.txt\n- gone.txt\n- sub/new.txt')
  expect(m.text('/p/a.txt')).toBe('A\n')
  expect(m.text('/p/sub/new.txt')).toBe('new\n')
  expect(m.text('/p/gone.txt')).toBeUndefined()
  expect(m.text('/p/node_modules/x/i.js')).toBe('dep\n')
  expect(m.files.get('/p/same.txt')!.at).toBe(stamp)
  expect((await land(m.disk, '/w/1', '/p', IGNORE)).say).toBe('nothing changed in the workspace')
  expect((await land(m.disk, '/w/2', '/p', IGNORE)).ok).toBe(false)
})

test('ws: a carried path lands though an ignored name hides it', async () => {
  const m = memory()
  m.put('/p/node_modules/own/i.js', 'one\n')
  await copyTree(m.disk, '/p', '/w/1', IGNORE, ['node_modules/own'], async () => (await m.disk.copy('/p/node_modules/own/i.js', '/w/1/node_modules/own/i.js'), ''))
  m.put('/w/1/node_modules/own/i.js', 'two\n')
  expect((await land(m.disk, '/w/1', '/p', IGNORE, ['node_modules/own'])).say).toBe('brought back 1 file(s):\n- node_modules/own/i.js')
  expect(m.text('/p/node_modules/own/i.js')).toBe('two\n')
})

test('ws: a file changed on both sides merges when the lines differ, and lands nothing when they are the same lines', async () => {
  const m = memory()
  m.put('/p/a.txt', 'a\nb\nc\n')
  m.put('/p/b.txt', 'b\n')
  await m.make('/p', '/w/1')
  m.put('/w/1/a.txt', 'A\nb\nc\n')
  m.put('/p/a.txt', 'a\nb\nC\n')
  const merged = await land(m.disk, '/w/1', '/p', IGNORE)
  expect(merged.say).toBe("brought back 1 file(s):\n- a.txt (merged with the project's changes)")
  expect(m.text('/p/a.txt')).toBe('A\nb\nC\n')
  expect(m.text('/w/1/a.txt')).toBe('A\nb\nC\n')
  m.put('/w/1/a.txt', 'A\nb\nws\n')
  m.put('/w/1/b.txt', 'B\n')
  m.put('/p/a.txt', 'A\nb\nproject\n')
  const clash = await land(m.disk, '/w/1', '/p', IGNORE)
  expect(clash.ok).toBe(false)
  expect(clash.say).toContain('- a.txt: line 3 of the base; workspace has:\n    | ws\n  project has:\n    | project')
  expect(m.text('/p/b.txt')).toBe('b\n')
  expect(m.text('/p/a.txt')).toBe('A\nb\nproject\n')
})

test('ws: bytes that are not text land whole, and clash when both sides changed them', async () => {
  const m = memory()
  const bin = (n: number) => ({ base64: (new Uint8Array([0, n, 255]) as unknown as { toBase64(): string }).toBase64() })
  await m.disk.write('/p/i.bin', bin(1))
  await m.make('/p', '/w/1')
  await m.disk.write('/w/1/i.bin', bin(2))
  m.touch('/p/i.bin')
  expect((await land(m.disk, '/w/1', '/p', IGNORE)).ok).toBe(true)
  expect(m.files.get('/p/i.bin')!.data).toBe(bin(2).base64)
  await m.disk.write('/w/1/i.bin', bin(3))
  await m.disk.write('/p/i.bin', bin(4))
  expect((await land(m.disk, '/w/1', '/p', IGNORE)).say).toContain('- i.bin: not text, and changed on both sides')
  // Bytes that are no UTF-8 are not text either; a byte-order mark keeps a text a text.
  await m.disk.write('/p/l.txt', { base64: 'YQr/Cg==' })
  await m.disk.write('/p/bom.txt', { base64: b64('\uFEFFa\nb\nc\n') })
  await m.disk.write('/w/1/i.bin', bin(4))
  await m.make('/p', '/w/2')
  await m.disk.write('/w/2/l.txt', { base64: 'Ygr/Cg==' })
  await m.disk.write('/p/l.txt', { base64: 'YQr/Cmo=' })
  expect((await land(m.disk, '/w/2', '/p', IGNORE)).say).toContain('- l.txt: not text')
  await m.disk.write('/w/2/l.txt', { base64: 'YQr/Cmo=' })
  await m.disk.write('/w/2/bom.txt', { base64: b64('\uFEFFA\nb\nc\n') })
  await m.disk.write('/p/bom.txt', { base64: b64('\uFEFFa\nb\nC\n') })
  expect((await land(m.disk, '/w/2', '/p', IGNORE)).say).toBe("brought back 1 file(s):\n- bom.txt (merged with the project's changes)")
  expect(m.files.get('/p/bom.txt')!.data).toBe(b64('\uFEFFA\nb\nC\n'))
})

test('ws: a time that moved alone is no change, on either side', async () => {
  const m = memory()
  m.put('/p/a.txt', 'a\n')
  m.put('/p/b.txt', 'b\n')
  await m.make('/p', '/w/1')
  m.touch('/w/1/a.txt')
  m.touch('/w/1/b.txt')
  m.put('/p/b.txt', 'project\n')
  expect((await land(m.disk, '/w/1', '/p', IGNORE)).say).toBe('nothing changed in the workspace')
  // Touched in the workspace, edited in the project: still the project's change at the next land.
  m.put('/w/1/b.txt', 'b\nws\n')
  expect((await land(m.disk, '/w/1', '/p', IGNORE)).ok).toBe(false)
  expect(m.text('/p/b.txt')).toBe('project\n')
})

test('ws: a project edit made while the copy runs is not overwritten by a later land', async () => {
  const m = memory()
  m.put('/p/a.txt', 'a\nb\nc\nd\ne\n')
  m.on.copied = from => {
    if (from !== '/p/a.txt') return
    m.on.copied = undefined
    m.put('/p/a.txt', 'a\nb\nc\nd\nPROJECT\n')
  }
  await m.make('/p', '/w/1')
  m.put('/w/1/a.txt', 'WS\nb\nc\nd\ne\n')
  expect((await land(m.disk, '/w/1', '/p', IGNORE)).ok).toBe(true)
  expect(m.text('/p/a.txt')).toBe('WS\nb\nc\nd\nPROJECT\n')
})

test('ws: a project file edited after the land read it is not written over, and the land says so', async () => {
  const m = memory()
  m.put('/p/a.txt', 'a\nb\nc\n')
  await m.make('/p', '/w/1')
  m.put('/w/1/a.txt', 'WS\nb\nc\n')
  m.on.read = path => {
    if (path !== '/p/a.txt') return
    m.on.read = undefined
    m.put('/p/a.txt', 'a\nb\nPROJECT\n')
  }
  const first = await land(m.disk, '/w/1', '/p', IGNORE)
  expect(first.say).toBe('nothing changed in the workspace\nchanged in /p while landing, so not written; land again to judge them:\n- a.txt')
  expect(m.text('/p/a.txt')).toBe('a\nb\nPROJECT\n')
  expect((await land(m.disk, '/w/1', '/p', IGNORE)).ok).toBe(true)
  expect(m.text('/p/a.txt')).toBe('WS\nb\nPROJECT\n')
})

test('ws: a workspace edit made while a land runs is brought back by the next land', async () => {
  const m = memory()
  m.put('/p/a.txt', 'a\nb\nc\n')
  await m.make('/p', '/w/1')
  m.put('/w/1/a.txt', 'one\nb\nc\n')
  m.on.read = path => {
    if (path !== '/p/a.txt') return
    m.on.read = undefined
    m.put('/w/1/a.txt', 'one\nb\ntwo\n')
  }
  await land(m.disk, '/w/1', '/p', IGNORE)
  expect(m.text('/p/a.txt')).toBe('one\nb\nc\n')
  await land(m.disk, '/w/1', '/p', IGNORE)
  expect(m.text('/p/a.txt')).toBe('one\nb\ntwo\n')
})

test('ws: each file brought back is given the mode it has in the workspace, where the disk can', async () => {
  const m = memory()
  m.put('/p/a.txt', 'a\n')
  m.put('/p/gone.txt', 'old\n')
  expect(await m.make('/p', '/w/1')).toBe('')
  m.put('/w/1/a.txt', 'A\n')
  m.put('/w/1/run.sh', '#!/bin/sh\n')
  m.files.delete('/w/1/gone.txt')
  const moded: string[] = []
  expect((await land({ ...m.disk, mode: async (from, to) => void moded.push(`${from} -> ${to}`) }, '/w/1', '/p', IGNORE)).ok).toBe(true)
  expect(moded).toEqual(['/w/1/a.txt -> /p/a.txt', '/w/1/run.sh -> /p/run.sh'])
})

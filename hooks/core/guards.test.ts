import { expect, test } from 'claude-code/testing'
import type { Config } from './config'
import { bashReason, editReason, strays } from './guards'

const CONFIG: Config = {
  shell: { wrappers: ['builtin', 'command', 'env', 'exec', 'time'], trivial: [], unwrap: ['^(?:bash|dash|sh|zsh)(?: -\\S+)* -c (.*)$'], inspect: [], temp: [], runners: {} },
  guards: {
    bash: {
      detach: { match: '^(disown|nohup|setsid)( |$)', reason: '`{1}` detaches a process from the session' },
      load: { match: '^(stress|yes)( |$)', reason: '`{1}` loads the machine' },
      git: { match: '^git( -[Cc] \\S+| -\\S+)* (commit|reset|checkout)( |$)', in: '.jj', reason: 'raw `git {2}` inside a jj repo' },
    },
    background: '`&` detaches a job',
    edit: {
      twin: { glob: '**/*.{js,cjs,mjs}', exists: '{dir}/{stem}.ts', reason: '{name} has a TypeScript twin, {stem}.ts' },
      dist: { glob: 'dist/**', reason: '{file} is built output' },
    },
  },
}
const place = { root: '/work', home: '/home/me' }
const there = (paths: string[]) => async (path: string) => paths.includes(path)

test('guards: a command line is refused by the rule its branch matches, and a rule is data', async () => {
  const none = there([])
  expect(await bashReason('nohup sleep 9', '/work', CONFIG, place, none)).toBe('`nohup` detaches a process from the session')
  expect(await bashReason('FOO=1 env yes', '/work', CONFIG, place, none)).toBe('`yes` loads the machine')
  expect(await bashReason('sh -c "nohup x"', '/work', CONFIG, place, none)).toContain('`nohup` detaches')
  expect(await bashReason('sleep 9 &', '/work', CONFIG, place, none)).toBe('`&` detaches a job')
  expect(await bashReason('a && b 2>&1 | c', '/work', CONFIG, place, none)).toBeUndefined()
  expect(await bashReason('echo "nohup & yes"', '/work', CONFIG, place, none)).toBeUndefined()
  expect(await bashReason('cat <<EOF\nnohup x &\nEOF', '/work', CONFIG, place, none)).toBeUndefined()
  expect(await bashReason('nohup x', '/work', {}, place, none)).toBeUndefined()
})

test('guards: a rule with `in` holds only where the branch runs inside such a tree, following cd and -C', async () => {
  const jj = there(['/work/jjrepo/.jj'])
  expect(await bashReason('git commit -m x', '/work/jjrepo/src', CONFIG, place, jj)).toBe('raw `git commit` inside a jj repo')
  expect(await bashReason('git commit -m x', '/work/plain', CONFIG, place, jj)).toBeUndefined()
  expect(await bashReason('cd jjrepo && git reset --hard', '/work', CONFIG, place, jj)).toContain('git reset')
  expect(await bashReason('git -C jjrepo checkout main', '/work', CONFIG, place, jj)).toContain('git checkout')
  expect(await bashReason('git log --grep commit', '/work/jjrepo', CONFIG, place, jj)).toBeUndefined()
})

test('guards: an edit is refused by the rule its file matches, where the path the rule names exists', async () => {
  expect(await editReason('/work/src/a.js', CONFIG, place, there(['/work/src/a.ts']))).toBe('a.js has a TypeScript twin, a.ts (guards.edit.twin)')
  expect(await editReason('/work/src/b.mjs', CONFIG, place, there([]))).toBeUndefined()
  expect(await editReason('dist/x.css', CONFIG, place, there([]))).toBe('dist/x.css is built output (guards.edit.dist)')
  expect(await editReason('src/x.ts', CONFIG, place, there([]))).toBeUndefined()
})

test('guards: captured output left at a repo root is named, by the names the config calls stray', async () => {
  const config: Config = { guards: { stray: ['^\\d+$', '\\.log$'] }, workspace: { 'apps/web': {} } }
  const list = async (dir: string) =>
    dir === '/work' ? [{ name: '2', kind: 'file' }, { name: 'src', kind: 'dir' }, { name: 'a.ts', kind: 'file' }] : dir === '/work/apps/web' ? [{ name: 'run.log', kind: 'file' }, { name: '7', kind: 'dir' }] : []
  expect(await strays(config, place, list)).toBe('Stray captured output from an earlier run. Delete each, or move what matters:\n- /work/2\n- /work/apps/web/run.log')
  // The root is a repo of its own in the default recipe: its files are named once.
  expect(await strays({ ...config, workspace: { '.': {} } }, place, list)).toBe('Stray captured output from an earlier run. Delete each, or move what matters:\n- /work/2')
  expect(await strays(config, place, async () => [])).toBeUndefined()
  expect(await strays({}, place, list)).toBeUndefined()
})

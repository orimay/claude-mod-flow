import { expect, test } from 'claude-code/testing'
import { dirtyRepos } from './vcs'

const VCS = { jj: { marker: '.jj', dirty: 'jj dirty', hint: 'describe it' }, git: { marker: '.git', dirty: 'git status --porcelain' } }

test('vcs: each repo that holds an edited file is asked once what is not checkpointed; unknown is never clean', async () => {
  const markers = new Set(['/p/.jj', '/p/.git', '/q/.git', '/r/.git'])
  const asked: string[] = []
  const answers: Record<string, { status: number | null; stdout: string }> = {
    '/p': { status: 0, stdout: 'undescribed change abc\n' },
    '/q': { status: 0, stdout: '' },
    '/r': { status: 1, stdout: '' },
  }
  const dirty = await dirtyRepos(['/p/src/a.ts', '/p/src/deep/b.ts', '/q/c.ts', '/r/d.ts', '/nowhere/e.ts'], VCS, async path => markers.has(path), async (command, cwd) => {
    asked.push(`${command} in ${cwd}`)
    return answers[cwd] ?? { status: 0, stdout: '' }
  })
  expect(asked).toEqual(['jj dirty in /p', 'git status --porcelain in /q', 'git status --porcelain in /r'])
  expect(dirty).toEqual(['- /p (jj): undescribed change abc — describe it', '- /r (git): could not ask git (`git status --porcelain` failed)'])
})

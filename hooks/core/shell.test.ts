import { expect, test } from 'claude-code/testing'
import { isInspectOnly, isNoOpCheck, unreportedRun, vacuousCheck, type ShellConfig } from './shell'

// The patterns the plugin ships with: these tests hold the defaults, not a stand-in.
const SH: ShellConfig = {
  wrappers: ['builtin', 'command', 'env', 'exec', 'time'],
  trivial: ['^(:|cd|date|echo|exit|printf|pwd|sleep|true)( |$)', '^(test|\\[)( [^-$` ][^$` ]*)*$', '^ls( (-\\S*|\\.|\\./))*$', '^cat( (-\\S*|/dev/null))*$'],
  unwrap: ['^eval (.*)$', '^(?:bash|dash|sh|zsh)(?: -\\S+)* -c (.*)$'],
  inspect: ['^(\\[|cat|find|grep|head|ls|rg|stat|tail|test|ugrep|wc)( |$)', '^(git|jj|hg|svn)( -\\S+( \\S+)?)* (annotate|blame|diff|log|show|status)( |$)'],
  temp: ['^(/private)?/tmp/', '^\\$\\{?TMPDIR\\}?/'],
  runners: {
    test: {
      match: '(^| )(jest|playwright|pytest|vitest)( |$)|(^| )(bun|cargo|deno|go|npm|pnpm|vp|yarn) test( |$)',
      summary: '\\bTest Files\\b|\\bRan \\d+ tests?\\b|\\bNo test files? found\\b|^\\s*\\d+ (?:pass|fail|passed|failed)\\b|\\btest result:|^(?:ok|FAIL|PASS)\\b',
      empty: '\\bNo test files? found\\b|\\bNo tests? found\\b|^\\s*0 pass(ed)?\\b|\\bRan 0 tests?\\b|\\bno tests ran\\b|\\brunning 0 tests\\b',
    },
  },
}

test('shell: a check that cannot fail, only reads, or reads history runs nothing of the work', () => {
  expect(isNoOpCheck('true && echo ok', SH)).toBe(true)
  expect(isNoOpCheck('sh -c "echo ok"', SH)).toBe(true)
  expect(isNoOpCheck('bun test', SH)).toBe(false)
  expect(isInspectOnly('grep -q fixed src/a.ts', SH)).toBe(true)
  expect(isInspectOnly('git -C repo log --oneline | grep fix', SH)).toBe(true)
  expect(isInspectOnly('jj diff', SH)).toBe(true)
  expect(isInspectOnly('bun test | grep pass', SH)).toBe(false)
})

test('shell: a check that reads a temp file it never wrote reads another run', () => {
  expect(vacuousCheck('grep -q PASS /tmp/out.log', SH)).toContain('/tmp/out.log')
  expect(vacuousCheck('bun test > /tmp/out.log; grep -q PASS /tmp/out.log', SH)).toBeUndefined()
})

test('shell: a test run is green only with its summary, and not when its filter matched no test', () => {
  expect(unreportedRun('bun test', '', SH)).toContain('printed no run summary')
  expect(unreportedRun('bun test', ' 3 pass\n 0 fail', SH)).toBeUndefined()
  expect(unreportedRun('pnpm test -t nothing', 'No test files found, exiting with code 0', SH)).toContain('run no test')
  expect(unreportedRun('bun test nope', ' 0 pass\n 0 fail', SH)).toContain('run no test')
  expect(unreportedRun('make all', '', SH)).toBeUndefined()
})

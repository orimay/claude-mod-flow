/**
 * A rough shell parse, shared by the shell guards and by `prove`. It decides whether a command
 * is worth running or allowing, so every mis-split must land on the permissive side.
 */

/** How command lines are read: data, so a project's own wrappers and runners are known. */
export interface ShellConfig {
  wrappers: string[];
  trivial: string[];
  unwrap: string[];
  inspect: string[];
  temp: string[];
  runners: Record<string, { match: string; summary: string; empty?: string }>;
}

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const compiled = new Map<string, RegExp>();
/** A config regex, compiled once. */
export function re(source: string, flags = ''): RegExp {
  const key = `${flags}/${source}`;
  let r = compiled.get(key);
  if (r === undefined) compiled.set(key, (r = new RegExp(source, flags)));
  return r;
}
const any = (sources: string[], text: string) => sources.some(s => re(s).test(text));

/** Split a command into branches of tokens. Quotes are honoured and dropped, comments and
 * redirections (with their targets) are dropped, and `;` `&&` `||` `|` `&` newline and
 * parentheses end a branch. */
export function parseBranches(cmd: string): string[][] {
  const branches: string[][] = [];
  let tokens: string[] = [];
  let cur = '';
  let quote: string | undefined;
  let quoted = false;
  let dropNextToken = false;
  const endToken = () => {
    if (cur === '' && !quoted) return;
    if (dropNextToken) dropNextToken = false;
    else tokens.push(cur);
    cur = '';
    quoted = false;
  };
  const endBranch = () => {
    endToken();
    branches.push(tokens);
    tokens = [];
  };
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (quote !== undefined) {
      if (ch === quote) quote = undefined;
      else cur += ch;
      continue;
    }
    if (ch === '\\') {
      cur += ch + (cmd[i + 1] ?? '');
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      quoted = true;
      continue;
    }
    if (ch === '#' && cur === '') {
      while (i < cmd.length && cmd[i] !== '\n') i++;
      i--;
      continue;
    }
    if (ch === '>' || ch === '<') {
      if (/^\d*$|^&$/.test(cur)) cur = '';
      endToken();
      while (i + 1 < cmd.length && '><&'.includes(cmd[i + 1] ?? '')) i++;
      dropNextToken = true;
      continue;
    }
    if (ch === ';' || ch === '\n' || ch === '|' || ch === '&' || ch === '(' || ch === ')') {
      endBranch();
      if ((ch === '|' || ch === '&') && cmd[i + 1] === ch) i++;
      continue;
    }
    if ((ch === '{' || ch === '}') && cur === '') {
      endBranch();
      continue;
    }
    if (/\s/.test(ch ?? '')) {
      endToken();
      continue;
    }
    cur += ch;
  }
  endBranch();
  return branches;
}

/** The branch without leading assignments and wrappers: `[command, ...args]`. */
export function commandOf(branch: string[], sh: ShellConfig): string[] {
  let tokens = branch;
  for (;;) {
    if (tokens.length > 0 && ASSIGNMENT.test(tokens[0] ?? '')) tokens = tokens.slice(1);
    else if (tokens.length > 1 && sh.wrappers.includes(tokens[0] ?? '')) tokens = tokens.slice(1);
    else return tokens;
  }
}

/** What the config regexes are matched against: the branch's command reduced to its basename,
 * then its arguments, joined by single spaces. A leading `!` is not part of it. */
export function textOf(branch: string[], sh: ShellConfig): string {
  const [cmd, ...args] = commandOf(branch[0] === '!' ? branch.slice(1) : branch, sh);
  return cmd === undefined ? '' : [basename(cmd), ...args].join(' ');
}

function isTrivialBranch(branch: string[], sh: ShellConfig): boolean {
  const text = textOf(branch, sh);
  if (text === '' || any(sh.trivial, text)) return true;
  for (const source of sh.unwrap) {
    const inner = re(source).exec(text)?.[1];
    if (inner !== undefined) return isNoOpCheck(inner, sh);
  }
  return false;
}

/** True when no branch of the command can fail for a reason connected to the work. */
export function isNoOpCheck(cmd: string, sh: ShellConfig): boolean {
  if (cmd.trim() === '') return true;
  return parseBranches(cmd).every(b => isTrivialBranch(b, sh));
}

const working = (cmd: string, sh: ShellConfig) => parseBranches(cmd).filter(b => b.length > 0 && !isTrivialBranch(b, sh));

/** True when every working branch only reads files: nothing was run, only looked at. */
export function isInspectOnly(cmd: string, sh: ShellConfig): boolean {
  const branches = working(cmd, sh);
  return branches.length > 0 && branches.every(b => any(sh.inspect, textOf(b, sh)));
}

/** The command without its heredoc bodies: those are data, and data may hold any character. */
export function stripHeredocs(cmd: string): string {
  return cmd.replace(/<<-?\s*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\n|$)/g, '$3');
}

/** The reason a check can only pass, or `undefined` when it can fail on the work. */
export function vacuousCheck(cmd: string, sh: ShellConfig): string | undefined {
  const branches = working(cmd, sh);
  if (branches.length > 0 && branches.every(b => b[0] === '!'))
    return 'it only asserts an absence (every step is negated), so it passes whatever ran; add a positive read of what the work produced';
  const written = new Set<string>();
  for (const m of cmd.matchAll(/(?:\d*>>?|&>|\btee(?:\s+-a)?)\s*["']?([^\s"';|&)]+)/g)) written.add(m[1] ?? '');
  const foreign = branches.flatMap(b => b.slice(1)).find(t => any(sh.temp, t) && !written.has(t));
  if (foreign !== undefined)
    return `it reads ${foreign}, a temp file this check never writes; that is another run's output`;
  return undefined;
}

/** The refusal text when the check ends in a runner that ran no test, or printed none of its summary. */
export function unreportedRun(cmd: string, output: string, sh: ShellConfig): string | undefined {
  const last = parseBranches(cmd).filter(b => b.length > 0).at(-1);
  if (last === undefined) return undefined;
  const text = last.map(basename).join(' ');
  const empty = Object.entries(sh.runners).find(([, r]) => re(r.match).test(text) && r.empty !== undefined && re(r.empty, 'm').test(output));
  if (empty !== undefined) return `the ${empty[0]} runner exited 0 having run no test: its filter matched nothing. Name tests that exist`;
  const silent = Object.entries(sh.runners).find(([, r]) => re(r.match).test(text) && !re(r.summary, 'm').test(output));
  if (silent === undefined) return undefined;
  return `the ${silent[0]} runner exited 0 and printed no run summary: that is the shape of a run that never happened. Checks run on a pipe; a runner that needs a tty must be wrapped (\`script -q\`).`;
}

/** A `&` that detaches a job: not `&&`, not part of a redirection, outside quotes. */
export function hasBackgroundJob(cmd: string): boolean {
  let quote: string | undefined;
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (quote !== undefined) {
      if (ch === quote) quote = undefined;
      continue;
    }
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#' && (i === 0 || /\s/.test(cmd[i - 1] ?? ''))) {
      while (i < cmd.length && cmd[i] !== '\n') i++;
      continue;
    }
    if (ch !== '&') continue;
    const prev = cmd[i - 1];
    const next = cmd[i + 1];
    if (next === '&') {
      i++;
      continue;
    }
    if (prev === '>' || prev === '<' || next === '>') continue;
    return true;
  }
  return false;
}

export function basename(path: string): string {
  return path.split('/').pop() ?? path;
}

/** First `n` lines of output, for a receipt. */
export function clampOutput(output: string, n = 20): string {
  const lines = output.split('\n');
  if (lines.length <= n) return output;
  return `${lines.slice(0, n).join('\n')}\n… (${lines.length - n} more line(s))`;
}

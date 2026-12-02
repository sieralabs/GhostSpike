/**
 * Commit guard for this repository's hard rules.
 *
 *   npm run guard                     check what the next commit would contain
 *   node scripts/guard.ts --hook      Kiro PreToolUse hook on shell commands (.kiro/hooks/guard-commit.json)
 *
 * In hook mode Kiro sends the tool call as JSON on stdin. The guard acts only
 * when the command runs `git commit` or `git push`; anything else passes
 * untouched. It blocks the command (exit 2, reasons on stderr) when:
 *   - a droplet-only or secret file is tracked or staged (RUNBOOK.md, tokens, keys, .env);
 *   - tracked content or the command contains something shaped like a credential;
 *   - a tracked file, the command or a commit message names an AI agent or
 *     model. The names are stored only as SHA-256 digests, so this repository
 *     never contains them. Naming Kiro as the tool used is allowed;
 *   - the identity is not 0xcuy, signing is off, or a commit to push is unsigned;
 *   - the project check (typecheck + tests) fails.
 *
 * Set GHOSTSPIKE_HOOK_LOG to a file path to append one JSON line per guarded
 * command, as evidence that the hook fires. Off by default.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const IDENTITY = '0xcuy <0xcuy@users.noreply.github.com>';

/** SHA-256 of each lower-case agent or model name that must not appear. */
export const AGENT_NAME_DIGESTS: ReadonlySet<string> = new Set([
  '8368ec5f1a153787469953cac4a39bce1c1e9273175a0a39db0810d0c7d0273d',
  'e12ce8285efc67c6d93d3a122e2589ed95089bcbb775ba5634d94e2b8385db07',
  '920510199770f4d65cb8aaa2cd12bdb2b8c37f5b3907c50a734a0e3409da2823',
  '5792d2981981be5a2677cd353db6f55cd9d2779570061ae8d86176635b3cc745',
  '09cf980b5ff304ac11b7f6d2c5c263da2a867425798ef5cc5d2ebcf55c4fcd23',
  'c857d09db23e6822e3600bc06ad8d58f92ed62bc8efd81c753f77048662cb97d',
  'c70eca6b0f88f44d81a41311647e50fda1ac454ec04ffd442b0eb4743a993131',
  'c9ad8f2cc1294afa0ef22fc2c019ff7243cdd272b2147ddca3f34c5036b05768',
  '60965168ce762e949600281ba6d01fee136e5b6e8257b1f216f9025ed324474c',
  '053ea4804ef1bb33d4a3d6fb024a614b6d257cebc2bc7cd915da9c9522f37ffc',
  '7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef',
  '57de4cf40144bdf7d00010f2f5557a7d642c2b9705309bfade167dd313e2ca93',
  '5d72436256ada53828b51895a94bb8489e9f1ac4fe937a8024ef1594e7045ff6',
  '3ea125d0bff386e6754b3782b300016fc79a9cf8f8669c0a5c3db64467ddb681',
  '2fff58d40cba287221f8c7d3d4d8cd912aaa08e366fe2ee515d3ee258b025cec',
  'bdbd0361a58e2bf348ab39cd52941d57fabd098e25f025aafa96a4c5275298e9',
  '5d0c0ab127fdea24d94e7e3326b6ceb965ab82ad897f9de1bd6b1a9a23f87578',
]);

const FORBIDDEN_PATHS: readonly RegExp[] = [
  /(^|\/)RUNBOOK\.md$/i,
  /(^|\/)github-token$/,
  /(^|\/)git-credential\.sh$/,
  /(^|\/)\.env(?!\.example$)(\..+)?$/,
  /\.(pem|key|p12|pfx)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/,
];

const SECRET_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ['sk- API key', /\bsk-[A-Za-z0-9_-]{32,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
];

/** True when a shell command runs `git commit` or `git push`. */
export function isCommitOrPush(command: string): boolean {
  return /\bgit\b[^\n;&|]*?\b(commit|push)\b/.test(command);
}

export function forbiddenPaths(paths: readonly string[]): string[] {
  return paths.filter((path) => FORBIDDEN_PATHS.some((pattern) => pattern.test(path)));
}

export function secretsIn(text: string): string[] {
  return SECRET_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

/** Words in `text` whose digest is denied; hyphenated and dotted words are checked whole and by part. */
export function namedAgents(text: string, digests: ReadonlySet<string> = AGENT_NAME_DIGESTS): string[] {
  const found = new Set<string>();
  const words = new Set((text.toLowerCase().match(/[a-z0-9]+(?:[.-][a-z0-9]+)*/g) ?? []));
  for (const word of words) {
    for (const candidate of [word, ...word.split(/[.-]/)]) {
      if (digests.has(createHash('sha256').update(candidate).digest('hex'))) found.add(candidate);
    }
  }
  return [...found];
}

function git(args: readonly string[], input?: string): string {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout : '';
}

/** Text of every blob in the index, i.e. exactly what the next commit contains. Binary files are skipped. */
function indexedFiles(): { path: string; text: string }[] {
  const entries = git(['ls-files', '-s', '-z'])
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf('\t');
      const [mode = '', oid = ''] = line.slice(0, tab).split(' ');
      return { mode, oid, path: line.slice(tab + 1) };
    })
    .filter((entry) => entry.mode !== '160000');
  const batch = spawnSync('git', ['cat-file', '--batch'], {
    cwd: ROOT,
    input: `${entries.map((entry) => entry.oid).join('\n')}\n`,
    maxBuffer: 256 * 1024 * 1024,
  });
  const out = batch.stdout;
  const files: { path: string; text: string }[] = [];
  let offset = 0;
  for (const entry of entries) {
    const headerEnd = out.indexOf(0x0a, offset);
    const size = Number(out.subarray(offset, headerEnd).toString('utf8').split(' ')[2]);
    const content = out.subarray(headerEnd + 1, headerEnd + 1 + size);
    offset = headerEnd + 1 + size + 1;
    if (!content.includes(0)) files.push({ path: entry.path, text: content.toString('utf8') });
  }
  return files;
}

/** Commits the push would publish: ahead of the upstream, or of origin/main when none is set. */
function commitsAhead(): string[] {
  const upstream = git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']).trim() || 'origin/main';
  return git(['rev-list', `${upstream}..HEAD`]).split('\n').filter(Boolean);
}

export function findProblems(command: string): string[] {
  const problems: string[] = [];
  const files = indexedFiles();

  for (const path of forbiddenPaths(files.map((file) => file.path))) {
    problems.push(`${path} is droplet-only or secret and must never be committed: \`git rm --cached ${path}\`.`);
  }
  for (const file of files) {
    for (const secret of secretsIn(file.text)) problems.push(`${file.path} contains what looks like a ${secret}.`);
    for (const name of namedAgents(file.text)) problems.push(`${file.path} names an AI agent or model ("${name}").`);
  }
  for (const secret of secretsIn(command)) problems.push(`The command contains what looks like a ${secret}.`);
  for (const name of namedAgents(command)) problems.push(`The commit command names an AI agent or model ("${name}").`);

  for (const role of ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT']) {
    const ident = git(['var', role]).trim();
    if (!ident.startsWith(IDENTITY)) problems.push(`${role} is "${ident.replace(/ \d+ [+-]\d{4}$/, '')}", expected "${IDENTITY}".`);
  }
  if (git(['config', '--get', 'commit.gpgsign']).trim() !== 'true' || /--no-gpg-sign|commit\.gpgsign=false/.test(command)) {
    problems.push('Commits must be signed: keep commit.gpgsign=true and do not pass --no-gpg-sign.');
  }
  if (/--no-verify\b/.test(command)) problems.push('--no-verify would skip the commit-msg hook that strips attribution trailers.');

  if (/\bpush\b/.test(command)) {
    for (const sha of commitsAhead()) {
      const raw = git(['cat-file', 'commit', sha]);
      const short = sha.slice(0, 7);
      if (!/^gpgsig /m.test(raw)) problems.push(`Commit ${short} is not signed.`);
      for (const role of ['author', 'committer']) {
        if (!new RegExp(`^${role} ${IDENTITY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `, 'm').test(raw)) {
          problems.push(`Commit ${short} has a ${role} other than ${IDENTITY}.`);
        }
      }
      const message = raw.slice(raw.indexOf('\n\n') + 2);
      for (const name of namedAgents(message)) problems.push(`Commit ${short}'s message names an AI agent or model ("${name}").`);
    }
  }

  const check = spawnSync(process.execPath, ['scripts/check.ts'], { cwd: ROOT, encoding: 'utf8' });
  if (check.status !== 0) {
    const tail = `${check.stdout}${check.stderr}`.trim().split('\n').slice(-40).join('\n');
    problems.push(`The project check fails (npm run check):\n${tail}`);
  }
  return problems;
}

/** The shell command in a PreToolUse event; the raw text when the event is not the expected JSON. */
function commandFromEvent(raw: string): string {
  try {
    const event = JSON.parse(raw) as { tool_input?: unknown };
    const input = event.tool_input;
    if (typeof input === 'object' && input !== null && typeof (input as { command?: unknown }).command === 'string') {
      return (input as { command: string }).command;
    }
    return JSON.stringify(input ?? raw);
  } catch {
    return raw;
  }
}

function main(): number {
  if (process.argv.includes('--hook')) {
    const command = commandFromEvent(readFileSync(0, 'utf8'));
    if (!isCommitOrPush(command)) return 0;
    const problems = findProblems(command);
    if (process.env.GHOSTSPIKE_HOOK_LOG) {
      const line = { at: new Date().toISOString(), mode: 'guard', command, blocked: problems.length > 0, problems };
      appendFileSync(process.env.GHOSTSPIKE_HOOK_LOG, `${JSON.stringify(line)}\n`);
    }
    if (problems.length === 0) return 0;
    process.stderr.write(
      `GhostSpike commit guard blocked this command:\n- ${problems.join('\n- ')}\n` +
        'If the command only mentions git commit or git push inside text (a heredoc, say), ' +
        'write that text with a file tool instead.\n',
    );
    return 2;
  }
  const problems = findProblems('git commit');
  if (problems.length === 0) {
    console.log('GhostSpike commit guard: the next commit passes every rule.');
    return 0;
  }
  console.error(`GhostSpike commit guard found problems:\n- ${problems.join('\n- ')}`);
  return 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();

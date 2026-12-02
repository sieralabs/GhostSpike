/**
 * Project check: typecheck, then the unit tests.
 *
 *   npm run check                         people and CI; streams the tools' output
 *   node scripts/check.ts --hook=stop     Kiro Stop hook (.kiro/hooks/check-before-stop.json)
 *
 * In hook mode Kiro sends the event as JSON on stdin. The check is skipped
 * when the working tree has no changes. Green: exit 0 and no output, because
 * Kiro reads a Stop hook's stdout as a JSON decision. Red: exit 1 with the
 * failing output on stderr; Kiro hands it to the agent and keeps the turn
 * going so the agent can fix it.
 *
 * Set GHOSTSPIKE_HOOK_LOG to a file path to append one JSON line per hook
 * run, as evidence that the hook fires. Off by default.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENV = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' };

const STEPS = [
  { name: 'typecheck', bin: 'node_modules/.bin/tsc', args: ['--noEmit', '--pretty', 'false'] },
  { name: 'tests', bin: 'node_modules/.bin/vitest', args: ['run', '--reporter=dot'] },
] as const;

interface Outcome {
  readonly failed: readonly string[];
  /** e.g. "35 passed | 29 todo"; empty when the output was streamed. */
  readonly tests: string;
  readonly failures: string;
}

function check(capture: boolean): Outcome {
  if (!existsSync(`${ROOT}node_modules/.bin/vitest`)) {
    return { failed: ['setup'], tests: '', failures: 'node_modules is missing: run `npm ci` first.' };
  }
  const failed: string[] = [];
  const failures: string[] = [];
  let tests = '';
  for (const step of STEPS) {
    const result = spawnSync(step.bin, step.args, {
      cwd: ROOT,
      env: ENV,
      encoding: 'utf8',
      stdio: capture ? 'pipe' : 'inherit',
    });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    if (step.name === 'tests') tests = /Tests\s+([^\n(]+)/.exec(output)?.[1]?.trim() ?? '';
    if (result.status !== 0) {
      failed.push(step.name);
      failures.push(`--- ${step.name} failed ---\n${output}`);
    }
  }
  return { failed, tests, failures: failures.join('\n\n') };
}

function workingTreeChanged(): boolean {
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  return status.status !== 0 || status.stdout.trim() !== '';
}

function stopHook(): number {
  // Drain the event so Kiro's pipe closes cleanly; the check does not need its fields.
  if (!process.stdin.isTTY) readFileSync(0, 'utf8');
  if (!workingTreeChanged()) return 0;
  const outcome = check(true);
  const ok = outcome.failed.length === 0;
  if (process.env.GHOSTSPIKE_HOOK_LOG) {
    const line = { at: new Date().toISOString(), mode: 'stop', ok, failed: outcome.failed, tests: outcome.tests };
    appendFileSync(process.env.GHOSTSPIKE_HOOK_LOG, `${JSON.stringify(line)}\n`);
  }
  if (ok) return 0;
  process.stderr.write(
    `GhostSpike check FAILED before ending the turn (${outcome.failed.join(', ')}). ` +
      'Fix it before you finish; `npm run check` reproduces it.\n\n' +
      `${outcome.failures}\n`,
  );
  return 1;
}

if (process.argv.includes('--hook=stop')) {
  process.exitCode = stopHook();
} else {
  const { failed, failures } = check(false);
  if (failed.includes('setup')) console.error(failures);
  console.log(failed.length === 0 ? '\nGhostSpike check passed.' : `\nGhostSpike check FAILED: ${failed.join(', ')}.`);
  process.exitCode = failed.length === 0 ? 0 : 1;
}

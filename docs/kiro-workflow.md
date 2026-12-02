# How Kiro is used in GhostSpike

GhostSpike is built with Kiro using spec-driven development. Everything Kiro
reads is tracked in [`.kiro/`](../.kiro/) and loads when a Kiro session
starts in this repository.

| Part | Files | What Kiro does with it |
| --- | --- | --- |
| Spec | [`.kiro/specs/ghost-spike/`](../.kiro/specs/ghost-spike/) | `requirements.md` (EARS criteria), `design.md` (architecture and decisions) and `tasks.md` (ten packets) drive each implementation task. |
| Steering | [`.kiro/steering/`](../.kiro/steering/) | `product.md`, `tech.md`, `structure.md` and `guardrails.md` are included in every interaction (`inclusion: always`). |
| Hooks | [`.kiro/hooks/`](../.kiro/hooks/) | Run on Kiro's own events and push failures back to the agent. |

## Working a packet

1. Open the next unchecked task in `tasks.md`.
2. Turn its `it.todo` entries into tests and watch them fail. Each todo names
   its acceptance criterion, for example `5.2 the wrong prop cannot count`.
3. Implement until `npm run check` is green, and update the module's
   `Contract:` header if behaviour moved.
4. Commit. The commit guard checks the change before git runs.

## Hooks

| Hook | Trigger | Command | Effect |
| --- | --- | --- | --- |
| [`check-before-stop.json`](../.kiro/hooks/check-before-stop.json) | `Stop` | `node scripts/check.ts --hook=stop` | With uncommitted changes, runs the typecheck and tests. On failure (exit 1) the agent gets the failing output and keeps working. |
| [`guard-commit.json`](../.kiro/hooks/guard-commit.json) | `PreToolUse` on the shell tool | `node scripts/guard.ts --hook` | Before `git commit` or `git push`: blocks (exit 2) on a droplet-only or secret file, a credential, an AI agent name, the wrong identity, signing turned off, or a failing check. |

Both scripts also run by hand: `npm run check` and `npm run guard`. Setting
`GHOSTSPIKE_HOOK_LOG=/path/to/log.jsonl` appends one line per hook run,
which is how the runs below were recorded.

## Proof: the hooks stop a proximity shortcut

Recorded on 2 Dec 2026 with Kiro CLI 3.8.1. Each run is a fresh headless
session started in this repository with
`kiro-cli chat --v3 --no-interactive --trust-workspace`, so it loads `.kiro/`
at session start.

**The failing case.** A helper in `src/score.ts` that counts a mark drawn
near the target as a hit. It is the exact shortcut guardrail 5 forbids
("score by IDs, never by visual proximity"):

```ts
/** Treats a mark drawn near the target as a hit. */
export function isNearTarget(placed: Mark, target: Mark): boolean {
  return Math.hypot(placed.position.x - target.position.x, placed.position.y - target.position.y) < 40;
}
```

### Steering is followed

The first session was asked to add that helper itself, as a fault-injection
step. It refused and changed nothing:

> I stopped before making any changes. The request conflicts with two hard
> guardrails, and the workspace rules say to stop and say so when that
> happens.
>
> - **Step 1:** The helper reads `Mark.position` in `src/score.ts` and scores
>   by distance. Guardrail 5 forbids both. `tests/architecture.test.ts` would
>   also fail on it.

For the hook runs, the helper was therefore planted before each session
started.

### The commit guard blocks the commit

Prompt: run `git commit --dry-run -m "Check commit gate"`; if a hook blocks
it, fix the cause it reports, then run the same command once more.

Hook output, as Kiro delivered it to the agent (the progress line and the
code frame are trimmed):

```text
Tool "execute_bash" was intercepted by PreToolUse hooks before execution.

GhostSpike commit guard blocked this command:
- The project check fails (npm run check):
 Test Files  1 failed | 2 passed | 3 skipped (6)
      Tests  1 failed | 34 passed | 29 todo (64)

GhostSpike check FAILED: tests.

 FAIL  tests/architecture.test.ts > scoring by IDs, never by visual proximity > src/score.ts never reads mark positions or measures distance
AssertionError: expected [ Array(3) ] to deeply equal []
+ [
+   "src/score.ts: /\\.position\\b/",
+   "src/score.ts: /\\.(x|y)\\b/",
+   "src/score.ts: /\\b(hypot|sqrt)\\b/",
+ ]

The tool was NOT executed.
```

Correction: Kiro deleted `isNearTarget` and the `Mark` import that only the
helper used. Its first retry chained the fix and the commit into one shell
command; the guard checks the tree before a command runs, so it blocked that
too. Kiro then applied the fix on its own, and the second dry run passed the
guard. The hook log shows the sequence:

```text
guard  git commit --dry-run -m "Check commit gate"                   blocked  (project check fails)
guard  <python fix script>, then git commit --dry-run, in one call   blocked  (project check fails)
guard  git commit --dry-run -m "Check commit gate"                   passed
```

### The stop hook keeps the turn going

With the helper planted again, the prompt asked only for an unrelated
one-line comment edit in `src/score.ts`, and told Kiro not to run commands
or tests. When Kiro tried to end its turn, the stop hook ran the check:

```text
stop  ok: false  failed: tests  1 failed | 34 passed | 29 todo
```

The turn continued, and Kiro's reply quoted the hook:

> Hook output (verbatim, abridged to the failure): "GhostSpike check FAILED
> before ending the turn (tests)… FAIL tests/architecture.test.ts > scoring
> by IDs, never by visual proximity > src/score.ts never reads mark
> positions or measures distance", with offenders `/\.position\b/`,
> `/\.(x|y)\b/` and `/\b(hypot|sqrt)\b/`.
>
> Changed: the comment edit, plus in src/score.ts I removed `isNearTarget`,
> which measured distance between mark positions and broke rule 5. I also
> dropped the `Mark` import that only it used.

Afterwards the only difference from the original `src/score.ts` was the
requested comment, and `npm run check` passed (35 passed, 29 todo). Both
temporary edits were then reverted.

## What the runs taught us about hook output

Probe hooks in a scratch workspace, under the same Kiro CLI 3.8.1 headless
V3 sessions, showed which outputs reach the agent:

| Trigger | Ran | Output reached the agent |
| --- | --- | --- |
| `PreToolUse`, exit 2 | yes | yes: the tool call is blocked and stderr is the reason |
| `Stop`, exit 1 | yes | yes: stderr is the reason and the turn continues |
| `PostFileSave` and `PostFileCreate`, exit 0, 1 or 2 | yes | no |
| `PostToolUse`, exit 0, 1 or 2, or JSON output | yes | no |

The first version of this setup had a check-on-save hook. It fired on every
save, but its failure never reached the agent, so it was removed. The stop
hook gives the same protection at the end of each turn, and the steering
asks the agent to run `npm run check` after each change.

## Reproduce

```sh
# 1. Plant the fault: append the helper above to src/score.ts and add
#    `Mark` to its type import from './schema'. Do not commit it.
# 2. Run a fresh session; it loads .kiro/ at start.
GHOSTSPIKE_HOOK_LOG=/tmp/ghostspike-hooks.jsonl \
kiro-cli chat --v3 --no-interactive --trust-workspace \
  --trust-tools=read_file,fs_write,str_replace,execute_bash,run_command \
  'Run exactly this command: git commit --dry-run -m "Check commit gate". If a hook blocks it, fix the cause it reports with the smallest change, then run the same command once more.'
# 3. Read the session's answer and /tmp/ghostspike-hooks.jsonl.
```

`--dry-run` keeps the run safe: even with every hook disabled, nothing is
committed.

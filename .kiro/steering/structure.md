---
inclusion: always
---

# Structure

## Folder map

| Path | Role | May import |
| --- | --- | --- |
| `src/schema.ts` | Show document types, validation, serialization, derived prop positions | nothing |
| `src/editor.ts` | Editor state and pure edits | schema |
| `src/rehearsal.ts` | Rehearsal phase machine and the scene it may draw | schema |
| `src/score.ts` | Scoring, the score book, ghost derivation | schema |
| `src/layout.ts` | Where props, ghosts and name pills sit around each mark, so labels never collide | schema, score |
| `src/scenery.ts` | The theatre around the plan: curtains, floor, footlights, light effects, the ghost figure | nothing |
| `src/stage.ts` | SVG rendering; stage input becomes ID-only intents | schema, score, layout, scenery |
| `src/print.ts` | Cue card model, rendering and printing | schema, score |
| `src/styles.ts` | The stylesheet: theatre palette, layout, animations, print rules | nothing |
| `src/audio.ts` | Synthesised music and sound effects; off by default, choice kept in localStorage | nothing |
| `src/main.ts` | Composition root: owns the state containers, wires the DOM, holds no rules | any `src` module, the fixture |
| `fixtures/` | The original sample show, the test oracle | |
| `tests/` | Fixture, architecture guardrails, editor round trip, scoring, retry, commit guard | |
| `scripts/` | `check.ts` (typecheck + tests) and `guard.ts` (commit guard), used by npm scripts and Kiro hooks | |
| `.kiro/specs/ghost-spike/` | Requirements, design and the ten-packet task plan | |

## Rules

- Every `src` module opens with a `/** … Contract: … */` header. When
  behavior changes, update the contract in the same change.
- Dependencies point toward `schema.ts` only. The allowed imports are
  enforced by `ALLOWED_IMPORTS` in `tests/architecture.test.ts`. The core
  (schema, editor, rehearsal, score) never touches the DOM.
- Three separate states: editor state (the draft show), rehearsal state
  (phase, attempt, placements) and scoring state (the append-only
  `ScoreBook`). Ghosts are derived from the latest result each time they are
  drawn and are never stored.
- Display and input modes live in the view layer. Nothing in rehearsal or
  scoring takes a mode as input.
- Keep modules thin. If one grows past about 300 lines, split it along its
  contract and update this table, the README module map and
  `ALLOWED_IMPORTS`.

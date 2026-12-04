<p align="center">
  <a href="https://ghostspike.sieralabs.com"><img src="docs/banner.png" width="100%" alt="GhostSpike — stage editor and blackout rehearsal for substitute stagehands. The Keeper of Wren Halt, with the Rehearsal card open: Start rehearsal, Lights up, Retry missed moves."></a>
</p>

<h1 align="center">GhostSpike</h1>

<p align="center">
  <b>A substitute stagehand's playable rehearsal.</b><br>
  The blackout hides the answers; the ghosts show exactly where a misplaced prop belonged.
</p>

<p align="center">
  <a href="https://ghostspike.sieralabs.com"><img alt="Live at ghostspike.sieralabs.com" src="https://img.shields.io/badge/live-ghostspike.sieralabs.com-10b981?style=flat-square&labelColor=17120d"></a>
  <a href="https://sieralabs.github.io/GhostSpike/"><img alt="Also on GitHub Pages" src="https://img.shields.io/badge/GitHub_Pages-live-7c3aed?style=flat-square&labelColor=17120d"></a>
  <a href="https://github.com/sieralabs/GhostSpike/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/sieralabs/GhostSpike/actions/workflows/ci.yml/badge.svg?style=flat-square"></a>
  <a href="https://devpost.com/software/ghostspike-the-keeper-of-wren-halt"><img alt="Kiroween 2026 Costume Contest" src="https://img.shields.io/badge/Kiroween_2026-Costume_Contest-7c3aed?style=flat-square&labelColor=17120d"></a>
  <a href="package.json"><img alt="Version 0.1.0" src="https://img.shields.io/badge/version-0.1.0-7c3aed?style=flat-square&labelColor=17120d"></a>
  <a href="package.json"><img alt="TypeScript 7, Vite 8, Vitest 5, zero runtime dependencies" src="https://img.shields.io/badge/stack-TypeScript_7_%C2%B7_Vite_8_%C2%B7_Vitest_5-7c3aed?style=flat-square&labelColor=17120d&logo=typescript&logoColor=white"></a>
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/license-MIT-5b5566?style=flat-square&labelColor=17120d"></a>
</p>

<p align="center">
  <a href="https://ghostspike.sieralabs.com"><b>ghostspike.sieralabs.com</b></a> ·
  <a href="https://sieralabs.github.io/GhostSpike/">GitHub Pages</a> ·
  <a href="https://devpost.com/software/ghostspike-the-keeper-of-wren-halt">Devpost</a> ·
  <a href="https://www.youtube.com/watch?v=Xyl0PVgkPns">Demo video</a>
</p>

<p align="center"><sub>
  <a href="#the-rehearsal-loop">The loop</a> ·
  <a href="#status">Status</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#how-kiro-is-used">How Kiro is used</a> ·
  <a href="#project-structure">Project structure</a>
</sub></p>

---

## The rehearsal loop

| Step | What happens | Where it lives |
| --- | --- | --- |
| **Build** | The stage manager adds spike marks to the plan, props with their preset marks, crew roles, and cues whose moves each send one prop to one mark. | `src/editor.ts`, `src/stage.ts` |
| **Watch once** | The substitute picks a track. With the lights up, each of the track's moves plays once, cue by cue. | `src/rehearsal.ts` |
| **Blackout** | The cue starts in blackout. Target marks vanish from the page, but marks, props and controls stay usable. The substitute picks up props and sets them on marks from memory. | `src/rehearsal.ts`, `src/stage.ts` |
| **Lights up** | Each move is judged by prop ID and mark ID. A different prop on the right mark never counts, and neither does a mark that is merely close. | `src/score.ts` |
| **Ghost** | A misplaced prop stays where it was set. Its ghost appears on the correct mark, with a trail labelled with the reason. | `src/score.ts` (derived), `src/stage.ts` (drawn) |
| **Retry** | Only the missed move is asked again; correct props stay where they are. | `src/rehearsal.ts` |
| **Cue card** | A printable card of the track, with the moves missed in rehearsal flagged. | `src/print.ts` |

Change one destination in the editor and rehearse again: the new mark counts
and the old one does not. The drill is the show's own data, not a canned
puzzle. The sample show and its demo path are in
[`fixtures/README.md`](fixtures/README.md).

A stage manager lays out spike marks, props, crew roles and cues on a simple
SVG ground plan. A substitute picks their crew track, watches its moves once,
then performs them in a blackout. Put the suitcase on B instead of D and,
when the lights come up, the suitcase is still on B, its ghost stands on D,
and a labelled trail explains why it belongs there. The substitute retries
only that move, then prints a personalised cue card. GhostSpike trains
offstage, before the show; it is not for a phone during a live change.

Static browser app: SVG, local JSON files and browser printing. No back end,
account, payment, network request or cloud inference.

> **Kiroween 2026 · Costume Contest · by SIERA Labs · built with Kiro.**
> Kiro, the hackathon's sponsor, is the tool this entry is built with: the
> spec, the project steering and the hooks that check every change live in
> [`.kiro/`](.kiro/). See [How Kiro is used](#how-kiro-is-used).

---

## Status

Status on 4 Dec 2026: **feature complete**. Packets 1–10 are implemented:
schema validation, editor, rehearsal, scoring, ghosts, accessible modes,
local import/export, printable cue cards, integration coverage and the static
production build — plus the polish rounds after them (theatre visuals,
synthesised music and sound effects, accordion sidebar, compact Rehearsal
card, props drawn as objects, rehearsal resume, next-cue preview).
GhostSpike is for offstage rehearsal, not for use during a performance.

| Part | State |
| --- | --- |
| Schema validation and fixture | Done |
| Stage, cue and role editor | Done |
| Rehearsal playback, scoring, retry and ghosts | Done |
| Keyboard, bright mode and reduced motion | Done |
| Local import/export | Done |
| Printable cue card | Done |
| Theatre visuals: curtains, footlights, wood floor, sheet ghosts, collision-free labels | Done |
| Synthesised music and sound effects (off by default, mute choice remembered) | Done |
| Props drawn as objects, rehearsal resume, next-cue preview | Done |
| Accordion sidebar, Rehearsal stays open and compact | Done |
| Hosted no-login URL | Done: https://ghostspike.sieralabs.com and https://sieralabs.github.io/GhostSpike/ |
| Tests | 144 passing (`npm run check`) |

---

## Architecture

A pure TypeScript core, two thin DOM modules and one composition root. The
core has no DOM, storage or network access, so each part can be tested, or
lifted out, on its own.

| Module | Contract in one line | Layer |
| --- | --- | --- |
| [`src/schema.ts`](src/schema.ts) | The show document: types, parsing, validation, stable JSON, and where each prop stands around a cue | core |
| [`src/editor.ts`](src/editor.ts) | The draft show plus selection, changed only by pure edits that refuse dangling references | core |
| [`src/rehearsal.ts`](src/rehearsal.ts) | One track's phase machine, and the scene that may be drawn in each phase | core |
| [`src/score.ts`](src/score.ts) | Judges an attempt by IDs, keeps the append-only score book, derives the ghosts | core |
| [`src/stage.ts`](src/stage.ts) | Draws the SVG plan; turns pointer and keyboard input into ID-only intents | view |
| [`src/layout.ts`](src/layout.ts) | Places props, ghosts and name pills around each mark so no label covers a mark | view |
| [`src/scenery.ts`](src/scenery.ts) | Draws the theatre around the plan: curtains, wood floor, footlights, spotlight, dust, the ghost figure | view |
| [`src/print.ts`](src/print.ts) | Builds, renders and prints the cue card | view |
| [`src/styles.ts`](src/styles.ts) | The stylesheet: theatre palette, layout, animations that stop under reduced motion | view |
| [`src/audio.ts`](src/audio.ts) | Ambient score and sound effects synthesised with the Web Audio API; off until the player turns it on | view |
| [`src/main.ts`](src/main.ts) | Composition root: owns the state containers, wires the DOM, holds no rules | shell |

Imports point toward `schema.ts` only. `stage.ts` and `print.ts` may also
import types from `score.ts`, and `main.ts` may import everything. Any other
import fails `tests/architecture.test.ts`, so `npm test`, `npm run check`,
the stop hook and the commit guard all reject it.

### Data flow

```mermaid
flowchart LR
    E["Editor<br/>stage manager's draft show"] -- "show snapshot" --> R["Rehearsal<br/>preview, blackout, lights up"]
    R -- "attempt: prop and mark IDs" --> S["Scoring<br/>verdicts, append-only score book"]
    S -- "missed move IDs" --> R
    S -- "latest result" --> G["Ghost overlay<br/>derived on every draw"]
    S -- "first attempts" --> P["Cue card<br/>browser print"]
```

### Rules the design protects

- **IDs, never proximity.** A move is correct only when its own prop ID ends
  on its own target mark ID. `score.ts` never reads a mark's position, and
  stage input selects a mark element instead of a point, so nothing can snap
  to the nearest mark.
- **Separate state.** Editor state (the draft show), rehearsal state (phase,
  attempt, placements) and scoring state (the score book) never mix. Ghosts
  are computed from the latest result each time the stage is drawn and are
  never stored.
- **A blackout hides answers, not controls.** In blackout the scene holds no
  targets, so the answers are absent from the page and its accessible names,
  not just painted over.
- **Modes never change results.** Bright, reduced-motion and keyboard modes
  live in the view. Rehearsal and scoring take no mode, and every input
  becomes the same intent.

The full design, including the state machine, the scoring table and the
decisions taken where the brief was open, is in
[`design.md`](.kiro/specs/ghost-spike/design.md).

---

## Quickstart

You need Node.js 22.18 or later and npm.

```sh
git clone https://github.com/sieralabs/GhostSpike.git
cd GhostSpike
npm ci
npm run dev
```

Open the address Vite prints (http://localhost:5173 by default). To build
the static site:

```sh
npm run build     # typecheck, then write the static site to dist/
npm run preview   # serve dist/ locally
```

`dist/` uses relative paths, so any static host can serve it from any
folder. Serve it over HTTP rather than opening the file directly: browsers
refuse to run module scripts from `file://` pages.

---

## Testing

```sh
npm test            # unit tests (Vitest)
npm run typecheck   # tsc --noEmit
npm run check       # typecheck, then tests: the same check the Kiro hooks run
npm run guard       # commit guard: what the next commit would contain
```

| Suite | What it proves |
| --- | --- |
| `tests/fixture.test.ts` | The sample show is consistent and contains the demo cases |
| `tests/architecture.test.ts` | Folder map and contracts, layering, DOM-free core, no geometry in scoring, no network, no HTML sinks |
| `tests/guard.test.ts` | The commit guard's matching |
| `tests/editor.test.ts` | Editor round trip, retargeting one move, refused edits |
| `tests/score.test.ts` | Verdicts, "the wrong prop cannot count", "proximity cannot count", ghosts, identical results across modes |
| `tests/retry.test.ts` | Preview, hidden targets in blackout, retry of only the missed move, edit then rerun |
| `tests/stage.test.ts` | Stage input turns pointer and keyboard into ID-only intents |
| `tests/layout.test.ts` | Labels never cover a mark |
| `tests/print.test.ts` | Cue card build and render |
| `tests/styles.test.ts` | Stylesheet rules, including the compact Rehearsal card |
| `tests/audio.test.ts` | Sound stays off until turned on |
| `tests/main.test.ts` | Composition root wiring |
| `tests/integration.test.ts` | End-to-end rehearsal through the real modules |

144 tests passing. Each todo is named after the acceptance criterion it
covers, for example `5.2 the wrong prop cannot count`, so a test maps
straight back to
[`requirements.md`](.kiro/specs/ghost-spike/requirements.md).

---

## How Kiro is used

GhostSpike is built with Kiro, the sponsor of Kiroween 2026, using
spec-driven development in Kiro CLI. The [`.kiro/`](.kiro/) folder is tracked
and loaded by every Kiro session in this repository.

**Spec:** [`.kiro/specs/ghost-spike/`](.kiro/specs/ghost-spike/)

- [`requirements.md`](.kiro/specs/ghost-spike/requirements.md): eleven
  requirements with EARS acceptance criteria, from the show document to the
  static, local, private app.
- [`design.md`](.kiro/specs/ghost-spike/design.md): module map, data flow,
  state ownership, the rehearsal state machine, the scoring table, ghosts,
  modes, security, testing, and the decisions taken where the brief was
  open.
- [`tasks.md`](.kiro/specs/ghost-spike/tasks.md): the ten implementation
  packets in order, with dependencies, checkpoints and the criteria each one
  satisfies. The stubs in `src/` name their packet; the tests name their
  criterion.

**Steering:** [`.kiro/steering/`](.kiro/steering/), included in every
interaction.

- `product.md`: users, the loop that must never break, scope.
- `tech.md`: stack, zero runtime dependencies, code and test style, security.
- `structure.md`: folder map, allowed imports, state separation.
- `guardrails.md`: the hard rules. English only; one author; solo and $0;
  static app only; scoring by prop and mark IDs, never visual proximity;
  blackout hides answers but keeps controls; modes never change results;
  original content only; droplet-only files never committed.

**Hooks:** [`.kiro/hooks/`](.kiro/hooks/), run by Kiro on its own events.

| Hook | Trigger | What it does |
| --- | --- | --- |
| [`check-before-stop.json`](.kiro/hooks/check-before-stop.json) | The agent ends its turn with uncommitted changes | Runs the typecheck and the tests. A failure goes back to the agent with the failing output and keeps it working. |
| [`guard-commit.json`](.kiro/hooks/guard-commit.json) | Before a shell command that runs `git commit` or `git push` | Blocks it if a droplet-only or secret file is tracked, a credential or AI agent name appears, the identity or signing is wrong, or the check fails. |

The hooks call [`scripts/check.ts`](scripts/check.ts) and
[`scripts/guard.ts`](scripts/guard.ts), which also run by hand through
`npm run check` and `npm run guard`.
[`docs/kiro-workflow.md`](docs/kiro-workflow.md) records fresh Kiro sessions
meeting a planted proximity shortcut in `score.ts`. The commit guard blocks
the commit, and the stop hook refuses to end the turn, each with the failing
guardrail test as the reason. Kiro then removes the shortcut. The same page
notes which hook outputs reach the agent in Kiro CLI 3.8.1, which is why
there is no on-save hook.

---

## Privacy and content

- Everything runs in the browser. Shows are imported and exported as local
  JSON files, and the cue card goes to the browser's print dialog, so "Save
  as PDF" stays on the device.
- Imported show files are treated as untrusted: their text is rendered as
  text only, never as HTML.
- The sample show is original, written for this project, with no play text,
  music, logos or licensed artwork.
- Music and sound effects are synthesised in the browser with the Web Audio
  API. No audio file is loaded. Sound stays off until the player turns it
  on, and only that on/off choice is kept in `localStorage`.

---

## Project structure

| Path | Contents |
| --- | --- |
| [`src/`](src/) | The modules of the folder map (core: `schema`, `editor`, `rehearsal`, `score`; view: `layout`, `scenery`, `stage`, `print`, `styles`, `audio`) and the composition root `main.ts`. |
| [`fixtures/`](fixtures/) | The original sample show, "The Keeper of Wren Halt": two crew tracks, three cues, nine marks, five props. |
| [`tests/`](tests/) | Vitest suites: fixture, architecture guardrails, commit guard, editor round trip, scoring, retry, stage, layout, print, styles, audio, composition root, integration. |
| [`scripts/`](scripts/) | `check.ts` (typecheck and tests) and `guard.ts` (commit guard), run by npm scripts and Kiro hooks. |
| [`.kiro/`](.kiro/) | Kiro spec, steering and hooks. |
| [`docs/`](docs/) | `banner.png` (this README's banner) and `kiro-workflow.md` (how the Kiro workflow runs in this repository, with the hook proof). |
| [`index.html`](index.html), [`vite.config.ts`](vite.config.ts), [`tsconfig.json`](tsconfig.json) | App shell, build and test configuration, TypeScript settings. |

---

## License

[MIT](LICENSE). The sample show and all project assets are original and
covered by the same license.

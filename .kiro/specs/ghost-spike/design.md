# Design Document

## Overview

GhostSpike is a static browser app. A pure TypeScript core (show document,
editor, rehearsal, scoring) sits under two thin DOM modules (SVG stage, cue
card) and one composition root. Everything runs on the device: shows arrive
and leave as JSON files, and the cue card goes to the browser's print dialog.

The design protects one loop: **wrong move → ghost on the correct mark with
an explaining trail → retry of only that move**. Three rules keep that loop
honest:

1. Scoring compares prop IDs and mark IDs, never positions on screen.
2. Editor, rehearsal and scoring state are separate; the ghost overlay is
   derived from the scoring result each time it is drawn.
3. The blackout removes the answers from the page but keeps every control,
   and display or input modes cannot change a result.

## Architecture

### Module map

| Module | Contract in one line | Layer | Packets |
| --- | --- | --- | --- |
| `src/schema.ts` | Show document types; parse, validate and serialize it; derive prop positions around a cue | core | 1, 8 |
| `src/editor.ts` | Draft show plus selection; pure edits that refuse dangling references | core | 2, 3 |
| `src/rehearsal.ts` | Phase machine for one track; the scene that may be drawn now | core | 4 |
| `src/score.ts` | Judge an attempt by IDs; append-only score book; derive ghosts | core | 5, 6 |
| `src/stage.ts` | Draw the SVG plan; turn pointer and keyboard input into ID-only intents | view | 2, 6, 7 |
| `src/print.ts` | Build, render and print the personalised cue card | view | 9 |
| `src/main.ts` | Composition root: owns the state containers and wires the DOM | shell | all |

Each module opens with a `Contract:` header that is the source of truth for
its behaviour. `tests/architecture.test.ts` enforces the import rules below,
keeps the core free of the DOM, and keeps geometry out of scoring.

```mermaid
flowchart BT
    schema["schema.ts<br/>show document"]
    editor["editor.ts"] --> schema
    rehearsal["rehearsal.ts"] --> schema
    score["score.ts"] --> schema
    stage["stage.ts<br/>SVG view"] --> schema
    stage -. "Ghost type" .-> score
    print["print.ts<br/>cue card"] --> schema
    print -. "ScoreBook type" .-> score
    main["main.ts<br/>composition root"] --> editor & rehearsal & score & stage & print
```

### Data flow

```mermaid
flowchart LR
    E["Editor state<br/>draft Show"] -- "snapshot when a rehearsal starts" --> R["Rehearsal state<br/>phase, Attempt"]
    R -- "Attempt at lights up" --> S["score.ts<br/>scoreAttempt"]
    S -- "AttemptResult" --> B["Scoring state<br/>ScoreBook (append-only)"]
    S -- "missed move IDs" --> R
    B -- "latest result" --> G["ghostsFor<br/>(derived, never stored)"]
    G --> V["stage.ts<br/>ghosts and trails"]
    R -- "sceneOf" --> V
    B -- "first attempts" --> P["print.ts<br/>cue card"]
```

What happens when the substitute calls lights up:

```mermaid
sequenceDiagram
    participant U as Substitute
    participant M as main.ts
    participant R as rehearsal.ts
    participant S as score.ts
    participant V as stage.ts
    U->>M: Lights up
    M->>S: scoreAttempt(show, rehearsal.attempt)
    S-->>M: AttemptResult
    M->>M: book = recordResult(book, result)
    M->>R: step(state, lights-up with missedMoveIds(result))
    M->>S: ghostsFor(show, result)
    S-->>M: Ghost[]
    M->>V: renderStage(svg, sceneOf(state) + ghosts, mode)
```

## Data model

A show is one JSON document (`schemaVersion` 1). Types live in
`src/schema.ts`; the sample is `fixtures/wren-halt.show.json`.

| Item | Fields | Notes |
| --- | --- | --- |
| Show | `schemaVersion`, `id`, `title`, `stage`, `marks`, `props`, `roles`, `cues` | Cues are in run order |
| Stage | `width`, `depth`, `wing` | Ground-plan units; audience at `y = depth` |
| Mark | `id`, `label`, `name`, `position {x, y}` | Position is for drawing only |
| Prop | `id`, `name`, `presetMarkId` | |
| Role | `id`, `name` | A crew track |
| Cue | `id`, `label`, `standby`, `moves` | |
| Move | `id`, `roleId`, `propId`, `toMarkId`, `note?` | Destination only; the origin is derived |

IDs are lower-case and URL-safe (`pt-sl`, `s1-suitcase`) and unique within
their collection. `positionsBefore(show, cueId)` and
`positionsAfter(show, cueId)` replay the preset and the cues in order; they
are the only source of origins.

Shared vocabulary between modules, also in `schema.ts`: a **Placement**
(`propId`, `markId`) and an **Attempt** (`roleId`, `cueId`, `attemptNo`,
`askedMoveIds`, `placements`).

## State

| State | Owner | Holds | Changed only by | Never holds |
| --- | --- | --- | --- | --- |
| Editor | `editor.ts` | Draft `Show`, selection | `applyEdit` | Attempts, verdicts, ghosts |
| Rehearsal | `rehearsal.ts` | Show snapshot, role, phase, cue index, current `Attempt`, missed move IDs | `step` | Verdicts, ghosts, display mode |
| Scoring | `score.ts` | `ScoreBook`: every `AttemptResult`, oldest first | `recordResult` (append) | Ghosts, positions, display mode |
| View | `stage.ts`, `main.ts` | `DisplayMode`, picked prop | UI toggles | Anything judged |

Ghosts are computed by `ghostsFor(show, latestResult)` during rendering. A
rehearsal works on the snapshot it started with (3.4), so editing mid-run
cannot change what is being judged.

## Rehearsal state machine

```mermaid
stateDiagram-v2
    [*] --> ChooseTrack
    ChooseTrack --> Preview: choose-track
    Preview --> Preview: preview-next
    Preview --> Blackout: preview-next after the last move
    Blackout --> Blackout: place
    Blackout --> LightsUp: lights-up (missed IDs from score.ts)
    LightsUp --> Blackout: retry (some move missed)
    LightsUp --> Blackout: next-cue (all correct, more cues)
    LightsUp --> Complete: next-cue (all correct, last cue)
    Complete --> ChooseTrack: restart
```

`step` ignores any action that does not fit the current phase. `sceneOf`
gives the stage what it may draw:

| Phase | Lights | Props drawn at | Targets revealed | Movable props |
| --- | --- | --- | --- | --- |
| Preview | up | Origins, then each shown move of the first cue applied | The move being shown | none |
| Blackout, attempt 1 | blackout | Origins with the attempt's placements | none | every prop |
| Lights up | up | Placements, other tracks' moves done | Targets of the asked moves | none |
| Blackout, retry | blackout | Asked props and strays reset; correct props stay | none | asked props only |
| Complete | up | Final positions | none | none |

## Scoring

`scoreAttempt(show, attempt)` reads IDs only. For each asked move with prop
`p` and target `t`: the origin `o` is `positionsBefore(show, cue)[p]` and the
end `e` is the last placement of `p` in the attempt, or `o` if there is none.

| Condition | Verdict |
| --- | --- |
| `e = t` | correct |
| `e = o` (never moved, or put back) | missed |
| otherwise | wrong-mark |

Any other placed prop `q` that ends away from its origin is a **stray**:
verdict wrong-prop, and it belongs on `positionsAfter(show, cue)[q]`. A stray
that ends exactly where another track would set it is still wrong-prop: the
move belongs to someone else.

`missedMoveIds(result)` lists the asked moves that are not correct. Strays
add nothing to it; their ghosts correct them, and a retry puts them back.

Why the rule holds: a move's verdict depends only on where its own prop
ended. Another prop on the target mark is invisible to that comparison
(5.2), and a mark drawn one pixel from the target is a different ID (5.3).
`score.ts` never reads `Mark.position`; the architecture test fails if it
starts to.

## Ghosts and trails

`ghostsFor(show, result)` returns one `Ghost` per non-correct move and per
stray: `propId`, `atMarkId` (where it belongs), `fromMarkId` (where it ended)
and `label`.

| Verdict | Label |
| --- | --- |
| wrong-mark | "{Prop} belongs on {T} ({name}), not {E}." + note |
| missed | "{Prop} was not moved. It belongs on {T} ({name})." + note |
| wrong-prop | "{Prop} is not yours in this cue. It belongs on {B} ({name})." |

`stage.ts` draws the ghost as a translucent copy of the prop on `atMarkId`
and a dashed trail with an arrowhead from `fromMarkId`, looking both
positions up by ID. The label is set with `textContent`, and the same text
goes to a polite live region for screen readers. When `fromMarkId` equals
`atMarkId` (a stray set where its owner would put it) only the labelled
ghost is drawn.

## Retry

A retry is attempt `n + 1` of the same cue. `askedMoveIds` holds the missed
moves; their props start again from their origins, strays go back to where
they belong, and correct props stay. Only asked props can be placed, so the
substitute redoes the corrected move and nothing else. Retries are
unlimited. A cue is complete when every move of the track in it has a
correct latest verdict.

## Blackout and accessibility modes

- Blackout is a phase, not a colour. In blackout `sceneOf` reveals no
  target, so no element, attribute or accessible name on the page carries
  the answer. Mark labels stay: like glow tape, they are controls.
- Bright mode paints the blackout light and high-contrast, for low vision,
  glare or a projector. The scene is the same, so answers stay hidden.
- Reduced motion (a toggle, defaulting to `prefers-reduced-motion`) swaps
  the preview's animation and the trail's draw-in for instant steps.
- Input: a prop and each mark are focusable SVG buttons. Pointer activation,
  Enter or Space, and pressing a mark's label key all produce the same
  `set-on-mark` intent. There is no drag-to-place, so nothing has to turn a
  screen point into a mark.
- `DisplayMode` never reaches rehearsal or scoring. A test runs one
  attempt through every input and display combination and expects equal
  results (8.4).

## Import and export

- Export: `serializeShow` gives stable two-space JSON with a trailing
  newline, saved through a local object URL and a download link. Nothing is
  uploaded.
- Import: a file input reads the text; `parseShowJson` refuses files over
  1 MB, then parses and validates. On any error the current show stays and
  the errors are listed with their JSON paths.

## Cue card and printing

`buildCueCard(show, roleId, book)` lists every cue of the track in run order
with each move's prop, origin, target and note, and flags moves that were
not correct on their first attempt with where the prop was left. A cue
without a move for the track says so. `renderCueCard` builds the element
with `textContent`; a print stylesheet hides the app and prints only the
card. The card is personalised by track and rehearsal results; it asks for
no personal data.

## Error handling

- Invalid show files: a list of `SchemaError`s with paths; the current show
  is kept.
- Refused edits: `applyEdit` returns `{ ok: false, reason }` and the editor
  shows the reason next to the control.
- Actions out of phase: `step` returns the state unchanged.
- Stubs: until a packet lands, a contract throws through
  `notImplemented(name, packet)`, naming the packet in `tasks.md`.

## Security and privacy

- No server, account, login, payment or network request.
  `tests/architecture.test.ts` fails on `fetch`, sockets, beacons or remote
  URLs in `src/`, and on cross-origin assets in `index.html`.
- Show files are untrusted. Text is set with `textContent`; HTML sinks
  (`innerHTML`, `insertAdjacentHTML`, `document.write`, `eval`) are banned by
  the same test.
- The production build gets a Content Security Policy that blocks other
  origins and all connections (packet 10). It is not in the dev server,
  whose hot reload needs a WebSocket.
- `scripts/guard.ts` keeps droplet-only files, credentials and agent names
  out of every commit.

## Testing strategy

| Suite | What it proves | Status in the skeleton |
| --- | --- | --- |
| `tests/fixture.test.ts` | The sample show is consistent: references resolve, no prop moved twice in a cue, no two props share a mark, the demo cases exist | Live |
| `tests/architecture.test.ts` | Folder map and contracts, layering, DOM-free core, no geometry in scoring, no network, no HTML sinks | Live |
| `tests/guard.test.ts` | The commit guard's matching | Live |
| `tests/editor.test.ts` | Editor round trip, retargeting, refused edits | Todo: packets 2, 3, 8 |
| `tests/score.test.ts` | The verdict table, wrong prop and proximity never count, ghosts, mode identity | Todo: packets 5, 6, 7 |
| `tests/retry.test.ts` | Preview, hidden targets in blackout, retry scope, edit then rerun | Todo: packets 4, 5 |

The core is pure, so these run in Node in under a second. Kiro hooks run them
when a turn ends with uncommitted changes and before every commit or push.
Packet 10 adds a manual browser pass: a clean profile, keyboard only, bright
mode, reduced motion, print preview, export then import, and a run with the
network switched off.

## Decisions

Where the brief was open, the simplest reading that keeps the corrective
loop intact was chosen.

| # | Question | Decision |
| --- | --- | --- |
| D1 | What does "sees the move once" cover? | One preview of the chosen track's moves in the first cue, lights up, before the first blackout. It never shows a move of a later cue, so following it cannot move a prop that the current cue does not ask for. It does not replay inside a run; restarting the rehearsal shows it again. D26 supersedes the "never a later cue" restriction for one case only: after a clean lights-up, Next cue previews the next cue's moves before its blackout starts. |
| D2 | What does the blackout hide? | The target marks and any hint of them, including which props are the track's and how many moves a cue has. Marks, props, cue label, standby and controls stay. Without this a missed or wrong prop could not happen. |
| D3 | How is a prop placed? | Pick the prop, then activate a mark, by pointer or keyboard. No drag-and-drop, so no nearest-mark lookup can exist. |
| D4 | Does a move store its origin? | No. Origins come from the preset and earlier cues, so changing one destination can never leave a stale origin behind. |
| D5 | What is "missed"? | The prop ended on its origin: never moved, or put back. |
| D6 | What about a prop the track should not touch? | A wrong-prop stray: never correct, ghost where it belongs after the cue, no retry move, reset before the retry. |
| D7 | Who performs the other tracks' moves? | The app, at lights up. The preview shows only the chosen track. |
| D8 | How far does a retry reach? | Only the missed moves; only their props can be placed; unlimited retries until correct. |
| D9 | What does the cue card personalise? | The chosen track, with moves missed on their first attempt flagged. No name or other personal data. |
| D10 | Where do display and input modes live? | In the view only. Rehearsal and scoring functions take no mode, and every input becomes the same ID intent. |
| D11 | Is the blackout a colour? | No, a phase. Bright mode paints it light; the answers stay hidden because the scene holds none. |
| D12 | Can two props share a mark? | Validation allows it (drawn side by side). The sample show never does. |
| D13 | Where is the app wired? | `src/main.ts`, a composition root added to the six-module map. It holds no rules. |
| D14 | How is a show kept between sessions? | JSON export and import only. No browser storage in v1. |
| D15 | Is a cue timed? | No. The substitute calls lights up when ready. |
| D16 | What does the lights-up banner count? | The corrections on show: never fewer than the ghosts drawn, so a wrong-prop stray counts as missed in the banner. Retry and next cue still follow the missed move IDs from scoring. |
| D16 | What if a track has no move in a cue? | The cue still runs in blackout. Doing nothing is correct, and moving anything is a stray. |
| D17 | Where do sound and music come from? | Synthesised in the browser with the Web Audio API (`src/audio.ts`): no audio files, no network. Sound is off by default and starts only inside a user gesture. |
| D18 | Does the sound choice use browser storage, given D14? | Yes, and only that: one `ghostspike.sound` key holding `on` or `off`. Shows still persist through JSON only. A remembered `on` waits for the first click or key press, so nothing plays on load. |
| D19 | How are names kept off the marks? | Each mark's tape label sits below its cross; props stack above it with a name pill beside them, and a ghost takes the next slot on the mark where its prop belongs (`src/layout.ts`). This supersedes "drawn side by side" in D12. |
| D20 | What do bright mode and reduced motion do to effects? | Bright mode drops dust, the spotlight sweep, the vignette and light fades; reduced motion stops every animation and prop glide. Both only remove effects, so results and cue cards stay identical (rule 7). |
| D21 | Where does the stage sit on the page? | Alone in the middle column of a symmetric three-column grid (never narrower than 20rem, so short windows scroll), so its centre is the page centre; the control panel takes the right column and everything stacks below 1100px. The header is the only pinned element (sticky, opaque), the stage scrolls with the page, and the stage is sized to the viewport height under the header so the footlights are not clipped. |
| D22 | Where does the stage sit on the page, after the D21 centre fix? | Centred in the left column of a two-column grid (the space left of the control panel), not the page centre: the D21 symmetric three-column grid left an empty column that pushed the stage ~163px right of where the eye expects it. On wide screens the page is a fixed viewport shell (no page scroll) so the stage stays fully in view and never scrolls away; the control panel scrolls on its own. Below 1100px everything stacks and the page scrolls normally. Below 500px of height the shell gives way to page scrolling too, so a short window never clips the stage. If the stage still cannot fit (a very large root font), the stage column scrolls on its own instead of clipping it. This supersedes the D21 grid and the "stage scrolls with the page" line. |
| D23 | How does the sidebar stay short? | The Rehearsal card stays always open but is made compact (tighter padding, gaps and controls, shorter hint) — it is NOT an accordion. The other cards (Spike marks, Props, Crew roles, Cues, Moves) are an accordion: each collapses to its heading button (a real `<button>` with `aria-expanded` and `aria-controls`, wrapped in an `h2` so the title stays in heading navigation, per the WAI accordion pattern) and starts closed, so the sidebar stays short and the user opens only the section they need. Each card toggles independently. |
| D24 | How are props drawn? | Each of the five sample props draws as its object (birdcage, lantern, stool, umbrella, suitcase) in the palette's token colours, centred on its mark in about a 26px box, instead of a gold square with a label. Any other (custom) prop keeps the gold token square, so the editor never loses a prop it cannot draw. The name pill stays beside the figure. |
| D25 | Does Back to editor lose the rehearsal? | No. Back to editor sets the rehearsal aside (state + score book + the lights-up ghosts, so the correction list and the missed-move count survive a resume) instead of discarding it, and Start rehearsal resumes it — the button reads "Resume rehearsal" — when the same track is chosen and the show has not changed. Only an edit that changes the show clears the saved rehearsal; selecting a prop, mark, cue or move does not. The show-title form is disabled during a rehearsal, so the show cannot go stale mid-run; importing a new show also clears the saved rehearsal. |
| D26 | Does Next cue show the next cue first? | Yes. After a clean lights-up, Next cue opens a preview of the next cue's moves for the track (same one-move-at-a-time preview as the first cue), and Preview next steps through them before that cue's blackout starts. The preview starts from where the previous cue left the props (the cue's starting positions), not the presets. A next cue with no move for the track skips the preview and goes straight to blackout. |

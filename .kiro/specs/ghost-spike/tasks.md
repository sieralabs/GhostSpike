# Implementation Plan

The skeleton is in place: every module in `src/` has its contract header and
typed stubs that throw through `notImplemented(name, packet)`. The original
sample show is in `fixtures/`. The fixture, architecture and guard tests run
for real, and the behaviours below are `it.todo` entries keyed to acceptance
criteria. The Kiro hooks run `npm run check` when a turn ends with changes
and before every commit.

Each packet is small and lands on its own. For each one: turn its todos into
tests first and watch them fail, implement until `npm run check` is green,
update the touched module's `Contract:` header if behaviour moved, and tick
the box.

**Checkpoints** (elapsed hours from H0 = 2 Dec 2026, 20:35 WIB; submission
deadline 5 Dec 2026, 05:00 WIB):

- **H4** (3 Dec, 00:35): packet 1 done. The fixture, schema version 1 and the
  "wrong prop cannot count" rule (5.2) are frozen.
- **H22** (3 Dec, 18:35): editor → rehearsal → scoring → ghosts assembled
  (packets 1 to 6).
- **H36** (4 Dec, 08:35): feature freeze. Verified: a swapped and a missed
  prop, a single-error retry, an edited mark, identical scoring in every
  mode, and print and export in a clean browser.

- [ ] 1. Schema and fixture
  - Implement `validateShow`, `positionsBefore` and `positionsAfter` in
    `src/schema.ts`: shape, unique IDs, resolved references, at most one move
    per prop per cue, no move to the mark its prop already stands on, and the
    supported schema version, each error with its JSON path. Never throw.
  - Replace the test-local `replay` in `tests/fixture.test.ts` with the new
    functions, then add one broken copy of the sample per error kind.
  - Freeze `fixtures/wren-halt.show.json`, schema version 1 and the wording
    of 5.2 and 5.3.
  - Done when the sample validates, every broken copy is refused with the
    right path, and `npm run check` is green.
  - Depends on: none.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [ ] 2. Stage editor
  - Implement `fromShow`, `toShow`, `nextId` and the title, mark and prop
    edits of `applyEdit` in `src/editor.ts`, refusing edits that would leave
    a dangling reference.
  - Implement `renderStage` (marks and props) and `bindStageInput` (add a
    mark on empty floor, drag a mark, nudge it with the arrow keys) in
    `src/stage.ts`. Draw from the audience's side and label stage left and
    stage right.
  - Mount the editor with the sample show in `src/main.ts`.
  - Tests: 3.3, 2.2 and 2.4 in `tests/editor.test.ts`.
  - Depends on: 1.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.3_

- [ ] 3. Cue and role editor
  - Add the role, cue and move edits to `applyEdit`: add, rename, remove,
    `set-move-target` and `set-move-note`, with IDs from `nextId`.
  - Add the cue and role panels to `src/main.ts`: labelled form controls,
    every action reachable by keyboard.
  - Tests: 3.1 and 3.2 in `tests/editor.test.ts`.
  - Depends on: 2.
  - _Requirements: 3.1, 3.2_

- [ ] 4. Playback state
  - Implement `startRehearsal`, `step` and `sceneOf` in `src/rehearsal.ts`
    following the state machine and the scene table in `design.md`: snapshot
    at start, one-time preview, blackout with no revealed targets, lights up,
    and retries scoped by the `missedMoveIds` in the lights-up action.
  - Add the track picker, preview, blackout and lights-up controls to
    `src/main.ts`, drawing `sceneOf` through `renderStage`.
  - Tests: the rehearsal-flow todos (4.1, 4.3, 4.4, 3.4) and the retry todos
    in `tests/retry.test.ts`, with hand-written missed IDs until packet 5.
  - Depends on: 1.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 7.1, 7.2, 7.4, 3.4_

- [ ] 5. Scoring
  - Implement `scoreAttempt`, `missedMoveIds` and `recordResult` in
    `src/score.ts` per the verdict table in `design.md`, comparing IDs only.
  - Wire lights up in `src/main.ts`: score the attempt, record it, then step
    the rehearsal with the missed IDs.
  - Tests first, in this order: 5.2 (the wrong prop cannot count) and 5.3
    (proximity cannot count), then 5.1, 5.4, 5.5, 5.6 and the Deck Right
    swap. Then switch the retry tests to real scoring and add 7.3 and the
    edit-then-rerun case (3.2).
  - Done when a deliberately broken `scoreAttempt` that accepts a nearby
    mark fails 5.3, and the architecture test still passes on the real one.
  - Depends on: 1, 4.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 7.3, 3.2_

- [ ] 6. Ghosts
  - Implement `ghostsFor` in `src/score.ts` with the label templates in
    `design.md`.
  - Draw ghosts, dashed trails with arrowheads and their labels in
    `renderStage` (text through `textContent`), and announce the result in a
    polite live region.
  - Tests: 6.1, 6.2, 6.3 and 6.4 in `tests/score.test.ts`.
  - Depends on: 2, 5.
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [ ] 7. Keyboard and bright mode
  - Make props and marks focusable SVG buttons with a visible focus ring;
    implement `intentForKey` so a mark's label key sets the picked prop on
    that mark.
  - Add the bright palette for the blackout and a reduced-motion toggle that
    defaults to `prefers-reduced-motion`. Neither may reach rehearsal or
    scoring.
  - Tests: 8.4 in `tests/score.test.ts` (every input and display combination
    gives equal results), plus a check that a blackout scene reveals no
    target. If a rendered-DOM check is wanted, add `happy-dom` pinned, with
    the reason in the commit message.
  - Depends on: 4, 6.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 4.3_

- [ ] 8. Import and export
  - Implement `serializeShow` and `parseShowJson` (refuse files over 1 MB,
    then parse, then `validateShow`) in `src/schema.ts`.
  - Add export (local object URL and download link) and import (file input;
    on error keep the current show and list the errors) to `src/main.ts`.
  - Tests: 9.1, 9.2 and 9.3.
  - Depends on: 1, 3.
  - _Requirements: 9.1, 9.2, 9.3, 9.4_

- [ ] 9. Print
  - Implement `buildCueCard`, `renderCueCard` and `printCueCard` in
    `src/print.ts`, with a print stylesheet that prints only the card and a
    line saying it is for offstage rehearsal.
  - Tests: after Deck Left sets the suitcase on B in Shift 1, the card flags
    `s1-suitcase` with "placed on B"; the card is identical in every mode.
  - Depends on: 5.
  - _Requirements: 10.1, 10.2, 10.3, 11.4_

- [ ] 10. Integration and tests
  - Add an end-to-end test of editor → rehearsal → scoring → ghost → cue card
    that follows the demo path in `fixtures/README.md`.
  - Add the production Content Security Policy to the built `index.html`
    and publish `dist/` on GitHub Pages, giving a working URL with no login.
  - Run the manual pass in a clean browser profile: keyboard only, bright
    mode, reduced motion, print preview, export then import, network off.
    Time wrong move → ghost → retry and record the measured time only.
  - Delete `notImplemented` once no stub is left, and update the README
    status table.
  - Depends on: 1 to 9.
  - _Requirements: 11.1, 11.2, 11.3, 11.4_

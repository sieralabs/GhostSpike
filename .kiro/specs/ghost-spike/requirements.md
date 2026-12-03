# Requirements Document

## Introduction

GhostSpike gives a substitute stagehand a playable rehearsal of their own prop
moves. A stage manager enters spike marks, props, crew roles and cues on a
simple SVG ground plan. The substitute chooses their crew track and watches
its moves once. On the replay a blackout hides the target answers but keeps
the controls visible. A misplaced prop stays where it was set, a ghost appears
on the correct mark, and a labelled trail explains the correction. The
substitute retries only the missed move, then prints a personalised cue card.

GhostSpike trains offstage. It runs as a static browser app with SVG, local
JSON files and browser printing. It has no back end, account, vision, 3D or
live collaboration, and it costs nothing to run.

Acceptance criteria use EARS notation. Their numbers (for example 5.2) are
used in test names under `tests/` and in `tasks.md`.

## Glossary

- **Spike mark (mark)**: a labelled tape mark on the stage floor. The only
  places a prop can be set.
- **Prop**: an object the crew moves. Its **preset** is the mark it starts on.
- **Crew role (track)**: one stagehand's share of the moves, such as Deck
  Left. A substitute rehearses one track.
- **Cue**: a scene change, in run order. Each cue holds **moves**: one prop
  that one role carries to one target mark.
- **Origin**: where a prop stands before a cue. Derived from the preset and
  the earlier cues, never stored.
- **Attempt**: one blackout performance of a cue. The first attempt asks for
  every move of the track in the cue; a **retry** asks only for the missed
  ones. An attempt's answers are **placements**: a prop set on a mark.
- **Verdict**: the result for one asked move (correct, wrong-mark, missed),
  or wrong-prop for a **stray**, a prop the track does not move in that cue.
- **Ghost**: a translucent copy of a prop, drawn on the mark where it
  belongs. **Trail**: the labelled line from where the prop ended to its ghost.
- **Score book**: the append-only log of judged attempts.
- **Cue card**: the printable summary of one track.

## Requirements

### Requirement 1: Show document and sample show

**User Story:** As a stage manager, I want my show kept as one versioned JSON
document, so that it can be checked, shared and rehearsed without a server.

#### Acceptance Criteria

1. THE SYSTEM SHALL represent a show as one JSON document holding a schema
   version, a stage size, spike marks, props with preset marks, crew roles,
   and cues in run order whose moves each name one role, one prop and one
   target mark.
2. THE SYSTEM SHALL derive every move's origin from the prop's preset and the
   earlier cues, and SHALL NOT store origins.
3. WHEN a show document is validated THE SYSTEM SHALL report every duplicate
   ID, unresolved reference, prop moved twice in one cue and move that leaves
   its prop where it already stands, each with its JSON path, without
   throwing.
4. THE SYSTEM SHALL ship an original sample show with two crew tracks and
   three cues, containing no play text, music, logos or licensed artwork.
5. IF a document declares a schema version the app does not read THEN THE
   SYSTEM SHALL refuse it and name the version it supports.

### Requirement 2: Stage editor for marks and props

**User Story:** As a stage manager, I want to lay out spike marks and props on
a simple ground plan, so that the rehearsal uses my stage.

#### Acceptance Criteria

1. WHEN the stage manager activates an empty spot on the plan THE SYSTEM SHALL
   add a mark there with the next free label.
2. WHEN a mark is dragged, or nudged with the arrow keys, THE SYSTEM SHALL
   change only that mark's drawing position, never a move or a preset.
3. THE SYSTEM SHALL let the stage manager relabel and rename marks, add,
   rename and remove props, and set each prop's preset mark.
4. IF removing a mark, prop or role would leave a reference dangling THEN THE
   SYSTEM SHALL refuse the edit and name what still uses it.
5. THE SYSTEM SHALL draw the plan from the audience's side, with downstage at
   the bottom and stage left and stage right labelled.

### Requirement 3: Cue and role editor

**User Story:** As a stage manager, I want to enter crew roles and cues with
their moves, so that each substitute can drill their own track.

#### Acceptance Criteria

1. THE SYSTEM SHALL let the stage manager add, rename and remove crew roles
   and cues, and add, retarget, annotate and remove moves, giving new items
   IDs derived from the existing ones so the same edits always give the same
   show.
2. WHEN the stage manager changes one move's target mark THE SYSTEM SHALL
   change nothing else in the show, and the next rehearsal SHALL judge that
   move against the new target.
3. THE SYSTEM SHALL round-trip the editor: turning a show into editor state
   and back SHALL give an equal show.
4. WHILE a rehearsal is running THE SYSTEM SHALL keep using the show it
   started with, so edits take effect from the next rehearsal.

### Requirement 4: Rehearsal playback

**User Story:** As a substitute stagehand, I want to watch my track once and
then perform it in a blackout, so that I practise recalling the moves the way
the shift really happens.

#### Acceptance Criteria

1. WHEN a substitute chooses a crew track THE SYSTEM SHALL play a preview with
   the lights up that shows each of the track's moves in the first cue once,
   and no move of a later cue.
2. WHEN the preview ends THE SYSTEM SHALL start the first cue in blackout.
3. WHILE the stage is in blackout THE SYSTEM SHALL hide every target answer,
   including from the page's markup and accessible names, and SHALL keep the
   marks, the props, the cue label, the standby and the controls visible and
   usable.
4. WHILE the stage is in blackout THE SYSTEM SHALL let the substitute pick up
   any prop and set it on any mark, by pointer or keyboard, as often as they
   like before lights up, keeping only the last placement of each prop.
5. WHEN the substitute calls lights up THE SYSTEM SHALL judge the attempt,
   show every prop where it was left and carry out the other tracks' moves
   for that cue.
6. WHEN every asked move of the cue is correct THE SYSTEM SHALL offer the
   next cue, and after the last cue SHALL offer the cue card.

### Requirement 5: Scoring by prop and mark IDs

**User Story:** As a substitute stagehand, I want a move to count only when
the right prop is on the right mark, so that rehearsal never rewards a near
miss.

#### Acceptance Criteria

1. THE SYSTEM SHALL judge an asked move correct only when that move's prop
   ends on that move's target mark, comparing prop IDs and mark IDs.
2. IF a different prop ends on a move's target mark THEN THE SYSTEM SHALL NOT
   count that move as correct.
3. IF a move's prop ends on a mark other than its target THEN THE SYSTEM SHALL
   judge it wrong-mark, however close that mark is drawn to the target.
4. IF a move's prop ends where it stood before the cue THEN THE SYSTEM SHALL
   judge it missed.
5. IF the substitute moves a prop that their track does not move in this cue
   THEN THE SYSTEM SHALL record it as a wrong-prop stray.
6. THE SYSTEM SHALL keep scoring state in an append-only score book, separate
   from editor and rehearsal state, and SHALL give identical results for
   identical attempts.

### Requirement 6: Ghost correction

**User Story:** As a substitute stagehand, I want to see exactly where a
misplaced prop belonged and why, so that I can fix the move before I retry it.

#### Acceptance Criteria

1. WHEN the lights come up after an attempt with a miss THE SYSTEM SHALL leave
   the prop where the substitute set it and draw its ghost on the mark where
   it belongs.
2. THE SYSTEM SHALL draw a trail from where the prop ended to its ghost,
   labelled with the prop, the correct mark and the move's note when it has
   one.
3. THE SYSTEM SHALL derive ghosts from the latest scoring result each time it
   draws, and SHALL NOT store them.
4. WHEN every asked move of an attempt is correct and nothing stray was moved
   THE SYSTEM SHALL draw no ghost.

### Requirement 7: Retry only the missed move

**User Story:** As a substitute stagehand, I want to retry only what I got
wrong, so that practice time goes to my mistakes.

#### Acceptance Criteria

1. WHEN the substitute retries a cue THE SYSTEM SHALL ask for exactly the
   moves whose latest verdict is not correct.
2. WHILE retrying THE SYSTEM SHALL return the asked props to where they stood
   before the cue, return strays to where they belong, keep correct props on
   their marks, and accept placements of the asked props only.
3. WHEN a retry is judged THE SYSTEM SHALL append its result to the score book
   and leave earlier results unchanged.
4. THE SYSTEM SHALL allow retries until every move of the cue is correct.

### Requirement 8: Accessible modes with identical results

**User Story:** As a substitute who uses a keyboard, a bright screen or
reduced motion, I want the same rehearsal, so that my results mean the same as
anyone else's.

#### Acceptance Criteria

1. THE SYSTEM SHALL make every editor and rehearsal action available from the
   keyboard, with a visible focus indicator.
2. WHERE bright mode is on THE SYSTEM SHALL paint the blackout as a bright,
   high-contrast stage and SHALL still hide the target answers.
3. WHERE reduced motion is on, or the browser requests it, THE SYSTEM SHALL
   replace animation with instant steps.
4. THE SYSTEM SHALL produce identical verdicts, ghosts and cue cards for the
   same placements in every combination of input and display mode.

### Requirement 9: Local import and export

**User Story:** As a stage manager, I want to export my show as a JSON file
and import it on another device, so that I can share it with a substitute
without an account.

#### Acceptance Criteria

1. WHEN the stage manager exports THE SYSTEM SHALL save the show as a JSON
   file that imports back to an equal show.
2. WHEN a file is imported THE SYSTEM SHALL validate it before replacing the
   current show, and IF it is invalid THEN THE SYSTEM SHALL keep the current
   show and list the errors.
3. IF an imported file is larger than 1 MB THEN THE SYSTEM SHALL refuse it
   before parsing.
4. THE SYSTEM SHALL treat all text in an imported file as untrusted and
   display it as text only.

### Requirement 10: Personalised cue card

**User Story:** As a substitute stagehand, I want to print a cue card of my
track that highlights what I missed, so that I can review it backstage
without a phone.

#### Acceptance Criteria

1. WHEN the substitute asks for a cue card THE SYSTEM SHALL list every cue of
   their track in run order, with each move's prop, origin, target and note.
2. THE SYSTEM SHALL flag each move that was not correct on its first attempt
   and say where the prop was left.
3. WHEN the substitute prints THE SYSTEM SHALL open the browser's print dialog
   with a layout that prints only the card.

### Requirement 11: Static, local and private

**User Story:** As the maintainer of a free offline training tool, I want
everything to run in the browser from static files, so that hosting costs
nothing and no show data leaves the device.

#### Acceptance Criteria

1. THE SYSTEM SHALL run from static files with no server, account, login or
   payment.
2. THE SYSTEM SHALL make no network requests, and SHALL NOT use cloud
   inference, camera input or live collaboration.
3. THE SYSTEM SHALL load no code, font or asset from another origin.
4. THE SYSTEM SHALL say on its start screen and on the cue card that it is
   for offstage rehearsal, not for use during a performance.

---
inclusion: always
---

# Product: GhostSpike

GhostSpike is a playable rehearsal for a substitute stagehand. A stage manager
enters spike marks, props, crew roles and cues on a simple SVG ground plan. The
substitute picks their crew track, watches its moves once, then performs them
in a blackout. The blackout hides the target answers but keeps the marks,
props and controls usable. At lights up a misplaced prop stays where it was
set, its ghost appears on the correct mark, and a labelled trail explains the
correction. The substitute retries only the missed move, then prints a
personalised cue card.

It trains offstage. It is not meant for a phone during a live change.

## Users

- Stage managers in school and community theatre, who already work with shift
  plots, crew roles and tape marks.
- Substitute deck crew who must learn someone else's track quickly.

## The loop that must never break

Wrong move → ghost on the correct mark, with a trail that explains it → retry
of only that move. Every change keeps this loop intact and quick to show: the
demo opens with it inside 45 seconds.

## Scope

- In: editor for marks, props, roles, cues and moves; one-time track preview;
  blackout run; scoring by IDs; ghosts and trails; retry; keyboard, bright and
  reduced-motion modes; JSON import and export; printable cue card; the
  original sample show in `fixtures/`.
- Out: back end, accounts, login, payment, cloud inference, camera or vision,
  script parsing, 3D, live collaboration, sending messages.

## Context

Kiroween 2026 entry in the Costume Contest category, by SIERA Labs, built with
Kiro. The blackout and the ghost are corrective feedback, not decoration: if a
change makes them decorative, it is the wrong change.

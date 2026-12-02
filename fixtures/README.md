# Sample show: The Keeper of Wren Halt

`wren-halt.show.json` is the show GhostSpike ships with and the fixture every
test uses. It is original: written for this project, with no play text,
music, logos or licensed artwork. The scene names and notes below are the
whole of its "script".

A night clerk, a traveller and a keeper pass through a small railway halt in
four short scenes. Between scenes the lights go out and two crew tracks,
Deck Left and Deck Right, shift the props.

## Ground plan

The plan is drawn from the audience's side: downstage is at the bottom, so
stage right is on the screen's left. The playing area is 900 × 700 units with
a 150-unit wing on each side for the prop tables.

| Mark | Where | Position |
| --- | --- | --- |
| A | Up right | 330, 190 |
| B | Up centre | 600, 190 |
| C | Down right | 330, 540 |
| D | Down left | 870, 540 |
| E | Up left | 870, 190 |
| F | Centre | 600, 380 |
| G | Down centre (spare: no move uses it) | 600, 600 |
| PT-SR | Prop table, stage right (offstage) | 75, 365 |
| PT-SL | Prop table, stage left (offstage) | 1125, 365 |

## Props and preset

| Prop | Preset |
| --- | --- |
| Brown suitcase | PT-SL |
| Black umbrella | PT-SR |
| Signal lantern | E |
| Empty birdcage | A |
| Ticket stool | F |

## Cue sheet

| Cue | Standby | Deck Left | Deck Right |
| --- | --- | --- | --- |
| Shift 1: ticket office to platform | Lights fade out when the clerk closes the ledger. | Suitcase PT-SL → D | Umbrella PT-SR → C |
| Shift 2: platform to waiting room | Blackout as the traveller exits up left. | Lantern E → B | Birdcage A → PT-SR, then stool F → A |
| Shift 3: waiting room to empty halt | Blackout when the keeper blows out the lantern. | Suitcase D → E | Umbrella C → F |

Origins are not stored in the file; they follow from the preset and the
earlier cues. No two props share a mark at any point in the run, and every
move changes where its prop stands (`tests/fixture.test.ts` checks both).

## Demo path

1. Rehearse **Deck Left**. In Shift 1, put the suitcase on **B** instead of
   **D**. At lights up the suitcase stays on B, its ghost stands on D, and the
   trail from B to D explains why it belongs there.
2. Retry: only the suitcase move is asked again.
3. Rehearse **Deck Right** and swap the Shift 2 props: stool to PT-SR,
   birdcage left on A. Neither move counts. The stool on PT-SR does not
   satisfy the birdcage's move, because scoring checks which prop is on the
   mark, not whether something is.
4. In the editor, change the suitcase's Shift 1 target from D to the spare
   mark **G** and rehearse again. G now counts and D does not, which shows the
   drill is the show's data rather than a canned puzzle.

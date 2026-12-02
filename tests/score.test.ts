// Scoring and ghosts. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 5 and 6 turn them into
// tests against the sample show. 5.2 and 5.3 are the frozen rules: write
// them first.
import { describe, it } from 'vitest';

describe('scoreAttempt', () => {
  it.todo('5.1 Deck Left, Shift 1: suitcase on D is correct');
  it.todo('5.2 the wrong prop cannot count: another prop on D never satisfies the suitcase move');
  it.todo('5.3 proximity cannot count: a mark drawn at the same position as D is still wrong-mark');
  it.todo('5.3 suitcase on B instead of D is wrong-mark with endMarkId b');
  it.todo('5.4 a prop left on its pre-cue mark is missed');
  it.todo('5.5 moving a prop the track does not move in this cue is a wrong-prop stray');
  it.todo('5.1 Deck Right, Shift 2: swapping stool and birdcage gets neither move');
  it.todo('5.6 the same attempt always gives the same result, and recordResult only appends');
  it.todo('8.4 placements made by pointer and by keyboard, in every display mode, score identically');
});

describe('ghostsFor', () => {
  it.todo('6.1 suitcase on B: one ghost on D, trail from B');
  it.todo('6.2 the trail label names the prop, the correct mark and the move note');
  it.todo('6.3 ghosts are recomputed from the result: nothing about them is stored in the ScoreBook');
  it.todo('6.4 an all-correct attempt with no strays has no ghosts');
});

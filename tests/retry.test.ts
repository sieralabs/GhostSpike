// Rehearsal flow and retry. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 4 and 5 turn them into
// tests against the sample show.
import { describe, it } from 'vitest';

describe('rehearsal flow', () => {
  it.todo('4.1 choosing Deck Left previews each of its moves once with the lights up');
  it.todo('4.3 in blackout sceneOf reveals no targets but keeps every mark and prop listed');
  it.todo('4.4 placing the same prop twice keeps only the last placement');
  it.todo('3.4 a rehearsal keeps its show snapshot when the editor changes the show');
});

describe('retry only the missed move', () => {
  it.todo('7.1 Deck Right, Shift 2: one of two moves missed, the retry asks for that move only');
  it.todo('7.2 during the retry the correct prop stays on its mark and only the asked prop can be placed');
  it.todo('7.2 a retried prop starts again from where it stood before the cue');
  it.todo('7.3 a correct retry appends a second result and leaves the first attempt unchanged');
  it.todo('7.4 after a correct retry the next cue starts in blackout');
  it.todo('3.2 after changing the Shift 1 suitcase target to G, G counts and D is wrong-mark');
});

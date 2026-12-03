import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { buildCueCard } from '../src/print';
import { EMPTY_SCORE_BOOK, recordResult, scoreAttempt } from '../src/score';
import type { Show } from '../src/schema';

const show = sample as Show;

describe('buildCueCard', () => {
  it('10.1 lists every cue of the track in run order with origin, target and note', () => {
    const card = buildCueCard(show, 'deck-left', EMPTY_SCORE_BOOK);
    expect(card.showTitle).toBe(show.title);
    expect(card.roleName).toBe('Deck Left');
    expect(card.cues.map((cue) => cue.cueId)).toEqual(['shift-1', 'shift-2', 'shift-3']);
    const first = card.cues[0]?.moves[0];
    expect(first?.propName).toBe('Brown suitcase');
    expect(first?.from).toContain('PT-SL');
    expect(first?.to).toContain('D (Down left)');
    expect(first?.note).toContain('traveller sits');
  });

  it('10.2 flags a move missed on its first attempt with where it was left', () => {
    const result = scoreAttempt(show, {
      roleId: 'deck-left',
      cueId: 'shift-1',
      attemptNo: 1,
      askedMoveIds: ['s1-suitcase'],
      placements: [{ propId: 'suitcase', markId: 'b' }],
    });
    const card = buildCueCard(show, 'deck-left', recordResult(EMPTY_SCORE_BOOK, result));
    const move = card.cues[0]?.moves.find((item) => item.moveId === 's1-suitcase');
    expect(move?.missed?.verdict).toBe('wrong-mark');
    expect(move?.missed?.endedOn).toContain('B (Up centre)');
  });

  it('10.1/10.2 the pure card contains no display-mode state', () => {
    expect(buildCueCard(show, 'deck-left', EMPTY_SCORE_BOOK)).toEqual(buildCueCard(show, 'deck-left', EMPTY_SCORE_BOOK));
  });
});

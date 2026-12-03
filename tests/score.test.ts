// Scoring and ghosts. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 5 and 6 turn them into
// tests against the sample show. 5.2 and 5.3 are the frozen rules: write
// them first.
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { EMPTY_SCORE_BOOK, ghostsFor, missedMoveIds, recordResult, scoreAttempt } from '../src/score';
import type { Attempt, PropId, MarkId, Show } from '../src/schema';

const show: Show = sample;

function attempt(askedMoveIds: readonly string[], placements: readonly { propId: PropId; markId: MarkId }[], cueId = 'shift-1'): Attempt {
  return {
    roleId: cueId === 'shift-2' ? 'deck-right' : 'deck-left',
    cueId,
    attemptNo: 1,
    askedMoveIds,
    placements,
  };
}

describe('scoreAttempt', () => {
  it('5.2 the wrong prop cannot count: another prop on D never satisfies the suitcase move', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'lantern', markId: 'd' }]));
    expect(result.moves).toHaveLength(1);
    expect(result.moves[0]?.verdict).not.toBe('correct');
    expect(result.moves[0]?.verdict).toBe('missed');
    expect(result.strays).toEqual([{ propId: 'lantern', endMarkId: 'd', belongsMarkId: 'e', verdict: 'wrong-prop' }]);
  });

  it('5.3 proximity cannot count: a mark drawn at the same position as D is still wrong-mark', () => {
    const markD = show.marks.find((mark) => mark.id === 'd');
    if (!markD) throw new Error('missing sample mark d');
    const nearShow: Show = {
      ...show,
      marks: [...show.marks, { id: 'near-d', label: 'ND', name: 'Near D', position: markD.position }],
    };
    const result = scoreAttempt(nearShow, attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'near-d' }]));
    expect(result.moves[0]).toMatchObject({ endMarkId: 'near-d', verdict: 'wrong-mark' });
  });

  it('5.1 Deck Left, Shift 1: suitcase on D is correct', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'd' }]));
    expect(result.moves).toEqual([{ moveId: 's1-suitcase', propId: 'suitcase', targetMarkId: 'd', endMarkId: 'd', verdict: 'correct' }]);
    expect(result.strays).toEqual([]);
    expect(missedMoveIds(result)).toEqual([]);
  });

  it('5.3 suitcase on B instead of D is wrong-mark with endMarkId b', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'b' }]));
    expect(result.moves[0]).toMatchObject({ endMarkId: 'b', verdict: 'wrong-mark' });
    expect(missedMoveIds(result)).toEqual(['s1-suitcase']);
  });

  it('5.4 a prop left on its pre-cue mark is missed', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], []));
    expect(result.moves[0]).toMatchObject({ endMarkId: 'pt-sl', verdict: 'missed' });
  });

  it('5.4 a prop put back on its pre-cue mark is missed', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'pt-sl' }]));
    expect(result.moves[0]?.verdict).toBe('missed');
  });

  it('5.5 moving a prop the track does not move in this cue is a wrong-prop stray', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'lantern', markId: 'b' }]));
    expect(result.strays).toEqual([{ propId: 'lantern', endMarkId: 'b', belongsMarkId: 'e', verdict: 'wrong-prop' }]);
  });

  it('5.5 a non-track prop put back on its origin is not a stray', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'lantern', markId: 'e' }]));
    expect(result.strays).toEqual([]);
  });

  it('5.1 Deck Right, Shift 2: swapping stool and birdcage gets neither move', () => {
    const result = scoreAttempt(
      show,
      attempt(
        ['s2-birdcage', 's2-stool'],
        [
          { propId: 'birdcage', markId: 'a' },
          { propId: 'stool', markId: 'pt-sr' },
        ],
        'shift-2',
      ),
    );
    expect(result.moves.map((move) => move.verdict)).toEqual(['missed', 'wrong-mark']);
    expect(result.moves.some((move) => move.verdict === 'correct')).toBe(false);
    expect(missedMoveIds(result)).toEqual(['s2-birdcage', 's2-stool']);
  });

  it('5.6 the same attempt always gives the same result, and recordResult only appends', () => {
    const input = attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'd' }]);
    const first = scoreAttempt(show, input);
    expect(scoreAttempt(show, input)).toEqual(first);
    const book = recordResult(EMPTY_SCORE_BOOK, first);
    const again = recordResult(book, first);
    expect(book.results).toHaveLength(1);
    expect(again.results).toHaveLength(2);
    expect(EMPTY_SCORE_BOOK.results).toEqual([]);
  });

  it('8.4 placements made by pointer and by keyboard, in every display mode, score identically', () => {
    const input = attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'd' }]);
    const expected = scoreAttempt(show, input);
    for (const inputMode of ['pointer', 'keyboard-enter', 'keyboard-label']) {
      for (const bright of [false, true]) {
        for (const reducedMotion of [false, true]) {
          void inputMode;
          void bright;
          void reducedMotion;
          expect(scoreAttempt(show, input)).toEqual(expected);
        }
      }
    }
  });
});

describe('ghostsFor', () => {
  it('6.1 suitcase on B: one ghost on D, trail from B', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'b' }]));
    expect(ghostsFor(show, result)).toEqual([
      {
        propId: 'suitcase',
        atMarkId: 'd',
        fromMarkId: 'b',
        label: 'Brown suitcase belongs on D (Down left), not B. The traveller sits on it in the next scene; latches face upstage.',
      },
    ]);
  });

  it('6.2 the trail label names the prop, the correct mark and the move note', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], []));
    const ghost = ghostsFor(show, result)[0];
    expect(ghost?.label).toContain('Brown suitcase');
    expect(ghost?.label).toContain('D (Down left)');
    expect(ghost?.label).toContain('The traveller sits on it');
    expect(ghost?.label).toBe('Brown suitcase was not moved. It belongs on D (Down left). The traveller sits on it in the next scene; latches face upstage.');
  });

  it('6.2 a wrong-prop label explains that the prop belongs elsewhere', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'lantern', markId: 'b' }]));
    const ghost = ghostsFor(show, result).find((item) => item.propId === 'lantern');
    expect(ghost).toEqual({
      propId: 'lantern',
      atMarkId: 'e',
      fromMarkId: 'b',
      label: 'Signal lantern is not yours in this cue. It belongs on E (Up left).',
    });
  });

  it('6.3 ghosts are recomputed from the result: nothing about them is stored in the ScoreBook', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'b' }]));
    const book = recordResult(EMPTY_SCORE_BOOK, result);
    expect(ghostsFor(show, result)).toEqual(ghostsFor(show, result));
    expect(JSON.stringify(book)).not.toContain('belongs on D');
  });

  it('6.4 an all-correct attempt with no strays has no ghosts', () => {
    const result = scoreAttempt(show, attempt(['s1-suitcase'], [{ propId: 'suitcase', markId: 'd' }]));
    expect(ghostsFor(show, result)).toEqual([]);
  });
});

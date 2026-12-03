import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { applyEdit, fromShow, toShow } from '../src/editor';
import { buildCueCard } from '../src/print';
import { startRehearsal, step } from '../src/rehearsal';
import { EMPTY_SCORE_BOOK, ghostsFor, missedMoveIds, recordResult, scoreAttempt } from '../src/score';
import type { Show } from '../src/schema';

const original = sample as Show;

describe('editor to rehearsal to scoring to ghost to cue card', () => {
  it('follows the demo path after retargeting the suitcase to G', () => {
    const edited = applyEdit(fromShow(original), { type: 'set-move-target', id: 's1-suitcase', toMarkId: 'g' });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const show = toShow(edited.state);

    let state = step(startRehearsal(show), { type: 'choose-track', roleId: 'deck-left' });
    for (let count = 0; count < 10 && state.phase === 'preview'; count += 1) state = step(state, { type: 'preview-next' });
    expect(state.phase).toBe('blackout');
    if (state.phase !== 'blackout') return;

    state = step(state, { type: 'place', propId: 'suitcase', markId: 'b' });
    if (state.phase !== 'blackout') return;
    const result = scoreAttempt(state.show, state.attempt);
    const book = recordResult(EMPTY_SCORE_BOOK, result);
    expect(result.moves[0]?.verdict).toBe('wrong-mark');
    expect(missedMoveIds(result)).toEqual(['s1-suitcase']);

    const ghosts = ghostsFor(state.show, result);
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]?.atMarkId).toBe('g');
    expect(ghosts[0]?.fromMarkId).toBe('b');
    expect(ghosts[0]?.label).toContain('Brown suitcase');

    const card = buildCueCard(state.show, 'deck-left', book);
    const move = card.cues[0]?.moves.find((item) => item.moveId === 's1-suitcase');
    expect(move?.to).toContain('G (Down centre)');
    expect(move?.missed?.endedOn).toContain('B (Up centre)');
  });
});

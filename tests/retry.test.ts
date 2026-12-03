// Rehearsal flow and retry. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 4 and 5 turn them into
// tests against the sample show.
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { applyEdit, fromShow, toShow } from '../src/editor';
import { sceneOf, startRehearsal, step } from '../src/rehearsal';
import type { RehearsalAction, RehearsalState } from '../src/rehearsal';
import { EMPTY_SCORE_BOOK, missedMoveIds, recordResult, scoreAttempt } from '../src/score';
import type { AttemptResult } from '../src/score';
import type { PropId, MarkId, Show } from '../src/schema';

const show: Show = sample;

function stepped(state: RehearsalState, action: RehearsalAction): RehearsalState {
  return step(state, action);
}

function finishPreview(state: RehearsalState): RehearsalState {
  let current = state;
  for (let guard = 0; current.phase === 'preview' && guard < 20; guard += 1) {
    current = stepped(current, { type: 'preview-next' });
  }
  return current;
}

function chooseTrack(roleId: 'deck-left' | 'deck-right', rehearsalShow: Show = show): RehearsalState {
  return finishPreview(stepped(startRehearsal(rehearsalShow), { type: 'choose-track', roleId }));
}

function positionsByProp(state: RehearsalState): Map<PropId, MarkId> {
  return new Map(sceneOf(state).positions.map((placement) => [placement.propId, placement.markId]));
}

function performAskedCorrectly(state: RehearsalState): RehearsalState {
  if (state.phase !== 'blackout') throw new Error('expected blackout');
  const cue = state.show.cues[state.cueIndex];
  if (!cue) throw new Error('missing cue');
  let current: RehearsalState = state;
  const asked = new Set(state.attempt.askedMoveIds);
  for (const move of cue.moves) {
    if (asked.has(move.id)) current = stepped(current, { type: 'place', propId: move.propId, markId: move.toMarkId });
  }
  return current;
}

function judge(state: RehearsalState): { state: RehearsalState; result: AttemptResult } {
  if (state.phase !== 'blackout') throw new Error('expected blackout before judging');
  const result = scoreAttempt(state.show, state.attempt);
  return { state: stepped(state, { type: 'lights-up', missedMoveIds: missedMoveIds(result) }), result };
}

function reachBlackout(roleId: 'deck-left' | 'deck-right', cueIndex: number): RehearsalState {
  let state = chooseTrack(roleId);
  for (let index = 0; index < cueIndex; index += 1) {
    state = judge(performAskedCorrectly(state)).state;
    state = stepped(state, { type: 'next-cue' });
    state = finishPreview(state);
  }
  return state;
}

function shiftTwoWithStoolMissed(): { state: RehearsalState; result: AttemptResult } {
  let state = reachBlackout('deck-right', 1);
  state = stepped(state, { type: 'place', propId: 'birdcage', markId: 'pt-sr' });
  return judge(state);
}

describe('rehearsal flow', () => {
  it('4.1 choosing Deck Left previews only the first cue move once with the lights up', () => {
    let state = stepped(startRehearsal(show), { type: 'choose-track', roleId: 'deck-left' });
    expect(state.phase).toBe('preview');

    const seen: string[] = [];
    while (state.phase === 'preview') {
      const scene = sceneOf(state);
      expect(scene.lights).toBe('up');
      expect(scene.revealedTargets).toHaveLength(1);
      const target = scene.revealedTargets[0];
      if (!target) throw new Error('expected one preview target');
      seen.push(`${target.propId}@${target.markId}`);
      state = stepped(state, { type: 'preview-next' });
    }

    expect(seen).toEqual(['suitcase@d']);
    expect(state.phase).toBe('blackout');
    if (state.phase === 'blackout') {
      expect(state.cueIndex).toBe(0);
      expect(state.attempt.askedMoveIds).toEqual(['s1-suitcase']);
    }
  });

  it('4.1 the preview never shows or applies a move from a later cue', () => {
    for (const roleId of ['deck-left', 'deck-right'] as const) {
      let state = stepped(startRehearsal(show), { type: 'choose-track', roleId });
      const firstCueMoves = new Set((show.cues[0]?.moves ?? []).filter((move) => move.roleId === roleId).map((move) => `${move.propId}@${move.toMarkId}`));
      const firstCueProps = new Set((show.cues[0]?.moves ?? []).map((move) => move.propId));
      const laterMoves = show.cues
        .slice(1)
        .flatMap((cue) => cue.moves.filter((move) => move.roleId === roleId && !firstCueProps.has(move.propId)));
      expect(laterMoves.length).toBeGreaterThan(0);
      let steps = 0;
      while (state.phase === 'preview') {
        const scene = sceneOf(state);
        for (const target of scene.revealedTargets) expect(firstCueMoves.has(`${target.propId}@${target.markId}`)).toBe(true);
        const drawn = positionsByProp(state);
        for (const move of laterMoves) {
          const preset = show.props.find((prop) => prop.id === move.propId)?.presetMarkId;
          expect(drawn.get(move.propId)).toBe(preset);
        }
        steps += 1;
        state = stepped(state, { type: 'preview-next' });
      }
      expect(steps).toBe(firstCueMoves.size);
      expect(state.phase).toBe('blackout');
    }
  });

  it('4.3 in blackout sceneOf reveals no targets but keeps every mark and prop listed', () => {
    const state = chooseTrack('deck-left');
    expect(state.phase).toBe('blackout');
    const scene = sceneOf(state);
    expect(scene.lights).toBe('blackout');
    expect(scene.revealedTargets).toEqual([]);
    expect(scene.positions).toHaveLength(show.props.length);
    expect(new Set(scene.positions.map((placement) => placement.propId))).toEqual(new Set(show.props.map((prop) => prop.id)));
    expect(scene.movableProps).toEqual(show.props.map((prop) => prop.id));
    expect(show.marks).toHaveLength(9);
  });

  it('4.4 placing the same prop twice keeps only the last placement', () => {
    let state = chooseTrack('deck-left');
    state = stepped(state, { type: 'place', propId: 'suitcase', markId: 'd' });
    state = stepped(state, { type: 'place', propId: 'suitcase', markId: 'c' });
    if (state.phase !== 'blackout') throw new Error('expected blackout');
    expect(state.attempt.placements).toEqual([{ propId: 'suitcase', markId: 'c' }]);
    expect(positionsByProp(state).get('suitcase')).toBe('c');
  });

  it('4.5 lights up carries out other tracks moves while leaving placements where they were set', () => {
    const judged = judge(chooseTrack('deck-left'));
    expect(judged.result.moves[0]?.verdict).toBe('missed');
    const state = judged.state;
    expect(state.phase).toBe('lights-up');
    const positions = positionsByProp(state);
    expect(positions.get('suitcase')).toBe('pt-sl');
    expect(positions.get('umbrella')).toBe('c');
    expect(sceneOf(state).revealedTargets).toEqual([{ propId: 'suitcase', markId: 'd' }]);
  });

  it('4.5 lights up carries out another track move even when its prop was moved as a stray', () => {
    let state = chooseTrack('deck-left');
    state = stepped(state, { type: 'place', propId: 'umbrella', markId: 'a' });
    state = judge(state).state;
    expect(positionsByProp(state).get('umbrella')).toBe('c');
  });

  it('3.4 a rehearsal keeps its show snapshot when the editor changes the show', () => {
    const state = chooseTrack('deck-left');
    const edit = applyEdit(fromShow(show), { type: 'set-move-target', id: 's1-suitcase', toMarkId: 'g' });
    expect(edit.ok).toBe(true);
    if (!edit.ok) return;
    expect(toShow(edit.state)).not.toEqual(show);
    expect(state.show).toEqual(show);
  });
});

describe('retry only the missed move', () => {
  it('7.1 Deck Right, Shift 2: one of two moves missed, the retry asks for that move only', () => {
    const judged = shiftTwoWithStoolMissed();
    expect(missedMoveIds(judged.result)).toEqual(['s2-stool']);
    const state = stepped(judged.state, { type: 'retry' });
    expect(state.phase).toBe('blackout');
    if (state.phase !== 'blackout') return;
    expect(state.attempt.attemptNo).toBe(2);
    expect(state.attempt.askedMoveIds).toEqual(['s2-stool']);
    expect(sceneOf(state).movableProps).toEqual(['stool']);
  });

  it('7.2 during the retry the correct prop stays on its mark and only the asked prop can be placed', () => {
    let state = stepped(shiftTwoWithStoolMissed().state, { type: 'retry' });
    expect(positionsByProp(state).get('birdcage')).toBe('pt-sr');

    const before = state;
    state = stepped(state, { type: 'place', propId: 'birdcage', markId: 'a' });
    expect(state).toBe(before);
    state = stepped(state, { type: 'place', propId: 'stool', markId: 'a' });
    if (state.phase !== 'blackout') throw new Error('expected blackout');
    expect(state.attempt.placements).toEqual([{ propId: 'stool', markId: 'a' }]);
  });

  it('7.2 a retried prop starts again from where it stood before the cue', () => {
    const state = stepped(shiftTwoWithStoolMissed().state, { type: 'retry' });
    expect(positionsByProp(state).get('stool')).toBe('f');
  });

  it('7.3 a correct retry appends a second result and leaves the first attempt unchanged', () => {
    const first = shiftTwoWithStoolMissed();
    let book = recordResult(EMPTY_SCORE_BOOK, first.result);
    let state = stepped(first.state, { type: 'retry' });
    state = stepped(state, { type: 'place', propId: 'stool', markId: 'a' });
    const second = judge(state);
    expect(second.result.moves).toEqual([
      { moveId: 's2-stool', propId: 'stool', targetMarkId: 'a', endMarkId: 'a', verdict: 'correct' },
    ]);
    book = recordResult(book, second.result);
    expect(book.results).toHaveLength(2);
    expect(book.results[0]).toEqual(first.result);
    expect(book.results[0]?.attemptNo).toBe(1);
    expect(book.results[1]?.attemptNo).toBe(2);
  });

  it('7.4 after a correct retry the next cue starts with a preview, then blackout', () => {
    let state = stepped(shiftTwoWithStoolMissed().state, { type: 'retry' });
    state = stepped(state, { type: 'place', propId: 'stool', markId: 'a' });
    state = judge(state).state;
    state = stepped(state, { type: 'next-cue' });
    expect(state.phase).toBe('preview');
    if (state.phase !== 'preview') return;
    expect(state.cueIndex).toBe(2);
    state = finishPreview(state);
    expect(state.phase).toBe('blackout');
    if (state.phase !== 'blackout') return;
    expect(state.cueIndex).toBe(2);
    expect(state.attempt.attemptNo).toBe(1);
    expect(state.attempt.askedMoveIds).toEqual(['s3-umbrella']);
    expect(sceneOf(state).lights).toBe('blackout');
  });

  it('next-cue previews the next cue moves before its blackout', () => {
    let state = reachBlackout('deck-right', 0);
    state = judge(performAskedCorrectly(state)).state;
    state = stepped(state, { type: 'next-cue' });
    expect(state.phase).toBe('preview');
    if (state.phase !== 'preview') return;
    expect(state.cueIndex).toBe(1);
    // The preview starts from where Shift 1 left the props, not the presets.
    expect(positionsByProp(state).get('suitcase')).toBe('d');
    expect(positionsByProp(state).get('umbrella')).toBe('c');
    const seen: string[] = [];
    while (state.phase === 'preview') {
      const scene = sceneOf(state);
      expect(scene.lights).toBe('up');
      expect(scene.revealedTargets).toHaveLength(1);
      const target = scene.revealedTargets[0];
      if (target) seen.push(`${target.propId}@${target.markId}`);
      state = stepped(state, { type: 'preview-next' });
    }
    expect(seen).toEqual(['birdcage@pt-sr', 'stool@a']);
    expect(state.phase).toBe('blackout');
    if (state.phase !== 'blackout') return;
    expect(state.cueIndex).toBe(1);
    expect(state.attempt.askedMoveIds).toEqual(['s2-birdcage', 's2-stool']);
  });

  it('3.2 after changing the Shift 1 suitcase target to G, G counts and D is wrong-mark', () => {
    const edit = applyEdit(fromShow(show), { type: 'set-move-target', id: 's1-suitcase', toMarkId: 'g' });
    expect(edit.ok).toBe(true);
    if (!edit.ok) throw new Error('expected valid retarget');
    const editedShow = toShow(edit.state);

    let correctRun = chooseTrack('deck-left', editedShow);
    correctRun = stepped(correctRun, { type: 'place', propId: 'suitcase', markId: 'g' });
    expect(judge(correctRun).result.moves[0]?.verdict).toBe('correct');

    let oldTargetRun = chooseTrack('deck-left', editedShow);
    oldTargetRun = stepped(oldTargetRun, { type: 'place', propId: 'suitcase', markId: 'd' });
    expect(judge(oldTargetRun).result.moves[0]?.verdict).toBe('wrong-mark');
  });
});

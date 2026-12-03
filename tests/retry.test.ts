// Rehearsal flow and retry. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 4 and 5 turn them into
// tests against the sample show.
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { applyEdit, fromShow, toShow } from '../src/editor';
import { sceneOf, startRehearsal, step } from '../src/rehearsal';
import type { RehearsalAction, RehearsalState } from '../src/rehearsal';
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

function chooseTrack(roleId: 'deck-left' | 'deck-right'): RehearsalState {
  return finishPreview(stepped(startRehearsal(show), { type: 'choose-track', roleId }));
}

function positionsByProp(state: RehearsalState): Map<PropId, MarkId> {
  return new Map(sceneOf(state).positions.map((placement) => [placement.propId, placement.markId]));
}

function reachBlackout(roleId: 'deck-left' | 'deck-right', cueIndex: number): RehearsalState {
  let state = chooseTrack(roleId);
  for (let index = 0; index < cueIndex; index += 1) {
    state = stepped(state, { type: 'lights-up', missedMoveIds: [] });
    state = stepped(state, { type: 'next-cue' });
  }
  return state;
}

describe('rehearsal flow', () => {
  it('4.1 choosing Deck Left previews each of its moves once with the lights up', () => {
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

    expect(seen).toEqual(['suitcase@d', 'lantern@b', 'suitcase@e']);
    expect(state.phase).toBe('blackout');
    if (state.phase === 'blackout') {
      expect(state.cueIndex).toBe(0);
      expect(state.attempt.askedMoveIds).toEqual(['s1-suitcase']);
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
    let state = chooseTrack('deck-left');
    state = stepped(state, { type: 'lights-up', missedMoveIds: ['s1-suitcase'] });
    expect(state.phase).toBe('lights-up');
    const positions = positionsByProp(state);
    expect(positions.get('suitcase')).toBe('pt-sl');
    expect(positions.get('umbrella')).toBe('c');
    expect(sceneOf(state).revealedTargets).toEqual([{ propId: 'suitcase', markId: 'd' }]);
  });

  it('4.5 lights up carries out another track move even when its prop was moved as a stray', () => {
    let state = chooseTrack('deck-left');
    state = stepped(state, { type: 'place', propId: 'umbrella', markId: 'a' });
    state = stepped(state, { type: 'lights-up', missedMoveIds: ['s1-suitcase'] });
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
    let state = reachBlackout('deck-right', 1);
    state = stepped(state, { type: 'lights-up', missedMoveIds: ['s2-stool'] });
    state = stepped(state, { type: 'retry' });
    expect(state.phase).toBe('blackout');
    if (state.phase !== 'blackout') return;
    expect(state.attempt.attemptNo).toBe(2);
    expect(state.attempt.askedMoveIds).toEqual(['s2-stool']);
    expect(sceneOf(state).movableProps).toEqual(['stool']);
  });

  it('7.2 during the retry the correct prop stays on its mark and only the asked prop can be placed', () => {
    let state = reachBlackout('deck-right', 1);
    state = stepped(state, { type: 'lights-up', missedMoveIds: ['s2-stool'] });
    state = stepped(state, { type: 'retry' });
    expect(positionsByProp(state).get('birdcage')).toBe('pt-sr');

    const before = state;
    state = stepped(state, { type: 'place', propId: 'birdcage', markId: 'a' });
    expect(state).toBe(before);
    state = stepped(state, { type: 'place', propId: 'stool', markId: 'a' });
    if (state.phase !== 'blackout') throw new Error('expected blackout');
    expect(state.attempt.placements).toEqual([{ propId: 'stool', markId: 'a' }]);
  });

  it('7.2 a retried prop starts again from where it stood before the cue', () => {
    let state = reachBlackout('deck-right', 1);
    state = stepped(state, { type: 'lights-up', missedMoveIds: ['s2-stool'] });
    state = stepped(state, { type: 'retry' });
    expect(positionsByProp(state).get('stool')).toBe('f');
  });

  it.todo('7.3 a correct retry appends a second result and leaves the first attempt unchanged');

  it('7.4 after a correct retry the next cue starts in blackout', () => {
    let state = reachBlackout('deck-right', 1);
    state = stepped(state, { type: 'lights-up', missedMoveIds: ['s2-stool'] });
    state = stepped(state, { type: 'retry' });
    state = stepped(state, { type: 'lights-up', missedMoveIds: [] });
    state = stepped(state, { type: 'next-cue' });
    expect(state.phase).toBe('blackout');
    if (state.phase !== 'blackout') return;
    expect(state.cueIndex).toBe(2);
    expect(state.attempt.attemptNo).toBe(1);
    expect(state.attempt.askedMoveIds).toEqual(['s3-umbrella']);
    expect(sceneOf(state).lights).toBe('blackout');
  });

  it.todo('3.2 after changing the Shift 1 suitcase target to G, G counts and D is wrong-mark');
});

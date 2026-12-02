// The sample show is the oracle for every other test and for the demo, so its
// shape is checked here directly, before validateShow exists (packet 1).
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { SCHEMA_VERSION } from '../src/schema';
import type { MarkId, PropId, Show } from '../src/schema';

const show: Show = sample;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Prop positions after the preset (index 0) and after each cue (index i + 1).
 * Test-local on purpose: packet 1 can compare positionsBefore/positionsAfter
 * against it.
 */
function replay(s: Show): ReadonlyMap<PropId, MarkId>[] {
  const states = [new Map(s.props.map((prop) => [prop.id, prop.presetMarkId]))];
  for (const cue of s.cues) {
    const next = new Map(states.at(-1));
    for (const move of cue.moves) next.set(move.propId, move.toMarkId);
    states.push(next);
  }
  return states;
}

const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);

describe('sample show fixture', () => {
  it('uses the current schema version', () => {
    expect(show.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('has two crew tracks and three cues', () => {
    expect(show.roles).toHaveLength(2);
    expect(show.cues).toHaveLength(3);
  });

  it('uses unique, URL-safe IDs in every collection', () => {
    const moves = show.cues.flatMap((cue) => cue.moves);
    for (const collection of [show.marks, show.props, show.roles, show.cues, moves]) {
      const list = ids(collection);
      expect(new Set(list).size).toBe(list.length);
      for (const id of list) expect(id).toMatch(ID);
    }
  });

  it('resolves every reference', () => {
    const marks = new Set(ids(show.marks));
    const props = new Set(ids(show.props));
    const roles = new Set(ids(show.roles));
    for (const prop of show.props) expect(marks).toContain(prop.presetMarkId);
    for (const move of show.cues.flatMap((cue) => cue.moves)) {
      expect(roles).toContain(move.roleId);
      expect(props).toContain(move.propId);
      expect(marks).toContain(move.toMarkId);
    }
  });

  it('gives every track a move in every cue, and one track two moves in one cue', () => {
    for (const cue of show.cues) {
      for (const role of show.roles) {
        expect(cue.moves.some((move) => move.roleId === role.id)).toBe(true);
      }
    }
    const twoMoves = show.cues.some((cue) =>
      show.roles.some((role) => cue.moves.filter((move) => move.roleId === role.id).length >= 2),
    );
    expect(twoMoves).toBe(true);
  });

  it('moves each prop at most once per cue, and always to a new mark', () => {
    const states = replay(show);
    show.cues.forEach((cue, index) => {
      const moved = cue.moves.map((move) => move.propId);
      expect(new Set(moved).size).toBe(moved.length);
      for (const move of cue.moves) {
        expect(states[index]?.get(move.propId)).not.toBe(move.toMarkId);
      }
    });
  });

  it('never puts two props on one mark', () => {
    for (const state of replay(show)) {
      const occupied = [...state.values()];
      expect(new Set(occupied).size).toBe(occupied.length);
    }
  });

  it('keeps every mark on the plan, with only the prop tables in the wings', () => {
    const { width, depth, wing } = show.stage;
    for (const mark of show.marks) {
      const { x, y } = mark.position;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(depth);
      const inWing = x < wing || x > width - wing;
      expect(inWing).toBe(mark.id.startsWith('pt-'));
    }
  });

  it('contains the demo miss: Deck Left sets the suitcase on D in Shift 1 while B is free', () => {
    const [first] = show.cues;
    const move = first?.moves.find((m) => m.propId === 'suitcase');
    expect(move).toMatchObject({ roleId: 'deck-left', toMarkId: 'd' });
    const before = replay(show)[0];
    expect([...(before?.values() ?? [])]).not.toContain('b');
  });

  it('keeps the spare mark G free for the change-one-destination demo', () => {
    for (const state of replay(show)) expect([...state.values()]).not.toContain('g');
  });
});

// The sample show is the oracle for every other test and for the demo, so its
// shape is checked here directly through the schema functions from packet 1.
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { positionsAfter, positionsBefore, SCHEMA_VERSION, validateShow } from '../src/schema';
import type { MarkId, PropId, Show } from '../src/schema';

const show: Show = sample;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** States after the preset (index 0) and after each cue (index i + 1), derived by schema.ts. */
function positionStates(s: Show): ReadonlyMap<PropId, MarkId>[] {
  const [first] = s.cues;
  if (!first) return [];
  return [positionsBefore(s, first.id), ...s.cues.map((cue) => positionsAfter(s, cue.id))];
}

function copySample(): any {
  return JSON.parse(JSON.stringify(sample));
}

function expectRefusedAt(value: unknown, path: string, message?: RegExp): void {
  const result = validateShow(value);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('validateShow accepted a broken show');
  expect(result.errors).toContainEqual(expect.objectContaining({ path }));
  if (message) {
    expect(result.errors.some((error) => error.path === path && message.test(error.message))).toBe(true);
  }
}

const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);

describe('sample show fixture', () => {
  it('validates without errors', () => {
    const result = validateShow(show);
    expect(result.ok).toBe(true);
  });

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

  it('derives positions before and after cues from presets and prior destinations', () => {
    const beforeShift2 = positionsBefore(show, 'shift-2');
    expect(beforeShift2.get('suitcase')).toBe('d');
    expect(beforeShift2.get('lantern')).toBe('e');

    const afterShift2 = positionsAfter(show, 'shift-2');
    expect(afterShift2.get('suitcase')).toBe('d');
    expect(afterShift2.get('lantern')).toBe('b');
    expect(afterShift2.get('birdcage')).toBe('pt-sr');
    expect(afterShift2.get('stool')).toBe('a');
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
    show.cues.forEach((cue) => {
      const before = positionsBefore(show, cue.id);
      const moved = cue.moves.map((move) => move.propId);
      expect(new Set(moved).size).toBe(moved.length);
      for (const move of cue.moves) {
        expect(before.get(move.propId)).not.toBe(move.toMarkId);
      }
    });
  });

  it('never puts two props on one mark', () => {
    for (const state of positionStates(show)) {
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
    const before = first ? positionsBefore(show, first.id) : undefined;
    expect([...(before?.values() ?? [])]).not.toContain('b');
  });

  it('keeps the spare mark G free for the change-one-destination demo', () => {
    for (const state of positionStates(show)) expect([...state.values()]).not.toContain('g');
  });
});

describe('validateShow broken copies', () => {
  it('refuses malformed shape with its JSON path', () => {
    const broken = copySample();
    broken.stage.width = 'wide';
    expectRefusedAt(broken, 'stage.width');
  });

  it('refuses a stored move origin with its JSON path', () => {
    const broken = copySample();
    broken.cues[0].moves[0].originMarkId = 'pt-sl';
    expectRefusedAt(broken, 'cues[0].moves[0].originMarkId');
  });

  it('refuses a duplicate ID with its JSON path', () => {
    const broken = copySample();
    broken.marks[1].id = broken.marks[0].id;
    expectRefusedAt(broken, 'marks[1].id');
  });

  it('refuses an unresolved reference with its JSON path', () => {
    const broken = copySample();
    broken.cues[0].moves[0].toMarkId = 'missing-mark';
    expectRefusedAt(broken, 'cues[0].moves[0].toMarkId');
  });

  it('refuses a prop moved twice in one cue with its JSON path', () => {
    const broken = copySample();
    broken.cues[0].moves.push({
      ...broken.cues[0].moves[0],
      id: 's1-suitcase-again',
      toMarkId: 'b',
    });
    expectRefusedAt(broken, 'cues[0].moves[2].propId');
  });

  it('refuses a move to the mark its prop already stands on with its JSON path', () => {
    const broken = copySample();
    broken.cues[0].moves[0].toMarkId = 'pt-sl';
    expectRefusedAt(broken, 'cues[0].moves[0].toMarkId');
  });

  it('refuses an unsupported schema version with its JSON path', () => {
    const broken = copySample();
    broken.schemaVersion = SCHEMA_VERSION + 1;
    expectRefusedAt(broken, 'schemaVersion', /supported schema version is 1/);
  });

  it('reports independent errors together', () => {
    const broken = copySample();
    broken.props[0].presetMarkId = 'missing-table';
    broken.cues[0].moves[0].toMarkId = 'missing-table';
    expectRefusedAt(broken, 'props[0].presetMarkId');
    expectRefusedAt(broken, 'cues[0].moves[0].toMarkId');
  });
});

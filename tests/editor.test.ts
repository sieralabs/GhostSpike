// Editor round trip. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 2, 3 and 8 turn them into
// tests against the sample show.
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { applyEdit, fromShow, nextId, toShow } from '../src/editor';
import type { EditorState, Edit } from '../src/editor';
import { parseShowJson, serializeShow } from '../src/schema';
import type { Show } from '../src/schema';

const show: Show = sample;

function applied(state: EditorState, edit: Edit): EditorState {
  const result = applyEdit(state, edit);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`edit was refused: ${result.reason}`);
  return result.state;
}

describe('editor round trip', () => {
  it('3.3 toShow(fromShow(show)) deep-equals the sample show', () => {
    const state = fromShow(show);
    expect(state.selection).toEqual({ kind: 'none' });
    expect(toShow(state)).toEqual(show);
  });

  it('9.1 serializeShow then parseShowJson returns a show equal to the original', () => {
    const parsed = parseShowJson(serializeShow(show));
    expect(parsed).toEqual({ ok: true, show });
    expect(serializeShow(show).endsWith('\n')).toBe(true);
  });

  it('9.2 invalid JSON and schema errors are reported without replacing the show', () => {
    expect(parseShowJson('{broken')).toEqual({ ok: false, errors: [{ path: '$', message: 'show file is not valid JSON' }] });
    const invalid = parseShowJson(JSON.stringify({ ...show, marks: [] }));
    expect(invalid.ok).toBe(false);
  });

  it('9.3 files over 1 MB are refused before parsing', () => {
    const result = parseShowJson(` ${'x'.repeat(1_000_001)}`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.message).toContain('larger than 1000000 bytes');
  });
  it('3.2 changing one move target changes that move and nothing else, and survives the round trip', () => {
    const state = applied(fromShow(show), { type: 'set-move-target', id: 's1-suitcase', toMarkId: 'g' });
    const expected: Show = {
      ...show,
      cues: show.cues.map((cue) =>
        cue.id === 'shift-1'
          ? {
              ...cue,
              moves: cue.moves.map((move) =>
                move.id === 's1-suitcase' ? { ...move, toMarkId: 'g' } : move,
              ),
            }
          : cue,
      ),
    };
    expect(toShow(state)).toEqual(expected);
    expect(toShow(fromShow(toShow(state)))).toEqual(expected);
    expect(toShow(fromShow(show))).toEqual(show);
  });

  it('2.4 removing a mark that a preset or a move still uses is refused with a reason', () => {
    const presetResult = applyEdit(fromShow(show), { type: 'remove-mark', id: 'pt-sl' });
    expect(presetResult.ok).toBe(false);
    if (!presetResult.ok) {
      expect(presetResult.reason).toContain('suitcase');
      expect(presetResult.reason).toContain('pt-sl');
    }

    const moveResult = applyEdit(fromShow(show), { type: 'remove-mark', id: 'd' });
    expect(moveResult.ok).toBe(false);
    if (!moveResult.ok) {
      expect(moveResult.reason).toContain('s1-suitcase');
      expect(moveResult.reason).toContain('d');
    }
  });

  it('2.2 moving a mark changes its drawing position only, never a move or a preset', () => {
    const state = applied(fromShow(show), { type: 'move-mark', id: 'd', position: { x: 842, y: 511 } });
    const edited = toShow(state);
    expect(edited.marks.find((mark) => mark.id === 'd')?.position).toEqual({ x: 842, y: 511 });
    expect(edited.marks.filter((mark) => mark.id !== 'd')).toEqual(show.marks.filter((mark) => mark.id !== 'd'));
    expect(edited.props).toEqual(show.props);
    expect(edited.cues).toEqual(show.cues);
    expect(toShow(fromShow(show))).toEqual(show);
  });

  it('2.3 mark and prop edits apply immutably', () => {
    let state = fromShow(show);
    const before = toShow(state);

    state = applied(state, {
      type: 'add-mark',
      id: 'h',
      label: 'H',
      name: 'Up centre left',
      position: { x: 720, y: 220 },
    });
    state = applied(state, { type: 'rename-mark', id: 'h', label: 'H2', name: 'Up centre-left' });
    state = applied(state, { type: 'add-prop', id: 'crate', name: 'Packing crate', presetMarkId: 'h' });
    state = applied(state, { type: 'rename-prop', id: 'crate', name: 'Wooden packing crate' });
    state = applied(state, { type: 'set-preset', id: 'crate', presetMarkId: 'pt-sr' });
    state = applied(state, { type: 'remove-prop', id: 'crate' });
    state = applied(state, { type: 'remove-mark', id: 'h' });
    state = applied(state, { type: 'set-title', title: 'The Keeper of Wren Halt (revised)' });

    const edited = toShow(state);
    expect(edited.title).toBe('The Keeper of Wren Halt (revised)');
    expect(edited.marks).toEqual(show.marks);
    expect(edited.props).toEqual(show.props);
    expect(toShow(fromShow(show))).toEqual(before);
  });

  it('renaming a show to its current title is a no-op and keeps the show', () => {
    const state = fromShow(show);
    const result = applyEdit(state, { type: 'set-title', title: show.title });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.show).toBe(state.show);
    expect(toShow(result.state).title).toBe(show.title);
  });

  it('2.3 a prop preset that does not resolve is refused', () => {
    const added = applyEdit(fromShow(show), { type: 'add-prop', id: 'crate', name: 'Packing crate', presetMarkId: 'nowhere' });
    expect(added.ok).toBe(false);
    if (!added.ok) expect(added.reason).toContain('nowhere');

    const preset = applyEdit(fromShow(show), { type: 'set-preset', id: 'suitcase', presetMarkId: 'nowhere' });
    expect(preset.ok).toBe(false);
    if (!preset.ok) expect(preset.reason).toContain('nowhere');
  });

  it('refuses a preset that would make the first move a no-op', () => {
    const result = applyEdit(fromShow(show), { type: 'set-preset', id: 'suitcase', presetMarkId: 'd' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('shift-1');
  });

  it('scopes timeline validation to the edited prop chain', () => {
    const invalidShow: Show = {
      ...show,
      cues: show.cues.map((cue) =>
        cue.id === 'shift-2'
          ? {
              ...cue,
              moves: cue.moves.map((move) => (move.id === 's2-lantern' ? { ...move, toMarkId: 'e' } : move)),
            }
          : cue,
      ),
    };

    const unrelatedPreset = applyEdit(fromShow(invalidShow), { type: 'set-preset', id: 'suitcase', presetMarkId: 'a' });
    expect(unrelatedPreset.ok).toBe(true);

    const withEmptyCue: Show = {
      ...invalidShow,
      cues: [...invalidShow.cues, { id: 'cue-empty', label: 'Empty cue', standby: 'No moves', moves: [] }],
    };
    const removedEmptyCue = applyEdit(fromShow(withEmptyCue), { type: 'remove-cue', id: 'cue-empty' });
    expect(removedEmptyCue.ok).toBe(true);
  });

  it('3.1 nextId and add edits are deterministic: the same edits give the same show', () => {
    const build = (): EditorState => {
      let state = fromShow(show);
      const roleId = nextId('role', toShow(state).roles.map((role) => role.id));
      state = applied(state, { type: 'add-role', id: roleId, name: 'Swing crew' });
      const cueId = nextId('cue', toShow(state).cues.map((cue) => cue.id));
      state = applied(state, { type: 'add-cue', id: cueId, label: 'Shift 4: reset', standby: 'After the final image.' });
      const moveIds = toShow(state).cues.flatMap((cue) => cue.moves.map((move) => move.id));
      const moveId = nextId('move', moveIds);
      state = applied(state, {
        type: 'add-move',
        cueId,
        move: { id: moveId, roleId, propId: 'stool', toMarkId: 'd', note: 'Reset for the next rehearsal.' },
      });
      return state;
    };

    const first = build();
    const second = build();
    expect(toShow(first)).toEqual(toShow(second));
    expect(toShow(first).roles.at(-1)).toEqual({ id: 'role-1', name: 'Swing crew' });
    expect(toShow(first).cues.at(-1)?.id).toBe('cue-1');
    expect(toShow(first).cues.at(-1)?.moves).toEqual([
      { id: 'move-1', roleId: 'role-1', propId: 'stool', toMarkId: 'd', note: 'Reset for the next rehearsal.' },
    ]);
  });

  it('3.1 role, cue and move edits refuse dangling or duplicate references', () => {
    const duplicateRole = applyEdit(fromShow(show), { type: 'add-role', id: 'deck-left', name: 'Duplicate' });
    expect(duplicateRole.ok).toBe(false);

    const usedRole = applyEdit(fromShow(show), { type: 'remove-role', id: 'deck-left' });
    expect(usedRole.ok).toBe(false);
    if (!usedRole.ok) expect(usedRole.reason).toContain('s1-suitcase');

    const missingCue = applyEdit(fromShow(show), {
      type: 'add-move',
      cueId: 'missing-cue',
      move: { id: 'move-x', roleId: 'deck-left', propId: 'stool', toMarkId: 'd' },
    });
    expect(missingCue.ok).toBe(false);

    const duplicateMove = applyEdit(fromShow(show), {
      type: 'add-move',
      cueId: 'shift-2',
      move: { id: 's1-suitcase', roleId: 'deck-left', propId: 'stool', toMarkId: 'd' },
    });
    expect(duplicateMove.ok).toBe(false);

    const missingTarget = applyEdit(fromShow(show), { type: 'set-move-target', id: 's1-suitcase', toMarkId: 'nowhere' });
    expect(missingTarget.ok).toBe(false);

    const cascadeNoOp = applyEdit(fromShow(show), { type: 'set-move-target', id: 's1-suitcase', toMarkId: 'e' });
    expect(cascadeNoOp.ok).toBe(false);
    if (!cascadeNoOp.ok) expect(cascadeNoOp.reason).toContain('shift-3');
  });
});

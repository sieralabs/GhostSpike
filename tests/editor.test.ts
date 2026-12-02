// Editor round trip. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 2, 3 and 8 turn them into
// tests against the sample show.
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { applyEdit, fromShow, toShow } from '../src/editor';
import type { EditorState, Edit } from '../src/editor';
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

  it.todo('9.1 serializeShow then parseShowJson returns a show equal to the original');
  it.todo('3.2 changing one move target changes that move and nothing else, and survives the round trip');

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

  it('2.3 a prop preset that does not resolve is refused', () => {
    const added = applyEdit(fromShow(show), { type: 'add-prop', id: 'crate', name: 'Packing crate', presetMarkId: 'nowhere' });
    expect(added.ok).toBe(false);
    if (!added.ok) expect(added.reason).toContain('nowhere');

    const preset = applyEdit(fromShow(show), { type: 'set-preset', id: 'suitcase', presetMarkId: 'nowhere' });
    expect(preset.ok).toBe(false);
    if (!preset.ok) expect(preset.reason).toContain('nowhere');
  });

  it.todo('3.1 nextId and add edits are deterministic: the same edits give the same show');
});

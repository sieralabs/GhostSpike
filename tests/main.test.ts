import { describe, expect, it } from 'vitest';
import type { Edit } from '../src/editor';
import { submitMoveEdit, submitPropEdit } from '../src/main';

function harness(dispatchResult: (edit: Edit) => boolean) {
  const edits: Edit[] = [];
  const dispatch = (edit: Edit): boolean => {
    edits.push(edit);
    return dispatchResult(edit);
  };
  const targetControl = { name: 'target' };
  const noteControl = { name: 'note' };
  const dirtyControls = new Set<object>([targetControl, noteControl]);
  return { edits, dispatch, dirtyControls, targetControl, noteControl };
}

describe('move editor form submission', () => {
  it('keeps the pending target and note dirty when retargeting is refused', () => {
    const { edits, dispatch, dirtyControls, targetControl, noteControl } = harness(() => false);

    submitMoveEdit({
      moveId: 's1-suitcase',
      currentTargetMarkId: 'd',
      toMarkId: 'pt-sl',
      note: 'Pending note',
      dispatch,
      dirtyControls,
      targetControl,
      noteControl,
    });

    expect(edits).toEqual([{ type: 'set-move-target', id: 's1-suitcase', toMarkId: 'pt-sl' }]);
    expect(dirtyControls.has(targetControl)).toBe(true);
    expect(dirtyControls.has(noteControl)).toBe(true);
  });

  it('saves a note-only edit without dispatching a retarget', () => {
    const { edits, dispatch, dirtyControls, targetControl, noteControl } = harness(() => true);

    submitMoveEdit({
      moveId: 's1-suitcase',
      currentTargetMarkId: 'd',
      toMarkId: 'd',
      note: 'Note only',
      dispatch,
      dirtyControls,
      targetControl,
      noteControl,
    });

    expect(edits).toEqual([{ type: 'set-move-note', id: 's1-suitcase', note: 'Note only' }]);
    expect(dirtyControls.has(targetControl)).toBe(false);
    expect(dirtyControls.has(noteControl)).toBe(false);
  });
});

describe('prop editor form submission', () => {
  function propHarness(options: { readonly valid?: boolean; readonly dispatchResult?: (edit: Edit) => boolean } = {}) {
    const edits: Edit[] = [];
    const validated: Edit[][] = [];
    const dispatch = (edit: Edit): boolean => {
      edits.push(edit);
      return options.dispatchResult?.(edit) ?? true;
    };
    const validate = (sequence: readonly Edit[]): boolean => {
      validated.push([...sequence]);
      return options.valid ?? true;
    };
    const nameControl = { name: 'prop-name' };
    const presetControl = { name: 'preset' };
    const dirtyControls = new Set<object>([nameControl, presetControl]);
    return { edits, validated, dispatch, validate, dirtyControls, nameControl, presetControl };
  }

  it('does not commit a rename when the requested preset is invalid', () => {
    const { edits, validated, dispatch, validate, dirtyControls, nameControl, presetControl } = propHarness({ valid: false });

    submitPropEdit({
      propId: 'suitcase',
      currentPresetMarkId: 'pt-sl',
      name: 'Renamed suitcase',
      presetMarkId: 'e',
      validate,
      dispatch,
      dirtyControls,
      nameControl,
      presetControl,
    });

    expect(validated).toEqual([
      [
        { type: 'rename-prop', id: 'suitcase', name: 'Renamed suitcase' },
        { type: 'set-preset', id: 'suitcase', presetMarkId: 'e' },
      ],
    ]);
    expect(edits).toEqual([]);
    expect(dirtyControls.has(nameControl)).toBe(true);
    expect(dirtyControls.has(presetControl)).toBe(true);
  });

  it('skips an unchanged preset while saving a prop rename', () => {
    const { edits, validated, dispatch, validate, dirtyControls, nameControl, presetControl } = propHarness();

    submitPropEdit({
      propId: 'suitcase',
      currentPresetMarkId: 'pt-sl',
      name: 'Renamed suitcase',
      presetMarkId: 'pt-sl',
      validate,
      dispatch,
      dirtyControls,
      nameControl,
      presetControl,
    });

    expect(validated).toEqual([[{ type: 'rename-prop', id: 'suitcase', name: 'Renamed suitcase' }]]);
    expect(edits).toEqual([{ type: 'rename-prop', id: 'suitcase', name: 'Renamed suitcase' }]);
    expect(dirtyControls.has(nameControl)).toBe(false);
    expect(dirtyControls.has(presetControl)).toBe(false);
  });

  it('keeps the preset dirty if the preset commit fails after a rename', () => {
    const { edits, dispatch, validate, dirtyControls, nameControl, presetControl } = propHarness({
      dispatchResult: (edit) => edit.type !== 'set-preset',
    });

    submitPropEdit({
      propId: 'suitcase',
      currentPresetMarkId: 'pt-sl',
      name: 'Renamed suitcase',
      presetMarkId: 'e',
      validate,
      dispatch,
      dirtyControls,
      nameControl,
      presetControl,
    });

    expect(edits).toEqual([
      { type: 'rename-prop', id: 'suitcase', name: 'Renamed suitcase' },
      { type: 'set-preset', id: 'suitcase', presetMarkId: 'e' },
    ]);
    expect(dirtyControls.has(nameControl)).toBe(false);
    expect(dirtyControls.has(presetControl)).toBe(true);
  });
});

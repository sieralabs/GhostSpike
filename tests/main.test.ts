import { describe, expect, it } from 'vitest';
import type { Edit } from '../src/editor';
import { submitMoveEdit } from '../src/main';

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

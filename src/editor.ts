/**
 * editor.ts: what the stage manager builds, as pure state transitions.
 *
 * Contract:
 * - EditorState is the draft Show plus editor-only selection. It never holds
 *   rehearsal or scoring data, so editing cannot rewrite a rehearsal result.
 * - applyEdit(state, edit) returns a new state and never mutates its input.
 *   An edit that would leave a dangling reference (a move pointing at a
 *   removed mark, say) is refused with a reason instead of being applied.
 * - IDs for new items come from the caller or from nextId(); the editor never
 *   generates random IDs, so the same edits always produce the same show.
 * - Round trip: toShow(fromShow(show)) deep-equals show, and so does
 *   serializeShow then parseShowJson (tests/editor.test.ts).
 * - Pure: imports only schema.ts. Pointer and form input are handled in
 *   stage.ts and main.ts and arrive here as Edit values.
 */

import { notImplemented } from './schema';
import type { CueId, MarkId, Move, MoveId, Point, PropId, RoleId, Show } from './schema';

export type Selection =
  | { readonly kind: 'none' }
  | { readonly kind: 'mark'; readonly id: MarkId }
  | { readonly kind: 'prop'; readonly id: PropId }
  | { readonly kind: 'cue'; readonly id: CueId }
  | { readonly kind: 'move'; readonly id: MoveId };

export interface EditorState {
  readonly show: Show;
  readonly selection: Selection;
}

/** Every change the editor accepts. Packets 2 and 3 may add variants. */
export type Edit =
  | { readonly type: 'set-title'; readonly title: string }
  | { readonly type: 'add-mark'; readonly id: MarkId; readonly label: string; readonly name: string; readonly position: Point }
  | { readonly type: 'move-mark'; readonly id: MarkId; readonly position: Point }
  | { readonly type: 'rename-mark'; readonly id: MarkId; readonly label: string; readonly name: string }
  | { readonly type: 'remove-mark'; readonly id: MarkId }
  | { readonly type: 'add-prop'; readonly id: PropId; readonly name: string; readonly presetMarkId: MarkId }
  | { readonly type: 'rename-prop'; readonly id: PropId; readonly name: string }
  | { readonly type: 'set-preset'; readonly id: PropId; readonly presetMarkId: MarkId }
  | { readonly type: 'remove-prop'; readonly id: PropId }
  | { readonly type: 'add-role'; readonly id: RoleId; readonly name: string }
  | { readonly type: 'rename-role'; readonly id: RoleId; readonly name: string }
  | { readonly type: 'remove-role'; readonly id: RoleId }
  | { readonly type: 'add-cue'; readonly id: CueId; readonly label: string; readonly standby: string }
  | { readonly type: 'edit-cue'; readonly id: CueId; readonly label: string; readonly standby: string }
  | { readonly type: 'remove-cue'; readonly id: CueId }
  | { readonly type: 'add-move'; readonly cueId: CueId; readonly move: Move }
  | { readonly type: 'set-move-target'; readonly id: MoveId; readonly toMarkId: MarkId }
  | { readonly type: 'set-move-note'; readonly id: MoveId; readonly note: string }
  | { readonly type: 'remove-move'; readonly id: MoveId }
  | { readonly type: 'select'; readonly selection: Selection };

export type EditResult =
  | { readonly ok: true; readonly state: EditorState }
  | { readonly ok: false; readonly reason: string };

function ok(state: EditorState): EditResult {
  return { ok: true, state };
}

function refuse(reason: string): EditResult {
  return { ok: false, reason };
}

function hasId(items: readonly { readonly id: string }[], id: string): boolean {
  return items.some((item) => item.id === id);
}

function finitePosition(position: Point): boolean {
  return Number.isFinite(position.x) && Number.isFinite(position.y);
}

function replaceItem<T extends { readonly id: string }>(
  items: readonly T[],
  id: string,
  update: (item: T) => T,
): readonly T[] | null {
  let found = false;
  const next = items.map((item) => {
    if (item.id !== id) return item;
    found = true;
    return update(item);
  });
  return found ? next : null;
}

function removeItem<T extends { readonly id: string }>(items: readonly T[], id: string): readonly T[] | null {
  if (!hasId(items, id)) return null;
  return items.filter((item) => item.id !== id);
}

function clearRemovedSelection(selection: Selection, kind: 'mark' | 'prop', id: string): Selection {
  return selection.kind === kind && selection.id === id ? { kind: 'none' } : selection;
}

function markUses(show: Show, markId: MarkId): string[] {
  const presetUses = show.props
    .filter((prop) => prop.presetMarkId === markId)
    .map((prop) => `preset of prop ${JSON.stringify(prop.id)}`);
  const moveUses = show.cues.flatMap((cue) =>
    cue.moves.filter((move) => move.toMarkId === markId).map((move) => `move ${JSON.stringify(move.id)}`),
  );
  return [...presetUses, ...moveUses];
}

function propUses(show: Show, propId: PropId): string[] {
  return show.cues.flatMap((cue) =>
    cue.moves.filter((move) => move.propId === propId).map((move) => `move ${JSON.stringify(move.id)}`),
  );
}

function selectionExists(show: Show, selection: Selection): boolean {
  switch (selection.kind) {
    case 'none':
      return true;
    case 'mark':
      return hasId(show.marks, selection.id);
    case 'prop':
      return hasId(show.props, selection.id);
    case 'cue':
      return hasId(show.cues, selection.id);
    case 'move':
      return show.cues.some((cue) => cue.moves.some((move) => move.id === selection.id));
  }
}

/** Packet 2. */
export function fromShow(show: Show): EditorState {
  return { show, selection: { kind: 'none' } };
}

/** Packet 2. */
export function toShow(state: EditorState): Show {
  return state.show;
}

/** Marks and props: packet 2. Roles, cues and moves: packet 3. */
export function applyEdit(state: EditorState, edit: Edit): EditResult {
  const { show } = state;

  switch (edit.type) {
    case 'set-title':
      return ok({ ...state, show: { ...show, title: edit.title } });

    case 'add-mark': {
      if (hasId(show.marks, edit.id)) return refuse(`mark ID ${JSON.stringify(edit.id)} is already used`);
      if (!finitePosition(edit.position)) return refuse('mark position must use finite numbers');
      return ok({
        ...state,
        show: {
          ...show,
          marks: [...show.marks, { id: edit.id, label: edit.label, name: edit.name, position: edit.position }],
        },
      });
    }

    case 'move-mark': {
      if (!finitePosition(edit.position)) return refuse('mark position must use finite numbers');
      const marks = replaceItem(show.marks, edit.id, (mark) => ({ ...mark, position: edit.position }));
      if (!marks) return refuse(`unknown mark ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, marks } });
    }

    case 'rename-mark': {
      const marks = replaceItem(show.marks, edit.id, (mark) => ({ ...mark, label: edit.label, name: edit.name }));
      if (!marks) return refuse(`unknown mark ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, marks } });
    }

    case 'remove-mark': {
      if (!hasId(show.marks, edit.id)) return refuse(`unknown mark ${JSON.stringify(edit.id)}`);
      const uses = markUses(show, edit.id);
      if (uses.length > 0) {
        return refuse(`mark ${JSON.stringify(edit.id)} is still used by ${uses.join(', ')}`);
      }
      const marks = removeItem(show.marks, edit.id);
      if (!marks) return refuse(`unknown mark ${JSON.stringify(edit.id)}`);
      return ok({
        ...state,
        selection: clearRemovedSelection(state.selection, 'mark', edit.id),
        show: { ...show, marks },
      });
    }

    case 'add-prop': {
      if (hasId(show.props, edit.id)) return refuse(`prop ID ${JSON.stringify(edit.id)} is already used`);
      if (!hasId(show.marks, edit.presetMarkId)) {
        return refuse(`preset mark ${JSON.stringify(edit.presetMarkId)} does not exist`);
      }
      return ok({
        ...state,
        show: {
          ...show,
          props: [...show.props, { id: edit.id, name: edit.name, presetMarkId: edit.presetMarkId }],
        },
      });
    }

    case 'rename-prop': {
      const props = replaceItem(show.props, edit.id, (prop) => ({ ...prop, name: edit.name }));
      if (!props) return refuse(`unknown prop ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, props } });
    }

    case 'set-preset': {
      if (!hasId(show.props, edit.id)) return refuse(`unknown prop ${JSON.stringify(edit.id)}`);
      if (!hasId(show.marks, edit.presetMarkId)) {
        return refuse(`preset mark ${JSON.stringify(edit.presetMarkId)} does not exist`);
      }
      const props = replaceItem(show.props, edit.id, (prop) => ({ ...prop, presetMarkId: edit.presetMarkId }));
      if (!props) return refuse(`unknown prop ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, props } });
    }

    case 'remove-prop': {
      if (!hasId(show.props, edit.id)) return refuse(`unknown prop ${JSON.stringify(edit.id)}`);
      const uses = propUses(show, edit.id);
      if (uses.length > 0) {
        return refuse(`prop ${JSON.stringify(edit.id)} is still used by ${uses.join(', ')}`);
      }
      const props = removeItem(show.props, edit.id);
      if (!props) return refuse(`unknown prop ${JSON.stringify(edit.id)}`);
      return ok({
        ...state,
        selection: clearRemovedSelection(state.selection, 'prop', edit.id),
        show: { ...show, props },
      });
    }

    case 'select': {
      if (!selectionExists(show, edit.selection)) {
        return refuse(`selection ${JSON.stringify(edit.selection)} does not exist in the show`);
      }
      return ok({ ...state, selection: edit.selection });
    }

    case 'add-role':
    case 'rename-role':
    case 'remove-role':
    case 'add-cue':
    case 'edit-cue':
    case 'remove-cue':
    case 'add-move':
    case 'set-move-target':
    case 'set-move-note':
    case 'remove-move':
      return notImplemented(`applyEdit ${edit.type}`, 3);
  }
}

/** Deterministic next free ID, e.g. nextId('mark', ['mark-1']) === 'mark-2'. Packet 2. */
export function nextId(prefix: string, taken: readonly string[]): string {
  const ids = new Set(taken);
  let index = 1;
  while (ids.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

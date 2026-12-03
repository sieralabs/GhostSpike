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

import { positionsBefore } from './schema';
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

function clearRemovedSelection(selection: Selection, kind: 'mark' | 'prop' | 'cue' | 'move', id: string): Selection {
  return selection.kind === kind && selection.id === id ? { kind: 'none' } : selection;
}

function clearCueSelection(selection: Selection, cueId: CueId, moveIds: readonly MoveId[]): Selection {
  if (selection.kind === 'cue' && selection.id === cueId) return { kind: 'none' };
  if (selection.kind === 'move' && moveIds.includes(selection.id)) return { kind: 'none' };
  return selection;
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

function roleUses(show: Show, roleId: RoleId): string[] {
  return show.cues.flatMap((cue) =>
    cue.moves.filter((move) => move.roleId === roleId).map((move) => `move ${JSON.stringify(move.id)}`),
  );
}

function allMoves(show: Show): readonly Move[] {
  return show.cues.flatMap((cue) => cue.moves);
}

interface MoveLocation {
  readonly cueIndex: number;
  readonly moveIndex: number;
  readonly cue: Show['cues'][number];
  readonly move: Move;
}

function findMove(show: Show, moveId: MoveId): MoveLocation | null {
  for (const [cueIndex, cue] of show.cues.entries()) {
    const moveIndex = cue.moves.findIndex((move) => move.id === moveId);
    const move = cue.moves.find((item) => item.id === moveId);
    if (moveIndex !== -1 && move) return { cueIndex, moveIndex, cue, move };
  }
  return null;
}

function replaceMove(show: Show, moveId: MoveId, update: (move: Move) => Move): Show['cues'] | null {
  const location = findMove(show, moveId);
  if (!location) return null;
  return show.cues.map((cue, cueIndex) => {
    if (cueIndex !== location.cueIndex) return cue;
    return {
      ...cue,
      moves: cue.moves.map((move, moveIndex) => (moveIndex === location.moveIndex ? update(move) : move)),
    };
  });
}

function moveOriginRefusal(show: Show, cueId: CueId, propId: PropId, toMarkId: MarkId): string | null {
  if (positionsBefore(show, cueId).get(propId) === toMarkId) {
    return `prop ${JSON.stringify(propId)} already stands on mark ${JSON.stringify(toMarkId)} before cue ${JSON.stringify(cueId)}`;
  }
  return null;
}

function timelineViolations(show: Show, propIds: readonly PropId[]): string[] {
  const scoped = new Set(propIds);
  const violations: string[] = [];
  for (const cue of show.cues) {
    const before = positionsBefore(show, cue.id);
    for (const move of cue.moves) {
      if (!scoped.has(move.propId)) continue;
      if (before.get(move.propId) === move.toMarkId) {
        violations.push(`prop ${JSON.stringify(move.propId)} already stands on mark ${JSON.stringify(move.toMarkId)} before cue ${JSON.stringify(cue.id)}`);
      }
    }
  }
  return violations;
}

function timelineRefusal(show: Show, nextShow: Show, propIds: readonly PropId[]): string | null {
  const before = new Set(timelineViolations(show, propIds));
  return timelineViolations(nextShow, propIds).find((violation) => !before.has(violation)) ?? null;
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
      if (show.title === edit.title) return ok(state);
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
      const nextShow = { ...show, props };
      const invalidTimeline = timelineRefusal(show, nextShow, [edit.id]);
      if (invalidTimeline) return refuse(invalidTimeline);
      return ok({ ...state, show: nextShow });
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

    case 'add-role': {
      if (hasId(show.roles, edit.id)) return refuse(`role ID ${JSON.stringify(edit.id)} is already used`);
      return ok({
        ...state,
        show: { ...show, roles: [...show.roles, { id: edit.id, name: edit.name }] },
      });
    }

    case 'rename-role': {
      const roles = replaceItem(show.roles, edit.id, (role) => ({ ...role, name: edit.name }));
      if (!roles) return refuse(`unknown role ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, roles } });
    }

    case 'remove-role': {
      if (!hasId(show.roles, edit.id)) return refuse(`unknown role ${JSON.stringify(edit.id)}`);
      const uses = roleUses(show, edit.id);
      if (uses.length > 0) return refuse(`role ${JSON.stringify(edit.id)} is still used by ${uses.join(', ')}`);
      const roles = removeItem(show.roles, edit.id);
      if (!roles) return refuse(`unknown role ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, roles } });
    }

    case 'add-cue': {
      if (hasId(show.cues, edit.id)) return refuse(`cue ID ${JSON.stringify(edit.id)} is already used`);
      return ok({
        ...state,
        show: {
          ...show,
          cues: [...show.cues, { id: edit.id, label: edit.label, standby: edit.standby, moves: [] }],
        },
      });
    }

    case 'edit-cue': {
      const cues = replaceItem(show.cues, edit.id, (cue) => ({ ...cue, label: edit.label, standby: edit.standby }));
      if (!cues) return refuse(`unknown cue ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, cues } });
    }

    case 'remove-cue': {
      const cue = show.cues.find((item) => item.id === edit.id);
      if (!cue) return refuse(`unknown cue ${JSON.stringify(edit.id)}`);
      const nextShow = { ...show, cues: show.cues.filter((item) => item.id !== edit.id) };
      const invalidTimeline = timelineRefusal(show, nextShow, cue.moves.map((move) => move.propId));
      if (invalidTimeline) return refuse(invalidTimeline);
      return ok({
        ...state,
        selection: clearCueSelection(state.selection, cue.id, cue.moves.map((move) => move.id)),
        show: nextShow,
      });
    }

    case 'add-move': {
      const cue = show.cues.find((item) => item.id === edit.cueId);
      if (!cue) return refuse(`unknown cue ${JSON.stringify(edit.cueId)}`);
      if (allMoves(show).some((move) => move.id === edit.move.id)) {
        return refuse(`move ID ${JSON.stringify(edit.move.id)} is already used`);
      }
      if (!hasId(show.roles, edit.move.roleId)) return refuse(`role ${JSON.stringify(edit.move.roleId)} does not exist`);
      if (!hasId(show.props, edit.move.propId)) return refuse(`prop ${JSON.stringify(edit.move.propId)} does not exist`);
      if (!hasId(show.marks, edit.move.toMarkId)) return refuse(`target mark ${JSON.stringify(edit.move.toMarkId)} does not exist`);
      if (cue.moves.some((move) => move.propId === edit.move.propId)) {
        return refuse(`prop ${JSON.stringify(edit.move.propId)} already has a move in cue ${JSON.stringify(edit.cueId)}`);
      }
      const originRefusal = moveOriginRefusal(show, edit.cueId, edit.move.propId, edit.move.toMarkId);
      if (originRefusal) return refuse(originRefusal);
      const nextShow = {
        ...show,
        cues: show.cues.map((item) => (item.id === edit.cueId ? { ...item, moves: [...item.moves, edit.move] } : item)),
      };
      const invalidTimeline = timelineRefusal(show, nextShow, [edit.move.propId]);
      if (invalidTimeline) return refuse(invalidTimeline);
      return ok({ ...state, show: nextShow });
    }

    case 'set-move-target': {
      const location = findMove(show, edit.id);
      if (!location) return refuse(`unknown move ${JSON.stringify(edit.id)}`);
      if (!hasId(show.marks, edit.toMarkId)) return refuse(`target mark ${JSON.stringify(edit.toMarkId)} does not exist`);
      const originRefusal = moveOriginRefusal(show, location.cue.id, location.move.propId, edit.toMarkId);
      if (originRefusal) return refuse(originRefusal);
      const cues = replaceMove(show, edit.id, (move) => ({ ...move, toMarkId: edit.toMarkId }));
      if (!cues) return refuse(`unknown move ${JSON.stringify(edit.id)}`);
      const nextShow = { ...show, cues };
      const invalidTimeline = timelineRefusal(show, nextShow, [location.move.propId]);
      if (invalidTimeline) return refuse(invalidTimeline);
      return ok({ ...state, show: nextShow });
    }

    case 'set-move-note': {
      const cues = replaceMove(show, edit.id, (move) => {
        if (edit.note === '') {
          return { id: move.id, roleId: move.roleId, propId: move.propId, toMarkId: move.toMarkId };
        }
        return { ...move, note: edit.note };
      });
      if (!cues) return refuse(`unknown move ${JSON.stringify(edit.id)}`);
      return ok({ ...state, show: { ...show, cues } });
    }

    case 'remove-move': {
      const location = findMove(show, edit.id);
      if (!location) return refuse(`unknown move ${JSON.stringify(edit.id)}`);
      const nextShow = {
        ...show,
        cues: show.cues.map((cue, cueIndex) =>
          cueIndex === location.cueIndex ? { ...cue, moves: cue.moves.filter((move) => move.id !== edit.id) } : cue,
        ),
      };
      const invalidTimeline = timelineRefusal(show, nextShow, [location.move.propId]);
      if (invalidTimeline) return refuse(invalidTimeline);
      return ok({
        ...state,
        selection: clearRemovedSelection(state.selection, 'move', edit.id),
        show: nextShow,
      });
    }
  }
}

/** Deterministic next free ID, e.g. nextId('mark', ['mark-1']) === 'mark-2'. Packet 2. */
export function nextId(prefix: string, taken: readonly string[]): string {
  const ids = new Set(taken);
  let index = 1;
  while (ids.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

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

/** Packet 2. */
export function fromShow(show: Show): EditorState {
  return notImplemented('fromShow', 2);
}

/** Packet 2. */
export function toShow(state: EditorState): Show {
  return notImplemented('toShow', 2);
}

/** Marks and props: packet 2. Roles, cues and moves: packet 3. */
export function applyEdit(state: EditorState, edit: Edit): EditResult {
  return notImplemented('applyEdit', 2);
}

/** Deterministic next free ID, e.g. nextId('mark', ['mark-1']) === 'mark-2'. Packet 2. */
export function nextId(prefix: string, taken: readonly string[]): string {
  return notImplemented('nextId', 2);
}

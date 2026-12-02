/**
 * stage.ts: draws the ground plan in SVG and turns input on it into intents.
 *
 * Contract:
 * - renderStage(svg, view, mode) draws marks, props, ghosts, correction
 *   trails and the blackout from a StageView. It keeps no state of its own;
 *   call it again with a new view to redraw.
 * - Every rehearsal intent carries IDs only ("pick up the suitcase", "set it
 *   on mark d"). A placement is the mark element the user activates, by
 *   pointer or keyboard. Nothing snaps to the nearest mark, so visual
 *   proximity can never choose an answer.
 * - Pointer and keyboard produce the same intents. DisplayMode (dark or
 *   bright blackout, motion or reduced motion) changes painting only.
 * - Show text is written with textContent, never parsed as HTML: an
 *   imported show file is untrusted input.
 * - Reads Mark.position to draw and never judges. Imports schema.ts and the
 *   Ghost type from score.ts.
 */

import { notImplemented } from './schema';
import type { MarkId, Placement, Point, PropId, Show } from './schema';
import type { Ghost } from './score';

export interface DisplayMode {
  /** Paints the blackout as a bright, high-contrast stage. Answers stay hidden. */
  readonly bright: boolean;
  /** Replaces movement with instant steps. */
  readonly reducedMotion: boolean;
}

export interface StageView {
  readonly show: Show;
  readonly lights: 'up' | 'blackout';
  /** Where each prop is drawn. */
  readonly positions: readonly Placement[];
  /** Targets to highlight now. Always empty in a blackout. */
  readonly revealedTargets: readonly Placement[];
  /** Derived by score.ts for the latest attempt; empty until lights up. */
  readonly ghosts: readonly Ghost[];
  readonly selectedPropId: PropId | null;
  /** True in the editor: marks can be added and dragged. */
  readonly editable: boolean;
}

export type StageIntent =
  | { readonly type: 'pick-prop'; readonly propId: PropId }
  | { readonly type: 'set-on-mark'; readonly markId: MarkId }
  /** Editor only: authoring a mark's drawing position, never an answer. */
  | { readonly type: 'move-mark'; readonly markId: MarkId; readonly position: Point }
  | { readonly type: 'add-mark'; readonly position: Point };

/** Packet 2 (marks and props), packet 6 (ghosts and trails), packet 7 (modes). */
export function renderStage(svg: SVGSVGElement, view: StageView, mode: DisplayMode): void {
  notImplemented('renderStage', 2);
}

/** Wires pointer and keyboard on the stage; returns an unbind function. Packets 2 and 7. */
export function bindStageInput(svg: SVGSVGElement, onIntent: (intent: StageIntent) => void): () => void {
  return notImplemented('bindStageInput', 2);
}

/** Keyboard shortcut mapping, e.g. the key "D" sets the picked prop on mark D. Packet 7. */
export function intentForKey(key: string, view: StageView): StageIntent | null {
  return notImplemented('intentForKey', 7);
}

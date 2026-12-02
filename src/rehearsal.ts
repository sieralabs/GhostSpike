/**
 * rehearsal.ts: one substitute's run through their crew track.
 *
 * Contract:
 * - RehearsalState is the phase machine
 *     choose-track -> preview (each move shown once, lights up)
 *     -> blackout -> lights-up -> (retry -> blackout -> lights-up)*
 *     -> next cue ... -> complete
 *   It holds a snapshot of the show, the chosen role, the cue in play and the
 *   current Attempt. It holds no verdicts; scoring state lives in score.ts.
 * - step(state, action) is pure and total. An action that does not fit the
 *   current phase returns the state unchanged.
 * - The lights-up action carries the IDs of the moves score.ts found not
 *   correct. A retry asks for exactly those moves: their props go back to
 *   where they stood before the cue, every other prop stays put, and only
 *   the asked props can be placed.
 * - sceneOf(state) lists what may be drawn now. During a blackout it
 *   reveals no targets, so hidden answers are absent from the page rather
 *   than covered by styling; marks, props and controls stay listed.
 * - Pure: imports only schema.ts. Display and input modes never reach this
 *   module, so they cannot change a result.
 */

import { notImplemented } from './schema';
import type { Attempt, MarkId, MoveId, Placement, PropId, RoleId, Show } from './schema';

export type RehearsalState =
  | { readonly phase: 'choose-track'; readonly show: Show }
  | { readonly phase: 'preview'; readonly show: Show; readonly roleId: RoleId; readonly step: number }
  | {
      readonly phase: 'blackout';
      readonly show: Show;
      readonly roleId: RoleId;
      readonly cueIndex: number;
      readonly attempt: Attempt;
    }
  | {
      readonly phase: 'lights-up';
      readonly show: Show;
      readonly roleId: RoleId;
      readonly cueIndex: number;
      readonly attempt: Attempt;
      readonly missedMoveIds: readonly MoveId[];
    }
  | { readonly phase: 'complete'; readonly show: Show; readonly roleId: RoleId };

export type RehearsalAction =
  | { readonly type: 'choose-track'; readonly roleId: RoleId }
  /** Advances the one-time preview; after the track's last move the first blackout starts. */
  | { readonly type: 'preview-next' }
  | { readonly type: 'place'; readonly propId: PropId; readonly markId: MarkId }
  | { readonly type: 'lights-up'; readonly missedMoveIds: readonly MoveId[] }
  | { readonly type: 'retry' }
  | { readonly type: 'next-cue' }
  | { readonly type: 'restart' };

/** What the stage may show right now. */
export interface RehearsalScene {
  readonly lights: 'up' | 'blackout';
  /** Where every prop is drawn. */
  readonly positions: readonly Placement[];
  /** Targets that may be shown now (preview and lights-up). Always empty in a blackout. */
  readonly revealedTargets: readonly Placement[];
  /** Props the substitute may pick up now. */
  readonly movableProps: readonly PropId[];
}

/** Packet 4. */
export function startRehearsal(show: Show): RehearsalState {
  return notImplemented('startRehearsal', 4);
}

/** Packet 4. The caller scores the attempt with score.ts before dispatching lights-up. */
export function step(state: RehearsalState, action: RehearsalAction): RehearsalState {
  return notImplemented('step', 4);
}

/** Packet 4. */
export function sceneOf(state: RehearsalState): RehearsalScene {
  return notImplemented('sceneOf', 4);
}

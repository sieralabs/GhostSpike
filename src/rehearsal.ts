/**
 * rehearsal.ts: one substitute's run through their crew track.
 *
 * Contract:
 * - RehearsalState is the phase machine
 *     choose-track -> preview (the cue's moves for the track, shown once,
 *     lights up; moves of later cues are never shown except by the
 *     next-cue preview, which shows the next cue's moves before its
 *     blackout starts) -> blackout -> lights-up -> (retry -> blackout
 *     -> lights-up)* -> next cue ... -> complete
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

import { positionsAfter, positionsBefore } from './schema';
import type { Attempt, MarkId, MoveId, Placement, PropId, RoleId, Show } from './schema';

export type RehearsalState =
  | { readonly phase: 'choose-track'; readonly show: Show }
  | { readonly phase: 'preview'; readonly show: Show; readonly roleId: RoleId; readonly cueIndex: number; readonly step: number }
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
  /** Advances the preview of one cue; after its last move that cue's blackout starts. */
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

interface TrackMove {
  readonly cueIndex: number;
  readonly moveIndex: number;
  readonly move: Show['cues'][number]['moves'][number];
}

function presetPositions(show: Show): Map<PropId, MarkId> {
  return new Map(show.props.map((prop) => [prop.id, prop.presetMarkId]));
}

function orderedPlacements(show: Show, positions: ReadonlyMap<PropId, MarkId>): readonly Placement[] {
  return show.props.map((prop) => ({ propId: prop.id, markId: positions.get(prop.id) ?? prop.presetMarkId }));
}

function trackMoves(show: Show, roleId: RoleId): readonly TrackMove[] {
  return show.cues.flatMap((cue, cueIndex) =>
    cue.moves.flatMap((move, moveIndex) => (move.roleId === roleId ? [{ cueIndex, moveIndex, move }] : [])),
  );
}

/** The moves a cue preview shows: only that cue's moves for the track. */
function previewMoves(show: Show, roleId: RoleId, cueIndex: number): readonly TrackMove[] {
  return trackMoves(show, roleId).filter((item) => item.cueIndex === cueIndex);
}

/** How many moves the preview shows for a track in one cue. */
export function previewLength(show: Show, roleId: RoleId, cueIndex: number): number {
  return previewMoves(show, roleId, cueIndex).length;
}

function cueAt(show: Show, cueIndex: number): Show['cues'][number] | undefined {
  return show.cues[cueIndex];
}

function movesAskedInCue(cue: Show['cues'][number], roleId: RoleId): readonly MoveId[] {
  return cue.moves.filter((move) => move.roleId === roleId).map((move) => move.id);
}

function blackoutState(show: Show, roleId: RoleId, cueIndex: number, attemptNo: number, askedMoveIds: readonly MoveId[]): RehearsalState {
  const cue = cueAt(show, cueIndex);
  if (!cue) return { phase: 'complete', show, roleId };
  return {
    phase: 'blackout',
    show,
    roleId,
    cueIndex,
    attempt: {
      roleId,
      cueId: cue.id,
      attemptNo,
      askedMoveIds,
      placements: [],
    },
  };
}

function movableProps(state: Extract<RehearsalState, { readonly phase: 'blackout' }>): readonly PropId[] {
  if (state.attempt.attemptNo === 1) return state.show.props.map((prop) => prop.id);
  const cue = cueAt(state.show, state.cueIndex);
  if (!cue) return [];
  return state.attempt.askedMoveIds.flatMap((moveId) => {
    const move = cue.moves.find((item) => item.id === moveId);
    return move ? [move.propId] : [];
  });
}

function blackoutPositions(state: Extract<RehearsalState, { readonly phase: 'blackout' }>): Map<PropId, MarkId> {
  const cue = cueAt(state.show, state.cueIndex);
  if (!cue) return presetPositions(state.show);
  const before = positionsBefore(state.show, cue.id);
  const positions = new Map(state.attempt.attemptNo === 1 ? before : positionsAfter(state.show, cue.id));

  if (state.attempt.attemptNo > 1) {
    const asked = new Set(state.attempt.askedMoveIds);
    for (const move of cue.moves) {
      if (asked.has(move.id)) positions.set(move.propId, before.get(move.propId) ?? move.toMarkId);
    }
  }

  for (const placement of state.attempt.placements) {
    positions.set(placement.propId, placement.markId);
  }
  return positions;
}

function targetsForAskedMoves(state: Extract<RehearsalState, { readonly phase: 'blackout' | 'lights-up' }>): readonly Placement[] {
  const cue = cueAt(state.show, state.cueIndex);
  if (!cue) return [];
  return state.attempt.askedMoveIds.flatMap((moveId) => {
    const move = cue.moves.find((item) => item.id === moveId);
    return move ? [{ propId: move.propId, markId: move.toMarkId }] : [];
  });
}

/** Packet 4. */
export function startRehearsal(show: Show): RehearsalState {
  return { phase: 'choose-track', show };
}

/** Packet 4. The caller scores the attempt with score.ts before dispatching lights-up. */
export function step(state: RehearsalState, action: RehearsalAction): RehearsalState {
  switch (state.phase) {
    case 'choose-track': {
      if (action.type !== 'choose-track') return state;
      if (!state.show.roles.some((role) => role.id === action.roleId)) return state;
      return { phase: 'preview', show: state.show, roleId: action.roleId, cueIndex: 0, step: 0 };
    }

    case 'preview': {
      if (action.type !== 'preview-next') return state;
      const moves = previewMoves(state.show, state.roleId, state.cueIndex);
      if (moves.length === 0 || state.step >= moves.length - 1) {
        const cue = cueAt(state.show, state.cueIndex);
        if (!cue) return { phase: 'complete', show: state.show, roleId: state.roleId };
        return blackoutState(state.show, state.roleId, state.cueIndex, 1, movesAskedInCue(cue, state.roleId));
      }
      return { ...state, step: state.step + 1 };
    }

    case 'blackout': {
      if (action.type === 'place') {
        const propExists = state.show.props.some((prop) => prop.id === action.propId);
        const markExists = state.show.marks.some((mark) => mark.id === action.markId);
        if (!propExists || !markExists || !movableProps(state).includes(action.propId)) return state;
        const placements = [
          ...state.attempt.placements.filter((placement) => placement.propId !== action.propId),
          { propId: action.propId, markId: action.markId },
        ];
        return { ...state, attempt: { ...state.attempt, placements } };
      }
      if (action.type === 'lights-up') {
        return { ...state, phase: 'lights-up', missedMoveIds: action.missedMoveIds };
      }
      return state;
    }

    case 'lights-up': {
      if (action.type === 'retry' && state.missedMoveIds.length > 0) {
        return blackoutState(state.show, state.roleId, state.cueIndex, state.attempt.attemptNo + 1, state.missedMoveIds);
      }
      if (action.type === 'next-cue' && state.missedMoveIds.length === 0) {
        const nextIndex = state.cueIndex + 1;
        if (nextIndex >= state.show.cues.length) return { phase: 'complete', show: state.show, roleId: state.roleId };
        const cue = cueAt(state.show, nextIndex);
        if (!cue) return { phase: 'complete', show: state.show, roleId: state.roleId };
        if (previewMoves(state.show, state.roleId, nextIndex).length > 0) {
          return { phase: 'preview', show: state.show, roleId: state.roleId, cueIndex: nextIndex, step: 0 };
        }
        return blackoutState(state.show, state.roleId, nextIndex, 1, movesAskedInCue(cue, state.roleId));
      }
      return state;
    }

    case 'complete': {
      if (action.type !== 'restart') return state;
      return { phase: 'choose-track', show: state.show };
    }
  }
}

/** Packet 4. */
export function sceneOf(state: RehearsalState): RehearsalScene {
  switch (state.phase) {
    case 'choose-track':
      return { lights: 'up', positions: orderedPlacements(state.show, presetPositions(state.show)), revealedTargets: [], movableProps: [] };

    case 'preview': {
      const moves = previewMoves(state.show, state.roleId, state.cueIndex);
      const cue = cueAt(state.show, state.cueIndex);
      const positions = new Map(cue ? positionsBefore(state.show, cue.id) : presetPositions(state.show));
      const currentIndex = Math.min(state.step, Math.max(moves.length - 1, 0));
      for (let index = 0; index <= currentIndex && index < moves.length; index += 1) {
        const item = moves[index];
        if (item) positions.set(item.move.propId, item.move.toMarkId);
      }
      const current = moves[currentIndex];
      return {
        lights: 'up',
        positions: orderedPlacements(state.show, positions),
        revealedTargets: current ? [{ propId: current.move.propId, markId: current.move.toMarkId }] : [],
        movableProps: [],
      };
    }

    case 'blackout':
      return {
        lights: 'blackout',
        positions: orderedPlacements(state.show, blackoutPositions(state)),
        revealedTargets: [],
        movableProps: movableProps(state),
      };

    case 'lights-up': {
      const blackout = { ...state, phase: 'blackout' as const };
      const positions = blackoutPositions(blackout);
      const cue = cueAt(state.show, state.cueIndex);
      if (cue) {
        for (const move of cue.moves) {
          if (move.roleId !== state.roleId) positions.set(move.propId, move.toMarkId);
        }
      }
      return {
        lights: 'up',
        positions: orderedPlacements(state.show, positions),
        revealedTargets: targetsForAskedMoves(state),
        movableProps: [],
      };
    }

    case 'complete': {
      const lastCue = state.show.cues.at(-1);
      const positions = lastCue ? positionsAfter(state.show, lastCue.id) : presetPositions(state.show);
      return { lights: 'up', positions: orderedPlacements(state.show, positions), revealedTargets: [], movableProps: [] };
    }
  }
}

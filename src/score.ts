/**
 * score.ts: judges a blackout attempt and derives the ghosts that correct it.
 *
 * Contract:
 * - scoreAttempt(show, attempt) compares prop IDs and mark IDs, nothing else.
 *   A move is correct only when its own prop ends on its own target mark.
 *   A different prop on that mark never counts, and a mark that is merely
 *   close never counts. This module never reads Mark.position
 *   (enforced by tests/architecture.test.ts).
 * - Verdicts for each asked move: correct, wrong-mark, or missed (the prop
 *   ended where it stood before the cue). A prop the role does not move in
 *   this cue but moved anyway is a stray with verdict wrong-prop.
 * - missedMoveIds(result) is what a retry asks for: every asked move that is
 *   not correct. Strays are corrected by ghosts but add no retry move.
 * - ScoreBook is the scoring state: an append-only log of attempt results,
 *   kept apart from editor and rehearsal state.
 * - ghostsFor(show, result) derives the ghost overlay on demand: one ghost
 *   per miss or stray, standing on the mark where the prop belongs, with a
 *   trail from where it ended and a label that explains the correction.
 *   Ghosts are never stored.
 * - Pure and deterministic: the same show and attempt give the same result
 *   in every display and input mode. Imports only schema.ts.
 */

import { notImplemented, positionsAfter, positionsBefore } from './schema';
import type { Attempt, CueId, MarkId, MoveId, PropId, RoleId, Show } from './schema';

export interface MoveResult {
  readonly moveId: MoveId;
  readonly propId: PropId;
  readonly targetMarkId: MarkId;
  /** Where the prop ended this attempt: its pre-cue mark if it was never placed. */
  readonly endMarkId: MarkId;
  readonly verdict: 'correct' | 'wrong-mark' | 'missed';
}

/** A prop the role moved although none of the asked moves is for it. */
export interface StrayResult {
  readonly propId: PropId;
  readonly endMarkId: MarkId;
  /** Where the show says the prop stands once this cue is done. */
  readonly belongsMarkId: MarkId;
  readonly verdict: 'wrong-prop';
}

export type Verdict = MoveResult['verdict'] | StrayResult['verdict'];

export interface AttemptResult {
  readonly roleId: RoleId;
  readonly cueId: CueId;
  readonly attemptNo: number;
  /** One result per asked move, in the cue's move order. */
  readonly moves: readonly MoveResult[];
  readonly strays: readonly StrayResult[];
}

/** Scoring state: every judged attempt, oldest first. */
export interface ScoreBook {
  readonly results: readonly AttemptResult[];
}

export const EMPTY_SCORE_BOOK: ScoreBook = { results: [] };

/** Derived correction: the prop's ghost on the mark where it belongs. */
export interface Ghost {
  readonly propId: PropId;
  /** Where the prop belongs: the ghost stands here. */
  readonly atMarkId: MarkId;
  /** Where the prop ended up: the trail starts here. */
  readonly fromMarkId: MarkId;
  /** Shown on the trail, e.g. "Suitcase belongs on D (Down left), not B. …" */
  readonly label: string;
}

/** Packet 5. */
export function scoreAttempt(show: Show, attempt: Attempt): AttemptResult {
  const cue = show.cues.find((item) => item.id === attempt.cueId);
  if (!cue) return { roleId: attempt.roleId, cueId: attempt.cueId, attemptNo: attempt.attemptNo, moves: [], strays: [] };

  const before = positionsBefore(show, cue.id);
  const after = positionsAfter(show, cue.id);
  const ended = new Map<PropId, MarkId>();
  for (const placement of attempt.placements) ended.set(placement.propId, placement.markId);

  const asked = new Set(attempt.askedMoveIds);
  const moves = cue.moves.filter((move) => asked.has(move.id)).map((move) => {
    const originMarkId = before.get(move.propId) ?? move.toMarkId;
    const endMarkId = ended.get(move.propId) ?? originMarkId;
    const verdict = endMarkId === move.toMarkId ? 'correct' : endMarkId === originMarkId ? 'missed' : 'wrong-mark';
    return { moveId: move.id, propId: move.propId, targetMarkId: move.toMarkId, endMarkId, verdict } as const;
  });

  const askedProps = new Set(moves.map((move) => move.propId));
  const strays = [...ended.entries()].flatMap(([propId, endMarkId]) => {
    if (askedProps.has(propId) || !show.props.some((prop) => prop.id === propId)) return [];
    if (before.get(propId) === endMarkId) return [];
    const belongsMarkId = after.get(propId);
    if (!belongsMarkId) return [];
    return [{ propId, endMarkId, belongsMarkId, verdict: 'wrong-prop' as const }];
  });

  return { roleId: attempt.roleId, cueId: attempt.cueId, attemptNo: attempt.attemptNo, moves, strays };
}

/** Packet 5. */
export function missedMoveIds(result: AttemptResult): readonly MoveId[] {
  return result.moves.filter((move) => move.verdict !== 'correct').map((move) => move.moveId);
}

/** Packet 5. */
export function recordResult(book: ScoreBook, result: AttemptResult): ScoreBook {
  return { results: [...book.results, result] };
}

/** Packet 6. */
export function ghostsFor(show: Show, result: AttemptResult): readonly Ghost[] {
  const cue = show.cues.find((item) => item.id === result.cueId);
  const propName = (propId: PropId): string => show.props.find((prop) => prop.id === propId)?.name ?? propId;
  const markName = (markId: MarkId): string => {
    const mark = show.marks.find((item) => item.id === markId);
    return mark ? `${mark.label} (${mark.name})` : markId;
  };
  const markLabel = (markId: MarkId): string => show.marks.find((item) => item.id === markId)?.label ?? markId;

  const moveGhosts = result.moves.flatMap((moveResult) => {
    if (moveResult.verdict === 'correct') return [];
    const move = cue?.moves.find((item) => item.id === moveResult.moveId);
    const note = move?.note ? ` ${move.note}` : '';
    const label =
      moveResult.verdict === 'missed'
        ? `${propName(moveResult.propId)} was not moved. It belongs on ${markName(moveResult.targetMarkId)}.${note}`
        : `${propName(moveResult.propId)} belongs on ${markName(moveResult.targetMarkId)}, not ${markLabel(moveResult.endMarkId)}.${note}`;
    return [{ propId: moveResult.propId, atMarkId: moveResult.targetMarkId, fromMarkId: moveResult.endMarkId, label }];
  });

  const strayGhosts = result.strays.map((stray) => ({
    propId: stray.propId,
    atMarkId: stray.belongsMarkId,
    fromMarkId: stray.endMarkId,
    label: `${propName(stray.propId)} is not yours in this cue. It belongs on ${markName(stray.belongsMarkId)}.`,
  }));

  return [...moveGhosts, ...strayGhosts];
}

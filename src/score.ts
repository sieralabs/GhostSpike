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

import { notImplemented } from './schema';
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
  return notImplemented('scoreAttempt', 5);
}

/** Packet 5. */
export function missedMoveIds(result: AttemptResult): readonly MoveId[] {
  return notImplemented('missedMoveIds', 5);
}

/** Packet 5. */
export function recordResult(book: ScoreBook, result: AttemptResult): ScoreBook {
  return notImplemented('recordResult', 5);
}

/** Packet 6. */
export function ghostsFor(show: Show, result: AttemptResult): readonly Ghost[] {
  return notImplemented('ghostsFor', 6);
}

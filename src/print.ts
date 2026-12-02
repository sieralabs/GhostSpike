/**
 * print.ts: the personalised cue card a substitute takes to the theatre.
 *
 * Contract:
 * - buildCueCard(show, roleId, book) is pure. For the chosen track it lists
 *   every cue in run order with each move's prop, origin mark, target mark
 *   and note, and flags the moves missed on the first attempt with what
 *   happened in rehearsal (for example "placed on B").
 * - renderCueCard(doc, card) builds the printable element with textContent
 *   only, and printCueCard(win, card) opens the browser's print dialog.
 *   Nothing is uploaded; "Save as PDF" stays on the device.
 * - Imports schema.ts and score.ts types only; reads the ScoreBook, never
 *   changes it.
 */

import { notImplemented } from './schema';
import type { CueId, MoveId, RoleId, Show } from './schema';
import type { MoveResult, ScoreBook } from './score';

export interface CueCardMove {
  readonly moveId: MoveId;
  readonly propName: string;
  /** Mark labels and names, e.g. "PT-SL (Prop table, stage left)". */
  readonly from: string;
  readonly to: string;
  readonly note: string;
  /** Set when the first attempt at this move was not correct. */
  readonly missed: { readonly verdict: Exclude<MoveResult['verdict'], 'correct'>; readonly endedOn: string } | null;
}

export interface CueCardCue {
  readonly cueId: CueId;
  readonly label: string;
  readonly standby: string;
  /** Empty when the track has nothing to move in this cue. */
  readonly moves: readonly CueCardMove[];
}

export interface CueCard {
  readonly showTitle: string;
  readonly roleName: string;
  readonly cues: readonly CueCardCue[];
}

/** Packet 9. */
export function buildCueCard(show: Show, roleId: RoleId, book: ScoreBook): CueCard {
  return notImplemented('buildCueCard', 9);
}

/** Packet 9. */
export function renderCueCard(doc: Document, card: CueCard): HTMLElement {
  return notImplemented('renderCueCard', 9);
}

/** Packet 9. */
export function printCueCard(win: Window, card: CueCard): void {
  notImplemented('printCueCard', 9);
}

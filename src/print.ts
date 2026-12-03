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

import { positionsBefore } from './schema';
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

function markText(show: Show, markId: string): string {
  const mark = show.marks.find((item) => item.id === markId);
  return mark ? `${mark.label} (${mark.name})` : markId;
}

export function buildCueCard(show: Show, roleId: RoleId, book: ScoreBook): CueCard {
  const roleName = show.roles.find((role) => role.id === roleId)?.name ?? roleId;
  return {
    showTitle: show.title,
    roleName,
    cues: show.cues.map((cue) => {
      const before = positionsBefore(show, cue.id);
      const firstResult = book.results.find((result) => result.roleId === roleId && result.cueId === cue.id && result.attemptNo === 1);
      return {
        cueId: cue.id,
        label: cue.label,
        standby: cue.standby,
        moves: cue.moves.filter((move) => move.roleId === roleId).map((move) => {
          const result = firstResult?.moves.find((item) => item.moveId === move.id);
          const origin = before.get(move.propId) ?? move.toMarkId;
          return {
            moveId: move.id,
            propName: show.props.find((prop) => prop.id === move.propId)?.name ?? move.propId,
            from: markText(show, origin),
            to: markText(show, move.toMarkId),
            note: move.note ?? '',
            missed: result && result.verdict !== 'correct' ? { verdict: result.verdict, endedOn: markText(show, result.endMarkId) } : null,
          };
        }),
      };
    }),
  };
}

export function renderCueCard(doc: Document, card: CueCard): HTMLElement {
  const node = doc.createElement('article');
  node.className = 'print-cue-card';
  const title = doc.createElement('h1');
  title.textContent = `${card.showTitle} — ${card.roleName} cue card`;
  const warning = doc.createElement('p');
  warning.textContent = 'For offstage rehearsal only — not for use during a performance.';
  node.append(title, warning);
  for (const cue of card.cues) {
    const section = doc.createElement('section');
    const heading = doc.createElement('h2');
    heading.textContent = cue.label;
    const standby = doc.createElement('p');
    standby.textContent = `Standby: ${cue.standby}`;
    section.append(heading, standby);
    if (cue.moves.length === 0) {
      const empty = doc.createElement('p');
      empty.textContent = 'No moves for this track.';
      section.append(empty);
    } else {
      const list = doc.createElement('ol');
      for (const move of cue.moves) {
        const item = doc.createElement('li');
        const missed = move.missed ? ` Missed on first attempt (${move.missed.verdict}); placed on ${move.missed.endedOn}.` : '';
        item.textContent = `${move.propName}: ${move.from} → ${move.to}.${move.note ? ` ${move.note}` : ''}${missed}`;
        list.append(item);
      }
      section.append(list);
    }
    node.append(section);
  }
  return node;
}

export function printCueCard(win: Window, card: CueCard): void {
  win.document.getElementById('print-cue-card')?.remove();
  const node = renderCueCard(win.document, card);
  node.id = 'print-cue-card';
  win.document.body.append(node);
  win.print();
  win.setTimeout(() => node.remove(), 0);
}

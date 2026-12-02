/**
 * schema.ts: the show document and the vocabulary every module shares.
 *
 * Contract:
 * - Defines the versioned Show document: stage, spike (tape) marks, props,
 *   crew roles and cues made of moves. It is the only thing a stage manager
 *   authors, exports or imports.
 * - parseShowJson / validateShow treat their input as untrusted and return
 *   either a Show or errors that name the offending path and ID. They never
 *   throw on bad input. serializeShow writes stable JSON, so an exported
 *   file parses back to an equal Show.
 * - positionsBefore / positionsAfter derive where every prop stands around a
 *   cue (preset, then each cue in run order). A move stores only its
 *   destination; its origin is always derived, so editing one destination
 *   cannot leave a stale origin behind.
 * - Pure: no DOM, storage or network. Depends on nothing; every other
 *   module may depend on it.
 * - Mark.position exists for drawing only. Code that judges a rehearsal
 *   never reads it (see score.ts).
 */

export const SCHEMA_VERSION = 1;

/** Imported files larger than this are refused before parsing. */
export const MAX_SHOW_FILE_BYTES = 1_000_000;

export type MarkId = string;
export type PropId = string;
export type RoleId = string;
export type CueId = string;
export type MoveId = string;

/** Ground-plan units. The audience sits at y = depth, so stage right is the screen's left. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Stage {
  /** Full drawing width, wings included. */
  readonly width: number;
  readonly depth: number;
  /** Width of the offstage wing at each side of the playing area. */
  readonly wing: number;
}

/** A spike mark: the only places a prop can be set. */
export interface Mark {
  readonly id: MarkId;
  /** Short tape label, e.g. "D". */
  readonly label: string;
  /** Where it is, in crew words, e.g. "Down left". */
  readonly name: string;
  readonly position: Point;
}

export interface Prop {
  readonly id: PropId;
  readonly name: string;
  /** Where the prop is set before the first cue. */
  readonly presetMarkId: MarkId;
}

/** A crew track, e.g. "Deck Left". A substitute rehearses one role. */
export interface Role {
  readonly id: RoleId;
  readonly name: string;
}

/** One prop that one role carries to one mark during a cue. */
export interface Move {
  readonly id: MoveId;
  readonly roleId: RoleId;
  readonly propId: PropId;
  readonly toMarkId: MarkId;
  /** Why it goes there. Shown on the correction trail and the cue card. */
  readonly note?: string;
}

export interface Cue {
  readonly id: CueId;
  readonly label: string;
  /** When the cue happens, in the stage manager's words. */
  readonly standby: string;
  readonly moves: readonly Move[];
}

export interface Show {
  readonly schemaVersion: number;
  readonly id: string;
  readonly title: string;
  readonly stage: Stage;
  readonly marks: readonly Mark[];
  readonly props: readonly Prop[];
  readonly roles: readonly Role[];
  /** Run order. */
  readonly cues: readonly Cue[];
}

/** A prop set on a mark: the unit of every rehearsal answer. */
export interface Placement {
  readonly propId: PropId;
  readonly markId: MarkId;
}

/**
 * One blackout attempt at one cue, handed from rehearsal.ts to score.ts.
 * `askedMoveIds` is every move of the role in the cue on the first attempt
 * and only the missed ones on a retry.
 */
export interface Attempt {
  readonly roleId: RoleId;
  readonly cueId: CueId;
  /** 1 for the first blackout, 2 and up for retries. */
  readonly attemptNo: number;
  readonly askedMoveIds: readonly MoveId[];
  readonly placements: readonly Placement[];
}

export interface SchemaError {
  /** JSON path of the problem, e.g. "cues[1].moves[0].toMarkId". */
  readonly path: string;
  readonly message: string;
}

export type ParseResult =
  | { readonly ok: true; readonly show: Show }
  | { readonly ok: false; readonly errors: readonly SchemaError[] };

/** Parses file text: size limit, JSON syntax, then validateShow. Packet 1 / 8. */
export function parseShowJson(text: string): ParseResult {
  return notImplemented('parseShowJson', 8);
}

/** Checks shape, unique IDs and that every reference resolves. Packet 1. */
export function validateShow(value: unknown): ParseResult {
  return notImplemented('validateShow', 1);
}

/** Stable JSON that is easy to diff, with a trailing newline. Packet 8. */
export function serializeShow(show: Show): string {
  return notImplemented('serializeShow', 8);
}

/** Where every prop stands just before the cue runs. Packet 1. */
export function positionsBefore(show: Show, cueId: CueId): ReadonlyMap<PropId, MarkId> {
  return notImplemented('positionsBefore', 1);
}

/** Where every prop stands once the cue is done, every role's moves applied. Packet 1. */
export function positionsAfter(show: Show, cueId: CueId): ReadonlyMap<PropId, MarkId> {
  return notImplemented('positionsAfter', 1);
}

/**
 * Skeleton helper: every unimplemented contract throws through here, naming
 * the packet in .kiro/specs/ghost-spike/tasks.md that implements it. Delete it
 * once no stub is left.
 */
export function notImplemented(name: string, packet: number): never {
  throw new Error(`${name} is not implemented yet (packet ${packet} in .kiro/specs/ghost-spike/tasks.md)`);
}

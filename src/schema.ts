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

type UnknownRecord = Record<string, unknown>;
type AddError = (path: string, message: string) => void;

interface Entry {
  readonly path: string;
  readonly idPath: string;
  readonly id?: string;
}

interface PropEntry extends Entry {
  readonly presetMarkId?: string;
}

interface MoveEntry extends Entry {
  readonly roleId?: string;
  readonly propId?: string;
  readonly toMarkId?: string;
}

interface CueEntry extends Entry {
  readonly moves: readonly MoveEntry[];
}

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function keyPath(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

function validateKeys(record: UnknownRecord, path: string, allowed: readonly string[], addError: AddError): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) addError(keyPath(path, key), `unexpected field ${JSON.stringify(key)} in schema version ${SCHEMA_VERSION}`);
  }
}

function stringValue(value: unknown, path: string, addError: AddError): string | undefined {
  if (typeof value === 'string') return value;
  addError(path, 'must be a string');
  return undefined;
}

function numberValue(value: unknown, path: string, addError: AddError): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  addError(path, 'must be a finite number');
  return undefined;
}

function recordValue(value: unknown, path: string, addError: AddError): UnknownRecord | undefined {
  if (isRecord(value)) return value;
  addError(path, 'must be an object');
  return undefined;
}

function arrayValue(value: unknown, path: string, addError: AddError): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  addError(path, 'must be an array');
  return undefined;
}

function idValue(value: unknown, path: string, addError: AddError): string | undefined {
  const id = stringValue(value, path, addError);
  if (id !== undefined && !ID_PATTERN.test(id)) {
    addError(path, `ID ${JSON.stringify(id)} must use lower-case URL-safe letters, digits and hyphens`);
  }
  return id;
}

function validateUniqueIds(entries: readonly Entry[], addError: AddError): void {
  const seen = new Map<string, string>();
  for (const entry of entries) {
    if (entry.id === undefined) continue;
    const firstPath = seen.get(entry.id);
    if (firstPath !== undefined) {
      addError(entry.idPath, `duplicate ID ${JSON.stringify(entry.id)}; first use is at ${firstPath}`);
    } else {
      seen.set(entry.id, entry.idPath);
    }
  }
}

function idsIn(entries: readonly Entry[]): ReadonlySet<string> {
  return new Set(entries.flatMap((entry) => (typeof entry.id === 'string' ? [entry.id] : [])));
}

/** Parses file text: size limit, JSON syntax, then validateShow. Packet 1 / 8. */
export function parseShowJson(text: string): ParseResult {
  if (new TextEncoder().encode(text).length > MAX_SHOW_FILE_BYTES) {
    return { ok: false, errors: [{ path: '$', message: `show file is larger than ${MAX_SHOW_FILE_BYTES} bytes` }] };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, errors: [{ path: '$', message: 'show file is not valid JSON' }] };
  }
  return validateShow(value);
}

/** Checks shape, unique IDs and that every reference resolves. Packet 1. */
export function validateShow(value: unknown): ParseResult {
  try {
    const errors: SchemaError[] = [];
    const addError: AddError = (path, message) => {
      errors.push({ path, message });
    };

    if (!isRecord(value)) {
      return { ok: false, errors: [{ path: '$', message: 'show must be an object' }] };
    }

    validateKeys(value, '', ['schemaVersion', 'id', 'title', 'stage', 'marks', 'props', 'roles', 'cues'], addError);
    const version = value.schemaVersion;
    if (typeof version !== 'number' || !Number.isFinite(version)) {
      addError('schemaVersion', `must be a finite number; supported schema version is ${SCHEMA_VERSION}`);
    } else if (version !== SCHEMA_VERSION) {
      addError('schemaVersion', `unsupported schema version ${version}; supported schema version is ${SCHEMA_VERSION}`);
    }
    idValue(value.id, 'id', addError);
    stringValue(value.title, 'title', addError);

    const stage = recordValue(value.stage, 'stage', addError);
    if (stage) {
      validateKeys(stage, 'stage', ['width', 'depth', 'wing'], addError);
      numberValue(stage.width, 'stage.width', addError);
      numberValue(stage.depth, 'stage.depth', addError);
      numberValue(stage.wing, 'stage.wing', addError);
    }

    const markEntries: Entry[] = [];
    const marks = arrayValue(value.marks, 'marks', addError);
    if (marks) {
      for (let index = 0; index < marks.length; index += 1) {
        const path = `marks[${index}]`;
        const mark = recordValue(marks[index], path, addError);
        if (!mark) continue;
        validateKeys(mark, path, ['id', 'label', 'name', 'position'], addError);
        const id = idValue(mark.id, `${path}.id`, addError);
        stringValue(mark.label, `${path}.label`, addError);
        stringValue(mark.name, `${path}.name`, addError);
        const position = recordValue(mark.position, `${path}.position`, addError);
        if (position) {
          validateKeys(position, `${path}.position`, ['x', 'y'], addError);
          numberValue(position.x, `${path}.position.x`, addError);
          numberValue(position.y, `${path}.position.y`, addError);
        }
        markEntries.push({ path, idPath: `${path}.id`, id });
      }
    }

    const propEntries: PropEntry[] = [];
    const props = arrayValue(value.props, 'props', addError);
    if (props) {
      for (let index = 0; index < props.length; index += 1) {
        const path = `props[${index}]`;
        const prop = recordValue(props[index], path, addError);
        if (!prop) continue;
        validateKeys(prop, path, ['id', 'name', 'presetMarkId'], addError);
        const id = idValue(prop.id, `${path}.id`, addError);
        stringValue(prop.name, `${path}.name`, addError);
        const presetMarkId = stringValue(prop.presetMarkId, `${path}.presetMarkId`, addError);
        propEntries.push({ path, idPath: `${path}.id`, id, presetMarkId });
      }
    }

    const roleEntries: Entry[] = [];
    const roles = arrayValue(value.roles, 'roles', addError);
    if (roles) {
      for (let index = 0; index < roles.length; index += 1) {
        const path = `roles[${index}]`;
        const role = recordValue(roles[index], path, addError);
        if (!role) continue;
        validateKeys(role, path, ['id', 'name'], addError);
        const id = idValue(role.id, `${path}.id`, addError);
        stringValue(role.name, `${path}.name`, addError);
        roleEntries.push({ path, idPath: `${path}.id`, id });
      }
    }

    const cueEntries: CueEntry[] = [];
    const cues = arrayValue(value.cues, 'cues', addError);
    if (cues) {
      for (let cueIndex = 0; cueIndex < cues.length; cueIndex += 1) {
        const path = `cues[${cueIndex}]`;
        const cue = recordValue(cues[cueIndex], path, addError);
        if (!cue) continue;
        validateKeys(cue, path, ['id', 'label', 'standby', 'moves'], addError);
        const id = idValue(cue.id, `${path}.id`, addError);
        stringValue(cue.label, `${path}.label`, addError);
        stringValue(cue.standby, `${path}.standby`, addError);
        const moveEntries: MoveEntry[] = [];
        const moves = arrayValue(cue.moves, `${path}.moves`, addError);
        if (moves) {
          for (let moveIndex = 0; moveIndex < moves.length; moveIndex += 1) {
            const movePath = `${path}.moves[${moveIndex}]`;
            const move = recordValue(moves[moveIndex], movePath, addError);
            if (!move) continue;
            validateKeys(move, movePath, ['id', 'roleId', 'propId', 'toMarkId', 'note'], addError);
            const moveId = idValue(move.id, `${movePath}.id`, addError);
            const roleId = stringValue(move.roleId, `${movePath}.roleId`, addError);
            const propId = stringValue(move.propId, `${movePath}.propId`, addError);
            const toMarkId = stringValue(move.toMarkId, `${movePath}.toMarkId`, addError);
            if (move.note !== undefined) stringValue(move.note, `${movePath}.note`, addError);
            moveEntries.push({ path: movePath, idPath: `${movePath}.id`, id: moveId, roleId, propId, toMarkId });
          }
        }
        cueEntries.push({ path, idPath: `${path}.id`, id, moves: moveEntries });
      }
    }

    validateUniqueIds(markEntries, addError);
    validateUniqueIds(propEntries, addError);
    validateUniqueIds(roleEntries, addError);
    validateUniqueIds(cueEntries, addError);
    validateUniqueIds(cueEntries.flatMap((cue) => cue.moves), addError);

    const markIds = idsIn(markEntries);
    const propIds = idsIn(propEntries);
    const roleIds = idsIn(roleEntries);

    for (const prop of propEntries) {
      if (prop.presetMarkId !== undefined && !markIds.has(prop.presetMarkId)) {
        addError(`${prop.path}.presetMarkId`, `unresolved reference to mark ${JSON.stringify(prop.presetMarkId)}`);
      }
    }

    for (const cue of cueEntries) {
      for (const move of cue.moves) {
        if (move.roleId !== undefined && !roleIds.has(move.roleId)) {
          addError(`${move.path}.roleId`, `unresolved reference to role ${JSON.stringify(move.roleId)}`);
        }
        if (move.propId !== undefined && !propIds.has(move.propId)) {
          addError(`${move.path}.propId`, `unresolved reference to prop ${JSON.stringify(move.propId)}`);
        }
        if (move.toMarkId !== undefined && !markIds.has(move.toMarkId)) {
          addError(`${move.path}.toMarkId`, `unresolved reference to mark ${JSON.stringify(move.toMarkId)}`);
        }
      }
    }

    const positions = new Map<string, string>();
    for (const prop of propEntries) {
      if (prop.id !== undefined && prop.presetMarkId !== undefined) {
        positions.set(prop.id, prop.presetMarkId);
      }
    }

    for (const cue of cueEntries) {
      const movedProps = new Set<string>();
      for (const move of cue.moves) {
        if (move.propId === undefined || move.toMarkId === undefined) continue;
        if (movedProps.has(move.propId)) {
          addError(`${move.path}.propId`, `prop ${JSON.stringify(move.propId)} is moved more than once in this cue`);
        } else {
          movedProps.add(move.propId);
        }
        const current = positions.get(move.propId);
        if (current !== undefined && current === move.toMarkId) {
          addError(
            `${move.path}.toMarkId`,
            `prop ${JSON.stringify(move.propId)} already stands on mark ${JSON.stringify(move.toMarkId)}`,
          );
        }
      }
      for (const move of cue.moves) {
        if (move.propId !== undefined && move.toMarkId !== undefined) {
          positions.set(move.propId, move.toMarkId);
        }
      }
    }

    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, show: value as unknown as Show };
  } catch {
    return { ok: false, errors: [{ path: '$', message: 'input could not be validated' }] };
  }
}

/** Stable JSON that is easy to diff, with a trailing newline. Packet 8. */
export function serializeShow(show: Show): string {
  const formatted = `${JSON.stringify(show, null, 2)}\n`;
  if (new TextEncoder().encode(formatted).length <= MAX_SHOW_FILE_BYTES) return formatted;
  const compact = JSON.stringify(show);
  return new TextEncoder().encode(`${compact}\n`).length <= MAX_SHOW_FILE_BYTES ? `${compact}\n` : compact;
}

function presetPositions(show: Show): Map<PropId, MarkId> {
  return new Map(show.props.map((prop) => [prop.id, prop.presetMarkId]));
}

function applyCueMoves(positions: Map<PropId, MarkId>, cue: Cue): void {
  for (const move of cue.moves) positions.set(move.propId, move.toMarkId);
}

/** Where every prop stands just before the cue runs. Packet 1. */
export function positionsBefore(show: Show, cueId: CueId): ReadonlyMap<PropId, MarkId> {
  const positions = presetPositions(show);
  for (const cue of show.cues) {
    if (cue.id === cueId) return new Map(positions);
    applyCueMoves(positions, cue);
  }
  throw new Error(`unknown cue ID: ${cueId}`);
}

/** Where every prop stands once the cue is done, every role's moves applied. Packet 1. */
export function positionsAfter(show: Show, cueId: CueId): ReadonlyMap<PropId, MarkId> {
  const positions = presetPositions(show);
  for (const cue of show.cues) {
    applyCueMoves(positions, cue);
    if (cue.id === cueId) return new Map(positions);
  }
  throw new Error(`unknown cue ID: ${cueId}`);
}

/**
 * Skeleton helper: every unimplemented contract throws through here, naming
 * the packet in .kiro/specs/ghost-spike/tasks.md that implements it. Delete it
 * once no stub is left.
 */
export function notImplemented(name: string, packet: number): never {
  throw new Error(`${name} is not implemented yet (packet ${packet} in .kiro/specs/ghost-spike/tasks.md)`);
}

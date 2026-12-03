/**
 * layout.ts: where labels and stacked items sit around each spike mark.
 *
 * Contract:
 * - layoutStage(show, positions, ghosts) is pure. Each mark keeps its tape
 *   label in a chip below its cross. Props on the mark stack above the
 *   cross, then below the chip, then in extra columns, so every slot stays
 *   inside the stage (stackCenters). A ghost
 *   takes the next slot of the stack on the mark where its prop belongs.
 *   Every prop and ghost gets a name pill beside it, flipped to the left
 *   near the stage-left edge, so no name covers a mark's cross or label.
 * - Used only for drawing. It reads Mark.position and never judges a
 *   rehearsal. Imports schema.ts and the Ghost type from score.ts.
 */

import type { Mark, MarkId, Placement, Point, PropId, Show } from './schema';
import type { Ghost } from './score';

/** An axis-aligned box in stage units, used to keep labels apart. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface StackSlot {
  readonly markId: MarkId;
  /** Centre of the prop token or ghost figure. */
  readonly center: Point;
  /** The name pill beside it. */
  readonly label: Box;
  readonly labelSide: 'left' | 'right';
}

export interface StageLayout {
  readonly props: ReadonlyMap<PropId, StackSlot>;
  /** One slot per ghost, in the order of the ghosts given. */
  readonly ghosts: readonly (StackSlot | null)[];
  readonly markLabels: ReadonlyMap<MarkId, Box>;
}

const SLOT_START = 40;
const SLOT_STEP = 42;
const SLOT_BELOW = 76;
const PILL_HEIGHT = 24;
const PILL_GAP = 21;
export const PILL_FONT = 15;
const MARK_CHIP_HEIGHT = 24;
export const MARK_CHIP_Y = 34;
export const MARK_FONT = 17;

/** Approximate rendered width of a label; generous so pills never clip their text. */
export function textWidth(text: string, size: number): number {
  return Math.ceil([...text].length * size * 0.6);
}

export function markLabelBox(mark: Mark): Box {
  const width = textWidth(mark.label, MARK_FONT) + 18;
  return { x: mark.position.x - width / 2, y: mark.position.y + MARK_CHIP_Y - MARK_CHIP_HEIGHT / 2, width, height: MARK_CHIP_HEIGHT };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function clamp(value: number, low: number, high: number): number {
  return high < low ? (low + high) / 2 : Math.min(high, Math.max(low, value));
}

export interface StackPlan {
  readonly centers: readonly Point[];
  /** Every name pill in the stack faces the same way, so columns never interleave. */
  readonly side: 'left' | 'right';
}

/**
 * Slot centres for a stack of `count` items on a mark, all inside the stage.
 * Slots fill above the cross first, then below the tape label. A stack too
 * tall for that wraps into extra columns spaced by a whole token and pill,
 * trying each side in turn and skipping any column whose pills would leave
 * the stage or that would land on another mark.
 */
export function stackCenters(
  origin: Point,
  count: number,
  width: number,
  depth: number,
  pillWidth = 0,
  otherMarks: readonly Point[] = [],
): StackPlan {
  const edge = 14;
  const bottom = depth - edge;
  const side = origin.x + PILL_GAP + pillWidth <= width - 4 ? 'right' : 'left';
  const above = Math.max(0, Math.floor((origin.y - SLOT_START - edge) / SLOT_STEP) + 1);
  const below = Math.max(0, Math.floor((bottom - origin.y - SLOT_BELOW) / SLOT_STEP) + 1);
  const perColumn = Math.max(1, above + below);
  const columnsNeeded = Math.ceil(count / perColumn);
  const footprint = PILL_GAP + pillWidth + 26;
  const rowY = (row: number): number =>
    above + below === 0 ? origin.y : row < above ? origin.y - SLOT_START - row * SLOT_STEP : origin.y + SLOT_BELOW + (row - above) * SLOT_STEP;
  const inStage = (x: number): boolean =>
    side === 'right' ? x >= edge && x + PILL_GAP + pillWidth <= width - 4 : x <= width - edge && x - PILL_GAP - pillWidth >= 4;
  // A column may not land where another mark draws its cross, its label or
  // the first slot of its own stack. Only the rows the column holds count.
  const clear = (x: number, column: number): boolean => {
    const rows = Math.min(perColumn, count - column * perColumn);
    const ys = Array.from({ length: rows }, (_, row) => rowY(row));
    return !otherMarks.some(
      (mark) =>
        Math.abs(mark.x - x) < footprint &&
        ys.some((y) => y + 13 > mark.y - SLOT_START - 13 && y - 13 < mark.y + MARK_CHIP_Y + MARK_CHIP_HEIGHT / 2),
    );
  };
  const columns: number[] = [origin.x];
  const candidates: number[] = [];
  for (let step = 1; step <= Math.ceil(width / footprint) + 1; step += 1) candidates.push(origin.x + step * footprint, origin.x - step * footprint);
  // Each column rescans every unused candidate, because how many rows it
  // holds decides whether it is clear. A clear column wins; otherwise any
  // column inside the stage beats drawing over the mark's own stack.
  while (columns.length < columnsNeeded) {
    const unused = candidates.filter((x) => !columns.includes(x));
    const next = unused.find((x) => inStage(x) && clear(x, columns.length)) ?? unused.find(inStage);
    if (next === undefined) break;
    columns.push(next);
  }
  const centers: Point[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const column = Math.floor(slot / perColumn);
    const row = slot % perColumn;
    // Only a stage too small for the stack falls back to the last column.
    const x = columns[Math.min(column, columns.length - 1)] ?? origin.x;
    centers.push({ x: clamp(x, edge, width - edge), y: clamp(rowY(row), edge, bottom) });
  }
  return { centers, side };
}

/** Where each prop and ghost on a mark is drawn, and where its name pill goes. */
export function layoutStage(show: Show, positions: readonly Placement[], ghosts: readonly Ghost[] = []): StageLayout {
  const marksById = new Map(show.marks.map((mark) => [mark.id, mark]));
  const onMark = new Map(positions.map((placement) => [placement.propId, placement.markId]));
  const stacks = new Map<MarkId, { readonly kind: 'prop' | 'ghost'; readonly index: number; readonly name: string }[]>();
  const push = (markId: MarkId, entry: { readonly kind: 'prop' | 'ghost'; readonly index: number; readonly name: string }): void => {
    const stack = stacks.get(markId) ?? [];
    stack.push(entry);
    stacks.set(markId, stack);
  };
  show.props.forEach((prop, index) => {
    const markId = onMark.get(prop.id) ?? prop.presetMarkId;
    if (marksById.has(markId)) push(markId, { kind: 'prop', index, name: prop.name });
  });
  ghosts.forEach((ghost, index) => {
    if (!marksById.has(ghost.atMarkId) || !marksById.has(ghost.fromMarkId)) return;
    const name = show.props.find((prop) => prop.id === ghost.propId)?.name ?? ghost.propId;
    push(ghost.atMarkId, { kind: 'ghost', index, name });
  });

  const props = new Map<PropId, StackSlot>();
  const ghostSlots: (StackSlot | null)[] = ghosts.map(() => null);
  for (const [markId, stack] of stacks) {
    const mark = marksById.get(markId);
    if (!mark) continue;
    const pillWidth = (name: string): number => textWidth(name, PILL_FONT) + 20;
    const widest = Math.max(...stack.map((entry) => pillWidth(entry.name)));
    const others = show.marks.filter((other) => other.id !== markId).map((other) => other.position);
    const plan = stackCenters(mark.position, stack.length, show.stage.width, show.stage.depth, widest, others);
    stack.forEach((entry, slot) => {
      const center = plan.centers[slot] ?? mark.position;
      const { x } = center;
      const width = pillWidth(entry.name);
      const labelSide = plan.side;
      const label = {
        x: labelSide === 'right' ? x + PILL_GAP : x - PILL_GAP - width,
        y: center.y - PILL_HEIGHT / 2,
        width,
        height: PILL_HEIGHT,
      };
      const placed: StackSlot = { markId, center, label, labelSide };
      if (entry.kind === 'prop') {
        const prop = show.props[entry.index];
        if (prop) props.set(prop.id, placed);
      } else {
        ghostSlots[entry.index] = placed;
      }
    });
  }
  return { props, ghosts: ghostSlots, markLabels: new Map(show.marks.map((mark) => [mark.id, markLabelBox(mark)])) };
}

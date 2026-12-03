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

/**
 * Slot centres for a stack of `count` items on a mark, all inside the stage.
 * Slots fill above the cross first, then below the tape label, then wrap
 * into further columns beside the mark.
 */
export function stackCenters(origin: Point, count: number, width: number, depth: number): readonly Point[] {
  const top = 14;
  const bottom = depth - 14;
  const above = Math.max(0, Math.floor((origin.y - SLOT_START - top) / SLOT_STEP) + 1);
  const below = Math.max(0, Math.floor((bottom - origin.y - SLOT_BELOW) / SLOT_STEP) + 1);
  const perColumn = Math.max(1, above + below);
  const centers: Point[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const column = Math.floor(slot / perColumn);
    const row = slot % perColumn;
    const shift = column === 0 ? 0 : (column % 2 === 1 ? -1 : 1) * Math.ceil(column / 2) * SLOT_STEP * 1.4;
    const y = above + below === 0 ? origin.y : row < above ? origin.y - SLOT_START - row * SLOT_STEP : origin.y + SLOT_BELOW + (row - above) * SLOT_STEP;
    centers.push({ x: clamp(origin.x + shift, top, width - top), y: clamp(y, top, bottom) });
  }
  return centers;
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
    const centers = stackCenters(mark.position, stack.length, show.stage.width, show.stage.depth);
    stack.forEach((entry, slot) => {
      const center = centers[slot] ?? mark.position;
      const { x } = center;
      const width = textWidth(entry.name, PILL_FONT) + 20;
      const labelSide = x + PILL_GAP + width <= show.stage.width - 4 ? 'right' : 'left';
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

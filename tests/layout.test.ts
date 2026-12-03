// Label layout: prop and ghost name pills never cover a mark's cross or its
// tape label, the flaw where "Empty birdcage" sat on top of "A".
import { describe, expect, it } from 'vitest';
import sample from '../fixtures/wren-halt.show.json';
import { boxesOverlap, layoutStage, markLabelBox, stackCenters } from '../src/layout';
import type { Box } from '../src/layout';
import type { Placement, Show } from '../src/schema';
import type { Ghost } from '../src/score';

const show = sample as Show;

function crossBox(show: Show, markId: string): Box {
  const mark = show.marks.find((item) => item.id === markId)!;
  return { x: mark.position.x - 12, y: mark.position.y - 12, width: 24, height: 24 };
}

function collisions(show: Show, positions: readonly Placement[], ghosts: readonly Ghost[] = []): string[] {
  const layout = layoutStage(show, positions, ghosts);
  const pills = [
    ...[...layout.props.entries()].map(([id, slot]) => ({ id: `prop ${id}`, box: slot.label })),
    ...layout.ghosts.flatMap((slot, index) => (slot ? [{ id: `ghost ${index}`, box: slot.label }] : [])),
  ];
  const fixed = show.marks.flatMap((mark) => [
    { id: `label ${mark.id}`, box: markLabelBox(mark) },
    { id: `cross ${mark.id}`, box: crossBox(show, mark.id) },
  ]);
  const found: string[] = [];
  for (const pill of pills) {
    for (const other of fixed) if (boxesOverlap(pill.box, other.box)) found.push(`${pill.id} covers ${other.id}`);
    for (const other of pills) if (other !== pill && other.id > pill.id && boxesOverlap(pill.box, other.box)) found.push(`${pill.id} covers ${other.id}`);
  }
  return found;
}

const presets = show.props.map((prop) => ({ propId: prop.id, markId: prop.presetMarkId }));

describe('stage label layout', () => {
  it('keeps every prop name clear of every mark in the sample show', () => {
    expect(collisions(show, presets)).toEqual([]);
  });

  it('stacks props that share a mark without overlapping names', () => {
    for (const mark of show.marks) {
      const pile = show.props.map((prop) => ({ propId: prop.id, markId: mark.id }));
      expect(collisions(show, pile)).toEqual([]);
    }
  });

  it('puts a ghost in the next free slot on the mark where its prop belongs', () => {
    const positions = presets.map((placement) => (placement.propId === 'suitcase' ? { propId: 'suitcase', markId: 'c' } : placement));
    const ghost: Ghost = { propId: 'suitcase', atMarkId: 'd', fromMarkId: 'c', label: 'Brown suitcase belongs on D (Down left), not C.' };
    const layout = layoutStage(show, positions, [ghost]);
    const slot = layout.ghosts[0];
    expect(slot?.markId).toBe('d');
    expect(slot && slot.center.y < 540).toBe(true);
    expect(collisions(show, positions, [ghost])).toEqual([]);
  });

  it('flips a name pill to the left near the stage-left edge', () => {
    const slot = layoutStage(show, presets).props.get('suitcase');
    expect(slot?.labelSide).toBe('left');
    expect(slot && slot.label.x + slot.label.width <= show.stage.width).toBe(true);
  });

  it('keeps every slot of a tall stack inside the stage', () => {
    for (const origin of [{ x: 600, y: 300 }, { x: 20, y: 20 }, { x: 1180, y: 680 }]) {
      const { centers } = stackCenters(origin, 14, 1200, 600, 120);
      expect(centers).toHaveLength(14);
      for (const center of centers) {
        expect(center.x).toBeGreaterThanOrEqual(0);
        expect(center.x).toBeLessThanOrEqual(1200);
        expect(center.y).toBeGreaterThanOrEqual(0);
        expect(center.y).toBeLessThanOrEqual(600);
      }
    }
  });

  it('wraps a tall stack into columns whose tokens and names never overlap', () => {
    const tall: Show = {
      ...show,
      stage: { ...show.stage, width: 1200, depth: 600 },
      marks: [
        { id: 'mid', label: 'M', name: 'Middle', position: { x: 600, y: 300 } },
        { id: 'corner', label: 'K', name: 'Corner', position: { x: 20, y: 20 } },
      ],
      props: Array.from({ length: 16 }, (_, index) => ({ id: `p${index}`, name: `New prop ${index + 1}`, presetMarkId: 'mid' })),
      cues: [],
    };
    for (const markId of ['mid', 'corner']) {
      const positions = tall.props.map((prop) => ({ propId: prop.id, markId }));
      const slots = [...layoutStage(tall, positions).props.values()];
      const footprints = slots.map((slot) => ({
        x: Math.min(slot.center.x - 13, slot.label.x),
        y: slot.center.y - 13,
        width: Math.max(slot.center.x + 13, slot.label.x + slot.label.width) - Math.min(slot.center.x - 13, slot.label.x),
        height: 26,
      }));
      for (const [index, box] of footprints.entries()) {
        for (const other of footprints.slice(index + 1)) expect(boxesOverlap(box, other)).toBe(false);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(1200);
      }
    }
  });

  it('moves an overflow column away from a neighbouring mark', () => {
    const crowded: Show = {
      ...show,
      stage: { ...show.stage, width: 1200, depth: 600 },
      marks: [
        { id: 'first', label: 'M', name: 'First', position: { x: 600, y: 300 } },
        { id: 'second', label: 'N', name: 'Second', position: { x: 766, y: 300 } },
      ],
      props: Array.from({ length: 14 }, (_, index) => ({
        id: `p${index}`,
        name: `New prop ${String(index + 1).padStart(2, '0')}`,
        presetMarkId: index === 13 ? 'second' : 'first',
      })),
      cues: [],
    };
    const positions = crowded.props.map((prop) => ({ propId: prop.id, markId: prop.presetMarkId }));
    const slots = [...layoutStage(crowded, positions).props.values()];
    const footprints = slots.map((slot) => ({
      x: Math.min(slot.center.x - 13, slot.label.x),
      y: slot.center.y - 13,
      width: Math.max(slot.center.x + 13, slot.label.x + slot.label.width) - Math.min(slot.center.x - 13, slot.label.x),
      height: 26,
    }));
    for (const [index, box] of footprints.entries()) {
      for (const other of footprints.slice(index + 1)) expect(boxesOverlap(box, other)).toBe(false);
    }
    expect(collisions(crowded, positions)).toEqual([]);
  });

  it('uses a free overflow column even when an empty mark sits further down it', () => {
    const name = 'A'.repeat(50);
    const sparse: Show = {
      ...show,
      stage: { ...show.stage, width: 1200, depth: 600 },
      marks: [
        { id: 'busy', label: 'M', name: 'Busy', position: { x: 600, y: 300 } },
        { id: 'empty', label: 'E', name: 'Empty', position: { x: 83, y: 590 } },
      ],
      props: Array.from({ length: 13 }, (_, index) => ({ id: `p${index}`, name, presetMarkId: 'busy' })),
      cues: [],
    };
    const positions = sparse.props.map((prop) => ({ propId: prop.id, markId: 'busy' }));
    const layout = layoutStage(sparse, positions);
    const first = layout.props.get('p0');
    const thirteenth = layout.props.get('p12');
    expect(thirteenth && first && boxesOverlap(thirteenth.label, first.label)).toBe(false);
    expect(thirteenth?.center.x).not.toBe(600);
    expect(collisions(sparse, positions)).toEqual([]);
  });

  it('rechecks earlier candidates for a later, shorter column', () => {
    const name = 'Prop number';
    const busy: Show = {
      ...show,
      stage: { ...show.stage, width: 1000, depth: 600 },
      marks: [
        { id: 'main', label: 'M', name: 'Main', position: { x: 600, y: 300 } },
        { id: 'right', label: 'R', name: 'Right', position: { x: 766, y: 300 } },
        { id: 'upper', label: 'U', name: 'Upper', position: { x: 434, y: 50 } },
        { id: 'left', label: 'L', name: 'Left', position: { x: 102, y: 300 } },
      ],
      props: [
        ...Array.from({ length: 25 }, (_, index) => ({ id: `p${index}`, name, presetMarkId: 'main' })),
        { id: 'r0', name, presetMarkId: 'right' },
        { id: 'l0', name, presetMarkId: 'left' },
      ],
      cues: [],
    };
    const positions = busy.props.map((prop) => ({ propId: prop.id, markId: prop.presetMarkId }));
    const slots = [...layoutStage(busy, positions).props.values()];
    for (const [index, slot] of slots.entries()) {
      for (const other of slots.slice(index + 1)) {
        expect(slot.center.x === other.center.x && slot.center.y === other.center.y).toBe(false);
        expect(boxesOverlap(slot.label, other.label)).toBe(false);
      }
    }
  });
});

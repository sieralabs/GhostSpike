import { describe, expect, it } from 'vitest';
import { correctionMarkerPositions } from '../src/stage';

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe('correctionMarkerPositions', () => {
  it('keeps isolated markers at their midpoints', () => {
    expect(
      correctionMarkerPositions(
        [
          { x: 100, y: 120 },
          { x: 320, y: 260 },
        ],
        400,
        400,
      ),
    ).toEqual([
      { x: 100, y: 120 },
      { x: 320, y: 260 },
    ]);
  });

  it('separates simultaneous correction markers with the same midpoint', () => {
    const positions = correctionMarkerPositions(
      [
        { x: 200, y: 160 },
        { x: 200, y: 160 },
      ],
      400,
      400,
    );
    expect(positions[0]).toEqual({ x: 200, y: 160 });
    expect(distance(positions[0]!, positions[1]!)).toBeGreaterThanOrEqual(24);
  });



  it('uses a fresh search for three coincident markers', () => {
    const positions = correctionMarkerPositions(
      [
        { x: 200, y: 160 },
        { x: 200, y: 160 },
        { x: 200, y: 160 },
      ],
      400,
      400,
    );
    for (const [index, position] of positions.entries()) {
      for (const other of positions.slice(index + 1)) expect(distance(position, other)).toBeGreaterThanOrEqual(24);
    }
  });

  it('reserves future midpoints before moving an overlapping marker', () => {
    const positions = correctionMarkerPositions(
      [
        { x: 200, y: 160 },
        { x: 200, y: 160 },
        { x: 200, y: 184 },
      ],
      400,
      400,
    );
    expect(positions[2]).toEqual({ x: 200, y: 184 });
    for (const [index, position] of positions.entries()) {
      for (const other of positions.slice(index + 1)) expect(distance(position, other)).toBeGreaterThanOrEqual(24);
    }
  });
});

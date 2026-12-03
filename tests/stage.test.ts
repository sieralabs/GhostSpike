import { describe, expect, it } from 'vitest';
import { correctionMarkerRows } from '../src/stage';

describe('correctionMarkerRows', () => {
  it('places simultaneous correction markers with the same midpoint on separate rows', () => {
    expect(
      correctionMarkerRows([
        { x: 200, y: 160 },
        { x: 200, y: 160 },
        { x: 320, y: 160 },
        { x: 200, y: 160 },
      ]),
    ).toEqual([0, 1, 0, 2]);
  });
});

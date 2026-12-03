import { describe, expect, it } from 'vitest';
import { correctionLabelRows } from '../src/stage';

describe('correctionLabelRows', () => {
  it('places simultaneous correction labels with the same midpoint on separate rows', () => {
    expect(
      correctionLabelRows([
        { x: 200, y: 160 },
        { x: 200, y: 160 },
        { x: 320, y: 160 },
        { x: 200, y: 160 },
      ]),
    ).toEqual([0, 1, 0, 2]);
  });
});

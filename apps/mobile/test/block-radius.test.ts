import { describe, expect, it } from 'vitest';
import { BLOCK_RADIUS_MAX, BLOCK_RADIUS_MIN, blockRadius } from '../src/components/day/block-radius';

describe('blockRadius', () => {
  it('is 40% of the shorter side while a block is short, so it reads as a pill', () => {
    expect(blockRadius(336, 22)).toBeCloseTo(8.8);
    expect(blockRadius(200, 26)).toBeCloseTo(10.4);
  });

  it('uses the shorter side, so a wide short block stays tight', () => {
    expect(blockRadius(400, 13)).toBeCloseTo(13 * 0.4);
    expect(blockRadius(20, 300)).toBeCloseTo(20 * 0.4);
  });

  it('clamps to 2 and 11 pt', () => {
    expect(blockRadius(4, 4)).toBe(BLOCK_RADIUS_MIN);
    expect(blockRadius(400, 400)).toBe(BLOCK_RADIUS_MAX);
  });

  it('treats non-positive sizes as empty', () => {
    expect(blockRadius(0, 80)).toBe(BLOCK_RADIUS_MIN);
    expect(blockRadius(-10, 40)).toBe(BLOCK_RADIUS_MIN);
  });
});

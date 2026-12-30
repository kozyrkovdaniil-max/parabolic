import { describe, expect, it } from 'vitest';
import { energyAt, relativeEnergy } from '../src/components/day/energy-tint';

describe('energy tint', () => {
  it('pins asleep samples to the low end of the scale', () => {
    expect(relativeEnergy(80, 40, 80, true)).toBe(0);
    expect(relativeEnergy(80, 40, 80, false)).toBe(1);
    expect(relativeEnergy(40, 40, 80, false)).toBe(0);
  });

  it('interpolates the curve at a time between samples', () => {
    const points = [{ t: 0, value: 40 }, { t: 10, value: 60 }];
    expect(energyAt(points, 0)).toBe(40);
    expect(energyAt(points, 5)).toBe(50);
    expect(energyAt(points, 10)).toBe(60);
    expect(energyAt(points, 20)).toBe(60);
    expect(energyAt([], 0)).toBe(0);
  });
});

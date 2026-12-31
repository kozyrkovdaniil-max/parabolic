import { describe, expect, it } from 'vitest';
import { HOUR, fromWall } from '@parabolic/shared';
import { DRIFT_AT_REST, GLOW, TINT, driftPose, type DriftPose } from '../src/design/drift';
import { home } from '../src/design/home-tokens';
import { paper } from '../src/design/paper-tokens';
import { skyAt, type Sky } from '../src/state/sky';

const W = 402, H = 874;
type RGB = [number, number, number];
const rgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };

type Stop = [number, RGB, number];
function ramp(d: number, stops: Stop[]): { pm: RGB; a: number } {
  const v = Math.min(1, d);
  for (let i = 1; i < stops.length; i++) {
    const [p0, c0, a0] = stops[i - 1] as Stop, [p1, c1, a1] = stops[i] as Stop;
    if (v <= p1) {
      const t = (v - p0) / (p1 - p0);
      return { pm: [0, 1, 2].map(k => (c0[k] as number) * a0 * (1 - t) + (c1[k] as number) * a1 * t) as RGB, a: a0 + (a1 - a0) * t };
    }
  }
  return { pm: [0, 0, 0], a: 0 };
}

/** The colour on screen at a point, composited the way GlowBackground draws its two layers. */
function pixel(x: number, y: number, sky: Sky, p: DriftPose): RGB {
  const [bright, mid, deep, low] = sky.map(rgb) as [RGB, RGB, RGB, RGB];
  const bg = rgb(paper.color.bg);
  let out: RGB = bg;
  const { body, bright: spot, tint } = GLOW;
  const violet = rgb(TINT);
  const layers: [number, number, number, number, Stop[]][] = [
    [W * (body.x + p.bandX), H * (body.y + p.bandY), W * body.rx, H * body.ry, [[0, mid, 1], [0.36, deep, 1], [0.7, low, 1], [1, low, 0]]],
    [W * (tint.x + p.bloomX), H * (tint.y + p.bloomY), W * tint.rx, H * tint.ry, [[0, violet, GLOW.tintAlpha], [1, violet, 0]]],
    [W * (spot.x + p.bloomX), H * (spot.y + p.bloomY), W * spot.rx * p.bloomScale, H * spot.ry * p.bloomScale, [[0, bright, GLOW.brightAlpha], [1, bright, 0]]],
  ];
  for (const [cx, cy, rx, ry, stops] of layers) {
    const { pm, a } = ramp(Math.hypot((x - cx) / rx, (y - cy) / ry), stops);
    out = [0, 1, 2].map(k => (pm[k] as number) + (out[k] as number) * (1 - a)) as RGB;
  }
  return out;
}

const TIMES = Array.from({ length: 60 }, (_, i) => i * 7);
const poses = TIMES.map(driftPose);

describe('the aura drift', () => {
  it('stays within its limits at every moment', () => {
    for (const p of poses) {
      expect(Math.abs(p.bloomX)).toBeLessThanOrEqual(0.138);
      expect(Math.abs(p.bandX)).toBeLessThanOrEqual(0.097);
      expect(Math.abs(p.bandY)).toBeLessThanOrEqual(0.02);
    }
  });

  it('never takes the bright glow further down or larger than it rests', () => {
    for (const p of poses) {
      expect(p.bloomY).toBeLessThanOrEqual(0);
      expect(p.bloomScale).toBeLessThanOrEqual(1);
    }
  });

  it('really moves, and does not repeat within a few minutes', () => {
    const a = driftPose(3), b = driftPose(13), c = driftPose(3 + 24);
    expect(Math.abs(a.bloomX - b.bloomX)).toBeGreaterThan(0.01);
    expect(a.bloomX).toBeCloseTo(c.bloomX, 6);
    expect(a.bandX).not.toBeCloseTo(c.bandX, 2);
  });

  it('keeps the layers inside their overhang', () => {
    for (const p of poses) expect(Math.abs(p.bloomX) + (1 - p.bloomScale) * 0.96).toBeLessThan(0.25);
  });
});

describe('headlines over the aura', () => {
  const TZ = 'Europe/Rome';
  const midnight = fromWall(2026, 11, 5, 0, 0, TZ);
  const day: Sky[] = [...Object.values(home.sky), ...Array.from({ length: 48 }, (_, i) => skyAt(midnight + (i * HOUR) / 2, TZ, null))];
  const box: [number, number][] = [];
  for (let x = 17; x <= 385; x += 46) for (let y = 20; y <= 240; y += 22) box.push([x, y]);

  it.each([
    ['light words', paper.color.textOnSky],
    ['strong words', paper.color.textPrimary],
  ])('keeps %s at 3:1 or better over every sky, at rest and adrift', (_n, ink) => {
    let worst = Infinity;
    for (const sky of day) {
      for (const p of [DRIFT_AT_REST, ...poses]) {
        for (const [x, y] of box) worst = Math.min(worst, contrast(rgb(ink), pixel(x, y, sky, p)));
      }
    }
    expect(worst).toBeGreaterThanOrEqual(3);
  });
});

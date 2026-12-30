import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ZOOM_MAX, ZOOM_MIN, clampZoom, pinchAnchorMin, pinchScaleY, pinchScrollY, pinchTextTransform, pinchUnscale } from '../src/state/pinch-zoom';

const PER = 56 / 60;
const gridTop = 160;
const focalY = 400;

describe('pinch zoom', () => {
  it('keeps the minute under the fingers when the zoom changes', () => {
    const scroll = 800;
    const zoom = 1;
    const anchor = pinchAnchorMin(scroll, focalY, gridTop, PER, zoom);
    for (const z of [0.6, 1, 1.5, 2.4, 3.2]) {
      const next = pinchScrollY(anchor, PER, z, gridTop, focalY);
      expect(pinchAnchorMin(next, focalY, gridTop, PER, z)).toBeCloseTo(anchor, 8);
    }
  });

  it('clamps to the allowed range', () => {
    expect(clampZoom(0.1)).toBe(ZOOM_MIN);
    expect(clampZoom(9)).toBe(ZOOM_MAX);
    expect(clampZoom(1.2)).toBe(1.2);
  });

  it('keeps the default bounds as literals inside the worklet, not as default arguments of the module consts', () => {
    // Default args of ZOOM_MIN/ZOOM_MAX are not captured on the UI runtime.
    const src = readFileSync(new URL('../src/state/pinch-zoom.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/function clampZoom\([^)]*=\s*ZOOM_/);
    expect(ZOOM_MIN).toBe(0.6);
    expect(ZOOM_MAX).toBe(3.2);
  });

  it('scales a layout at the committed zoom so it matches the live zoom', () => {
    expect(pinchScaleY(2, 1)).toBe(2);
    expect(pinchScaleY(1, 1)).toBe(1);
    expect(pinchScaleY(1.5, 2)).toBeCloseTo(0.75);
  });

  it('leaves text its own height inside the stretched grid, at every zoom and starting zoom', () => {
    for (const laid of [0.6, 1, 2.4]) for (const live of [0.6, 1, 1.7, 3.2]) {
      expect(pinchScaleY(live, laid) * pinchUnscale(live, laid)).toBeCloseTo(1, 10);
    }
    expect(pinchUnscale(1.3, 1.3)).toBe(1); // nothing to cancel at rest
  });

  it('keeps a title at the top of a tall block, and in the middle of an ordinary one', () => {
    /** Where a point `y` of the label ends up on screen, from its block's top edge. */
    const onScreen = (y: number, h: number, live: number, fromTop: boolean) => {
      const [{ translateY }, { scaleY }] = pinchTextTransform(pinchUnscale(live, 1), h, fromTop);
      return (h / 2 + translateY + (y - h / 2) * scaleY) * pinchScaleY(live, 1);
    };
    for (const live of [0.6, 1, 1.8, 3.2]) {
      expect(onScreen(12, 120, live, true)).toBeCloseTo(12, 8);
      expect(onScreen(25, 50, live, false)).toBeCloseTo(25 * live, 8);
    }
  });
});

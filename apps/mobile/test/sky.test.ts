import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE, fromWall, sunTimes } from '@parabolic/shared';
import { home } from '../src/design/home-tokens';
import { dimSky, isLowCapacityDay, skyAt } from '../src/state/sky';

const LONDON = { name: 'London', lat: 51.5, lon: -0.1 };
const TROMSO = { name: 'Tromsø', lat: 69.6, lon: 19 };
const TZ = 'Europe/London';
const sun = (y: number, m: number, d: number) => {
  const s = sunTimes(fromWall(y, m, d, 12, 0, TZ), LONDON.lat, LONDON.lon, TZ);
  if (!s) throw new Error('expected sun times in London');
  return s;
};

describe('the day sky', () => {
  const s = sun(2026, 6, 21);
  it.each([
    ['first light an hour before sunrise', s.sunrise - HOUR, home.sky.firstLight],
    ['morning an hour after sunrise', s.sunrise + HOUR, home.sky.morning],
    ['midday at solar noon', s.solarNoon, home.sky.midday],
    ['afternoon three hours before sunset', s.sunset - 3 * HOUR, home.sky.afternoon],
    ['golden hour an hour before sunset', s.sunset - HOUR, home.sky.golden],
    ['sunset at sunset', s.sunset, home.sky.sunset],
    ['blue hour 40 minutes after sunset', s.sunset + 40 * MINUTE, home.sky.blue],
  ])('shows %s', (_n, t, want) => {
    expect(skyAt(t, TZ, LONDON)).toEqual(want);
  });

  it('holds night through the dark hours', () => {
    const w = sun(2026, 3, 10);
    expect(skyAt(w.sunset + 150 * MINUTE, TZ, LONDON)).toEqual(home.sky.night);
    expect(skyAt(w.sunset + 4 * HOUR, TZ, LONDON)).toEqual(home.sky.night);
    expect(skyAt(w.sunrise - 3 * HOUR, TZ, LONDON)).toEqual(home.sky.night);
  });

  it('blends smoothly between two skies', () => {
    const mid = skyAt(s.sunset - 30 * MINUTE, TZ, LONDON);
    expect(mid).not.toEqual(home.sky.golden);
    expect(mid).not.toEqual(home.sky.sunset);
    for (const stop of mid) expect(stop).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('follows the real sun, so the same clock time differs by season', () => {
    const at19 = (m: number, d: number) => skyAt(fromWall(2026, m, d, 19, 0, TZ), TZ, LONDON);
    expect(at19(12, 21)).toEqual(home.sky.night);
    expect(at19(6, 21)).not.toEqual(home.sky.night);
  });

  it('keeps pace with the sun across a clock change', () => {
    for (const d of [28, 29]) {
      const x = sun(2026, 3, d);
      expect(skyAt(x.sunset - HOUR, TZ, LONDON)).toEqual(home.sky.golden);
      expect(skyAt(x.sunset, TZ, LONDON)).toEqual(home.sky.sunset);
    }
  });

  it('uses the same answer however often it is asked', () => {
    expect(skyAt(s.solarNoon + 1234, TZ, LONDON)).toEqual(skyAt(s.solarNoon + 1234, TZ, LONDON));
  });
});

describe('the fallback schedule', () => {
  const wall = (h: number, m = 0) => fromWall(2026, 11, 5, h, m, TZ);
  it.each([
    ['06:00', wall(6), home.sky.firstLight],
    ['08:00', wall(8), home.sky.morning],
    ['13:00', wall(13), home.sky.midday],
    ['16:00', wall(16), home.sky.afternoon],
    ['18:00', wall(18), home.sky.golden],
    ['19:00', wall(19), home.sky.sunset],
    ['19:40', wall(19, 40), home.sky.blue],
    ['21:30', wall(21, 30), home.sky.night],
  ])('runs on the clock with no saved city: %s', (_n, t, want) => {
    expect(skyAt(t, TZ, null)).toEqual(want);
  });

  it('keeps wall-clock times across a clock change', () => {
    for (const d of [28, 29]) expect(skyAt(fromWall(2026, 3, d, 19, 0, TZ), TZ, null)).toEqual(home.sky.sunset);
  });

  it('applies during polar day and polar night', () => {
    const oslo = 'Europe/Oslo';
    for (const m of [6, 12]) {
      expect(skyAt(fromWall(2026, m, 21, 13, 0, oslo), oslo, TROMSO)).toEqual(home.sky.midday);
    }
  });

  it('applies when a very short day puts the skies out of order', () => {
    const oslo = 'Europe/Oslo';
    const nearPolar = { name: 'Far north', lat: 66.2, lon: 15 };
    expect(skyAt(fromWall(2026, 12, 15, 13, 0, oslo), oslo, nearPolar)).toEqual(home.sky.midday);
  });
});

describe('a low-capacity day', () => {
  it('dims the sky toward its darkest stop, leaving that stop alone', () => {
    const dim = dimSky(home.sky.midday);
    expect(dim[3]).toBe(home.sky.midday[3]);
    for (const k of [0, 1, 2] as const) expect(dim[k]).not.toBe(home.sky.midday[k]);
  });

  it('never changes the sky to a different hue family at golden hour', () => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(dimSky(home.sky.golden)[0].slice(i, i + 2), 16)) as [number, number, number];
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
  });

  it('stays blue at every hour: no sky is warmer than it is blue', () => {
    for (const sky of Object.values(home.sky)) for (const c of sky) {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
      expect(b).toBeGreaterThan(Math.max(r, g));
    }
  });

  it('counts as low only below the threshold', () => {
    expect(isLowCapacityDay({ value: 44, confidence: 'high' })).toBe(true);
    expect(isLowCapacityDay({ value: 45, confidence: 'high' })).toBe(false);
  });

  it('does not dim on low confidence, because unknown is not poor', () => {
    expect(isLowCapacityDay({ value: 10, confidence: 'low' })).toBe(false);
  });
});

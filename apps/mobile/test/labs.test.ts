/**
 * The build flag `EXPO_PUBLIC_PARABOLIC_LABS` (PAR-167): without it nothing made up is shown or bundled.
 * The screens are checked in `perf/render-smoke.test.ts`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromWall } from '@parabolic/shared';

const require = createRequire(import.meta.url);
const appSrc = join(__dirname, '../src');
const appRoot = join(__dirname, '..');

/** The modules as a fresh build with this value of the flag sees them: nothing installed, nothing cached. */
async function build(flag: '' | '1') {
  vi.resetModules();
  vi.stubEnv('EXPO_PUBLIC_PARABOLIC_LABS', flag);
  return {
    labs: await import('../src/state/labs'),
    pages: await import('../src/components/pages'),
    search: await import('../src/state/search'),
    store: (await import('../src/state/store')).useStore,
  };
}
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

const TZ = 'Europe/Rome';
const data = {
  tasks: [], projects: [], milestones: [], events: [], now: fromWall(2026, 12, 29, 10, 0, TZ), tz: TZ,
  settings: { workdayStart: 510, workdayEnd: 1320, minWindowMin: 10, timeZone: TZ },
};

describe('with labs off', () => {
  it('finds neither Holding co. nor Delegate in search, nor the demo settings', async () => {
    const { search } = await build('');
    const titles = (q: string) => search.searchAll(q, 'all', data).filter(h => h.group !== 'actions').map(h => h.title);
    for (const q of ['holding', 'delegate', 'atlas']) expect(titles(q), q).toEqual([]);
    expect(titles('demo')).toEqual([]);
  });

  it('starts the pager at Home, keeping the page numbers', async () => {
    const { pages } = await build('');
    expect(pages.FIRST_PAGE).toBe(1);
    expect(pages.PAGE).toEqual({ holding: 0, home: 1, timeline: 2, health: 3 });
  });

  it('has no demo world to switch to', async () => {
    const { store } = await build('');
    const before = store.getState();
    before.setDemo(true);
    before.reset();
    before.setScenario('short_sleep');
    expect(store.getState()).toBe(before);
    expect(before.demo).toBe(false);
  });

  it('never saves demo mode, so a phone left in it opens on its own data', async () => {
    await build('');
    const { META_KEYS } = await import('../src/state/persistence');
    for (const key of ['demo', 'scenario', 'clockMode']) expect(META_KEYS).not.toContain(key);
  });

  it('turns a link to a hidden screen into Home, and leaves other links alone', async () => {
    await build('');
    const { redirectSystemPath } = await import('../src/app/+native-intent');
    const to = (path: string) => redirectSystemPath({ path, initial: true });
    for (const path of ['parabolic://delegate', '/delegate-brief?id=t1', 'parabolic:///holding/org', '/holding/agent/a1'])
      expect(to(path), path).toBe('/');
    for (const path of ['parabolic:///', 'parabolic://feed', '/task/delegate', '/insights']) expect(to(path), path).toBe(path);
  });
});

describe('with labs on', () => {
  it('finds Holding co. and the demo settings, and starts the pager at Holding co.', async () => {
    const { search, pages } = await build('1');
    expect(search.searchAll('delegate', 'screens', data).map(h => h.title)).toEqual(['Holding co.']);
    expect(search.searchAll('demo', 'settings', data).map(h => h.title)).toEqual(['Demo clock', 'Demo data']);
    expect(pages.FIRST_PAGE).toBe(0);
  });

  it('opens a link to a hidden screen', async () => {
    await build('1');
    const { redirectSystemPath } = await import('../src/app/+native-intent');
    expect(redirectSystemPath({ path: 'parabolic://delegate', initial: true })).toBe('parabolic://delegate');
  });
});

describe('demo data in the sources', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /(?<!\.d)\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);

  it('is imported only by the demo world and the benchmark; types are fine', () => {
    const value = /(?:^|\n)\s*(?:import(?!\s+type\b)|export(?!\s+type\b))[^;]*?from\s+['"]@parabolic\/fixtures['"]|(?<!typeof )(?:require|import)\(\s*['"]@parabolic\/fixtures['"]/;
    const found = files(appSrc).filter(f => value.test(readFileSync(f, 'utf8'))).map(f => relative(appSrc, f)).sort();
    expect(found).toEqual(['state/demo-world.ts', 'state/dev-bench.ts']);
  });
});

describe('the routes a build leaves out', () => {
  interface Config { resolver: { blockList?: RegExp | RegExp[] } }
  const metro = (nodeEnv: string, flag: string): RegExp[] => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('EXPO_PUBLIC_PARABOLIC_LABS', flag);
    delete require.cache[require.resolve('../metro.config.js')];
    const { resolver } = require('../metro.config.js') as Config;
    delete require.cache[require.resolve('../metro.config.js')];
    return [resolver.blockList ?? []].flat();
  };
  const blocked = (list: RegExp[], file: string) => list.some(r => new RegExp(r.source, r.flags.replace('g', '')).test(join(appRoot, file)));
  const hidden = ['src/app/holding/org.tsx', 'src/app/holding/agent/[id].tsx', 'src/app/delegate.tsx', 'src/app/delegate-brief.tsx'];
  const kept = ['src/app/developer.tsx', 'src/app/index.tsx', 'src/components/delegate/delegate-screen.tsx', 'src/state/delegate.ts'];

  it('are the Holding co. and Delegate routes, in a production build with labs off', () => {
    const list = metro('production', '');
    for (const file of hidden) expect(blocked(list, file), file).toBe(true);
    for (const file of kept) expect(blocked(list, file), file).toBe(false);
    // Expo's own entries stay, and Metro can only join entries that share their flags.
    expect(list.length).toBeGreaterThan(metro('development', '').length);
    expect(new Set(list.map(r => r.flags)).size).toBe(1);
  });

  it('are none in development, or with labs on', () => {
    for (const list of [metro('development', ''), metro('production', '1')])
      for (const file of hidden) expect(blocked(list, file), file).toBe(false);
  });
});

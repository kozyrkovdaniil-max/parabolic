/**
 * The build flag `EXPO_PUBLIC_PARABOLIC_LABS` (PAR-167): without it nothing made up is shown or bundled.
 * The screens are checked in `perf/render-smoke.test.ts`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromWall } from '@parabolic/shared';

const appSrc = join(__dirname, '../src');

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

  it('starts the pager at Home', async () => {
    const { pages } = await build('');
    expect(pages.FIRST_PAGE).toBe(0);
    expect(pages.PAGE).toEqual({ home: 0, timeline: 1, health: 2 });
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

  it('turns a link to a removed screen into Home, and leaves other links alone', async () => {
    await build('');
    const { redirectSystemPath } = await import('../src/app/+native-intent');
    const to = (path: string) => redirectSystemPath({ path, initial: true });
    for (const path of ['parabolic://delegate', '/delegate-brief?id=t1', 'parabolic:///holding/org', '/holding/agent/a1'])
      expect(to(path), path).toBe('/');
    for (const path of ['parabolic:///', 'parabolic://feed', '/task/delegate', '/insights']) expect(to(path), path).toBe(path);
  });
});

describe('with labs on', () => {
  it('finds the demo settings and neither removed screen, and starts the pager at Home', async () => {
    const { search, pages } = await build('1');
    for (const q of ['holding', 'delegate', 'atlas']) expect(search.searchAll(q, 'screens', data), q).toEqual([]);
    expect(search.searchAll('demo', 'settings', data).map(h => h.title)).toEqual(['Demo clock', 'Demo data']);
    expect(pages.FIRST_PAGE).toBe(0);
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

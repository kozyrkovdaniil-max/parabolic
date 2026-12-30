/**
 * In-app search over tasks, calendar events, settings, screens and one action.
 * Pure: the screen passes in what exists, this returns grouped, ranked hits with the matched span.
 */
import { PAGE, type PageIndex } from '../components/pages';
import { LABS } from './labs';
import { MONTH_NAMES, WEEKDAY_SHORT, dayDiff, formatHM, toWall, type FixedEvent, type Instant, type Milestone, type Project, type Task } from '@parabolic/shared';

export type Scope = 'all' | 'tasks' | 'goals' | 'events' | 'settings' | 'screens';
export type Group = 'tasks' | 'goals' | 'events' | 'screens' | 'settings' | 'actions';
export const GROUP_ORDER: Group[] = ['tasks', 'goals', 'events', 'screens', 'settings', 'actions'];
export const GROUP_LABEL: Record<Group, string> = { tasks: 'Tasks', goals: 'Goals', events: 'Calendar', screens: 'Screens', settings: 'Settings', actions: 'Actions' };

export type Target =
  | { kind: 'route'; href: string }
  | { kind: 'page'; page: PageIndex }
  | { kind: 'day'; day: Instant };

export interface Hit {
  id: string;
  group: Group;
  title: string;
  subtitle: string;
  trailing?: string;
  /** [start, end) of the match in `title`, or null when only a keyword matched. */
  match: [number, number] | null;
  target: Target;
  /** A calendar event that has already ended: listed after upcoming ones and drawn quieter. */
  past?: boolean;
}

export interface SearchResults {
  hits: Hit[];
  /** Everything that matched in each group, before the per-group cap: "See all 12", and the counts on the scope chips. */
  total: Record<Group, number>;
}

export const SCREENS: { title: string; subtitle: string; keywords: string; target: Target }[] = [
  { title: 'Home', subtitle: 'Your day at a glance', keywords: 'brief today', target: { kind: 'page', page: PAGE.home } },
  { title: 'Timeline', subtitle: 'Your day, hour by hour', keywords: 'day schedule calendar energy', target: { kind: 'page', page: PAGE.timeline } },
  { title: 'Health', subtitle: 'Readiness, sleep and recovery', keywords: 'insights rings body signals', target: { kind: 'page', page: PAGE.health } },
  ...(LABS ? [{ title: 'Holding co.', subtitle: 'Your AI-led organisation, run by Atlas', keywords: 'atlas agents delegate missions approvals team organisation', target: { kind: 'page' as const, page: PAGE.holding } }] : []),
  { title: 'Insights', subtitle: 'Performance and recovery', keywords: 'stats capacity readiness', target: { kind: 'route', href: '/insights' } },
  { title: 'Next actions', subtitle: 'Ranked for your energy and calendar', keywords: 'feed activity suggestions', target: { kind: 'route', href: '/feed' } },
  { title: 'Profile', subtitle: 'You, objectives, health, settings', keywords: 'you account', target: { kind: 'route', href: '/you' } },
  { title: 'Objectives', subtitle: 'Projects and goals', keywords: 'projects goals', target: { kind: 'route', href: '/objectives' } },
  { title: 'Health intelligence', subtitle: 'Capacity, baselines, adapt to signals', keywords: 'sleep hrv heart wearable', target: { kind: 'route', href: '/health' } },
];

export interface SettingItem { title: string; subtitle: string; keywords: string; href: string; value?: (s: { workdayStart: number; workdayEnd: number; minWindowMin: number; timeZone: string }) => string }
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const SETTINGS: SettingItem[] = [
  { title: 'Day starts', subtitle: 'Settings → Workday', keywords: 'workday morning hours', href: '/settings', value: s => hhmm(s.workdayStart) },
  { title: 'Day ends', subtitle: 'Settings → Workday', keywords: 'workday evening hours', href: '/settings', value: s => hhmm(s.workdayEnd) },
  { title: 'Shortest opening', subtitle: 'Settings → Workday', keywords: 'gap window minimum', href: '/settings', value: s => `${s.minWindowMin} min` },
  { title: 'Time zone', subtitle: 'Settings · follows your phone', keywords: 'clock region', href: '/settings', value: s => s.timeZone },
  { title: 'Export my data', subtitle: 'Profile → Your data', keywords: 'export download backup json privacy', href: '/data' },
  { title: 'Delete everything', subtitle: 'Profile → Your data', keywords: 'delete erase remove reset privacy account', href: '/data' },
  { title: 'Health Connect', subtitle: 'Profile → Health', keywords: 'health sleep hrv heart rate steps oura wearable connect', href: '/health-connect' },
  { title: 'Calendars', subtitle: 'Profile → Calendars', keywords: 'calendar google events permission meetings', href: '/calendars' },
  ...(LABS ? [
    { title: 'Demo clock', subtitle: 'Settings → Developer', keywords: 'time simulate', href: '/settings' },
    { title: 'Demo data', subtitle: 'Settings → Developer', keywords: 'typical rested short sleep no device', href: '/settings' },
  ] : []),
  { title: 'Adapt to health signals', subtitle: 'Health intelligence', keywords: 'wearable sleep hrv', href: '/health' },
  { title: 'Replay setup', subtitle: 'Settings', keywords: 'onboarding intro welcome', href: '/settings' },
  { title: 'Assistant', subtitle: 'Profile → Assistant', keywords: 'hermes agent', href: '/assistant' },
  { title: 'Weather city', subtitle: 'Home → Weather', keywords: 'weather location forecast', href: '/weather-city' },
];

/**
 * Case- and accent-insensitive text, with where each folded character came from so a match can be highlighted in
 * the original title ("cafe" finds "Café"). Titles repeat across keystrokes, so folds are cached.
 */
interface Folded { text: string; at: number[] }
const folds = new Map<string, Folded>();
function fold(s: string): Folded {
  const hit = folds.get(s);
  if (hit) return hit;
  let text = '';
  const at: number[] = [];
  let i = 0;
  for (const ch of s) {
    let f = ch;
    try { f = ch.normalize('NFD'); } catch { /* no Unicode data: compare as typed */ }
    f = f.replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const c of f) { text += c; at.push(i); }
    i += ch.length;
  }
  const out = { text, at };
  if (folds.size > 2000) folds.clear();
  folds.set(s, out);
  return out;
}

/** The span in the original string for [a, b) in its fold. */
function span(f: Folded, original: string, a: number, b: number): [number, number] {
  const start = f.at[a] ?? 0;
  const end = b < f.at.length ? f.at[b] ?? original.length : original.length;
  return [start, Math.max(start + 1, end)];
}

const BOUNDARY = /[\s\-–—·/,.:;()[\]"'“”‘’&+]/;
const wordStartAt = (t: string, i: number) => i === 0 || BOUNDARY.test(t[i - 1] ?? ' ');
/** Where `token` starts a word in `t`, or -1. */
function wordStart(t: string, token: string): number {
  for (let i = t.indexOf(token); i >= 0; i = t.indexOf(token, i + 1)) if (wordStartAt(t, i)) return i;
  return -1;
}

interface Query { full: string; tokens: string[] }
function parse(raw: string): Query {
  const full = fold(raw.trim().replace(/\s+/g, ' ')).text;
  return { full, tokens: full.split(' ').filter(Boolean) };
}

/**
 * 0 starts the title, 1 starts a word, 2 every word of the query starts a word (any order: "call client"),
 * 3 inside a word, 4 a keyword or the project only. null: no match.
 */
function rank(q: Query, title: string, keywords = ''): { score: number; match: [number, number] | null } | null {
  const f = fold(title);
  const t = f.text;
  const i = t.indexOf(q.full);
  if (i === 0) return { score: 0, match: span(f, title, 0, q.full.length) };
  const w = wordStart(t, q.full);
  if (w > 0) return { score: 1, match: span(f, title, w, w + q.full.length) };
  if (q.tokens.length > 1) {
    const starts = q.tokens.map(tok => wordStart(t, tok));
    if (starts.every(x => x >= 0)) return { score: 2, match: span(f, title, starts[0]!, starts[0]! + q.tokens[0]!.length) };
  }
  if (i > 0) return { score: 3, match: span(f, title, i, i + q.full.length) };
  const k = fold(keywords).text;
  if (k && (k.includes(q.full) || q.tokens.every(tok => k.includes(tok) || t.includes(tok)))) return { score: 4, match: null };
  return null;
}

interface Ranked { score: number; hit: Hit; order: number }
const byScore = (a: Ranked, b: Ranked) => a.score - b.score || a.order - b.order || a.hit.title.localeCompare(b.hit.title);

/** "Today", "Tomorrow", "Yesterday", else "Thu 22", with the month when it is not this month. */
function dayLabel(t: Instant, now: Instant, tz: string): string {
  const d = dayDiff(now, t, tz);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  const w = toWall(t, tz);
  const n = toWall(now, tz);
  const month = w.month !== n.month || w.year !== n.year ? ` ${MONTH_NAMES[w.month - 1]!.slice(0, 3)}` : '';
  return `${WEEKDAY_SHORT[w.weekday]} ${w.day}${month}`;
}

type SearchData = {
  tasks: Task[]; projects: Project[]; milestones: Milestone[]; events: FixedEvent[]; now: Instant; tz: string;
  settings: { workdayStart: number; workdayEnd: number; minWindowMin: number; timeZone: string };
};

/**
 * Everything that matches, grouped and ranked. Under All each group shows its best few and repeats of one event
 * (a daily stand-up) collapse into the next one; a single scope lists more, every occurrence included.
 */
export function searchResults(raw: string, scope: Scope, data: SearchData, perGroup = scope === 'all' ? 5 : 50): SearchResults {
  const total: Record<Group, number> = { tasks: 0, goals: 0, events: 0, screens: 0, settings: 0, actions: 0 };
  const q = parse(raw);
  if (!q.full) return { hits: [], total };
  const out: Record<Group, Ranked[]> = { tasks: [], goals: [], events: [], screens: [], settings: [], actions: [] };
  const project = new Map(data.projects.map(p => [p.id, p.name]));

  for (const t of data.tasks) {
    if (t.status === 'archived') continue;
    const name = t.projectId ? project.get(t.projectId) : undefined;
    const r = rank(q, t.title, name);
    if (!r) continue;
    const done = t.status === 'done';
    // Open work first; a finished task is still findable, after the open ones that match as well.
    out.tasks.push({ score: r.score, order: done ? 1 : 0, hit: { id: `t:${t.id}`, group: 'tasks', title: t.title, subtitle: `${name ?? 'No objective'}${done ? ' · done' : ''}`, trailing: `${t.estimateMin} min`, match: r.match, target: { kind: 'route', href: `/task/${t.id}` } } });
  }

  for (const m of data.milestones) {
    if (m.status === 'dropped') continue;
    const objective = project.get(m.projectId);
    const r = rank(q, m.title, objective);
    if (!r) continue;
    const met = m.status === 'achieved';
    // Open goals first: scores run 0 to 4, so a finished goal's score is pushed past every open match.
    out.goals.push({ score: met ? r.score + 5 : r.score, order: 0, hit: { id: `m:${m.id}`, group: 'goals', title: m.title, subtitle: `${objective ?? 'Objective'}${met ? ' · met' : ''}`, match: r.match, target: { kind: 'route', href: `/goal/${m.id}` } } });
  }

  const matched: { score: number; e: FixedEvent; match: [number, number] | null }[] = [];
  for (const e of data.events) {
    const r = rank(q, e.title);
    if (r) matched.push({ score: r.score, e, match: r.match });
  }
  // Upcoming (or under way) first, soonest first; then past ones, most recent first.
  const when = (e: FixedEvent) => (e.end > data.now ? e.start - data.now : 1e15 + (data.now - e.start));
  matched.sort((a, b) => a.score - b.score || when(a.e) - when(b.e));
  total.events = matched.length;
  const seen = new Map<string, Ranked>();
  const more = new Map<Ranked, number>();
  for (const [order, m] of matched.entries()) {
    const key = fold(m.e.title).text;
    const first = seen.get(key);
    if (scope === 'all' && first) { more.set(first, (more.get(first) ?? 0) + 1); continue; }
    const past = m.e.end <= data.now;
    const ranked: Ranked = { score: m.score, order, hit: {
      id: `e:${m.e.id}`, group: 'events', title: m.e.title, past, match: m.match, target: { kind: 'day', day: m.e.start },
      subtitle: `${dayLabel(m.e.start, data.now, data.tz)} · ${formatHM(m.e.start, data.tz)} – ${formatHM(m.e.end, data.tz)}`,
    } };
    seen.set(key, ranked);
    out.events.push(ranked);
  }
  for (const [r, n] of more) r.hit.trailing = `+${n} more`;

  for (const s of SCREENS) {
    const r = rank(q, s.title, s.keywords);
    if (r) out.screens.push({ score: r.score, order: 0, hit: { id: `s:${s.title}`, group: 'screens', title: s.title, subtitle: s.subtitle, match: r.match, target: s.target } });
  }
  for (const s of SETTINGS) {
    const r = rank(q, s.title, s.keywords);
    if (r) out.settings.push({ score: r.score, order: 0, hit: { id: `g:${s.title}`, group: 'settings', title: s.title, subtitle: s.subtitle, trailing: s.value?.(data.settings), match: r.match, target: { kind: 'route', href: s.href } } });
  }
  const typed = raw.trim();
  if (typed.length >= 2) {
    out.actions.push({ score: 0, order: 0, hit: { id: 'a:add', group: 'actions', title: `Add “${typed}” as a task`, subtitle: 'Opens Capture', match: null, target: { kind: 'route', href: `/capture?title=${encodeURIComponent(typed)}` } } });
  }

  for (const g of GROUP_ORDER) if (g !== 'events') total[g] = out[g].length;
  // A scope shows just its own group; the add action belongs to All only.
  const shown: Group[] = scope === 'all' ? GROUP_ORDER : [scope];
  const hits = shown.flatMap(g => out[g].sort(byScore).slice(0, perGroup).map(x => x.hit));
  return { hits, total };
}

export function searchAll(raw: string, scope: Scope, data: SearchData, perGroup?: number): Hit[] {
  return searchResults(raw, scope, data, perGroup).hits;
}

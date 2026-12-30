# Development round 6 (29 Dec 2026) implementation plan

> PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`.

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development or superpowers:executing-plans, task by task. Steps use checkboxes.

**Goal:** make Parabolic safe and complete enough for Daniel to use every day on the Pixel, and cut by a third or more what a launch evaluates and builds.

**Architecture:** rules stay in pure functions (`state/*.ts`), changes go through store actions with an exact Undo, and screens only call them. Unfinished surfaces sit behind one build flag. Weight is cut in the Metro config and by building the Timeline later, so everything works on the current dev client.

**Tech stack:** TypeScript strict, Expo SDK 58, React Native 0.88, Zustand, Reanimated, Vitest, Metro.

**Spec:** `AGENTS.md`; the owner's goal for this round ("x100 better, x2-3 lighter, and closer to MVP so I could use it for real"); `docs/PLAN_DEV_R5.md`; `docs/perf/after-2026-11-17.md`; ADR 0005, 0008, 0009, 0011.

## Baseline, 29 Dec 2026 (`753414a`), and after, 30 Dec (`3c954f3`)

M1 Mac, Node 22.23. Nothing here was measured on the Pixel. "After" is the end of the round, with the review fixes in.

| Gate | Baseline | After |
| --- | --- | --- |
| Typecheck, lint | Pass | Pass |
| Tests | 103 files; 1,560 passed, 6 todo | 109 files; 1,713 passed, 6 todo |
| Android export (`perf:bundle`) | Pass. The iOS bundle was not rebuilt for this audit | Pass, Android and iOS |

| Bundle | Whole | Evaluated at launch |
| --- | ---: | ---: |
| `perf:bundle` (static count) | 4,325 KB, 2,271 modules | 3,005 KB, 1,683 modules; app code 687 KB |
| **Bundle actually run** (new, see below) | same | **first screen 3,357 KB, 1,938 modules; app code 689 KB** |
| After, static count | 4,006 KB, 2,140 modules | no longer reported: it means nothing with inline requires |
| **After, bundle actually run** | same | **first screen 1,992 KB, 1,177 modules; app code 383 KB** |

`perf:bundle` follows only the `require`s at the top of a file, and calls itself a floor. For this audit the exported bundle was run in Node against stand-ins for the native modules, until Home, the Timeline and Holding co. had rendered. Each module was counted when its code ran. This is the number to use from now on: the static count says 125 KB once requires are inline, which means nothing.

| Render (`perf:render`) | Mounts | After | Gestures | After | ms | After |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First frame | 117 | 118 | 7 | 7 | 10.5 | 10.8 |
| After the first frame | 382 | **175** | 50 | **29** | 28.2 (longest commit 14.4) | **12.3 (11.6)** |
| Timeline: first arrival (work moved off the launch) | none | 176 | none | 23 | none | 3.9 |
| Timeline: next day | 104 | 104 | 20 | 20 | 3.6 | 3.7 |
| Switch to week view | 302 | 302 | 68 | 68 | 3.4 | 3.4 |

The "after" times are the middle of three runs. The first ran while the machine was still busy from the bundle build (load 21) and was slower: 13.8 ms for the first frame, 14.2 after it.

| Engine (`bench`), median ms | Heavy, 230 tasks | After | Extreme, 1,150 | After |
| --- | ---: | ---: | ---: | ---: |
| `findDeadlineConflict(8)` | 4.6 | 4.7 | 25.0 | 24.9 |
| Full refresh | 3.8 | 3.9 | 18.1 | 18.1 |

The engine is unchanged since round 5. Rust stays closed (D4, waits on PAR-143).

### Where the weight is

| Package | At launch (static) | Whole |
| --- | ---: | ---: |
| `apps/mobile` | 568 KB | 1,214 KB |
| `react-native-reanimated` | 656 | 656 |
| `expo-router` | 479 | 479 |
| `react-native` | 286 | 672 |
| `react-native-gesture-handler` | 192 | 192 |
| `react-native-svg` | 122 | 123 |
| `react-native-worklets` | 99 | 99 |
| `@expo/ui` | 87 | 87 |
| `expo-symbols` icon table | about 78 | about 78 |
| `react-native-screens` | 50 | 70 |
| `number-flow-react-native` | 60 | 60 |
| `packages/scheduler` / `fixtures` / `agent` | 57 / 30 / 20 | 57 / 30 / 20 |

- **`@expo/ui` and `expo-symbols` are never used by the app.** expo-router loads them for native tabs, inside a `try`, as optional packages.
- **Nine Reanimated animation presets (Bounce, Flip, Zoom and others) are never used** by the app, `number-flow`, the bottom sheet or the router. They cost 95 KB. Only the Fade ones are.
- **Largest app files at launch:** `day-page.tsx` 100 KB, `quarter-view.tsx` 31, `fab-menu.tsx` 28, `home-page.tsx` 25, `quick-create.tsx` 23, `primitives.tsx` 23, `holding-page.tsx` 16, `fixtures/demo.ts` 15, `day-side-panel.tsx` 14, `state/holding.ts` 11.
- **Worklets are stored twice:** 866 of them also ship as text, 371 KB in all. Only Worklets' "bundle mode" removes that, and it needs native support.
- **No image or font ships in the JS export**, so there is nothing to trim there. Icons are drawn in SVG.

### What drives the mounts

Of the 382 mounts after the first frame, 201 are yesterday and tomorrow on the Timeline, about 150 are today's Timeline, and 31 are Holding co.

## Targets

| Measure | Baseline | Prototype (measured) | Target | After | Result | Owner's example |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| Evaluated by the first screen | 3,357 KB | 2,023 KB | **≤ 2,000 KB (−40%)** | **1,992 KB (−41%)** | Met, by 8 KB | ≤ 1,500 |
| App code by the first screen | 689 KB | 348 KB | **≤ 330 KB (−52%)** | **383 KB (−44%)** | **Missed by 53 KB** | ≤ 300 |
| Whole bundle | 4,325 KB | 4,005 KB | **≤ 3,950 KB (−9%)** | **4,006 KB (−7%)** | **Missed by 56 KB** | ≤ 2,200 |
| Mounts after the first frame | 382 | not built | **≤ 155 (−59%)** | **175 (−54%)** | **Missed by 20** | "cut sharply" |

**One of four met.** What to know when reading these:

- **The first-screen figure is not quite like for like.** Since PAR-168 the run opens a database and answers as a set-up phone; before, the database failed to open. The old way read 2,031 KB one commit earlier, above the target, and the new way 1,984 KB for the same code.
- **App code and the bundle** grew with what the round added: the review, the saved session, import, the blocked screen and first run. The prototype held none of that.
- **The 175 mounts** are today's Timeline page plus the pages beside Home. Going lower means splitting `day-page.tsx`, which waits for the Pixel.
- **"2–3x lighter" came out as:** app code at launch 1.8x (planned 2.1x), work after the first frame 2.2x in mounts and 2.3x in time (planned 2.5x), total code at launch 1.7x, the download 1.08x.

The prototype was a temporary Metro config: inline requires, the two optional packages and nine presets left out, and the Holding co., Delegate and Timings routes excluded.

**What is not reachable, and why.**

- **A 2,200 KB whole bundle.** React Native, Reanimated, expo-router, gesture-handler, SVG, Worklets and Screens are 2,291 KB before any app code. Getting there means replacing Reanimated or the router, which is a rewrite.
- **1,500 KB at the first screen.** With inline requires and the presets removed, those same libraries still evaluate about 1,500 KB by the time the pages beside Home are built, before any app code.
- **So the targets make it "2–3x lighter" for app code at launch (2.1x) and for work after the first frame (2.5x).** Total code at launch is 1.7x lighter. The download is about 1.1x.
- **Expo's tree shaking was tried and rejected.** It is marked unstable. It saves about 170 KB of the whole bundle, but combined with inline requires it evaluates 500 KB more by the time all three pages are built (2,883 against 2,370 KB).

**Only with a new dev-client build:** Worklets' bundle mode (up to about 370 KB), and removing native packages the app never imports (`expo-image`, `expo-glass-effect`, `expo-device`, `expo-web-browser`, `expo-symbols`, `@expo/ui`). Those shrink the APK, not the launch. Each one needs a check that no config plugin or peer uses it. Not this round.

## What the audit found

**The loop loses work**

1. **A task whose planned time has passed disappears from the plan.** `planDays` places only tasks without a `scheduledAt`, and draws a planned one only until it ends. Reproduced: a task planned for yesterday and due today at 17:00 is in none of the next 8 days, and the deadline question skips it too. It still ranks in Next actions. The Timeline shows nothing for it, today or on the day it was missed.
2. **A running focus session exists only inside its screen.** If Android closes the app, the whole session is gone.
3. **There is no review of the day.** Nothing asks about what did not happen.

**Data is not safe enough**

4. **Export exists, import does not.** The export also leaves out the name, the tasks accepted as late and the weather city.
5. **When the database cannot open, the app shows an empty app and a toast.** New tasks go to memory and are lost on close. With setup switched back on, it would look like a first launch.
6. **One unreadable row makes the whole load fail,** which leads to 5.

Sound already: encrypted storage, one transaction per change, migrations that each run once in a transaction, a newer schema refused, delete everything.

**Not ready for real use**

7. **Holding co., the page left of Home, always shows a made-up organisation.** Five teams, nine agents and decisions to approve, even with demo data off.
8. **Delegate is a dead end.** It is the first item in the plus menu. No assistant exists behind it, and saved briefs vanish on restart.
9. **Setup is switched off** (`SKIP_ONBOARDING = true` in `app/index.tsx`). `onboarded` therefore stays false, so the daily estimate record is never written. No objective exists either, and nothing else can create one, so goals cannot be used.
10. **Demo ids sit in real rules.** Capture gives importance 70 to the demo projects `studio` and `parabolic`, and treats `physical` as training.
11. **Demo data (30 KB) is loaded by the store on every launch**, and its switches are in Settings for everyone.

**Round 5 rough edges, confirmed**

12. An early swipe ignores the finger until the neighbour days exist, then jumps to it (`date-carousel.tsx`, `onUpdate`).
13. Capture's default of 60 shows as "A lot"; tapping "A lot" writes 65.
14. "Counts toward X." is copied into the task when it is attached, so renaming the goal leaves the old name.

**D1:** no substance screen, field or menu entry exists. The only mentions are one code comment and general sleep tips. Nothing to hide.

## Decisions this plan assumes (confirm with the go)

- **Missed tasks are never moved silently** (rule 4). The app shows them and asks. One tap puts them back in the queue, with Undo.
- **Holding co. and Delegate leave the everyday app.** They return with the build flag `EXPO_PUBLIC_PARABOLIC_LABS=1`, as do demo data, the demo clock and the benchmark. Timings stays, because PAR-143 needs it in a release build.
- **Setup is back** for a phone with no tasks and no objectives. A phone that already has either goes straight in and counts as set up.
- **Import replaces everything; it does not merge.** Consents and health readings are never imported: consent is asked again, and readings come from Health Connect.
- **Inline requires ship.** They were held back on 17 Nov because a launch crash could not be ruled out without running the app. The bundle now runs in Node and renders the three main pages without an error. That does not prove the phone, so the change is one file, easy to revert, and first on the Pixel list.

## Global constraints

- Work on `dev/r6-mvp`. No push, publishing, spending, network or server changes. Local commits only.
- No Expo upgrade, new dependency or native module, and no change to `app.json`, `eas.json` or `package.json` dependencies. No Android or iOS native build.
- Do not stop or restart Metro on :8081. Worktrees link the existing `node_modules`; never run a second install. Free disk is 12 GB; delete temporary exports.
- Never stage `.DS_Store`, `.agents/`, `.claude/`, `.codex/` or `.mcp.json`.
- `packages/scheduler` and `packages/shared` are not edited. `WEIGHTS`, golden vectors, `types.ts` and `contracts.ts` stay as they are. No new `AgentEvent` type.
- Nothing changes the plan without the person's action, and Undo restores the earlier state (rule 4). Fixed events never move (rule 3).
- Health data stays on the phone (rule 7, D2). The export goes only where the person sends it. No cloud.
- No streaks, scores or nagging in the review (rule 9).
- Copy: plain, active, sentence case. Touch targets at least 44 pt. No `any`; no unexplained `!`.
- Every task starts with failing tests, updates its own section of `docs/product/backlog.md` with "Not yet checked on the physical Android device", and ends with `npm run typecheck`, `npm run lint` and `npm test` green.
- `bench` and `perf:render` run alone. Other gates may run side by side.

## Review focus

1. The clock passes midnight, or the zone changes, while a task is overdue or a session runs: the task counts as missed once, and the session keeps its length. (Tasks 1, 2)
2. Android closes the app an hour into a 50-minute session: reopening offers a 50-minute session to review, not 60 or 0. (Task 2)
3. A file that is not an export, is cut short, or comes from a newer version: a clear sentence, and nothing changes. (Task 3)
4. An import is undone after a task was added: everything returns to how it was before the import, and the toast says so before the tap. (Task 3)
5. The database cannot open on a phone with real data: the person never sees setup or an empty Home unless they choose to go on without saving. (Tasks 3, 4)

## Tasks at a glance

In order of impact. All are `claude-sonnet-5-6` except the last.

| # | Ticket | Task | Pillar | Model | Depends on |
| --- | --- | --- | --- | --- | --- |
| 1 | PAR-163 | Missed tasks come back, and the day gets a review | MVP, better | `claude-sonnet-5-6` | none |
| 2 | PAR-164 | A focus session survives the app closing | MVP | `claude-sonnet-5-6` | 1 |
| 3 | PAR-165 | Import a backup, and never open empty by mistake | MVP | `claude-sonnet-5-6` | 5 |
| 4 | PAR-166 | Load less at launch, and measure what really runs | Lighter | `claude-sonnet-5-6` | none |
| 5 | PAR-167 | Put unfinished surfaces and demo data behind one flag | MVP, lighter | `claude-sonnet-5-6` | 2, 4 |
| 6 | PAR-168 | A real first run, and objectives you can add | MVP | `claude-sonnet-5-6` | 3 |
| 7 | PAR-169 | Build neighbour days on arrival, and fix the early swipe | Lighter, better | `claude-sonnet-5-6` | 5 |
| 8 | PAR-170 | Importance default and goal label | Better | `claude-haiku-5-5` | none |

**Waves:** 1, 4 and 8 together in separate worktrees; then 2; then 5; then 3 and 7 together; then 6. Tasks that run together share no source file. `store.ts` is the busy one, which is why 1, 2, 5, 3 and 6 follow each other. `backlog.md` is shared: each task appends only its own section.

---

### Task 1: Missed tasks come back, and the day gets a review (PAR-163)

**Why:** today the app quietly drops work from the plan. This is the bug most likely to end trust in it.

**Files**
- Create: `apps/mobile/src/state/day-review.ts`, `apps/mobile/src/app/day-review.tsx`, `apps/mobile/test/day-review.test.ts`
- Modify: `apps/mobile/src/state/store.ts`, `state/timeline.ts`, `state/activity.ts`, `components/home/home-sections.tsx`, `components/home/activity.tsx`, `app/_layout.tsx`
- Test: `apps/mobile/test/timeline.test.ts`, `activity.test.ts`, `store.test.ts`

**Interfaces**
- Produces, in `state/day-review.ts` (pure):
  - `missedTasks(tasks: Task[], now: Instant): Task[]`: open tasks (`todo` or `in_progress`) whose `scheduledAt + estimateMin` is at or before `now` and that are not snoozed past `now`, earliest first.
  - `dayReview(a: { now: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; plans: PlanBlock[][] }): { done: Task[]; focusMin: number; missed: Task[]; tomorrow: { title: string; start: Instant }[] }` (`tomorrow` holds at most 3).
- Produces, in the store: `requeueMissed(ids: Id[]): void`. It clears `scheduledAt` and sets `updatedAt`. Undo gives back the old `scheduledAt` of those tasks only.

- [ ] Write failing tests:
  - `missedTasks`: planned yesterday, yes; planned today at 09:00 for 30 min, no at 09:29 and yes at 09:30; done, archived or snoozed until later, no.
  - Midnight in Europe/Rome on the night the clocks go back: a task planned 23:45 for 30 min is not missed until it ends.
  - After `requeueMissed`, `planDays(input, 8)` contains the task, and one due today at 17:00 is placed before 17:00 or raised by `findDeadlineConflict`.
  - Undo restores `scheduledAt` and keeps a task added in between.
  - `buildDayItems` returns a missed task on its own day, today or past, with `past: true`, `fixed: true` (so it is not draggable and not counted in `dayLoad`) and note "Not done". Once done, the item goes.
  - `buildActivity` with `missed: 2` leads with one row "2 tasks didn't happen", detail "Decide what to do with them". With 0 there is no row.
- [ ] Run `npx vitest run apps/mobile/test/day-review.test.ts apps/mobile/test/timeline.test.ts apps/mobile/test/activity.test.ts apps/mobile/test/store.test.ts`. Expect failures on the new names.
- [ ] Implement the functions, the action and the items.
- [ ] Build `/day-review` as a sheet, "Today so far": done tasks and focus minutes; each missed task with "Done", "New time" (opens `/task/[id]`) and "Back in the queue"; one main button "Put all {n} back in the queue"; then tomorrow's first three. With nothing missed, the button is "Close".
- [ ] Open it from the Home row and, after `settings.workdayEnd`, from a quiet "Review today" row that shows only if something was planned, done or missed today.
- [ ] Run the tests, typecheck and lint. Commit `fix(mobile): PAR-163 missed tasks come back, and the day gets a review`.

**Acceptance:** no open task can be missing from the plan, the Timeline and the review at once. Nothing is rescheduled without a tap. No scheduler file changes.

### Task 2: A focus session survives the app closing (PAR-164)

**Files**
- Create: `apps/mobile/src/state/active-focus.ts`, `apps/mobile/test/active-focus.test.ts`
- Modify: `apps/mobile/src/app/focus/[id].tsx`, `components/focus/open.ts`, `components/focus/review.tsx`, `state/store.ts`, `state/persistence.ts`, `state/activity.ts`, `components/home/home-sections.tsx`
- Test: `apps/mobile/test/persistence.test.ts`

**Interfaces**
- Produces, in `state/active-focus.ts`:
  - `interface ActiveFocus { taskId: Id; startedAt: Instant; plannedMin: number; activeMs: number; runningSince: Instant | null; interruptions: number; capacityAtStart: number; plannedStart?: Instant }`
  - `focusElapsedMs(a: ActiveFocus, now: Instant): number`: `activeMs` plus the time since `runningSince`, never below `activeMs` and never above `plannedMin`.
  - `pauseFocus(a, now)`, `resumeFocus(a, now)`: both return an `ActiveFocus`.
- Produces, in the store: `activeFocus: ActiveFocus | null` and `setActiveFocus(a: ActiveFocus | null): void`, saved as a new entry in `META_KEYS`. No migration: it uses the existing `meta` table.

- [ ] Write failing tests:
  - Started at 10:00 for 50 min, read at 11:00: 50 min. Paused at 10:20, read at 11:00: 20 min.
  - The clock moved back an hour while running: `activeMs`, not a negative number.
  - A saved session is back after a reload from the database. `finishSession`, a discard, deleting its task and `wipe` each clear it.
  - In demo mode nothing is written.
- [ ] Run `npx vitest run apps/mobile/test/active-focus.test.ts apps/mobile/test/persistence.test.ts`. Expect failures.
- [ ] Implement. The screen writes on start, pause, resume, a longer length and finish, never on the 250 ms tick. Opened for a saved session, it goes straight to running, paused or review, with no countdown.
- [ ] Home's first row while a session is open and its screen is not: "{task} · {n} min in", which opens it. `openFocus` for another task opens the running one, with the toast "Finish or discard this session first."
- [ ] Run the tests, typecheck and lint. Commit `fix(mobile): PAR-164 a focus session survives the app closing`.

**Acceptance:** closing the app at any point loses no focused minutes. The end of a session still makes no sound in the background: that needs a notification module, so it needs a new build.

### Task 3: Import a backup, and never open empty by mistake (PAR-165)

**Files**
- Create: `apps/mobile/src/state/import.ts`, `apps/mobile/src/storage/import-file.ts`, `apps/mobile/src/components/storage-blocked.tsx`, `apps/mobile/test/import.test.ts`
- Modify: `apps/mobile/src/state/export.ts`, `state/store.ts`, `state/persistence.ts`, `storage/use-storage.ts`, `app/data.tsx`, `app/_layout.tsx`, `packages/database/src/repositories.ts`, `docs/security/privacy-baseline.md`
- Test: `packages/database/test/database.test.ts`, `apps/mobile/test/persistence.test.ts`, `export-delete.test.ts`

**Interfaces**
- Produces, in `state/import.ts` (pure):
  - `type ImportData = Pick<Kept, 'tasks' | 'sessions' | 'reports' | 'recommendations' | 'projects' | 'events' | 'estimateDays' | 'milestones' | 'planProposals' | 'agentEvents' | 'settings' | 'bias' | 'lateAccepted' | 'name'> & { weatherPlace: Place | null }`
  - `parseImport(text: string): { ok: true; data: ImportData; exportedAt: string } | { ok: false; problem: string }`
- Produces, in `storage/import-file.ts`: `pickImportText(): Promise<string | null>`, using `File.pickFileAsync` from the installed `expo-file-system` (null when cancelled).
- Produces, in the store: `restoreBackup(data: ImportData): void`; `Storage` gains `'blocked'`.
- Produces, in `docRepository`: `listReadable(): Promise<{ items: T[]; unreadable: number }>`.
- `EXPORT_VERSION` becomes 4 and adds `name`, `lateAccepted` and `weatherPlace`.

- [ ] Write failing tests for import:
  - `parseImport(JSON.stringify(buildExport(...)))` gives back every kept list and setting exactly. Versions 1 to 3 load, with the missing lists empty.
  - Each of these returns its own sentence and changes nothing: not JSON ("This file isn't a Parabolic export."), another format, version 5 ("This export was made by a newer version of Parabolic."), a task without an id or with a non-numeric estimate ("Task 3 in this file can't be read. Nothing was changed."), two records with one id, more than 20 MB.
  - Health samples and consents in the file are ignored. `adaptToHealth` is true only if this phone already has consent. The time zone and calendar choice stay the phone's.
  - `restoreBackup` writes one transaction, so a failing write leaves the old data. Undo restores the kept state from before the import, exactly.
- [ ] Write failing tests for opening:
  - A database at schema 1, and one at 2, with rows in it: both migrate to the latest with every row intact.
  - A tasks table with one broken row: the rest load, `unreadable` is 1 and the row is still in the database afterwards.
  - Opening throws: `storage` is `'blocked'`, not `'memory'`, and nothing is written.
- [ ] Run `npx vitest run packages/database apps/mobile/test/import.test.ts apps/mobile/test/persistence.test.ts apps/mobile/test/export-delete.test.ts`. Expect failures.
- [ ] Implement. "Your data" gains "Import a backup": pick a file, then a confirmation with the export's date and counts, "This replaces everything on this phone", the buttons "Replace my data" and "Cancel", and a link to export first. Import is off in demo and memory mode. The toast is "Backup imported. Undo brings back everything as it was before.", with Undo.
- [ ] The blocked screen says "Your saved data couldn't be opened. It has not been deleted." It offers "Try again" and "Continue without saving" (which sets `'memory'`). A newer schema reads "Your data was saved by a newer version of Parabolic. Update the app to open it."
- [ ] In memory mode, Home shows a fixed line "Nothing is being saved", which opens "Your data".
- [ ] Say on the data screen and in the privacy baseline that the export file is not encrypted and includes health readings and check-ins.
- [ ] Run the tests, typecheck and lint. Commit `feat(mobile): PAR-165 import a backup, and never open empty by mistake`.

**Acceptance:** export, delete everything, import gives back the same tasks, goals, sessions, check-ins and settings. No failure path shows an empty app as if it were normal.

### Task 4: Load less at launch, and measure what really runs (PAR-166)

**Files**
- Create: `apps/mobile/metro.config.js`, `apps/mobile/test/perf/startup-run.cjs`, `docs/perf/startup-latest.json`
- Modify: `apps/mobile/test/perf/bundle-report.mjs`, `package.json` (script only), `docs/perf/after-2026-11-17.md`
- Test: `apps/mobile/test/bundle-stubs.test.ts`

**Interfaces**
- Produces: `npm run perf:startup`, which reads the export in `dist/perf` and writes, for the first screen and for the settled launch, KB and modules in total, for app code and per package. It exits 1 if the app logs an error or Home does not render.
- Produces: `metro.config.js`, built on `expo/metro-config`.

- [ ] Write the runner and record the baseline **before** any other change. It loads the bundle in a `vm` context, wraps `__d` to note when each factory runs, and stops 1.5 s after `runApplication('main')`. It needs these stand-ins, all found during the audit:
  - a recursive `Proxy` for `__turboModuleProxy` and `expo.modules`, whose calls return `undefined`; for `__workletsModuleProxy` and `__reanimatedModuleProxy` they must return an object;
  - real timers, `queueMicrotask` and `Promise` as non-configurable globals, so React Native does not replace them; `NativeMicrotasksCxx.queueMicrotask`;
  - a scheduler whose callbacks run again when they return a function; `HermesInternal.hasPromise`; window metrics in `DeviceInfo`; `NativePerformanceCxx.getReactNativeStartupTiming`;
  - after `RNCSafeAreaProvider` is created, one `topInsetsChange` event, or the router renders nothing.
  - "First screen" is the first commit with more than 20 `RCTView` nodes.
- [ ] Check it against this document: 3,357 KB and 1,938 modules at the first screen, within 1%.
- [ ] Write the failing test `bundle-stubs.test.ts`: no file in `apps/mobile/src`, `number-flow-react-native`, `@swmansion/react-native-bottom-sheet` or `expo-router/build` names a Bounce, Flip, LightSpeed, Pinwheel, Roll, Rotate, Slide, Stretch or Zoom preset; and no file in `apps/mobile/src` imports `expo-symbols` or `@expo/ui`. The list of left-out modules comes from `metro.config.js`, so the test fails if the two differ.
- [ ] Add `metro.config.js`, measuring after each step:
  1. `getTransformOptions` returns `{ transform: { experimentalImportSupport: true, inlineRequires: true } }`.
  2. `expo-symbols` and `@expo/ui` (and their subpaths) resolve to `{ type: 'empty' }`.
  3. The nine preset files resolve to empty when imported by Reanimated's `defaultAnimations/index`.
- [ ] Run `npm run perf:bundle && npm run perf:startup`. Export once with `--dev` into a temporary folder and run it too: the dev client uses that form. If the stand-ins cannot carry the dev bundle after an hour, record that it was not checked.
- [ ] Run `npm run ci`, record before and after, and commit `perf(mobile): PAR-166 load less at launch, and measure what really runs`.

**Acceptance:** at most 2,050 KB at the first screen and at most 4,100 KB in the whole bundle, before Task 5. The runner reports no error. Android and iOS bundles build. **For Daniel:** Metro reads the new file only after a restart, `npx expo start -c`. Until the Pixel has cold-started and opened each screen, treat this as unproven; deleting the file reverts it.

### Task 5: Put unfinished surfaces and demo data behind one flag (PAR-167)

**Files**
- Create: `apps/mobile/src/state/labs.ts`, `state/demo.ts`, `state/demo-world.ts`, `apps/mobile/test/setup-demo.ts`, `apps/mobile/test/labs.test.ts`
- Modify: `apps/mobile/metro.config.js`, `vitest.config.ts`, `vitest.perf.config.ts`, `apps/mobile/src/state/store.ts`, `state/search.ts`, `state/plan-connection.ts`, `state/dev-bench.ts`, `components/main-pager.tsx`, `components/pager-indicator.tsx`, `components/pages.ts`, `components/home/vertical-pages.tsx`, `components/insights/use-night-detail.ts`, `app/_layout.tsx`, `app/settings.tsx`, `app/developer.tsx`

**Interfaces**
- Produces: `LABS: boolean` in `state/labs.ts`, from `process.env.EXPO_PUBLIC_PARABOLIC_LABS === '1'`.
- Produces, in `state/demo.ts`: `interface DemoSource { world(scenario, adaptToHealth, clockMode): Data; night(night: TimeRange, staged: boolean): NightDetail }`, `installDemo(s: DemoSource): void`, `demoSource(): DemoSource | null`.
- Produces: `FIRST_PAGE` in `pages.ts` (0 with labs, else 1). Page numbers do not change, so `requestPage` and search targets still hold.

- [ ] Write failing tests:
  - With labs off, search lists neither Holding co. nor Delegate, the plus menu has four actions without "Delegate", the pager starts at `FIRST_PAGE` 1 and `setDemo(true)` does nothing without an installed source.
  - No file in `apps/mobile/src` other than `state/demo-world.ts` and `state/dev-bench.ts` imports a value from `@parabolic/fixtures`; type imports are fine.
- [ ] Run `npx vitest run apps/mobile/test/labs.test.ts`. Expect failures.
- [ ] Move `initial()` into `demo-world.ts`. `_layout.tsx` installs it only under the flag, with a `require` inside `if (process.env.EXPO_PUBLIC_PARABOLIC_LABS === '1')`. The condition must be written out in that file: Metro folds it, and drops the `require`, only when it sees the literal. Tests install it in `setup-demo.ts`, so `reset()` works as before.
- [ ] With labs off: no Holding co. page, left swipe or page dot; no Delegate in the plus menu; waiting briefs hidden on the Due page; no demo group, demo clock or benchmark in Settings; Timings stays.
- [ ] In `metro.config.js`, when labs is off and the build is for production, add `app/holding/**`, `app/delegate.tsx` and `app/delegate-brief.tsx` to `resolver.blockList`. Development keeps the files, so typed routes do not change.
- [ ] Run `perf:bundle` and `perf:startup` with labs off, then an export with labs on to prove it still builds. Run the tests, typecheck and lint. Commit `feat(mobile): PAR-167 keep unfinished surfaces and demo data behind a flag`.

**Acceptance:** a default build shows nothing made up. The production bundle contains no module from `packages/fixtures`, `state/holding*` or `components/holding` (checked in the source map). At most 3,950 KB in the whole bundle. With the flag, everything is as today.

### Task 6: A real first run, and objectives you can add (PAR-168)

**Files**
- Modify: `apps/mobile/src/app/index.tsx`, `app/onboarding.tsx`, `app/objectives.tsx`, `app/capture.tsx`, `app/goal-new.tsx`, `app/settings.tsx`, `state/onboarding.ts`, `state/store.ts`, `components/home/home-sections.tsx`
- Test: `apps/mobile/test/onboarding.test.ts`, `first-launch.test.ts`, `store.test.ts`

**Interfaces**
- Produces, in `state/onboarding.ts`: `needsSetup(s: Pick<AppStore, 'onboarded' | 'tasks' | 'projects' | 'storage'>): boolean`. It is false when onboarded, when any task or objective exists, and when storage is `memory` or `blocked`.
- Produces, in the store: `addProject(name: string): string | null` and `renameProject(id: Id, name: string): string | null`. Both return what is wrong, or null once saved, with Undo.

- [ ] Write failing tests:
  - `needsSetup` for each case above. A phone with tasks but `onboarded: false` becomes `onboarded: true` after loading, so the daily record starts.
  - `addProject` trims, refuses an empty name and a repeated one in any letter case, and gives a second objective a different id even when both names make the same slug (two Cyrillic names both make an empty one today).
  - Undo of `addProject` is refused in words, not carried out, once a task or goal uses the objective.
  - `renameProject` keeps the id, so tasks and goals stay attached.
- [ ] Run the three test files. Expect failures.
- [ ] Implement, and delete `SKIP_ONBOARDING`. Setup ends on Home, not on the feed.
- [ ] Objectives: "Add an objective" at the top and in the empty state; rename from each card. `goal-new` with no objective offers "Add an objective first" and returns with it chosen. The empty text no longer mentions setup.
- [ ] Capture: a task added while no objective exists shows "No objective" where the project goes, and attaches later through the task editor.
- [ ] Home with no tasks and no events shows one card: "Add your first task", plus "Connect your calendar" while access is missing. It goes with the first task.
- [ ] Walk every main screen in the render setup with an empty, non-demo store: no crash, no blank screen, no `undefined` or `NaN` in any text.
- [ ] Run the tests, typecheck and lint. Commit `feat(mobile): PAR-168 a real first run, and objectives you can add`.

**Acceptance:** from a wiped phone, a person reaches a planned first task and a goal without a dead end, whether they finish setup or skip it.

### Task 7: Build neighbour days on arrival, and fix the early swipe (PAR-169)

**Files**
- Modify: `apps/mobile/src/components/day/date-carousel.tsx`, `components/day/day-page.tsx`, `state/timeline.ts`, `apps/mobile/test/perf/render.perf.tsx`, `docs/perf/after-2026-11-17.md`
- Test: `apps/mobile/test/perf/render-smoke.test.ts`, `apps/mobile/test/timeline.test.ts`

**Interfaces**
- Consumes: `subscribeFocus` (already passed to `DayPage`), `afterFirstFrame`.
- Produces, in `state/timeline.ts`: `dragPosition(a: { base: number; joinedAt: number; translation: number; width: number }): number`, a worklet: `base - (translation - joinedAt) / width`.

- [ ] Write failing tests:
  - `dragPosition` with `joinedAt` −120, `translation` −120 and `width` 400 is exactly `base`; at −160 it is `base + 0.1`.
  - After launch on Home and all deferred work, one day page is mounted. After the Timeline comes into view, three are.
  - Next or a swipe before the neighbours exist still changes the day (the round 5 tests stay). Two quick presses of Next move two days, which is a gap round 5 recorded.
- [ ] Run `npx vitest run apps/mobile/test/timeline.test.ts` and the smoke test. Expect failures.
- [ ] Replace the timed start in `DateCarousel` with a `wake` subscription: neighbours are built two frames after the Timeline comes into view, and at once on a press or the start of a swipe.
- [ ] When the neighbours arrive during a swipe, store the finger's travel so far as `joinedAt` and move from there. The release still judges direction and distance by the whole swipe.
- [ ] If the week, 3-day or quarter grid is the saved view, launch builds only the page that is showing.
- [ ] Load `quarter-view`, `day-side-panel` and the quick-create sheet only when first opened.
- [ ] Add the row "Timeline: first arrival" to the render report, so the moved work is visible. Run `npm run perf:render` alone, three times.
- [ ] Commit `perf(timeline): PAR-169 build neighbour days on arrival, and fix the early swipe`.

**Acceptance:** at most 155 mounts after the first frame, and app code at the first screen at most 330 KB. No other row gets worse, except the new arrival row, which carries about 200 mounts. The page never jumps under the finger.

### Task 8: Importance default and goal label (PAR-170)

**Files**
- Modify: `apps/mobile/src/app/capture.tsx`, `app/task/[id].tsx`, `state/goals.ts`, `state/task-edit.ts`
- Test: `apps/mobile/test/goals.test.ts`, `task-edit.test.ts`

**Interfaces**
- Produces, in `state/goals.ts`: `DEFAULT_IMPORTANCE = IMPORTANCE.a_lot` (65); `pickImportance(current: number, key: ImportanceKey): number`, which returns `current` when `importanceKey(current) === key`, else `IMPORTANCE[key]`.
- Produces, in `state/task-edit.ts`: `contributionLine(task: Task, milestones: Milestone[]): string | undefined`.

- [ ] Write failing tests:
  - `pickImportance(60, 'a_lot')` is 60, `(60, 'most')` is 90 and `(65, 'a_lot')` is 65.
  - `contributionLine` for a hand-made task on a renamed goal is "Counts toward {new name}."; for a plan task (`proposalId` set) it is its own reason; with the goal missing it is the stored text.
- [ ] Run both test files. Expect failures.
- [ ] Implement. Capture uses `DEFAULT_IMPORTANCE` for every task, without the demo project ids, and works out `kind` from effort alone. Both pickers call `pickImportance`. The task sheet shows `contributionLine`. Stored tasks are not rewritten (round 5 decision).
- [ ] Replace Capture's "Captured by you; not yet linked to a milestone." with "Not linked to a goal.", the wording the editor uses.
- [ ] Run the tests, typecheck and lint. Commit `fix(mobile): PAR-170 importance default and goal label`.

**Acceptance:** tapping the option already shown changes nothing. A renamed goal shows its new name on every hand-made task. An existing task at 60 stays 60.

---

## Closing the round

- [x] Review the integrated diff once, with a model that did not write it. Point it at Tasks 1 to 3 first.
- [x] Run `npm run ci`, then `perf:bundle`, `perf:startup`, `perf:render` and `bench`, the last two alone. Add an "After" column to the tables above, including any target that was missed.
- [x] Add a "Round 6" section to `docs/product/pixel-session-checklist.md`, in this order: restart Metro with `-c`; cold start and open every screen; miss a task and bring it back; close the app during a focus session; export, delete, import; early swipe on the Timeline; first run on a wiped app. Export first: the last two steps erase data.

### Review outcome (Opus, 30 Dec)

Range `285657a..ee8fc84`, PAR-163, 164 and 165 first. Verdict: not ready for daily use until the blocker was fixed. All ten findings are fixed in `3c954f3`. The fixes themselves have tests where they can run in Node, but no second model has reviewed them.

| Severity | Finding | Now |
| --- | --- | --- |
| **Blocker** | Two tasks captured within five minutes with titles of the same length got the same id, and one was lost on the next launch. Older than this round | Ids end in a random part, for time blocks too; adding a task never reuses an id |
| **Major** | Marking the focused task done from another screen dropped its minutes. New with PAR-164 | The minutes are recorded; Undo restores task, session and record |
| Minor | A change made while data reloads after a failed write vanished from the screen until the next launch | Kept, and saved |
| Minor | A consent that could not be saved stayed in force until the next launch | Goes back to what was saved |
| Minor | A second "Try again" could leave two databases open | One opening at a time; a late one closes itself |
| Minor | A row with valid JSON but no id was overwritten without a copy | Copied first, like other unreadable rows |
| Minor | A missed task that was snoozed was drawn nowhere | On its day, noted "Snoozed" |
| Minor | A second Focus screen could replace the open session | It opens the running one. No automated test |
| Nit | A day picked while the strip still moved could land one day off | The strip stops first. No automated test |
| Nit | A plan request still running could add its plan after an import | Ignored, also after Delete everything |

Fixed before the review, in `7ab9da1`: "Undo the import" stays in Your data after the message goes; a file picker that fails says so; a repeating task put back in the queue keeps its time of day for the next one.

**Left open:** an export made before the fix that holds two tasks with one id is refused by import, which takes a file whole or not at all. Nothing in this round has run on the Pixel.

## Considered and left out

- **Changing `planDays` to place missed tasks itself.** That would move the person's chosen time without asking (rule 4) and change the golden vectors.
- **Automatic backups.** A readable copy on the phone would break "encrypted at rest", and a scheduled one needs a native module. Export stays a tap.
- **An alert when a focus session ends in the background.** It needs `expo-notifications`, so it needs a new dev-client build. It is the first candidate for one.
- **Replacing `number-flow` (60 KB).** Daniel chose the rolling digits, and inline requires already defer part of it.
- **Splitting `day-page.tsx`.** Still waits for the Pixel sign-off on gestures. Task 7 only moves what loads late.
- **Turning off the React Compiler to save size.** It would undo the re-render work of earlier rounds. Not measured.
- **Hermes first request, PAR-143 timings, PAR-150 calibration, the paid evaluation.** Each waits on Daniel, the Pixel or an approval.

# Backlog

Each item is sized for one agent PR. Estimates are focused hours including review and on-device check.

## STATUS 2026-11-17

### Phase 1: finishing what was open (branch `feat/par-131-137-agent-slice`)

| Item | Status | Commit |
| --- | --- | --- |
| PAR-144 planner speed | Committed; not checked on the Pixel | `fec1439` |
| PAR-145 golden vectors | Committed | `6441f1a` |
| PAR-152, PAR-153 plan quality and guarded prototype (test side) | Committed. The deadline rule was decided on 2026-11-17 and built in `6d40445` | `36dec7c` |
| PAR-142 benchmark harness | Committed | `2ead2e8` |
| PAR-131 to PAR-135 `packages/agent` | Committed; ADRs 0007 to 0009 need the founder's read | `d939d02` |
| PAR-136, PAR-137 storage and store actions | Committed; export and delete need review | `5952f78` |
| PAR-143 timing marks and Timings screen | Committed; the measuring is still open (human) | `f5b755c` |
| PAR-138, PAR-139 goal screens and the assistant adapter | Committed; no real request made yet | `c994a27` |
| Architecture audit, ADR 0010 (proposed) | Committed | `2c18f04` |
| PAR-156 edit a plan before approving | Built and committed | `44f3423` |
| Expo SDK 58 patch bump | Committed; `expo-doctor` 20 of 20; needs a new development build | `8ee175c` |

Tickets are grouped where their files could not be separated: 131 to 135 are one package; 136 and 137 meet in `store.ts`; 138 and 139 share the connection the goal screens read. Each commit was checked on its own (typecheck, lint, tests) in a scratch checkout; the full `npm run ci` ran on the branch tip.

### Phase 2: speed and motion (branch `perf/motion`, off the branch above)

Measured before and after in `docs/perf/baseline-2026-11-17.md` and `docs/perf/after-2026-11-17.md`. Nothing was run on the Pixel; no frame rate was measured.

| Step | Status | Commit |
| --- | --- | --- |
| Measurement tools (`npm run perf:bundle`, `npm run perf:render`) and the baseline | Done | `2aa20fc` |
| Stable gestures; day pages not told through props that they are current; scroll no longer thrown to the morning | Done; needs the phone | `b32dfb3` |
| Header date on the UI thread | Done; needs the phone | `aaab7b0` |
| Page change renders the pager's shell only; the sky steps at 30 Hz and rests off screen | Done; needs the phone | `0823eb9` |
| First frame builds Home only | Done; needs the phone | `3d7ba6d` |
| A quick second day swipe is accepted | Done; needs the phone | `6760600` |
| Fewer scroll commands per pinch frame; `landing()` spring helper | Done | `c450ca7` |
| Render counter per screen, and a memo counted once (the first-pass numbers for "Complete a task" were 216, correctly 207) | Done | `e512f68` |
| Home split into sections that each read their own slice of the store: a day change 130 → 56 re-renders, a clock tick 209 → 124, complete a task 207 → 132 (Node, not the phone). The first frame mounts 8 more wrapper components in the same time | Done; needs the phone | `b466cfe` |
| Bench times the real deadline check: 0.15 / 4.6 / 24.6 ms (demo / heavy / extreme); Rust candidate 4 closed | Done | `a73fe91` |
| Pinch smoothness | Not fixed: needs the Reanimated flag or a pinch by transform, both phone work | |
| "Opacity drifting on Home scroll" | Not changed: the cause is not identified | |
| Inline requires | Tried, not committed: cannot be verified without launching the app | |
| Bundle size | Unchanged (4.1 MB minified, 2,200 modules) | |

Headline numbers: first frame 392 components to 122 (130 after the Home split, same render time); a day change 305 re-renders to 56 and 39 gestures rebuilt to 10; Home to Timeline 221 to 70.

**Phase 2, waiting on Daniel**
1. Check the six "needs the phone" rows on the Pixel, in a release build. The table in `docs/perf/after-2026-11-17.md` says what to try for each.
2. Which opacity drifts on Home's scroll: the compact header fading in, Home dimming on a diagonal scroll, or something else?
3. Try `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (one line in `apps/mobile/package.json`, native config) and report whether any tap is lost.
4. Try inline requires (one file) and compare cold start in Settings → Timings.
5. Pinch: accept text and corners stretching while the fingers move, or keep today's layout animation?
6. Review `react-test-renderer` 19.3.0 as a development-only dependency.
7. Check Home on the Pixel after the split (`b466cfe`): picking a day, swiping the calendar, the compact bar and the date in it, the weather line, the activity list and the review row while time passes.

### Founder decisions, 2026-11-17 (00:16 Rome)

| Decision | Answer | What it changes |
| --- | --- | --- |
| **D1** substance engine (PAR-149) | **Parked.** Not implemented; ADR 0005 and rule 8 stand as they are | PAR-149 stays blocked. Nothing was built |
| **D2** rule 7 scope (PAR-154) | **No.** Health data and engine results stay on the phone. A server may receive them only if it is local or the person's own, the person connected it, and the person approved it for exactly this | ADR 0011. Enforced in `packages/agent` (`mayReceiveDerived`, applied in `outbound` and again in `runPlan`) and in the assistant path. 15 new tests. No screen grants it yet, so today nothing but the goal brief is sent to anyone |
| **D4** Rust | **Approved** where it measurably improves speed, and only there | ADR 0010 accepted in principle. `docs/perf/rust-plan.md`: no candidate shows a clear win yet (at a real list's size, writing the input out costs as much as planning in TypeScript: 0.14 ms against 0.15 ms). Nothing built. The deciding number is the engine refresh on the Pixel (gate G1: over 8 ms at the 95th percentile) |
| **PAR-153** deadline rule | **Decided** (later the same day, replacing "still open"): when tasks cannot all fit before their deadlines, **ask the person and show the conflict**, with an importance-weighted suggestion of what to let slip. Never drop a task silently; nothing slips without their answer | Built: `findDeadlineConflict` and `decideDeadlineConflict` in `packages/scheduler/src/deadlines.ts`, a row on Home and the question sheet (`/deadline-conflict`). 28 new tests. `planDays` is unchanged, so the golden vectors were not regenerated. See PAR-153 below |

Items 10, 11, 12 and 13 in the list below are answered by this table.

**New, from D2 and D4**
- D2: the Assistant screen needs "this is my own machine" and the second consent before any engine result can be sent. That is a consent flow (reviewed) and has no design. Until then PAR-154 does nothing.
- D2: `AGENTS.md` rule 7 gained one sentence, the privacy baseline one row, and ADR 0011 is new. All three need your read.
- D4: take the Timings table on the Pixel (PAR-143). It decides whether the Rust engine starts.

### Waiting on Daniel

**To do by hand**
1. **PAR-139, first real request.** Make Hermes reachable from the Pixel over HTTPS, connect it in You → Assistant, ask for one plan, and note how long it takes. If the certificate comes from a private authority Android may refuse it; trusting it is native config and needs a decision.
2. **PAR-143, measuring on the Pixel.** A `preview` build, then the table: cold start, engine refresh, 60-day health read, dropped frames on the pager and the Day timeline, memory, battery. Settings → Timings shares the in-app part as text.
3. **PAR-151, research register.** Read each of the 40 entries against its source (`docs/product/register-verification-checklist.md`).
4. **A new development build.** The Expo bump changed native modules (React Native 0.88.1, screens, safe-area-context). Nothing on this branch has been run on the phone.
5. **Device checks** for every item above marked "not checked on the Pixel", PAR-156 included.

**To approve or review (AGENTS.md)**
6. ADRs 0007, 0008, 0009 (wording), ADR 0010 (accepted in principle) and ADR 0011 (new), the rule 4 and rule 7 sentences in `AGENTS.md`, `packages/shared/src/types.ts`, the privacy-baseline row, export and delete covering three more tables, the assistant consent flow and its wording.
7. `app.json`: the Expo CLI added four option-less config plugins (`expo-image`, `expo-sharing`, `expo-status-bar`, `expo-web-browser`).
8. **PAR-140, spend.** Not started: it only means something after a provider that charges is connected.
9. **PAR-141, eval.** Costs about $2 in API calls. Not run; needs a yes.

**Decisions**
10. **D1** Revisit ADR 0005 (dose records)? Blocks PAR-149.
11. **D2** May the person's own Hermes receive numbers derived from health? Blocks PAR-154.
12. **D4** ADR 0010, how Rust would be bound into the app. Blocks PAR-146 and PAR-147.
13. **PAR-153's deadline rule.** When not every deadline fits, which to give up: the fewest missed (today's prototype, which drops the longest task first), the least important, or ask the person.
14. **Editing or dropping a goal.** `Milestone.status` has `dropped`, but nothing says what happens to the goal's open tasks, to a plan still waiting, or whether "done when" may change after tasks were approved against it. **Built in PAR-158 on assumed answers, to confirm:** open tasks stay, a waiting plan is declined, tasks keep their own dates.
15. **Attaching a hand-made task to a goal.** `Task.milestoneId` exists; no design says where the person picks the goal, or whether such a task needs its own "done when" (ADR 0009). **Built in PAR-159 on assumed answers, to confirm:** picked in the task editor or added from the goal's screen, no "done when" needed, no repeating tasks.
16. **A log entry for plan edits and for an undone verification.** Both need a new `AgentEvent` type in a reviewed file. Today an edit before approval is not logged, and undoing a verified completion leaves its `task.verified` event behind.
17. **Timings switch** is not saved across restarts, and the benchmark imports fixtures outside demo mode. Keep, or change?

## Sprint 0: done (this commit)

| ID | Item | Status |
| --- | --- | --- |
| PAR-001 | Monorepo, strict TS, Vitest, CI | ✅ |
| PAR-002 | App shell: Feed, Timeline, Insights, You; Focus, Task and Capture routes | ✅ |
| PAR-003 | Motion tokens, springs, haptics, Reduce Motion via `ReduceMotion.System` | ✅ base; shared card→focus morph open (PAR-014) |
| PAR-004 | Persistent storage | ⏭ Sprint 1 |
| PAR-005 | Feed V0: paging feed, swipe complete/later, checkpoint after 5, re-rank notice | ✅ |
| PAR-006 | Contracts + mocks: Health, Calendar, Repository, Sync | ✅ |
| — | `packages/scheduler` extracted: capacity, ranking, planner, slots, approval/undo, learning; 40 tests | ✅ |

## Sprint 1: Stage A complete on a real device (target ≈ 70h)

**PAR-007 · Development build on the Pixel (4h).** `eas build --profile development --platform android`; install; record the feed→focus→review loop on video. Acceptance: 60 fps paging on a midrange device, no dropped frames on swipe-complete (Android GPU profiler screenshot in PR).

**PAR-008 · Encrypted SQLite repositories (12h).** ✅ code, CI green; on-device check pending. `packages/database`: `expo-sqlite` with SQLCipher config plugin, key in `expo-secure-store`, Drizzle schema matching `docs/architecture/data-model.md`, migrations, implementations of `Repositories`. Acceptance: kill-and-relaunch keeps tasks, sessions, decisions; health upsert is idempotent (unit test with duplicate import).

**PAR-009 · Store persistence (5h).** ✅ code, CI green; on-device check pending. Route every store action through repositories; hydrate on launch with a loading state. Acceptance: no action mutates state without a write; failure shows a toast and rolls back.

**PAR-010 · Real clock mode (3h).** ✅ code, CI green; on-device check pending. Replace the demo clock with device time by default; keep demo clock behind a developer toggle. Acceptance: ranking refreshes on app foreground and every 5 min.

**PAR-011 · Expo Calendar provider, read-only (8h).** ✅ code, CI green; on-device check pending. Implements `CalendarProvider`; calendar picker in You; events become `FixedEvent`. Acceptance: grep shows no `createEventAsync`/`updateEventAsync`/`deleteEventAsync` anywhere; denied permission leaves the app fully usable.

**PAR-012 · Natural-language capture (6h).** ✅ code, CI green; on-device check pending. Port the web prototype's rule parser into `packages/capture` (pure, zone-aware, tested), feeding the existing structured form as an editable preview. Acceptance: 25 table-driven tests incl. "before Friday", "tomorrow for an hour", DST weekend.

**PAR-013 · Task CRUD (8h).** ✅ edit and delete, CI green; recurrence deferred; on-device check pending. Edit, delete (with undo), recurring blocks (daily/weekly, RRULE subset), dependency picker. Acceptance: recurrence expands correctly across the 25 Oct DST change.

**PAR-014 · Card → focus morph (8h).** Shared transition from the card's bounds to full-screen focus using Reanimated layout animations; falls back to fade under Reduce Motion. Acceptance: no layout jump on Android; 0 dropped frames on a Pixel 6a.

**PAR-015 · Daily check-in (4h).** ✅ code, CI green; on-device check pending. Energy and fatigue sliders once per day, plus free-text notes (ADR 0005). Feeds `SubjectiveReport`. Acceptance: no-device mode reaches medium confidence after check-in.

**PAR-016 · Insights from stored history (8h).** ✅ code, CI green; on-device check pending (see the PAR-016 notes below). 7-day focus, planned vs actual, estimate accuracy by kind, time-to-start, suggestion acceptance rate. Acceptance: every chart labels its sample size; no physiological correlations shown.

**PAR-017 · Export and delete (4h).** ✅ code, CI green; on-device check pending. JSON export via share sheet; delete-everything with typed confirmation. Acceptance: post-delete launch is indistinguishable from first launch.

**PAR-018 · Focus screen in the Paper design (5h).** Restyle `app/focus/[id].tsx` (run, paused, review) to the "5 · Focus loop" frames in the Paper file using `design/paper-tokens.ts`, and end the review with an "Up next" card showing the next ranked task and its `reason`, with "Start next" and "Back to the feed". Out of scope: session data model, review questions (kept: outcome, focus, estimate feel), the card→focus morph (PAR-014), the 3-2-1 start countdown, low-energy variant logic. Acceptance: `npm run ci` green; no hard-coded colours added; every control has role, label and ≥ 44 pt target; the "Up next" card never shows a task without its reason; checked on the Pixel (human step).

**PAR-019 · Profile area in the Paper design (6h).** Rebuild `/you` as a hub (today's stats, links) and add `/objectives`, `/health`, `/settings`, matching the "6 · Profile" frames in the Paper file. Health shows capacity, the adapt toggle, pending approval-only adjustments and baseline days from `computeBaseline`; Settings edits workday bounds and shortest opening (new `setWorkday`, `setMinWindow` store actions) and keeps scenario, demo clock and reset. The feed checkpoint's "Adjust energy and constraints" now opens Settings. Out of scope: persistence (PAR-009), export and delete (PAR-017), real health providers (PAR-020/021), editing objectives (PAR-013). Acceptance: `npm run ci` green; no hard-coded colours; every control has role, label and ≥ 44 pt target; checked on the Pixel (human step).

**PAR-025 · Onboarding flow (6h).** Add `/onboarding` from the "7 · Onboarding" frames in the Paper file: welcome, three promises, workday (existing `setWorkday`/`setMinWindow`), calendar explainer, objectives (areas become projects, first task is added), optional health step, ready screen with the real top suggestion and its `reason`. `/` redirects there until `onboarded`; Settings has "Replay setup". Out of scope: persisting `onboarded` (PAR-009, so it shows on every cold start until then), a real calendar connection (PAR-011; the step explains and continues), health permissions (PAR-020/021/022), the daily check-in (PAR-015). Acceptance: `npm run ci` green; no hard-coded colours; every control has role, label and ≥ 44 pt target; Android back steps back through the flow; no-wearable and no-calendar paths reach the feed; checked on the Pixel (human step).

**PAR-026 · Timeline views and dropdown (8h).** Rebuild the Day screen header from the "8 · Timeline" frames (readiness badge, title, avatar, chip row) and add a view dropdown: Today, 3 days, Week, Month. Today keeps the existing data-driven energy curve behind a toggle; the other views show per-day blocks, load bars (flexible work against `dailyBudget`), a month grid with dots and an agenda. Arrows step by the size of the view. New `addMonths` in shared; `state/timeline.ts` holds the pure rules. Out of scope: manual add and drag to reschedule (PAR-027), AI planning, persistence of the chosen view (PAR-009). Acceptance: `npm run ci` green; DST tests for week and month stepping; every control has role, label and ≥ 44 pt target; checked on the Pixel (human step).

**PAR-027 · Manual planning of tasks at a time (6h).** Tap an empty spot on the day timeline, or choose "At a time" in Capture, to place a task by hand. New pure `placementConflicts` and `nearestSlots` in `packages/scheduler/src/placement.ts` check the time against fixed events and tasks already placed, and offer the three nearest free slots inside working hours (5-minute grid, never in the past). Conflicts block the add until a free time is picked; success shows a toast with Undo (new `removeTask`). `scheduledAt` is set by this direct user edit, as the data model allows. Time blocks are fixed events with source `parabolic` (new `addEvent`/`removeEvent`): they live in Parabolic only and the calendar is never written. Out of scope: drag to resize or move, AI planning, persistence (PAR-009). Acceptance: `npm run ci` green; generated tests show no slot overlaps busy time or leaves working hours, including the 25 Oct DST day; every control has role, label and ≥ 44 pt target; checked on the Pixel (human step).

**PAR-028 · Align the whole app to the Paper file (10h).** One system, no old sketches. `design/tokens.ts` and the shared primitives (buttons, chips, segmented, cards, toast, sheets) now draw from `paper-tokens.ts`, so every older screen takes the Paper look. New and rebuilt screens from the Paper file: Home state chips, Activity stack and "Open Activity"; Insights (performance and recovery tiles, baseline-aware ranges) with a Today detail page; in-app search (tasks, calendar events, screens, settings, add-as-task) opened from a Search pill that morphs into the page dots as you swipe; Focus start countdown and low-energy block. Out of scope: AI-assisted planning (needs a consent and provider decision), drag to move, persistence (PAR-009). Acceptance: `npm run ci` green; no hard-coded colours added; checked on the Pixel (human step).

## Sprint 2: Stage B (health-aware)
PAR-020 Health Connect provider · PAR-021 HealthKit provider · PAR-022 permission + rationale screens · PAR-023 baseline status UI ("4 of 5 days needed") · PAR-024 low-capacity adjustments surfaced on the feed.

Status: PAR-020 ✅ and PAR-022 ✅ (code, CI green; on-device check pending). PAR-023 was already built (Health shows "n of 5 days" per metric; Insights rings say "Learning, n of 5 nights") and PAR-024 too (pending adjustments on Next actions and Home's activity feed, approve or keep, with Undo); both now run on real readings. PAR-021 (HealthKit) is deferred: the beta is Android, and it needs an iOS device, an Apple developer account and a decision on `@kingstinct/react-native-healthkit` (which also pulls in `react-native-nitro-modules`).

## Blocked
- ADR 0003 (Tauri vs mobile roles) blocks ADR 0002 (sync) and any shared-engine work.

## To create these as GitHub issues
```bash
gh issue create --title "PAR-008 Encrypted SQLite repositories" --body-file <(sed -n '/PAR-008/,/^$/p' docs/product/backlog.md) --label sprint-1
```

## PAR-029: Home v2 colour and type system
Tinted-ink palette and the three-weight scale (400/700/800) from the Paper "Home v2" boards replace the old tokens in `paper-tokens.ts`, `home-tokens.ts` and `day-tokens.ts`, so every screen inherits them. FAB sits 25 pt from the right and 50 pt from the bottom edge. The weather row leaves Home (no provider yet). Home aurora follows the hour, and turns to dusk below 40 capacity. Needs a check on a physical Android device.

## PAR-030: Screen transitions (redone) and Insights page
Replaces the first attempt (staggered card rises, avatar and ring zoom-ins), which felt wrong. Rule: motion follows the finger, then settles with a named spring. The main pager now has three pages, Insights | Home | Timeline; Home is the middle one, a swipe right opens Insights. Each page's opacity, scale and parallax are a function of the pager position (`design/transitions.ts` `pageStyle`); the search pill becomes three dots on the other pages; the readiness ring on Insights is drawn by the swipe. Pushed screens use the platform push and swipe-back; Search and Focus cross-fade. The Home calendar loses its page dots and follows Home v2: glass card, caps weekday, heavy date, a load bar under each day (amber when over capacity). `/insights` redirects to Home; requestPage now uses 0 Insights, 1 Home, 2 Timeline. Needs a check on a physical Android device.

## PAR-031: Approve move confirmation
The move sheet's "Approve move" button is amber while the move needs the user. On approval it applies the move (only `decide(rec, 'approved')` changes the plan), cools to the green "path" colour with a check, holds for 0.6 s, then closes the sheet. The undo toast still restores the exact previous plan. If the slot is no longer free the button stays amber and a toast says so. Replaces the amber-hero version, since Home v2 has no hero card. Needs a check on a physical Android device.

## PAR-032: Drag a task to a new time
On the Day timeline, press and hold a flexible, not-yet-past task block, then drag it; it snaps to 15 minutes. Releasing checks the time with the pure `slotAt` (no overlap with fixed events or other planned tasks, inside the workday, not in the past). If it fits, the move sheet opens with that time previewed and the Approve move button; if not, the block springs back with a toast. Nothing changes until approval, and the undo toast restores the exact previous plan. Fixed events and finished sessions cannot be dragged. Limits: no auto-scroll at the screen edge yet, Day view only. Needs a check on a physical Android device (long-press inside the scroll view in particular).

## PAR-033: Pinch to zoom the Day timeline
Pinch on the Day view scales the hour grid from 0.6x to 3.2x of the base density (90 pt per hour), keeping the minute under the fingers fixed. From 1.7x the grid also shows half-hour lines and labels. Blocks, the energy curve, the add-at-tap spot and the drag-to-move snap all follow the zoom. Zoom is not saved between launches. Needs a check on a physical Android device (pinch next to the scroll view, and next to the pager swipe).

## PAR-034: Auto-scroll while dragging a task
Dragging a task block within 80 pt of the top or bottom of the Day grid scrolls the grid, faster nearer the edge (up to 14 pt per 16 ms). The block stays under the finger, so its snapped 15-minute offset includes the scroll travel, and the drop time is computed from both. Needs a check on a physical Android device.

## PAR-035: Remove hard-coded colours from screens and components
`app/` and `components/` held 17 literal colours (glyph defaults, the FAB menu and toast surfaces, shadows, scrim, the month-view dots, the insights chart fill, search icon tiles). They now read from `paper-tokens.ts` and `home-tokens.ts`; `scrimSoft` and `shadow` are new tokens. Month-view dots follow the v2 palette: fixed events grey, physical blocks amber, other tasks cyan. No behaviour change. Needs a visual check on a physical Android device (dots, toast, FAB menu).

## PAR-036: Weather row returns to the Home brief
The row (icon, temperature, place) sits between the calendar card and the greeting again, with a moon icon from 20:00 to 06:00. The values are still a placeholder (12°, Rome) until a WeatherProvider exists; the code says so, and no real weather is claimed. Needs a visual check on a physical Android device.

## PAR-037: Home activity rows follow Home v2
Each row has a coloured tile by kind (moved indigo, needs approval amber, everything else cyan) and a small white badge for the action (arrow, plus, check, play). A pending adjustment reads "Needs approval: move <task> to tomorrow?" with the lead-in in amber. The last row fades to 50% when there is more than one. Needs a visual check on a physical Android device.

## PAR-038: Evening Home (summary and tomorrow preview)
From 18:00 the state chips and "Open Activity" give way to the evening card: three tiles (tasks done of tasks done plus still planned today, focused time today, when your day ends per Settings) and a "Tomorrow preview" row with the count of items already planned tomorrow, which opens tomorrow on the Timeline. The Paper design says "Bed by"; the app has no sleep target, so the tile says "Day ends" and shows the Settings value. Nothing is invented. Needs a visual check on a physical Android device (use the demo clock to reach the evening).

## PAR-039: Scrolled Home header
Past about 70 pt of scroll, a compact bar fades in over the top of Home: readiness (opens Insights), the date (tap for today) and the avatar. It replaces the full header the way the "Home v2 / 3 Scrolled" frame shows. The bar does not take touches until it is visible. Needs a visual check on a physical Android device.

## PAR-040: Landscape Week view
Turning the phone on the Timeline's Week view switches to a wide layout (Paper: "Timeline / Week · landscape"): one header row, a 34 pt hour rail, seven equal columns with title-only blocks, a load bar per day (amber when over capacity), a now-line, and an amber chip naming the day over capacity. The page pill and the horizontal page swipe are off while wide, and the FAB moves to 44 pt from the right and 14 pt from the bottom. Day, 3 days, Month, Home, Insights and every pushed screen stay portrait: `useOrientationPolicy` locks portrait unless the route is `/`, the page is Timeline and the view is Week. The Timeline date numeral is now 48/800 to match the Paper type scale.

**Needs human review (AGENTS.md):** new dependency `expo-screen-orientation` at the SDK-bundled `~58.0.3` (to lock and unlock orientation at runtime), and `app.json` `orientation` changed from `portrait` to `default` (the runtime lock keeps everything else portrait). A new development build is likely needed. Needs a check on a physical Android device: rotation, the lock after leaving Week, and the FAB menu in landscape.

## PAR-041: Timeline legibility (flat background, solid header, no overlaps)
Reported from a device screenshot of the Day view: the header was transparent so scrolling content showed through it, overlapping items were drawn on top of each other, energy chips covered blocks, and the aurora gradient behind the grid added noise. Now: the Timeline has a flat `#04090B` background (no aurora); the header is opaque with a hairline; items that overlap in time sit side by side in lanes (`layoutLanes`, pure and tested; a block counts as at least 26 pt tall so a short item cannot hide behind its neighbour); narrow lanes drop the icon and use a smaller title; past items dim with a veil instead of transparency; energy markers are solid dots in the gutter (tap for the label) instead of chips over the grid; the wake-up sun moved into the gutter; hour labels sit right-aligned between the gutter and the blocks instead of under the energy curve. Paper: the aurora is removed from every Timeline frame, dashed windows are solid, and "Timeline / Busy day · lanes" shows overlaps, gutter markers and the solid header. Needs a visual check on a physical Android device.

## PAR-042: Delegate (Chat, Tasks, Make) with no assistant connected
A new pushed screen, opened by a fourth card in the FAB menu. Three tabs behind a floating bar, after the Claude Duet layout:
- **Chat**: one thread that opens with the morning brief, worked out on the phone from the top-ranked task and its reason, what is due today, the next fixed event and how many tasks could be handed off. The composer says "Connect an assistant to message" and shows a toast; it does not pretend to listen.
- **Tasks**: "Handed off" (saved briefs, each marked not sent, removable) and "Suggested" (open tasks that could be handed off, with the rule-based reason: fully delegable, draft only, you confirm, or yours). "Hand off" opens a brief sheet: how far it may go (Draft, Check in, Do and report), exactly what it would receive (title and notes, deadline; both optional) and what stays on the phone (calendar, meals, energy and health).
- **Make**: ask for a finished piece of work (week summary, plan for tomorrow); the request is saved until an assistant is connected.

Nothing is sent anywhere: there is no provider, key, network call or consent flow in this change, and `state/delegate.ts` reads no health data. Handoffs live in memory (`state/handoffs.ts`) like the rest of the demo state. The pure rules (`delegability`, `morningBrief`, `suggestions`) are tested. **Still needs a human decision before an assistant can be connected** (AGENTS.md: contracts, consent and anything that sends data off the device): which providers, an ADR for sending task content to a third party (consent, key storage, what is logged), and whether meals may be logged at all (the refuel check in the Paper design is not built for that reason). Needs a visual check on a physical Android device.

## PAR-043 Delegate header, voice buttons, press response, week on rotation, swipeable week

- Delegate Chat: header with back, assistant-name pill with provider dropdown (Claude Duet / ChatGPT Dots / Grok Bot, all "not connected"), and a "···" button; composer has dictation (mic) and voice (waveform) buttons. Mic and waveform only show a notice: real dictation/voice needs a provider or a native module (new dependency, human review).
- `Press`: one spring scale on press-in/out (spring.snappy), used by Button, IconButton and the Delegate controls. Wider adoption is a follow-up.
- Timeline: rotating the phone shows the Week layout from any view.
- Home: the calendar card swipes sideways to the previous/next week (month when expanded). While a finger is on the card the page pager ignores that drag.
- Device check still needed (Android): swipe-vs-pager arbitration, rotation, press response.

## PAR-044: Insights rings and reason
Insights opens with three rings instead of one (Paper: "Round 3 / Insights · opening" and "learning"): Readiness, Focus (focused time of the day's planned time) and Rest (last night's sleep against an 8 h ring). A plain sentence under them says why readiness is what it is, from the user's own baseline ("Readiness is high because you slept in your usual range and your heart rate is steady"). The rings draw one after another, 600 ms each, with a light haptic at the end, every time the page arrives from Home (driven by the pager position; Reduce Motion shows them filled). Readiness and Rest with no reading are dashed empty rings with an en dash: "Learning, 2 of 5 nights", "No sleep data yet", "Health signals off" or "Today only" on other days. Unknown is never drawn as low, and the sentence says "not poor, just unknown". The ring and sentence logic is pure and tested (`insightRings`, `readinessReason`). The old single `ReadinessRing` is removed. The day strip and the Performance/Recovery tiles stay until the row list and detail pages (next change). Not built here: the "Connect health data" button of the learning frame (needs the health-permission flow, human review). Needs a visual and motion check on a physical Android device (draw order, haptic, dashed ring).

## PAR-045: Insights rows and the Sleep, HRV and Resting heart rate pages
The Performance and Recovery tiles are replaced by the six-row list from the Paper "Insights · opening" frame: each row has the reason under its name, a 7-day trend line, the value and (for the three health rows) a chevron. Sleep, HRV and Resting heart rate open `/insight/[metric]`: the big value, one sentence about where it sits against the person's own range, a 14-day chart and two or three facts, ending with "This stays on your phone". The chart (`HealthChart`) is bars for sleep and a line for HRV and resting heart rate, over a dashed usual-range band (10th to 90th percentile of the earlier days, shown only after 5 earlier days). It draws once on arrival in the order of the Paper "Insights chart motion" frame (band, bars or line, latest point, value pill; Reduce Motion shows it finished). Touch and hold reads any night: a guide line and pill follow the finger, snap to the nearest night with a light tick and glide back on release. Steps are no longer on this page (still in "See today in detail").
- Scheduler: new export `dailySeries(samples, metric, tz, now, days)`, one value per local day built the same way as the baseline. Public API addition, flagged for review.
- Pure and tested: `usualRange`, `seriesFacts`, `detailSentence`.
- Not built here: pages for Tasks done, Suggestions taken and Estimate accuracy (their rows show no chevron yet), the "Why?" link on the Sleep page, and the Paper line "if it stays high for 3 days Parabolic will propose an easier day": the engine does not do that, so the page does not say it.
- Needs a visual and motion check on a physical Android device: the draw-in, the scrub gesture (long press 120 ms then drag) and haptics.

## PAR-046: Tasks done, Suggestions taken and Estimate accuracy pages
The remaining three Insights rows open their pages (`/insight/tasks`, `/insight/suggestions`, `/insight/estimate`, with the selected day passed along), after the Paper frames.
- **Tasks done**: "3 of 7" today (done of done plus still planned, the same tally as the evening card) or the count for another day; how many were high-value; a week of bars (today is a dashed outline for everything planned, filled to what is done; days that have not happened are flat lines); the list of what was done with the focus time logged and the time. "Counts only. There are no streaks or scores to keep up."
- **Suggestions taken**: "4 of 5" decided that day, one segment per suggestion (accepted fill in, declined stay grey), and each suggestion with its reason and Accepted or Declined. "Saying no is fine; it never counts against you."
- **Estimate accuracy**: the average overrun over the last 14 days (the row now uses the same window) and planned against actual for the three tasks that differed most, on one minute scale.
- Motion follows the Paper "Insights chart motion" frame: bars grow 30 ms apart, segments fill 60 ms apart, planned and actual bars extend 80 ms apart then the difference fades in; Reduce Motion shows them finished.
- Pure and tested: `doneOn`, `suggestionsOn`, `estimateOver`.
- **Put a move back** (added later): on Suggestions, an accepted move whose task is still at the approved time is a button, in both the chart and the list. Tapping it puts the task back where it was (or unscheduled) and toasts "Put Gym back at 10:00." with an Undo that re-approves while nothing has changed since. A move whose task was done, moved again or deleted cannot be put back, so a late undo never overwrites a newer change. `decide(rec, 'undone')` in the scheduler now changes tasks only for an approved move, as calibration already did. Pure and tested: `undoMove`, `putBackToast`.
- Not built: the "Add a buffer" proposal on the Estimate page (nothing in the planner can apply a buffer yet). Needs a visual and motion check on a physical Android device, including tapping a move to put it back and the toast's Undo, and TalkBack reading the list rows as buttons.

## PAR-047: Weather by city, and the umbrella line on Home
The Home weather row shows a real forecast for a city the person picks, or a prompt ("Add your city for the forecast") until they do. It no longer shows placeholder numbers. Tapping the row opens a sheet (`/weather-city`) to search for a city, choose one or remove it.
- `WeatherProvider` (in `apps/mobile/src/weather/types.ts`, not in `contracts.ts`, so no reviewed file changes): `search(name)` and `forecast(place)`. The first implementation is Open-Meteo (no key, hourly precipitation, `fetch`, no new dependency). A place is kept with coordinates rounded to 0.1 degree (about 11 km). Only the typed city name (search) and the rounded coordinates (forecast) are sent; no task, calendar or health data.
- When rain (at least 0.3 mm in an hour, and at least 50% likely where the source says) is forecast for the rest of today, the activity stack on Home starts with "Take an umbrella: rain is forecast from 17:00 to 20:00" (or "it is raining until 20:00"). Hourly data, so times are on the hour. The glyph is sun, moon, cloud or rain from the current weather code.
- The forecast refreshes when stale (30 minutes) while Home is shown. A failed refresh keeps the last forecast and the row says "Forecast unavailable" when there is none; offline never shows invented weather.
- The place and forecast live in memory only, like the rest of the demo state; the city is asked for again after a restart until persistence lands (PAR-004).
- Pure and tested with no network: response parsing, rain windows, umbrella wording, the store (freshness, failure, stale replies).
- **Needs a human decision before release:** this is the app's first network call. Open-Meteo's free tier is non-commercial only (a licence or another source, such as MET Norway or WeatherKit, is needed to ship), and `docs/security/privacy-baseline.md` should say the city name goes to a third party. The sheet tells the person exactly what is sent.
- Not built: the rain band on the Timeline, "Suggest an indoor session" for outdoor plans, GPS ("use my location", needs `expo-location`, a new dependency), the demo clock (the forecast is for real time, so with the demo clock set to another day no rain shows). Needs a visual check on a physical Android device and a check of the sheet with a real connection.

## PAR-048: Rain band on the Timeline
When the forecast (PAR-047) has rain on a day shown in the Timeline, a soft cobalt band covers the hours it is expected. In the Day view, it also draws a line in the gutter and, where a gap between blocks is big enough (30 pt), a label inside the band ("Rain 17:00 to 20:00 · take an umbrella"); where blocks fill the band, only the band and gutter line show. In the 3-day, Week and landscape Week views, each day column with forecast rain shows the band without a chip or gutter line so narrow columns stay clear. In every view, the band sits under the blocks, never takes a touch, and carries "Rain HH:MM to HH:MM. Take an umbrella." in its accessibility label. For today it starts at now; other days with forecast data (today and tomorrow) show it in full. Pure and tested: `rainOnDay` (clipping to the day), `rainClipStart` (stable clock clipping), `hasRainOnDay`, `columnRainSpan` (wall-clock span across DST) and `freeSpot` (where the label fits). In the Month view, a day with rain still to come gets the same soft cobalt wash over its cell, its label adds ", rain from HH:MM to HH:MM", and the selected day's card opens with an umbrella row ("Rain 09:00 to 11:00 · take an umbrella"); the cell shows the span from the first rain to the last (`rainSpanOnDay`). Not built: "Suggest an indoor session" on outdoor plans, and the demo clock (the forecast is for real time). Needs a visual check on a physical Android device: the gutter line next to the energy line, the label between blocks, the band over today's wash and under blocks in 3-day, Week and landscape Week columns, and the Month cells' wash and the umbrella row with TalkBack.

## PAR-049: Timeline animation and press response
The Timeline note "experience and animations are not as responsive as they should be", first pass. Everything below uses `Press` and the springs in `design/motion.ts`; nothing new is added to the motion system.
- **Press response everywhere on the Timeline:** header badge, avatar, view chip, energy chip and arrows; the view menu items; task blocks; the Week and Month day headers and cells; the landscape Week controls. They scale on touch-down on `spring.snappy` instead of fading on release, like the search pill. Task blocks no longer scale through a JS-side style function.
- **Changing the day or the view slides the content in** from the side it came from (earlier day from the left, later from the right; a view change rises in), with the opacity coming up from 0.35, on `spring.settle`. The opaque header stays still.
- **The view menu grows out of its chip** (rise and scale on `spring.snappy`) instead of fading, and its arrow turns over with a spring instead of snapping.
- **The energy curve and its markers fade in and out** when toggled, instead of appearing.
- Not changed (needs measuring on a device first): pinch zoom still re-renders the grid per 0.02 step; the long-press drag of blocks already ran on the UI thread. Not built: swiping sideways on the Day view to change day (it would compete with the page pager). Needs a feel check on a physical Android device: the slide and press scale, and whether the zoom needs the next pass.

## PAR-050: Event editor on the Timeline
Adding or changing an event on the Timeline no longer opens Capture; it opens an event editor (`/event`), after the Paper "Round 3 / Event editor" frame. Tapping an empty spot opens it with that time (a ghost "New event · 1 h" marks the spot); tapping an event made in Parabolic opens it to edit; tapping a calendar event says it comes from the calendar (read-only; `CalendarProvider` still has no write methods).
- **Fields:** title (optional; an empty one saves as "New event"), notes, starts and ends (a date and a time each; tapping a pill opens an inline day strip or hour and minute columns, no new dependency), the length and the time zone (shown). Changing the start keeps the length; the end can never reach the start.
- **Fixed in your plan:** every event made here is fixed: Parabolic plans around it and never moves it (rule 3), said once on the form instead of a switch.
- **"Your Tuesday" strip:** the workday as one line with the day's events, tasks the person already placed, and the new event outlined, and a sentence under it: "No conflicts. 1 h 05 of free time stays before it", or which fixed events it overlaps (allowed, amber: calendars overlap and both stay), or which approved task it would overlap (not allowed until that task moves or another time is picked).
- **Saving:** Add or Save with a toast that undoes it exactly (adding is undone by removing; an edit is put back as it was); Delete event (edit mode) with an undo toast. `updateEvent` is new in the store.
- Pure and tested: `newDraft`, `moveStart`, `withEnd`, `eventFromDraft`, `draftConflicts`, `stripBlocks`, `freeBefore`; store add, edit, undo.
- Not built, because the data model has nowhere to keep them (a shared-type change needs review): location or video call, repeat, alert, which calendar, and all-day (the planner does not read `allDay` yet, so a whole-day event would not block the day). Not changed: Capture still adds tasks and time blocks from the FAB. Needs a visual check on a physical Android device: the sheet with the keyboard up, the inline pickers and the strip.

## PAR-051: Capture redesign (write it as a sentence)
Capture is rebuilt after the Paper "Round 3 / Capture v3" frames. The FAB's "Add a task", the Activity and search ("Add “x” as a task") still open it.
- **Write the task as a sentence.** Empty, it shows three examples (tap one to use it). As the text changes Parabolic says how it read it: "A 15 min phone call, no deadline." / "A 30 min task (a guess), due Friday." A length ("15 min", "2 hours", "1h30", "half an hour") becomes the estimate, "by / due / before" plus today, tomorrow or a weekday becomes the deadline (end of that working day), and a title starting with call, phone or ring is called a phone call. A bare "tomorrow" stays in the title; nothing is guessed beyond that.
- **Times with reasons.** "Best time" lists up to two openings from the next two days, each with why ("Right after Daily standup.", "Before Marco's call.", "An open 1h 05m window."), plus "Don't place it yet" (the task joins the queue and ranks with everything else). With a deadline only openings that end before it count; when none do the heading says "Nothing fits before Friday" and shows the next ones marked as after the deadline. When no opening is long enough in two days it says "No 3h window in the next 2 days" and shows the first window within two weeks, if there is one. Nothing is placed until Add; Add toasts with an exact undo.
- **Edit** opens the few things a sentence cannot carry: length, effort, deadline and project (the old form's fields, collapsed). Time blocks are gone from Capture: the event editor (PAR-050) is where a block of time is made.
- Pure and tested (no network, no clock): `parseCapture`, `readBack`, `captureOptions`.
- Not built: splitting a long task into blocks (tasks cannot be split yet), times of day in the sentence ("at 3pm"), a project or effort guessed from the words, and "Pick a time" in Capture (use the event editor for a fixed time). Needs a visual check on a physical Android device: the sheet with the keyboard up, and that the reading stays readable while typing.

## PAR-052: Next actions redesign (Activity)
The full-screen card feed is replaced by the Paper "Round 3 / Activity v3" screen. `ActionCard` is removed.
- **One thing now:** the top task large, its engine reason under it, Start, and "Why this, why now?". Opened, it lists up to four reasons, strongest first, each a plain sentence built from the engine's own score factors and the real numbers (energy and the capacity estimate, the time it fits, the deadline, importance for its project, what it unblocks, whether it was already started, same project as the last task). A factor that does not help the task is not shown as a reason; a poor energy match is said out loud ("Demanding for your energy"). Under them: Done, Not now (back in an hour) and Show the next one, and "Ranking uses energy fit, deadline and effort. Nothing changes your plan until you approve it."
- **After that:** a flat ranked list (rank, title, the deadline if it is within three days or else its strongest reason, the estimate). Tapping a row opens its task sheet. The old five-card checkpoint stays (rule 9): four rows show, then "These are the five strongest. Showing more rarely makes the choice easier." and "Show the remaining N".
- **Waiting for you:** approvals the engine proposes (for example moving deep work to tomorrow when capacity is low), each with its reason, Approve (toast with an exact undo; a move that would clash with a fixed event says so instead) and Not now. Nothing is applied until Approve (rule 4).
- **Not available right now:** tasks waiting on a dependency or moved later, as quiet lines.
- The re-rank notice stays ("Capacity 62 → 48. X moved to the top").
- Pure and tested: `whyLines`, `rowNote`, `pendingTitle`.
- Not built: swipe gestures (swipe right to complete, left for not now) and the full-screen paging; the Paper "Approve move" button colour change; demo-clock label. Note: during this change the scheduler's generated placement test timed out in the full run because the machine was under heavy load (it passes alone in 1.5 s and with `--testTimeout=60000`); the 5 s default is tight for it and could be raised. Needs a visual and motion check on a physical Android device (the "Why" panel, the list sliding under it).

## PAR-053: Vertical Home pages (Today above Home's fold, Yesterday above)
Home now has two more pages in a vertical column: swipe up for **Today** ("The rest of today"), swipe down for **Yesterday**, after the Paper "Round 3 / Home vertical" frames. Three dots at the right edge show where you are and are tappable; Android back returns to Home first.
- **Today:** the rest of the day as one list with a Now marker: what is still to come in order (tasks and fixed events, each with its length and "fixed", "deep work", "focus work", "light task" or "movement"), the free time between items when it is 30 minutes or more ("2 h 50 min free"), and the rain from the forecast (PAR-047) at the hour it starts ("Rain from 17:00 to 20:00 · Take an umbrella when you leave."). Header: "3h 15m planned · 1h 5m open before Daily standup". Tapping a task opens its sheet; an event made in Parabolic opens the editor; a calendar event says it is read-only.
- **Yesterday:** one sentence ("You slept 7h 12m and focused for 2h 40m", leaving out what has no reading), then Done, Moved (suggestions the person approved) and Not finished (planned or half-done tasks that are still open, with how much is left), and **Carried into today**: each with the first opening today and Keep HH:MM (goes through `decide`, so it needs the tap and has an exact undo; a clash with a fixed event says so) or Pick another time (the task sheet). No score, no streak; an empty day says "Nothing was recorded yesterday."
- **Gesture:** the vertical pager only takes a drag when the page's own scroll is at the edge in that direction (pulling down at the top, pushing up at the bottom), decided in `onTouchesMove` with `manualActivation`; it fails on sideways movement and while a finger is on the calendar card, whose own swipes win. While Yesterday or Today shows, the sideways page swipe is off. The two pages mount the first time they are reached.
- Pure and tested: `todayAgenda`, `itemNote`, `yesterdayReview`.
- Also: the test timeout is 30 s (`vitest.config.ts`), because the generated-world tests are CPU heavy and failed on a busy machine at the 5 s default.
- Not built: "Suggest an indoor session" on an outdoor plan in the rain, a yesterday review of nights older than the last one, and swiping the dots. **Needs a physical Android check, more than most changes**: the vertical drag against Home's own scroll, the calendar card's collapse and week swipe, and the sideways pager (the arbitration is reasoned, not tested on a device).

## PAR-054: Vertical Home pages in the Home v2 voice, and the overlap fix
Feedback on PAR-053: the Today layout of Home v2 (morning and afternoon) is the one to follow, the vertical pages overlapped each other, and their look (a rail with cards) read as generic. Redesigned in Paper first ("Round 4 / Home vertical · Today" and "· Yesterday"; the Round 3 frames are superseded), then coded.
- **Look:** both pages now use Home's own vocabulary: the aurora, one large sentence in the greeting's type (light words, heavy figures) and icon-tile rows like the activity stack. No timeline rail, no cards, no Now marker.
  - Today: "The rest of today. You have **4 items** planned, **3h 15m** of work and **1h 5m** open before Daily standup." then a row per item ("**Reply to Marco** at 08:50, 10 min, before standup" style: `**title** at HH:MM, length, kind`), the free time between items as a quiet "Then 2h 50m free", the umbrella row at the hour rain starts, and "Open Activity".
  - Yesterday: "Yesterday. You slept **7h 12m**, focused for **2h 40m** and finished **4 tasks**." (a clause with no data is left out), then Done, Moved and Not finished rows, and each carried task with Keep HH:MM and Pick another time. The line says "13:00 is the first opening that fits", not "your best focus hour", because that is what the planner actually knows.
- **Overlap:** the pager used the window height for the page height. With a system bar the page is shorter or taller than the window, so the neighbouring page showed under or over Home. It now uses the page's own measured height, clips each page to it, and the Yesterday and Today pages are invisible unless the pager is moving toward them.
- **Not verified:** I could not run the app, so the overlap fix is reasoned from the layout, not seen. Needs a physical Android check, first thing: swipe up and down on Home and look at the edges.

## PAR-055: Home activity feed only, new readiness ring, new quick-actions button
Three Home changes, each designed in Paper first ("Round 4 / Home · new readiness ring and FAB", "Round 4 / FAB open", "Round 4 / Readiness ring and FAB · states and motion").
- **Evening card and state chips removed.** After 18:00 Home no longer swaps the activity feed for the Done, Focus and Day-ends tiles, and the Recovery, How-you-feel and Readiness chips are gone from Home (they remain on Insights). Home always ends with the activity feed from "Home v2 / 1 Morning" and "Open Activity". The feed's last row is now the next fixed event still to come today, faded, as in the frame ("Daily standup in 14 min · Fixed event from your calendar", or "at 15:00" when it is an hour or more away); the umbrella line, if any, stays first. `EveningCard` is deleted; `useEveningSummary` stays (the Tasks done page uses it).
- **Readiness ring** (`CapacityGauge`, also the small one in the scrolled header): one continuous arc with a bright head where the value ends, a soft glow and a dark core, instead of four segments. Colour follows the level (strong cyan to aqua, steady amber, low coral to amber). It sweeps in from empty (700 ms, ease-out) with the number counting up when Home appears, springs to a new value (`spring.gauge`) with the halo pulsing once, scales to 0.94 on touch-down, and a tap sends one ring outward (300 ms) before it opens Insights. Nothing loops; Reduce Motion shows it finished.
- **Quick-actions button** (`CaptureButton`, `FabMenu`): a gradient circle (cyan to aqua, 52 pt) with an ink plus. Opening no longer fans cards out: the circle grows into one panel anchored to the same corner (size and radius on `spring.morph`), the plus turns into a cross where the circle sat, the rows rise in bottom first 40 ms apart, and everything behind blurs. Closing plays it back (rows top first). New row: "Add an event" (opens the event editor); the "Start focus" row names the top task. Android back closes it. The old calendar-driven glow is gone. The FAB is 52 pt (was 48) with the same bottom and right insets; the Search pill stays centred on it.
- Not verified on a device (I cannot run the app here): all three animations and the panel's blur. Needs a physical Android check: the ring sweep and tap ping, the panel growing from the circle, and the Search pill's alignment with the 52 pt button.

## PAR-056: One shared component set (step 1 of UI standardisation)
The same few things had been built two or three times, with small differences. They are now built once, in `src/design/primitives.tsx` (plus `src/components/screen.tsx`), and every screen uses that copy.
- **One of each:** `Card` (was also `GlassCard`), `Hairline` (was in two files), `Button` (the onboarding `PillButton` is gone), `BackButton` (a round glass control, replacing the text "Back" on Next actions, the one in the profile screens and the one in onboarding), `Screen` (the shared frame, was `ProfileScreen`), `Row` and `SectionTitle` (were in the Delegate folder), `Caps`, `Note`, `Tag`, `ProgressBar`, `Toggle`, `Stepper`.
- **One tap response:** 16 files had controls that dimmed on press or did nothing; they now use `Press` (scale on touch-down, as the search pill does). Left as they were on purpose: the quick-actions menu, the page dots, the toast and the approve button, which have their own animation.
- **Removed:** `components/profile/kit.tsx`, `components/delegate/rows.tsx`, `components/back-header.tsx`.
- **Visible changes:** Next actions gets the round back control; Segmented, Chip, Stepper and Row now scale when pressed; the "dim on press" is gone everywhere.
- **Not done yet (steps 2 and 3):** a single type scale (the code uses about 20 different font sizes, 15 and 17 most) and a single corner-radius scale (about 25 values), plus merging the token files (`tokens`, `home-tokens`, `day-tokens`) into `paper-tokens`. Tile-style rows (Insights, vertical Home pages) are still their own thing.
- Not verified on a device: nothing was run on a phone. Needs a physical Android check of the screens that changed frame (Next actions, Settings, You, Health, Onboarding).

## PAR-057: One type scale and one corner scale (step 2 of UI standardisation)
Screens used about 20 font sizes and about 25 corner radii. They now use a fixed set, defined as `scale` in `src/design/paper-tokens.ts`.
- **Font sizes:** 11, 13, 15, 17, 20, 22, 30, 36, 48, and 72 for the one hero numeral. Odd sizes moved to the nearest step (12 and 12.5 to 13, 14 and 16 to 15, 18 to 17, 19 to 20, 24 and 26 to 22, 28, 32 and 34 to 30, 46 to 48, and so on). 108 places changed; most are 1 pt.
- **Corner radii:** 8, 12, 16, 20, 30 and 999 (pills and circles). Marks under 7 pt (bars, dots) are exempt. 37 round shapes that had a hand-worked radius, such as 22 on a 44 pt button, now say 999. Cards and sheets that were 26 or 32 are now 30, the same as `Card`.
- **Guard:** `test/scale.test.ts` fails if a screen adds a font size or radius outside the scale.
- **Visible changes:** body and row text that was 14 or 16 is 15; small captions that were 12 are 13; the Home card corner went from 26 to 30. Nothing should move by more than 2 pt. Not verified on a device (needs a physical Android check, especially Home, Timeline blocks and Insights, where text sits in fixed-height boxes).
- **Not done (step 3):** merge `tokens.ts`, `home-tokens.ts` and `day-tokens.ts` into the Paper tokens, and fold the tile rows (Insights, vertical Home pages) into one shared row.

## PAR-058: One colour set, one icon tile (step 3 of UI standardisation)
- **One colour source:** `paper.color` in `src/design/paper-tokens.ts` now holds every colour. The `color` sets in `tokens.ts`, `home-tokens.ts` and `day-tokens.ts` are gone: 72 names collapsed into the existing Paper names where the value was the same, and 18 values that only the old sets had (the Home card, selected cell, gauge track and so on) were added to `paper.color`. Those three files keep what is not a colour: spacing, layout measurements, the aurora and block gradients, event-marker chips.
- **Same look:** every replaced name has the same value, so nothing should change colour. The one judgement call: where two names shared a value (for example the FAB fill and primary text, both `#F4FCFF`) the text name is used outside the FAB.
- **One icon tile:** `IconTile` in `primitives.tsx` (40 pt tile, 12 pt corners, optional round badge) replaces the two copies in the Home activity stack and the vertical pages. On the vertical pages the icon is now 20 pt, as in the stack (it was 22).
- **Left separate on purpose:** Insights rows (title, reason, trend line, value) and Delegate rows (glyph, title, text action) are different shapes, not copies.
- Not verified on a device. Needs a physical Android check of Home, the vertical pages and the Day screen's energy gutter.

## PAR-059: Ledger feed, solid pill, new FAB, one sheet system (Paper "Round 5")
Designed in Paper first ("Round 5 / Home · ledger feed, solid pill", "Round 5 / FAB open", "Round 5 / Sheet · Capture", "Round 5 / Sheet · Event editor", "Round 5 / Small modals"), then built.
- **Ledger rows replace icon tiles.** Home's activity feed and the two vertical pages now show a time (or a word such as Done, Moved, Left over) in a fixed lane, a bold title and one quiet line. No tile, no icon, no badge. `LedgerRow` in `design/primitives.tsx` replaces `IconTile`. Needs-approval rows keep an amber detail line; the next fixed event is faded, with its start time in the lane (`ActivityItem.at` for it is now the event's start, it was 0).
- **Search and dots pill is solid** (`paper.color.surfaceSolid`, `#18262B`). The Home pill, the sheet close button, the BackButton and the weather search field use it.
- **New quick-actions button.** A solid white 52 pt circle with an ink plus, the fill of the primary button. It opens into one panel of text rows (plain glyph, title, one line) from the same corner, with the most-used action ("Add a task", set heavier, cyan plus) nearest the thumb. The gradient, glow and coloured tiles are gone.
- **One sheet system.** `components/sheet.tsx`: soft glow tinted by kind, a round close button, a large title, a scrolling body and one pinned action that says what will happen ("Add to today, 11:30", "Add to Tuesday, 15:00", "Save brief"). Capture, Event editor, Weather city, Task and Delegate brief use it. The "Cancel / Add" text header and the boxed cards are gone: Capture's time options are ledger rows with a time lane and a check, and the Event editor is flat rows with hairlines.
- **File and Paper:** the Paper file's type tokens now match the scale (body 15, button 15, title-small 17, plus eyebrow 11, section 20, title-large 36) and gained colour tokens for danger, indigo, violet, the three tile fills and the solid surface. The Components page has a new "Shared set" board; its specimens are named frames ("Component / Button (primary)", etc.). Paper's tools cannot make true Paper components, so these are clone-ready frames, not linked components.
- **Left as they were:** the toast and the Timeline view menu already use opaque surfaces; "Open Activity" and chips keep the translucent chip fill.
- **Not verified on a device (no phone or emulator here):** the pinned footer above the keyboard in formSheet (it uses `KeyboardAvoidingView` on iOS only; Android relies on the window resizing), the FAB panel growth from a white circle, and the ledger lane widths with long titles. Needs a physical Android check.

## PAR-060: Readiness ring layout and seamless vertical page change (from the first device screenshots)
- **Ring:** on Android the glow layer sat in normal layout flow, so it pushed the number below the circle and the ring looked broken. The glow is now absolute and the number sits in its own centred layer (`capacity-gauge.tsx`).
- **Vertical pages:** each page carried its own aurora and background, so mid-swipe the page edge showed as a hard line, with Home's own black lower half (its aurora fades to black) above it. Now one aurora sits behind all three pages (Home's by time of day, crossfading to the evening tone towards Yesterday and the morning tone towards Today), the pages are transparent, and each page's content fades as it leaves and arrives (linear in distance, replacing the on/off gate). The neighbouring pages are also built 1.2 s after Home appears, so the first swipe never meets an empty page.
- Not verified on a device after this change. Needs another look at the same swipes on the phone.

## PAR-015: Daily check-in
A new sheet, `/check-in`: two five-step answers, Energy (Drained to Great) and Tiredness (None to Heavy), plus optional notes (ADR 0005: notes are the only free text; no intervention, compound or dose fields). The steps map to 10, 30, 50, 70 and 90 on the 0-100 scale the capacity model already reads. One report per local day: checking in again replaces today's, and the sheet opens prefilled with it. Above the pinned action the sheet shows what readiness would become and its confidence before saving, so the effect is explained. Saving shows "Check-in saved" with Undo, which restores the previous reports exactly.
- **Where it opens:** a "How are you today?" row leads Home's activity feed until today's check-in exists (tap to open), and Health has "Check in for today" / "Update today's check-in" under the capacity breakdown.
- **Pure and tested:** `state/check-in.ts` (`todaysCheckIn`, `recordCheckIn`, `nearestLevel`, `canSave`), with a DST test for the local day; a test shows a no-wearable day going from low to medium confidence after a check-in (the acceptance criterion).
- **Sliders became five steps:** the backlog said sliders; there is no slider in the shared set and adding one is a new dependency. Five labelled steps (the shared `Segmented`) are quicker to answer and read better to a screen reader. Easy to change if the device check says otherwise.
- **Privacy:** reports and notes live in the store with the rest of the demo state (in memory until PAR-009). The engine never reads the notes. Nothing is sent anywhere.
- Not verified on a device. Needs a physical Android check: five labels fitting the segmented control on a narrow screen, the notes field above the keyboard in the form sheet, and the Home row's tap.

## PAR-008: Encrypted SQLite repositories
New package `packages/database`: schema and migrations (`PRAGMA user_version`, each in a transaction, a database from a newer app is refused), SQLite implementations of the `Repositories` contract, and a pure `diffById` / `applyChanges` that writes a set of changes in one transaction. It talks to a four-method `SqlDriver`, so the package imports no Expo and the tests run on Node's built-in `node:sqlite`. The app's driver (`src/storage/encrypted-db.ts`) opens `parabolic.db` with SQLCipher and a 32-byte random key kept in `expo-secure-store` (this device only, when unlocked). If the build has no SQLCipher it refuses to open rather than store health data in the clear.
- **Tested:** relaunch keeps tasks, sessions, decisions and settings (file-backed database, closed and reopened); importing the same health readings twice, under new ids, adds nothing; range queries; all-or-nothing writes; failed migrations leave the schema as it was.
- **No Drizzle.** Records are stored as JSON under their id, so the types in `@parabolic/shared` stay the one source of field names and there is no second schema to keep in sync. One dependency fewer; easy to revisit if queries grow.
- **Beyond the contract:** `LocalRepositories` adds projects, the person's own time blocks and a key-value `meta` table. That lives in `packages/database`; `contracts.ts` is unchanged.
- **Needs human review (AGENTS.md):** new dependencies `expo-sqlite ~58.0.13` (the database, with SQLCipher), `expo-secure-store ~58.0.2` (the key in the Keychain / Keystore) and `expo-crypto ~58.0.7` (random bytes for the key; React Native has no `crypto.getRandomValues`), all SDK-bundled versions; `app.json` plugins `expo-sqlite` with `useSQLCipher: true` and `expo-secure-store`; Node `>=22.13` for `node:sqlite` in tests. **A new development build is needed.**

## PAR-009: Store persistence
`src/state/persistence.ts` watches the store: after every action it works out what changed in the kept state (tasks, sessions, check-ins, decisions, projects, own time blocks, settings) and writes it in one transaction, in order. Actions stay synchronous, so no screen changed. On launch the root layout holds the splash screen until the database has loaded; a first launch saves the demo world, later launches load what was saved. Calendar events and health readings are not saved: they stand in for providers and come fresh from the demo data each launch (they will come from the real providers in PAR-011 and PAR-020).
- **Failure:** if a write fails, the store reloads from the database (which holds exactly what was saved) and a toast says "Couldn't save that change, so it was undone." If the database cannot open, the app runs in memory and says so.
- **Tested:** relaunch keeps a completed task, a focus session, a check-in, workday settings, onboarding and its new project and task; own time blocks survive while calendar events are read fresh; a failed write rolls the change back with the toast; state that is not kept writes nothing.
- **Not here:** the weather city (its own small store), export and delete (PAR-017), the demo-only "Reset" in Settings still resets to the demo world and now also saves that.
- Not verified on a device. Needs a physical Android check on a new development build: kill and relaunch after completing a task, checking in and changing the workday; the first launch after install; and that the splash screen does not hang.

## PAR-061: Real mode by default, demo data behind a developer toggle
A new install starts empty: no tasks, projects, events, health readings or check-ins, and "Adapt to health signals" off (it is opt-in and no source is connected yet). Onboarding creates the first areas and task. The demo world moves to Settings → Developer → Demo data: turning it on swaps in the fixtures with their scenarios, demo clock and "Reset demo data"; nothing done in demo mode is saved, and turning it off reloads the person's own data from the database. Demo mode is never saved, so every launch starts in the person's own data.
- Capture puts a new task in the project last worked on, else the first project, else an inbox (no Project chips until a project exists). It no longer defaults to the demo project ids.
- Copy that said "simulated" now says so only in demo mode; otherwise it says no health source is connected and that the check-in and calendar set capacity.
- Tested: first launch is empty and outside demo mode; the engine ranks, plans and proposes nothing on an empty world but still gives a neutral, low-confidence capacity; Home shows only the check-in prompt; demo-mode changes are never saved and the person's data comes back after.
- Needs a physical Android check: every screen on a fresh install before onboarding adds anything (Home, Timeline, Insights, Next actions, Search, You), and the demo toggle round trip.

## PAR-011: Device calendar, read-only
`src/calendar/device-calendar.ts` implements `CalendarProvider` with expo-calendar's read functions (only the `expo-calendar/legacy` getters; the default entry's event objects carry update and delete and are never imported). Events from the chosen calendars, a week back to six weeks ahead, become `FixedEvent`s with source `device_calendar`: re-read on launch, on returning to the foreground, every five minutes and when the choice changes, and never saved (the persistence layer keeps only Parabolic's own time blocks).
- **Where:** Profile → Calendars (allow access, open phone settings when denied, a toggle per calendar; every visible calendar starts on), and the onboarding calendar step now has "Connect calendar" and "Not now". Denied or restricted access leaves the app working as before.
- **Mapping (pure, tested):** cancelled, zero-length and all-day events are left out (an all-day birthday would otherwise block the whole day; showing day labels is a follow-up); each occurrence of a repeating event is kept once; untitled events read "Busy"; the kind (meeting, training, other) is guessed from the title, which only affects meeting load.
- **Read-only, enforced:** a test fails if `src/` or `packages/` calls any calendar write function or imports the default `expo-calendar` entry; `app.json` blocks `android.permission.WRITE_CALENDAR`, which the plugin would otherwise add.
- **Needs human review (AGENTS.md):** new dependency `expo-calendar ~58.0.6` (SDK-bundled); `app.json` plugin `expo-calendar` with the iOS purpose string "Parabolic reads your events to find free time and plan around them. It never adds, changes or deletes events." and no reminders permission; `android.blockedPermissions: [WRITE_CALENDAR]`. New development build needed.
- Needs a physical Android check: the permission prompt from onboarding and from Profile, a recurring meeting, an event moved in Google Calendar showing up after returning to the app, and Android's "Don't allow" path.

## PAR-013: Edit and delete tasks
The task sheet has Edit and Delete. Edit (`/task-edit`) changes the title, notes, estimate, due day, effort, project and what the task is waiting on; Save shows "Changes saved" with Undo. Delete shows "Deleted · <title>" with Undo; both undos restore the exact previous tasks.
- **Rules (pure, `state/task-edit.ts`, tested):** the estimate stays derived (the base you set × the learned bias for its kind; an untouched length keeps the learned estimate); "Waiting on" offers only open tasks that would not make a loop at any depth; a planned time that the new length would push into a fixed event or another planned task is dropped, and the toast says so, so nothing ever overlaps protected time; a deleted task is removed from every other task's "waiting on". Its focus sessions stay in the history.
- **Not here:** recurring tasks (the data model puts recurrence in Sprint 2; it needs its own design for how repeats interact with learning and undo), steps editing, archiving.
- Needs a physical Android check: the edit sheet with the keyboard up, long titles in the Waiting on chips, and Undo after delete from Home's Today page.

## PAR-017: Export and delete everything
Profile → Your data (also linked from Settings and Search).
- **Export:** one JSON file (`parabolic-export-YYYY-MM-DD-HHMM.json`, format `parabolic-export`, version 1) with settings, estimate bias, projects, tasks, focus sessions, check-ins with notes, decisions, own time blocks, chosen calendars and health samples. Calendar events are left out; they belong to the calendar. The file is written to the app cache (earlier exports there are removed first) and handed to the share sheet: Parabolic sends it nowhere, the person chooses. The screen says the file includes check-ins.
- **Delete everything:** type "delete" to enable the button. It waits for pending writes, empties every table, resets the store to a first launch (not onboarded, no calendars chosen, no searches), clears the weather city, saves that fresh state, and returns to onboarding. The calendar is not touched. Both are off in demo mode.
- **Tested:** export contents and file name; the typed confirmation; after a delete the store and the database match a first launch, and what is set up afterwards survives the next launch.
- **Needs human review (AGENTS.md: export and delete flows, new dependencies):** `expo-sharing ~58.0.20` and `expo-file-system ~58.0.10` (SDK-bundled). The `expo-sharing` config plugin, which `expo install` adds, is left out on purpose: it only sets up receiving shares from other apps. The encryption key stays in secure storage after a delete (the emptied database still uses it).
- Needs a physical Android check: the share sheet (save to Files, send to Drive), the keyboard over the confirm field, and that a cold start after delete shows onboarding.

## PAR-020 + PAR-022: Health Connect, read-only, with its permission and rationale screen
`src/health/health-connect.ts` implements `HealthProvider` over `react-native-health-connect` (Android). It reads sleep sessions, HRV (RMSSD), resting heart rate and steps for the last 35 days on launch, on returning to the foreground and every 30 minutes, while consent is given. Readings are kept in memory only: Health Connect stays where they live, so Parabolic's database never holds a health sample.
- **Mapping (pure, tested):** sleep counts asleep stages only (sleeping, light, deep, REM), or the whole session without stages; one sample per source app and wake-up day, the longest, so a nap never replaces the night; sessions under 30 minutes are dropped. Every sample keeps `health_connect:<source app>` and its unit; manual entries are low quality, so the model prefers a wearable's reading (ADR 0004). Impossible HRV and heart-rate values are dropped. Sleep consistency is not read; unknown stays neutral.
- **Profile → Health → Health Connect** (`/health-connect`): what is read and why, one line per metric; what it never does; Connect (the system dialog, read permissions only), "Choose what to share" (Health Connect's own settings), Disconnect (revokes the permissions, drops the readings, turns health signals off). If Health Connect is missing or outdated it links to the Play Store. Connecting turns "Adapt to health signals" on, and says so.
- **Consent:** a versioned `Consent` record (`healthConsent`: permission, purpose, version 1, grantedAt, revokedAt) is saved; revoking keeps the record with `revokedAt` and removes the readings. Delete everything clears it.
- **Enforced:** a test fails if the app calls any Health Connect write or delete function, or declares a health permission other than `READ_*`.
- **Needs human review (AGENTS.md):** new dependency `react-native-health-connect 4.1.3` (community library; Expo bundles no Health Connect module; ships its own config plugin and a no-op proxy on iOS); `expo-build-properties ~58.0.11` for `minSdkVersion 26`, which Health Connect requires; `app.json` plugins `react-native-health-connect` and `expo-build-properties`, and Android permissions `health.READ_SLEEP`, `READ_HEART_RATE_VARIABILITY`, `READ_RESTING_HEART_RATE`, `READ_STEPS`; the consent flow and its wording. New development build needed.
- **Known gap:** when the person taps Parabolic's privacy link inside Health Connect's dialog, Android opens the app at Home, not at `/health-connect` (reading the intent action needs native code). Google Play's health-apps declaration will need that screen to open directly before a public release.
- Not verified on a device. Needs a physical Android check with a wearable writing to Health Connect (Oura, Pixel Watch or Fitbit): the permission dialog, readings showing up on Insights and Health after a night, baseline progress over the first days, Disconnect, and Android's "Don't allow".

## PAR-062: Beta readiness: your own name, and the weather city kept
- Profile no longer says "Daniel" to everyone: the name is an editable field ("Add your name"), saved with the rest and cleared by Delete everything. The Home and scrolled-header avatars show its first letter, or a person glyph until there is a name.
- The weather city is saved in the encrypted database, so the forecast and the umbrella line survive a restart. Only the city (its position rounded to about 11 km, as before) is kept.
- Tested: the name is tidied, survives a relaunch and is removed by Delete everything.

## PAR-012: Natural-language capture as a pure package
The sentence parser moved to `packages/capture` (pure, zone-aware, imports only `@parabolic/shared`) and now reads three things apart: how long, by when, and when the person means to do it.
- **By when:** "by/due/before/until" + today, tonight, tomorrow, a weekday, "next Friday" (next week's), "end of the week", "next week" (its Friday), "this weekend" (Sunday), "in 3 days", "12 Nov", "Dec 1st", "the 15th", with an optional time ("by Friday 15:00", "by 3pm"). No time means 18:00 local. A time already past today ("by 8am" at 09:00) means tomorrow; a date already past this year means next year; impossible dates (31 Feb) stay in the title.
- **When:** "tomorrow", "tonight" (19:00), "on Friday", "next Monday", "in 3 days", "next week", "at 3" (a bare 1 to 7 is afternoon), "tomorrow at 7am", or a weekday or date ending the sentence ("Lunch with Ana Thursday"). A weekday in the middle of a title stays ("Read Monday notes"). Capture offers its times around that day or time, and the read-back sentence says it ("A 15 min phone call, tomorrow at 15:00, due Friday.").
- **Changed behaviour:** "Call mum tomorrow" used to keep "tomorrow" in the title; it is now when to do it, and the title is "Call mum".
- **Lengths:** adds "45m" and "an hour and a half".
- **Tested:** 54 table-driven cases in `packages/capture/test/parse.test.ts`, including "before Friday", "Tomorrow for an hour: tidy the garage", and the 25 October clock change (a Sunday deadline at 18:00 local, "tomorrow at 9am" on the 25-hour day).
- Needs a physical Android check: typing a sentence and watching the read-back and offered times update as you type.

## PAR-063: Repeating tasks
Daily, weekday and weekly (one day of the week) tasks. Write it ("Stretch every day", "Stand-up prep every weekday", "Gym every Monday at 7am", "Bins out on Thursdays", "Weekly review") or set it in Edit → Repeats (Never, Every day, Weekdays, Every <day>). The task sheet shows "Repeats".
- **How it repeats:** when one is done (ticked or by a finished focus session), the next is created as a new task, hidden until its day, with the same times of day for its deadline and planned start. A planned start that would overlap a fixed event or another planned task is dropped, so a repeat never lands on protected time. It counts from the day it was meant for, so finishing early never makes two for one day. Undo of the completion takes the next one back as well. Steps are unticked, skips reset, waiting-on cleared.
- **Rules:** `nextOccurrence` and `repeatLabel` in `@parabolic/shared` (with a test on the October clock change), `nextInstance` in `state/repeat.ts`, repeat phrases in `@parabolic/capture`; all pure and tested. A weekly repeat named in the sentence starts on its coming day ("Gym every Monday at 7am" first on Monday at 07:00, or today if it is that day and not yet past). `Task.repeat` is a new optional field; data-model.md is updated.
- **Not here:** "every 2 weeks", monthly, an end date, skipping one occurrence. Editing the rule changes this occurrence and the ones after it.
- Needs a physical Android check: complete a repeating task from the feed and see tomorrow's on the Timeline; undo it.

## PAR-064: Busy all-day events block the day
All-day events used to be left out, so the planner would fill an out-of-office day with work. Now an all-day event marked busy (out of office, a trip) blocks every local day it covers; all-day events marked free or tentative (birthdays, public holidays, most shared calendars) still do not.
- **Dates:** Android stores all-day events at UTC midnight. The calendar date is read from the UTC fields and placed at local midnight in the person's zone, so the event covers the right days in any zone, and a full 25 hours on the October clock change. An inclusive end (23:59) covers its last day. Tested, including New York.
- **On the Timeline:** the Day view shows "All day · Out of office" above the grid instead of a block filling it (also in 3 days and Week, which build on the same items). Nothing is planned in that time.
- **Not here:** showing free all-day events (birthdays, holidays) as labels; iOS all-day dates (HealthKit and iOS are deferred), which may need different date reading.
- Needs a physical Android check: an out-of-office event in Google Calendar, with nothing planned that day and the line above the grid.

## PAR-065: No cloud backup of app data; recover from an unreadable database
Found in a review of the storage code.
- **Privacy:** Android Auto Backup was on (Expo's default), so the database, including check-ins and notes, would have been copied to the person's Google Drive backup. It was encrypted and the key is never backed up, but AGENTS.md rule 7 says this data is not sent to any server. `app.json` now sets `android.allowBackup: false`, and a test guards it.
- **Stuck in memory mode:** if the database file ever outlived its key (Keystore keys are never restored, for example after a phone restore from an older backup), the app made a new key, could not read the file, and stayed in "nothing is saved" on every launch. Now, when the key is new and the old file will not open, a fresh file is started under a new name, remembered in secure storage. The unreadable file is left untouched, not deleted. A failure to read the key still throws, and never makes a new one.
- **Needs human review (AGENTS.md: native config):** `android.allowBackup: false`. It also means a phone switch does not carry Parabolic's data over; Export is the way to move it.
- Needs a physical Android check: a normal relaunch keeps data (the file name lookup), and Settings → Apps → Parabolic → Clear storage gives a clean first launch.

## PAR-016: Insights from stored history (finishing)
With persistence in place, Insights already reads real history: focus over 7 days, planned against actual, estimate accuracy over 14 days and suggestions taken (PAR-044 to PAR-046). This change fills what PAR-016 asked for and was missing:
- **Sample sizes:** the Estimate accuracy page says "From N focus sessions", and its Insights row reads "Run over plan, 4 sessions" instead of "2 weeks".
- **Accuracy by kind of work:** a "By kind of work" list (Deep work, Admin, Messages and calls...) with the average overrun and the number of sessions; a kind with fewer than 3 sessions says "too few to say" instead of showing a number.
- **Health sources by name:** detail pages show "Oura", "Samsung Health", "Fitbit" and so on instead of the Android package name; unknown apps still show the package.
- **Not built:** time-to-start (how long a planned task waits before a session begins); it needs a decision on what counts as "planned" for tasks the planner places but the person never approved. No physiological correlations are shown, as before.

## PAR-016: Time to start
Estimate accuracy gains "Starting planned work": "You usually start **8 min late**, over 5 sessions at a time you set; 2 within five minutes." It is the median delay from the start time to the session's real start over 14 days; under 3 sessions it says too few to say.
- **Definition (my call, easy to change):** only start times the person set or approved count, which is exactly `Task.scheduledAt` (the data model allows it only through an approved recommendation or a direct edit). Times the planner chose on its own do not, so the number never measures the person against a plan they did not agree to.
- **Data:** a focus session now keeps that time as `FocusSession.plannedStart`, captured when Focus opens (finishing clears the task's planned time). Sessions saved before this change have none and are not counted. data-model.md is updated.
- Tested: only sessions with a set time count, the median, early starts read as negative, too few under three.

## PAR-066: Birthdays and holidays as day labels
Free all-day calendar events (birthdays, public holidays, anything not marked busy) now show on their day, in the same "All day" line above the Day grid as out-of-office days, in a lighter weight: "All day · Out of office · Ana's birthday". They are kept in a separate `dayLabels` list that the planner never sees, so they cannot block, move or overlap anything; the scheduler is unchanged. One calendar read gives both lists. Like other calendar data they are read fresh and never saved or exported.
- Tested: a free all-day event becomes a label and not an event, a busy one the reverse, duplicates collapse, and the store keeps the two lists apart.
- Needs a physical Android check: a Google Calendar holiday calendar and a birthday showing on the right day.


## PAR-067: 44 pt touch targets on segments and tappable rows
Segmented control segments were 38 pt tall (30 in the small variant) inside a 44 pt pill; they now have hit slop up to 44, with no visual change. Tappable ledger rows (Home's check-in row, Today page rows) have a 44 pt minimum height. Found while checking the new check-in and edit sheets against AGENTS.md.

## PAR-069: Hold the plus to pick an action or talk
**The hold described here was replaced by PAR-172.** Holding no longer opens the menu or picks an action. The privacy rules still apply.

Tapping the plus still opens quick actions. Holding it now does more. A ring charges around the button (two light ticks), and at 450 ms the menu opens under the finger with a firm tick. Slide to a row or to "Add a task" and let go to run it. Let go on the button and the menu stays open. Let go anywhere else to cancel. While picking, a hint at the top says "Slide to an action · keep still to talk". Timings live in `hold` in `motion.ts` and were tuned in the FAB hold lab prototype.
- **Talking:** keep still on the button for 580 ms after the menu opens. The rows fold away, the button becomes a voice meter, light rises from the bottom edge and the words appear above it. Let go to open Capture with the words as the title. Slide 80 pt left and let go to cancel ("Cancelled. Nothing saved."). Silence gives "Didn't catch that. Nothing saved." If Android ends the session after a pause while the finger is still down, it restarts and keeps the words already heard.
- **Privacy (rules 7 and 8):** recognition is on-device only (`requiresOnDeviceRecognition`). If the phone can't recognise speech offline, talking is unavailable and says so. It never falls back to a server. Audio is not saved and transcripts are not logged. A missing language pack, a refused microphone and other recogniser errors each give their own toast and return to picking.
- **Accessibility:** every action is still reachable by tapping. TalkBack gets an "Add a task by voice" action on the button: tap the button to add the words, or tap outside to cancel.
- **Rules:** hit testing (`holdTarget`) and title tidying in `state/fab-hold.ts`, and transcript joining and error meaning in `voice/transcript.ts`. All are pure and tested.
- **Needs human review (AGENTS.md):** a new dependency, `expo-speech-recognition` (Expo has no first-party speech module). Its `app.json` plugin adds `RECORD_AUDIO` and the microphone and speech permission text, and lets the app find Android's on-device speech service (`com.google.android.as`). The app still starts on builds without the module; talking then says it is unavailable. Reviewed 2026-11-03: MIT licence, one maintainer, no network or analytics code, and audio isn't kept unless `recordingOptions.persist` (off). Two fixes came out of the review. The Android module wrote every partial and final transcript to logcat through `Log.d`, in release builds too, so `patches/expo-speech-recognition+58.0.1.patch` (applied by `patch-package` on install) silences it, and the version is pinned to match. Android 12 only *prefers* offline recognition, so talking needs Android 13 or later.
- **Not here:** the Skia visual tier (light sweeping along the screen edge, a ring of light at commit), which would be its own issue with its own dependency review.
- Needs a new development build, then a physical Android check: hold, slide and let go on each row and the pill; let go outside to cancel; keep still and say a task, and see it in Capture; slide left to cancel; first-time microphone permission ("Hold the plus again to talk"); a language without an on-device pack; TalkBack's "Add a task by voice"; the hold doesn't fight the pager swipe.

## PAR-070: Quick create on the Day grid
Modelled on Google Calendar's quick create. Tapping an empty spot on the Day grid no longer jumps to the full editor. A draft event appears where you tapped, on the half hour above your finger and an hour long, with a peek sheet under it: a title field ("Add title"), "Tomorrow · 12:30–13:30", Event and Task chips, and Save. The keyboard opens, and the plus and page pill hide while the sheet is up.
- **Shaping the draft:** drag the draft to move it. Drag the handle at its top-left corner to change the start, or the one at its bottom-right corner to change the end. Both move in quarter hours, with a tick at each step. The grid auto-scrolls near the edges, and the times show in the hour column. While you drag, the sheet folds to one line ("(No title)"); tap that line, or the draft, to bring the sheet back. Tapping another spot, on this day or after swiping to another, moves the draft there and keeps its length and title.
- **Sheet:** swipe up, or tap the time line, for the full event editor, which opens with the draft's start, end and title. Swipe down to fold it. Task opens Capture with the title and time. Save adds a fixed event with an undo toast. An overlap with a task you approved a time for is refused, as in the full editor.
- **Closing:** if you typed a title or dragged the time, ✕ or back asks "Discard this event?" (Keep editing / Discard). An untouched draft closes without asking. Google always asks.
- **Accessibility:** TalkBack actions move the draft 15 minutes, or make it 15 minutes longer or shorter.
- **Rules:** `state/quick-create.ts` (placing, snapping, keeping the draft inside the day, the sheet line, when to ask), with tests that include the 25-hour day when the clocks go back.
- Needs a physical Android check: the sheet sits on the keyboard (`useAnimatedKeyboard`) without a double offset; the corner handles are easy to grab; dragging the draft doesn't fight the grid's scroll or the day swipe; back closes the draft before it leaves the Timeline.

## PAR-071: Activity, redesigned as your day around now
Home's "Open Activity" opened a screen called "Next actions": a big task title with no time attached, a reason, a "Why this, why now?" drawer that also hid Done and Not now, and plain lists for approvals and blocked work. It didn't say when anything would happen, and it didn't show what had happened, which is what the button promised. Paper: "Round 7 / Activity · 1 Now", "2 Why first", "3 Nothing fits".
- **Day strip:** one bar for today, from the start of the workday (or the first event) to its end, with fixed events, finished tasks, the planned tasks, a pending move (from and to), and a now line. Ticks every three hours.
- **Earlier today:** what's been done, moved, focused on or added, two rows at first, with "Show all".
- **Now card:** the top task inside its real window ("Best use of the next 65 min"), with a bar for how much of the window it takes, the time it ends, the spare time, and the event that ends the window. The reason is always shown (rule 5), with up to three factor chips. Start, Done and Later are on the card. "Why first" opens every reason with a bar for how much it counted.
- **Then, in the gaps:** the next four in time order, each at the time the day plan gives it (the same plan as the Timeline), today's fixed events between them for context, and approvals at the time they'd change. A task with no time today says so and gives its planned day ("Not planned today · Thu 09:00"). The five-item cut stays (rule 9), then "Waiting on something".
- **Nothing fits:** says so, explains why (capacity when it is low, otherwise the length of the gap), and names the next planned task.
- **Rules:** `state/activity-day.ts` (strip, window, chips, gap rows), pure and tested, including a strip on the day the clocks go back. No scheduler changes. The engine already plans eight days ahead.
- Needs a physical Android check: the strip at narrow widths; the strip and rows match the Timeline; Done, Later and Approve toasts with undo; TalkBack reads each row with its time and reason.

## PAR-072: Focus, redesigned as a timer that knows what's next
Focus opened with three animations at once (the stack's cross-fade, a spring zoom of the whole screen, then a 3·2·1 countdown whose big white button was CANCEL). The timer didn't know what came after it, so a 45-minute block could run into a meeting without a word. The length lived behind a clock icon, and the ×60 demo switch showed for everyone. Paper: "Round 8 / Focus · 1 Starting", "2 Running", "3 Paused", "opening motion".
- **Dial:** a 60-minute face, like a kitchen timer (120 for longer blocks). A thick arc is the time left. The next fixed event is a mark on the face that moves toward 12 as time passes, so the buffer before it is visible. The centre shows the time left and when it ends. While paused it shows when it would end if you resumed now.
- **Length:** drag the end of the arc (5-minute steps, held a moment at your estimate and at the next event), or tap a chip: 25 min, Estimate, "Until standup". The line under the dial says how much time is left before the next event, or how far the block would run into it (amber).
- **Opening:** the route is a transparent modal with no native animation. Ink fades in over the screen you came from, the dial rises from the Start button you tapped, and its arc sweeps to the planned length, with a tick as it lands. Then the details fade up. There is no countdown. "Start now" fills like a fuse for 3 s and starts by itself; dragging the dial or tapping a chip stops the fuse. Closing plays the fade back. With Reduce Motion it appears in place, and the fuse still runs.
- **Steps:** the current step is large, with a check button. Ticking it moves the next one up.
- The ×60 demo switch shows only on the demo clock.
- **Rules:** `state/focus.ts` (face, default length, snaps, drag to minutes, the line under the dial), pure and tested, including an end time across the hour when the clocks go back.
- Needs a physical Android check: the opening from Activity, Home's review card, the Timeline and task detail; dragging the dial doesn't fight anything; hardware back during and after the opening; the fuse with Reduce Motion on.

## PAR-101: Plan from the 3-day and week views
The 3-day and week views are now hour grids like the Day view, laid out like Google Calendar: day columns beside one hour rail. The day names sit above, each with its load bar and its first all-day item.
- **Any three days:** drag the 3-day view sideways and it lands on the nearest column. A slow drag moves one day and a flick up to three, so it can show yesterday, today and tomorrow, or any other three days in a row. The arrows move it a day at a time. The week still turns a week at a time and always starts on Monday, even when a swipe catches it mid-settle.
- **Pinch:** both grids zoom the hours like the Day view, and share its zoom.
- **Planning:** tap an empty spot to put a quick-create draft there (PAR-070). It works the same as in the Day view: drag, resize, Save as an event, or Task to open Capture. Tapping another column moves the draft there. Hold a task and drag it to propose a new time, as in the Day view. Tap a block to open it, and a day's name to open that day.
- **Time:** blocks sit by the wall clock (`wallMinute`), so columns line up on the day the clocks change. Tested on the 25-hour day.
- **Removed:** the static 3-day and week drawings, including the week's "THIS WEEK" capacity card. Over-capacity days now show a yellow load bar under their date. The landscape week is unchanged and still read-only.
- **Rules:** `stripSpec`, `stripTarget` and `stripStart` in `state/timeline.ts`, all tested. The column strip is `components/day/column-strip.tsx`.
- Needs a physical Android check: a sideways drag never fights the vertical scroll or the pinch; the 3-day view lands cleanly on single days; tapping a week column (about 45 pt wide) adds a draft; the draft's corner handles can be grabbed in a week column; holding a task in a column moves it.

## PAR-102: Landscape week fills the screen and can be planned in
Designed in Paper first: "Timeline / Week · landscape v2 · Pixel 10a" (924 × 412 dp) and "… · adding". The old landscape week was drawn for an 874 × 402 frame. On the Pixel 10a it kept the larger side margin on both sides and left the status bar showing. Each day header took three rows, and only workday hours were drawn.
- **Full screen:** the status bar is hidden in landscape. A safe margin is kept only on the side that needs it (the camera hole, or the 3-button bar), with a 12 pt minimum. The controls sit in one 40 pt row (readiness, "20–26 Oct", view and load chips, arrows, you). Day names are one line ("Mon 20", today as a cyan pill, an over-capacity day in amber), over a load line. The 24-hour grid runs to the bottom edge under a short fade.
- **Same grid as portrait:** landscape now uses the week `MultiDayGrid` (PAR-101). Pinch the hours, swipe a week at a time, tap to add, hold a task to move it.
- **Adding in landscape:** the quick-create sheet becomes one 56 pt row on the keyboard (✕, title, time, Event, Task, Save). The top bar steps aside while you type, and a newly placed draft scrolls to the top of what is left. Title fields no longer open Android's full-screen landscape keyboard (`disableFullscreenUI`).
- The plus button sits 24 pt from the safe edge and 16 pt from the bottom in landscape.
- Needs a physical check on the Pixel 10a in both landscape directions, and with 3-button navigation: nothing under the camera hole, no black band, the status bar returns upright, and the draft is visible above the keyboard.

## PAR-103: Smooth rotation into and out of the landscape week
Turning the phone felt laggy and awkward. Native views resize at once, but React lays out the new orientation a few frames later. In between, Android showed the old layout stretched to the new size (a portrait-width page slid across a wide screen). Then the new layout jumped in, and our own view-switch slide played on top.
- **Veil:** the pager covers just those frames in the background colour. It goes up on the size change (the first moment JS hears of the turn) and lifts two frames after the new layout is committed. The lift uses `spring.snappy` without overshoot, so it is instant with Reduce Motion. Under Android's own rotation animation, the turn reads as one cross-fade.
- **Lighter first frame:** the 3-day and week strip draws only the days on screen first. The swipe buffers (two more weeks in landscape) follow 260 ms later, after the veil has lifted, and swiping waits until they are there.
- **No double animation:** the Timeline's view-switch slide is skipped when the change comes from rotating.
- Needs a physical check on the Pixel 10a: portrait Day → landscape → portrait, and portrait Week → landscape → portrait, both directions, with Reduce Motion on and off. Look for no stretched frame, no slide after the turn, and a swipe working right after rotating.

## PAR-104: Holding co., the page left of Home
A top view of the AI-led organisation, from the "Delegate" function. Atlas, the chief of staff, runs teams of agents; you manage outcomes, not agents. Paper: "Holding co. (Delegate) / 1 Live" (screens 2–15 on that page are follow-ups).
- **Pager:** three pages now, Holding co. · Home · Timeline. The app still opens on Home. The Search pill widens into "Ask Atlas" on Holding co. and opens Delegate; on the Timeline it becomes three dots. Search finds "Holding co.".
- **Board:** "2 decisions need you. 4 missions running. 1 blocked." Each number is a count of records; zero lines drop out; "Nothing needs you." when all are zero. Under it, when Atlas last reported and "Demo data".
- **Needs you:** the first waiting decision, with why and whether it can be undone. Approve queues the mission (it has not run yet, and the toast says the agent picks it up on its next report). "Look closer" shows the source and Decline, which cancels the mission. Both toasts undo exactly.
- **The organisation:** one row per team with its lead, what it last reported in its own words (or "no report yet"), and one mark per open mission: a cyan dot for running, an amber diamond for needs you, a ring for queued, a red cross for blocked. Tap a team to see its agents and what each runs on.
- **Shipped this week:** completed missions only, with the agent and what was produced.
- **Honesty:** eight explicit mission states; no percentages, no invented activity; consequential facts carry their source. Nothing is sent anywhere; the org is in-memory demo data behind a `HoldingSource` interface, so a real source (an Orca bridge on the workstation, Hermes) can plug in after an ADR 0006 amendment.
- **Rules:** `state/holding.ts` (board, team rows, shipped, decide with exact undo, rename), pure and tested.
- **Not in this change:** the decision sheet, mission detail, agent profile and renaming, org chart, shipped history, loading, offline, add agent, and permissions (Paper screens 3–15).
- Needs a physical Android check: swiping Holding co. ↔ Home ↔ Timeline, including a flick that never skips Home; the Timeline's edge swipe still returns to Home; hardware back from Holding co.; the pill's morph both ways; TalkBack on team rows and the decision card.

## PAR-105: Profile, redesigned as what the planner knows about you
Profile (`/you`) and its pages now explain the person to themselves instead of listing links.
- **Profile:** your initial in the aurora ring and an editable name, with a live privacy line ("not saved, this session only" if the database couldn't open). **Last seven days:** focused time, tasks done and capacity now, seven bars of focused time (today in cyan, a dot per task done) and one sentence ("Tuesday was your most focused day, at 2 h 10 min"). **How Parabolic plans for you:** the assumptions behind every suggestion, each in plain words: the workday on a 24-hour track with a now tick (opens Settings), your pace from the learned estimate bias ("Deep work takes you about 30% longer than you estimate", said only from a 10% difference), and your energy with where it comes from (opens Health). Then **What it plans around** (Objectives with the next task, Calendars "3 of 4 count as protected time · read only", Health "Learning your baseline · 3 of 5 days") and **Privacy and app**, each row with a coloured status dot.
- **Objectives:** a progress ring per objective, its goal, the next task (nearest deadline, then importance; amber when due within a day; opens the task) and open/done counts.
- **Calendars:** a read-only summary, calendars grouped by account with their colour and "Protected time" or "Ignored when planning", and what Parabolic does with them (including busy all-day events).
- **Health intelligence:** capacity in a large ring with its label and confidence, the three parts as small bars (unknown is a dashed empty track and an en dash, never a low bar), approval-only moves ("Approve move"), the Health Connect row and adapt switch, and baseline days as five dots per signal.
- **Health Connect:** layout only; the connect, permission and disconnect flow is unchanged. Each reading with its icon and Allowed or Off; "What it never does" as a list.
- **Settings:** the workday as a big range and a track that follows the steppers; Replay setup and Your data as rows; Developer grouped.
- **Your data:** a count of everything kept (tasks, objectives, sessions, check-ins, decisions, time blocks) above Export and Delete everything; the delete field and button turn red only once "delete" is typed. Flow unchanged.
- **Rules:** `state/profile.ts` (`weekRhythm`, `learnedEstimates`, `objectiveSummary`), pure and tested, including the end of summer time. New shared parts in `components/profile/`.
- Needs human review: Health Connect and Your data are consent and delete screens (layout only). Needs a physical Android check: the bars growing in, the workday track following the steppers, TalkBack on every row, and long names and calendar titles.

## PAR-106: Quarter view as a runway to your deadlines
The Quarter view shaded each day by its planned load, but the planner only lays out about a week, so beyond that the shading showed fixed events only and looked emptier than it was. It now shows what is known that far out (Paper: "Timeline / Quarter v2 · Runway" and "· week opened").
- **Runway:** free focus time left in the quarter (working hours not taken by fixed events, after now, capped by the daily budget) against the work due by its deadlines, with the days left.
- **Strip:** the quarter as one run of Monday-to-Sunday weeks; weeks already past fold into "Earlier this quarter". Each day is shaded by how much of its working hours fixed events take, busy all-day events (offsite, holiday) are one dashed span with their name, deadlines are outlined (amber when short of time), and the longest stretch with nothing booked (three days or more) is a green span. Each week shows its free hours on the right, amber when a deadline in it is short.
- **Deadlines:** checked earliest first, each needing its own work and every earlier deadline's from the same free time. A deadline that does not fit gets a card that explains why ("Offsite takes 3 days before then, so it is 2 h short") with Open task and Open week. Every deadline is listed with its work, the time to spare or short, and a meter. Nothing is moved: the view only explains.
- **Week:** tap a row to open it in place: free time per day as bars (tap one to open the day), what takes the week, and Open week.
- The header chip says "1 deadline at risk" or the free hours. The quarter no longer plans each of its 90 days.
- **Rules:** `state/quarter.ts` (`buildQuarter`, `focusSlices`, `explainRunway`), pure and tested, including the end of summer time on 25 Oct. The view is `components/day/quarter-view.tsx`. The old QuarterView is removed.
- Differs from Paper: the planner has no weekends, so free time counts every day the same (the design dimmed Saturday and Sunday). Needs a physical Android check: the strip at Pixel 10a width, the week opening and closing, TalkBack on rows and day bars, and a quarter with no deadlines.

## PAR-107: Holding co. detail screens
Paper: "Holding co. (Delegate)" 3, 4, 5, 6, 10b, 11 and 15. All demo data, nothing sent anywhere.
- **Decision** (`holding/decision/[id]`, a sheet): who asked and when, then Why, Touches, Cost, Undo (green) and If not, and the evidence it points to. Approve, Ask why (opens Delegate) and Decline. "Look closer" on Holding co. opens it. Approving queues the mission; declining cancels it and files it in history with your verdict. Both undo.
- **Mission** (`holding/mission/[id]`): its state as one of the eight, what done means, and the plan's steps (done, running, queued) with when and who, never a percentage. Spend is shown as the tool reported it. Cancel mission (undo) and Decide when a decision is waiting, otherwise Ask Atlas.
- **Agent** (`holding/agent/[id]`): team, what it is for, the mission it is on (step 3 of 4, last word), what it works through, and what it does alone versus asks first. Rename in place, up to 24 characters, with undo. "Give Forge work" opens Delegate.
- **Permissions** (`holding/permissions/[id]`): Alone, Ask or Never per action, grouped by where it acts, plus a spending limit per mission ($1 steps to $10, then $5). Parabolic's own rules are shown locked: never read health, energy or calendar; always ask before sending, paying, signing or publishing.
- **Org chart** (`holding/org`, from the button on Holding co.): you, Atlas with its counts, then each team as a card on a spine, every agent with its status dot (offline is a dashed ring). A List view shows the same as an indented list. Tap an agent to open it.
- **Shipped** (`holding/shipped`, "See all"): the last 30 days grouped by week, filterable by team, including what you declined with your note.
- **Rules:** `agentStatus`, `currentMission`, `stepLine`, `cancelMission`, `setPermission`, `stepSpend`, `history`, `historyGroups` and `historySummary` in `state/holding.ts`, all tested.
- **Not yet:** loading and offline (they need a real source), add an agent or team, and Change it on the decision (needs Atlas to reply).
- Needs a physical Android check: the decision sheet's detents and pinned actions; renaming with the keyboard open; the permission segments at narrow widths; the org chart spine lining up with the cards; TalkBack on each screen.

## PAR-108: Quarter weeks show the focus time left, worked out in the open
Every week in the Quarter view said about 30 h free. Two reasons: each day's focus time is capped by one daily budget (from today's readiness), so any ordinary week came to 7 × that cap; and the calendar was read only six weeks ahead, so later weeks looked empty.
- The calendar is now read to the end of next quarter. Days past the read are marked "?" ("Calendar not read this far ahead"), never shown as empty.
- Deadline work is placed in the earliest focus time before each deadline. Each week shows what is **left** after it, so a week with deadline work drops while a week without keeps its full time. The header chip and the summary say "left" too.
- The opened week shows the arithmetic: the daily cap and where it comes from, what events and passed time leave, what deadline work takes, and what is left. Each day's bar shows deadline work in its lower part.
- A later quarter starts fresh: work due before it is not counted against it.
- Tests: earliest-first placement, the quarter total, unread days, and the read window across the clock change.

## PAR-078: Calendar events open with everything they hold
Tapping an event from Google Calendar (Gmail), Outlook or any account synced to the phone said "From your calendar. Change it there." It now opens a read-only sheet that reads the event live from the phone's calendar (not stored):
- Which calendar and account it is from, with its colour; when, how it repeats, and its time zone when it differs from yours.
- **Join with Google Meet / Zoom / Teams / Webex / …**, found in the location, the URL or the description.
- The place, opening in Maps.
- The description as plain text (Google's and Outlook's HTML cleaned up), selectable, with its links listed and openable (web, mail and phone links only).
- People: organiser, you, then guests by answer (Going, Maybe, No reply, Declined); tap one to write an email.
- Reminders, and what the planner does with the event.
- **Open in Calendar** hands over to the phone's calendar app, where it can be changed. Parabolic still never writes to a calendar (the write-guard test is unchanged).
- From the Timeline (all views) and Home's Today list. Rules in `calendar/details.ts`, tested.
- Not covered: Google Tasks and Outlook To Do are not in the phone's calendar, so they need a direct account connection, a separate issue (new dependency and OAuth: human review). Needs a physical Android check with a real Google account: a Meet event, a recurring event's occurrence, an event with many guests, a long HTML description, and Open in Calendar.

## Colour direction: planned

Decided on 2026-11-05: cobalt and amber, a sky that follows the day, and bold white line icons with no tiles. Daytime stays cold and metallic. Warmth appears only around sunset. Do these in order. Each one needs `npm run ci` and a check on the Pixel. The on-device check decides whether the deep gradients band.

Approved skies, as `home.aurora` stops `[bright, mid, deep, low]`, drawn by the two glows in `glow-background.tsx`:

| Sky | Sun position (example, 07:00 sunrise and 19:00 sunset) | Stops |
| --- | --- | --- |
| First light | Sunrise − 60 min (06:00) | `#8FA8E8` `#3A4FA8` `#161F5C` `#080C28` |
| Morning | Sunrise + 60 min (08:00) | `#9ADBFF` `#2E8CF0` `#0B3F9E` `#041A45` |
| Midday | Solar noon (about 13:00) | `#38A8FF` `#0B62E8` `#073A9C` `#031540` |
| Afternoon | Sunset − 180 min (16:00) | `#6FC4F5` `#1C6FC9` `#0C3F7E` `#051C3A` |
| Golden hour | Sunset − 60 min (18:00) | `#FFC26B` `#E0662F` `#7A2740` `#2A1030` |
| Sunset | Sunset (19:00) | `#FF7E5F` `#B83A5E` `#4E1B66` `#1A0C38` |
| Blue hour | Sunset + 40 min (19:40) | `#4F7DF0` `#1A3FB0` `#0B1F6E` `#040C30` |
| Night | Sunset + 150 min (21:30), held until first light | `#5B34C9` `#2A1670` `#170B45` `#0A0620` |

**PAR-079 · Cobalt and amber tokens (6h).** Replace the cyan family in `paper-tokens.ts` and `day-tokens.ts`, plus the hard-coded hex values that bypass them (`now-card.tsx`, `capacity-gauge.tsx`, `focus-dial.tsx`, the holding screens). Base `#020408`, amber `#FFB347` unchanged, cool neutrals to match. Amber is used only at full strength: `priorityFill` and `tileNeeds` go, because dark amber turns brown. Highlighted cards keep their diagonal fade, tinted from the blue. Acceptance: no cyan-family value left in `src`; text passes contrast on every card.

**PAR-080 · Bold white line icons, no tiles (4h).** Remove the fills behind icons in `feed.tsx`, `profile/parts.tsx`, `activity-detail.tsx`, `onboarding.tsx`, `search.tsx` and `quarter-view.tsx`. The tiles on Home's agenda rows exist only in Paper (PAR-084). Icons are white. `Icon` in `primitives.tsx` defaults to stroke 2.5, lighter explicit `w` values go, and `day-glyphs.tsx` matches. Acceptance: icons stay legible at their smallest size on the Pixel; touch targets stay at 44 pt.

**PAR-081 · Fewer accents (5h).** White, amber and one danger colour carry meaning. Indigo, violet and mint leave the interface, and row colour no longer follows the kind of item. Mint stays only where a chart needs a second series. Acceptance: amber appears only on things that need the person; delete the unused tokens.

**PAR-082 · Sunrise and sunset, worked out on the phone (3h).** A pure function in `packages/shared`: date, latitude and longitude in, sunrise, solar noon and sunset out, as epoch ms. No network, no dependency and no new permission. It uses only the weather city the person already saved, never GPS. Acceptance: tests for known dates and places, a DST change, and polar day and night returning "no sun times".

**PAR-083 · A sky that follows the day (6h).** Blend the skies above by sun position, mixing in OKLab so transitions stay vivid. With no saved city, or with polar day or night, or when a short day puts the positions out of order, use the example schedule on the clock. Every `GlowBackground` follows the current sky: today `home-page.tsx` pins the Today page to `morning` and the Due page to `evening`, and other screens default to `morning`. The sky updates on foreground and on the existing refresh, with no animation of its own. Low capacity stops changing the hue and dims the current sky instead: mix bright 62%, mid 55% and deep 40% toward low, and remove the `dusk` tone. Use `LOW_CAPACITY_THRESHOLD`, where Home has a separate literal 40 (the constant is 45), and do not dim when capacity confidence is low, as the engine already does (hard rule 6). Acceptance: tests for the blend, each fallback, and no dimming at low confidence; on the Pixel, check amber at golden hour and sunset, where it stands out least.

**PAR-085 · The aura drifts (4h).** Build after PAR-083. Split `GlowBackground` into two layers and move each with a Reanimated loop on the UI thread: bright glow up to 14% of the width sideways and 2% of the height upward, never further down than it rests, and deep band up to 10% and 2%, on unrelated periods of about 24 to 37 seconds so the shape never quite repeats. Only `transform` animates, and layers overhang the screen so edges never show. Pause in the background and when the screen is not on show, and hold still under Reduce Motion. Text and buttons never move. Headline light words use `textOnSky`, which keeps 3:1 over every sky without darkening one. Acceptance: 60 fps on the Pixel with no battery surprise; contrast test across all skies at both ends of the drift.

**PAR-084 · Bring Paper in line (2h).** Update the "Parabolic App" Paper tokens and Home frames to the new colours, tiles and skies. Paper draws one diagonal aura and the app draws two radial glows: use the app's. Acceptance: regenerate `paper-tokens.ts` from the new hash with no value changes.

## PAR-073: Research register
Every number in the capacity model now points to a written source. `docs/research/` holds 29 entries in 8 files (HRV, sleep, circadian, illness, light, calibration, heuristics, Ray Peat hypotheses). Each says what it claims, which constants it sets, where it comes from and how Parabolic uses it. Each has a tier: **research** (published findings), **heuristic** (a product choice, labelled as such) or **hypothesis** (untested; may only define a feature that starts at weight 0, and names the mainstream view beside it).
- The 7 exported constants in `capacity.ts` carry `// research: <id>` tags (comments only; no behaviour change). A test fails when a constant in `capacity.ts`, `src/signals/` or `src/readiness/` has no tag, a tag names a missing entry, or an entry is malformed.
- **Needs human review:** all 29 entries are `Verified: no`. Their citations were drafted from memory; a person reads each source, corrects it, adds the DOI and sets `Verified: yes` (process in `docs/research/README.md`). The Peat entries still need the specific newsletter or book. Readiness components (spec work item 6) should not merge before their entries are verified.
- No UI change, so the physical Android check does not apply.

## PAR-074: Scenario suite
A labelled suite of what "right" means, for readiness and ranking: `npm run scenarios` prints it as a table. Scenarios are small deterministic worlds (nights with HRV and resting HR, a check-in, tasks, events) built by `buildWorld` in `packages/fixtures/src/scenarios/`, with partial expectations (directions, orders, confidence, reasons), never exact numbers.
- **Readiness, 16 scenarios:** 8 pass on today's model (short night, missing HRV is neutral and less confident, no wearable reads 65, large HRV drop, night-owl peak, day grouping on the 25 Oct clock change, check-in). 8 are todos naming the work item that will meet them: sleep debt and sleep need (item 6), the HRV noise band (item 6), the strain flag (item 8), device change and outlier rejection (item 4).
- **Ranking, 15 scenarios:** all pass (deadline today, light work at low capacity, blocked, unblocking, snoozed, done, short opening, deep work on a strong morning, the clock change day, no wearable, approved time kept at 15:00, long deep task left out of a low day). Scenarios that name a condition have a contrast scenario where only that condition differs and the result flips (capacity, the clock-change meeting), so they cannot pass by accident. Every ranked task in every scenario must have a reason (rule 5).
- No triaged scenarios: everything expected to pass today does. One plan scenario was corrected before it ran: "missing HRV is neutral" now compares against HRV exactly at baseline, since against an above-baseline night it tested the wrong thing.
- No behaviour or UI change, so the physical Android check does not apply.

## PAR-075: Signals module
The per-day health code moves out of `capacity.ts` into `packages/scheduler/src/signals/`, with no behaviour change (spec work item 3). A boundary test keeps the module free of I/O. Agents cannot do the Pixel check.

## PAR-076: Which readings count
Each metric now has one primary source: the one with most days in the last 14, with a device still writing ahead of one that has been quiet for 2 days. A reading outside its plausible range, HRV from a night under 3 hours, or a reading that looks far better than the person's own history (modified z above 3.5, once 14 days exist) counts as missing and never lowers capacity. A reading far on the worse side counts but stays out of the baseline, and three days in a row in one direction are accepted as a real shift. Baselines look back up to 60 days. `signalState` reports each metric against the person's own range (log scale for HRV, smallest worthwhile change of 0.5 spread), and `sleepNights` and `regularity` add sleep timing.
- Scoring formulas do not change; readiness components (spec work item 6) will read `signalState`. Scores can still move, because the gates change which readings reach the formula and the baseline window grows from 28 to 60 days.
- Two device-change and outlier scenarios moved from todo to passing. 5 new heuristic entries in the register, all `Verified: no`.
- After a device switch the baseline starts fresh. The "New device, learning your range" reason and a confidence cap until 14 days belong to spec work item 6.
- **Spec change for review:** spec 5.1 and 5.2 were changed after final review. Rejecting both directions made the worst mornings read as missing and score above milder ones.
- Agents cannot do the Pixel check.

## PAR-077: More from Health Connect
Parabolic now reads 60 days and three new record types: breathing rate, skin temperature (the mean overnight change at the wrist, in °C from the device's own baseline) and heart rate during sleep. Heart rate is read one night at a time and reduced on the phone to two numbers, the lowest 5-minute mean and when it came as a fraction of the night; the series is dropped. Sleep stage minutes stay on the night's sample. None of this is scored yet, and it goes through the same primary source and quality gates as everything else. Nothing is saved: readings stay in memory, and Health Connect stays where they live. A cold start reads each night's heart rate again, after the other readings have already been published, and one refresh runs at a time.
- **Needs human review:** three Android permissions (`READ_RESPIRATORY_RATE`, `READ_SKIN_TEMPERATURE`, `READ_HEART_RATE`), and the consent record now names the new readings (version 2). A consent from before this reads only the four original readings until the person taps "Allow new readings".
- **Needs a physical Android check, which agents cannot do:** rebuild the app, since permissions changed. If already connected, tap "Allow new readings"; the new readings are not read until then, and that records the new consent. Check that Google Health writes these types to Health Connect for the Fitbit Air. A type it does not write simply stays missing.

## Issue numbers changed on 2026-11-05
The screens and the Fitbit signal layer were numbered separately, so some numbers were used twice. Backlog entries and code comments now use the new numbers. Commit messages can't change, so they still say the old ones:

| New number | Issue | Commit messages say |
| --- | --- | --- |
| PAR-101 | Plan from the 3-day and week views | PAR-071 |
| PAR-102 | Landscape week | PAR-072 |
| PAR-103 | Smooth rotation | PAR-073 |
| PAR-104 | Holding co. page | PAR-074 |
| PAR-105 | Profile | PAR-075 |
| PAR-106 | Quarter runway | PAR-076 |
| PAR-107 | Holding co. detail screens | PAR-074, PAR-075 |
| PAR-108 | Quarter weeks | PAR-077 |

The merge commit `4268543` calls these PAR-085 to PAR-092; they became PAR-101 to PAR-108 because the colour plan went on to use PAR-085. In commit messages, PAR-075 to PAR-077 can mean either side. The Fitbit commits are the ones on `docs/readiness-research-spec`.

## PAR-109: Capacity parts
`capacityParts(input, t)` in `packages/scheduler` splits `model.at(t).value` into the steps that make it: sleep, HRV, resting heart rate, sleep consistency, movement, check-in, time of day, meetings, and a "Limit" row when a clamp changed the result. It is the pure function behind the capacity bridge on Insights. Each part carries the facts its explanation needs, and the shown whole points add up to the shown value (largest remainder), so the bridge cannot disagree with the model.
- `recoveryScore` now calls a shared `recoverySteps` helper and `meetingLoadPenalty` a shared `meetingMinutesLeft`; their results are identical. `WEIGHTS`, capacity constants and `LOW_CAPACITY_THRESHOLD` are unchanged.
- Any later readiness model change has to update `capacityParts` in the same change.
- Tests: the worked example, each of the four cases, the limit row, 200 generated worlds across zones, and the day the clocks go back.
- Agents cannot do the Pixel check. Not yet checked on the physical Android device.

## PAR-120: Daily estimate record
Starts keeping one `EstimateDay` per day (`id` and `date` are the local date as `YYYY-MM-DD`, plus `day`, `readiness`, `estimateAt10`, `plannedCount`) so the Insights estimate check can later compare each morning's estimate with how the day went. It ships early because the record can only collect from the day it exists. `estimateAt10` is the capacity model's value at 10:00 local, so a first open at 21:00 still records the 10:00 number.
- Stored in a new `estimate_days` table (migration 2; the first migration is untouched), kept by the store, exported (`EXPORT_VERSION` is now 2, new `estimateDays` field), deleted by "Delete everything" and counted on the Your data screen.
- Written once per date by `useRecordEstimateDay`, never in demo mode and not before saved data has loaded. Derived numbers only; no health reading is stored.
- It waits for fresh reads (`healthReadAt`, `calendarReadAt`): a read counts only when it started on the current local day and after the app last returned to the foreground, so an app left open overnight cannot freeze yesterday's samples into today's record. With health connected it also waits for last night's sleep until 10:00 (`ESTIMATE_RECORD_CUTOFF_MIN`), then records with whatever exists; missing data stays neutral. A failed read still counts as finished. `wipe()` forgets both reads.
- Days are compared by date, so a time zone change cannot zero earlier days: a completed task's date uses the zone the phone is in now.
- `plannedCount` is the tasks left in today's plan plus those already done today, so a late first open does not record a tiny plan.
- Needs human review: it touches the export and delete flows.
- Not yet checked on the physical Android device.

## PAR-111: Shared parts for the Insights pages
Adds the parts every redesigned Insights page is built from, with no screens yet: `Verdict` (a 72/78 number or a 36/42 statement, then a 20/26 reason with strong parts), `WorkingRow`, `ChartOrList` (Chart and List control; with a screen reader on it starts on the list), `ChartLegend`, `useChartHold` (hold to read, a tick on each change, restores on release) and the dim/restore timings (120 ms and 200 ms). The four sleep-phase colours join the code tokens.
- `nearestIndex` is pure and tested. `chartHoldSeen` is a new saved setting: the "hold to read" hint shows until a chart has been held once.
- `health-chart.tsx` is unchanged; later tasks move its callers to the new hook.
- Not yet checked on the physical Android device.

## PAR-110: Today explains how capacity was built
The Today page of Insights now opens with a verdict (capacity now, what moved today the most, and the best stretch left when the rest of the day varies by more than 2 points), then the capacity bridge from `capacityParts`: Start, Your body, Your check-in, Time of day, Meetings, (Limit,) Capacity now. Bars start where the last one ended (cobalt up, amber down), steps fall in one after another and the total lands with a tick, once. Tapping a row explains it in place with its own numbers, one row open at a time; Your body opens into its signals, and sleep, HRV and resting heart rate open their own pages. Missing readings sit at 0 as dotted lines ("No reading", "Not done yet"), never as a loss. With no signals the verdict says "Not poor, just unknown" and offers Check in.
- The capacity curve stays, restyled: past solid, future lighter, best stretch marked, hold to read, Chart and List control. "How sure this is" shows confidence. "Sessions today" shows only when there are sessions.
- Pure logic is in `state/insights-today.ts` (tested in `insights-today.test.ts`). The `Verdict` label is now weight 400.
- Health signals off: the verdict says "Health signals are off in Settings, so this comes from your check-in, the time of day and your meetings." (with or without a check-in), the signal rows are hidden, and "How sure this is" names what it rests on. It never says "No readings have arrived" for signals nobody is reading.
- The row to the estimate check waits for PAR-121 (Task 13).
- A reading with no baseline yet shows "Learning, 3 of 5" (still dashed at 0 points, never a loss); `capacityParts` facts gain `learning`, `daysSoFar` and, for sleep, `baselineIsDefault`. Sleep counts against 7 hours until a baseline exists, and the row says "Against 7 hours until it learns yours" instead of "usual". The capacity model's results are unchanged.
- Device check still needed on the Pixel: bridge fits at 360 pt wide and with large text; steps fall in order and the tick fires once; Reduce Motion shows everything at once; opening and closing rows; hold on the curve; TalkBack starts on the list and reads every step; sleep, HRV and resting heart rate rows open their pages; the no-signals state.
- Not yet checked on the physical Android device.

## PAR-112: Sleep shows when you slept and what it did to today
The Sleep page (`/insight/sleep`) now opens with last night's time asleep and one sentence built only from the data: how much later or earlier than usual you fell asleep and woke (or "around your usual time"), whether time asleep sat in your usual range, and the points it added or took off today. With no reading it says "Not poor, just unknown" and that it counts as neutral. Under the verdict, "When you slept" draws the last 14 nights as rows against a 22:00 to 08:00 axis, with the usual bed and wake times as two cobalt bands, last night in white and a dotted line for a night with no reading. Hold and slide to read a night: the title becomes its date and "23:15–06:30 · 7h 15m", other bars dim. Then "Counted today", "Watching, not counted" (breathing rate, skin temperature, lowest heart rate; a row with no reading is left out) and a footnote naming the source. "Go deeper" is hidden until a later page adds a row.
- Pure logic is in `state/insights-sleep.ts`, tested in `insights-sleep.test.ts`, including both clock-change nights in Europe/Rome. Positions are by wall time after 22:00, so a night across a clock change lines up with the others. Usual times are the interquartile range of the last 60 days of nights, and need `MIN_BASELINE_DAYS` earlier nights.
- `health-detail.tsx` routes `sleep` to the new page; HRV and resting heart rate keep the old page until Task 6.
- Device check still needed on the Pixel: the chart at 360 pt wide; hold and slide between nights with a tick on each (and the "hold to read" hint going after the first hold); the bands line up with the bars; last night's bar is white and dims while another night is held; TalkBack starts on the list; the no-reading and health-signals-off states.
- Not yet checked on the physical Android device.

## PAR-113: HRV and Resting heart rate against your own range
The HRV (`/insight/hrv`) and Resting heart rate (`/insight/rhr`) pages now open with today's reading and one sentence from the data: inside, above or below your usual range, how many days in a row it has been above (resting heart rate: "the second day in a row"), and the points it added or took off today. Under it, HRV draws the last 14 nights as a 2 wide cobalt line over a cobalt band with the range edges labelled, a hairline for the usual and a white end dot. Resting heart rate draws 16 wide bars from a zero line, amber above your usual and cobalt below, a small neutral dot for exactly your usual and a dashed mark for a day with no reading. Hold and slide to read a day; Chart and List control; "How this was read" and a footnote naming the source.
- Learning: under 5 earlier days in the 60-day baseline the page shows the readings so far and "3 of 5 nights", no range, 0 points. It is learning only when the baseline is missing, the same condition the model uses; with a baseline and few recent readings the page shows the number and points.
- One usual: the range is the 10th to 90th percentile of the same 60 days as the baseline (`usualBand` in the scheduler), shared by the main Insights rows ("Steady", "Below your usual") and the pages. A range statement never carries an average clause that points the other way. A missing or set-aside reading is "Not poor, just unknown". Signals off keeps the existing message.
- Pure logic is in `state/insights-signal.ts`, tested in `insights-signal.test.ts`. The band comes from the same 60-day window as the baseline (`usualBand`); the chart shows the last 14 days.
- Removed the old template: `health-chart.tsx`, `seriesFacts` and `detailSentence` (and their tests).
- Device check still needed on the Pixel: both charts at 360 pt wide and with large text; hold and slide with a tick on each day; the line draws once and Reduce Motion shows it finished; the exactly-usual dot and the no-reading mark are distinct; TalkBack starts on the list; the learning, no-reading and signals-off states.
- Paper frames KLH-0, KLI-0 and KLN-0 could not be read in this session (tool unavailable), so sizes follow the brief; compare against the frames on the device.
- Not yet checked on the physical Android device.

## PAR-114: Tasks done and Suggestions show the shape of the day
The Tasks done page (`/insight/tasks`) opens with "Tasks done today" and "3 of 7", then one sentence built from the day's records ("2 were high-value. The other 4 are planned around your meetings, starting at 15:30."; a plain sentence when nothing is done or planned; on a past day "That day" and no plan sentence). "Your day" draws 07:00 to 21:00 as one strip: done work solid cobalt (from focus sessions, or a point where a task was marked done), planned work cobalt at 42%, meetings pale, a white Now line, hold to read a block, Chart and List control. Below, "Done" and "Still planned"; every planned task shows its reason, from the same ranking note the Activity screen uses (fallback "Next in your queue").
- The Suggestions page (`/insight/suggestions`) opens with "Suggestions you took today" and "4 of 5". "What moved in your day" has a row per decided suggestion: title, "11:00 to 13:00", a track with an outlined dot at the old time and a filled dot at the new one, and its recommendation's own reason. A move to another day reads "10:00 to Friday" and runs to an arrow; a declined one reads "You kept 12:30" with only the outlined dot.
- Positions are wall-clock minutes through `@parabolic/shared` with the settings zone. Times outside the axis are clipped to the plot; a block wholly outside stays in the list, and a move past the axis still has its row and text.
- Pure logic is in `state/insights.ts` (`dayBlocks`, `movedItems`, `stripSpan`, `moveText`, `tasksVerdict`, `suggestionsVerdict`), tested in `insights.test.ts` including the day the clocks go back in Europe/Rome. The "This week" bars left the Tasks done page; the Estimates branch is unchanged until Task 8.
- Device check still needed on the Pixel: the strip at 360 pt wide and with large text; hold and slide across blocks with a tick on each; the Now line and its label do not collide with the hour labels; the arrow and dots line up on the Suggestions rows; TalkBack starts on the list and reads every block and move; the empty states.
- Paper frames KLJ-0 and KLK-0 were not read in this session, so sizes follow the brief; compare against the frames on the device.
- Not yet checked on the physical Android device.

## PAR-115: Estimates shows each session and what it means today
The Estimates page (`/insight/estimate`) opens with "Estimates, last 2 weeks" and the average ("+6 min"), then one sentence from the data: which kind of work carries most of the overrun and which kinds land on plan. With one kind, or none with enough sessions, it states only the average; with no sessions it says there is nothing to compare. "Each session against its plan" has a lane per kind of work, largest overrun first: a solid dot per session on a -30 to +30 minute axis (amber over plan, cobalt under, grey exactly on plan), a plan line at the centre and a white bar for the average. Dots that would overlap are offset vertically. A kind under `KIND_MIN_SESSIONS` shows outlined dots, no average and "Too few to say". An overrun past the axis is drawn at the edge; the list shows the real value. Hold and slide to read a lane; Chart and List control; the list holds every session as text.
- "What this means for today" shows the next planned task with its planned length and "About 72 min" (planned plus its kind's average, only for a kind with enough sessions), and "Starting planned work" from `timeToStart`. A row with nothing to say is hidden.
- Pure logic is in `state/insights.ts` (`sessionLanes`, `estimatesVerdict`, `todayEffect`, `startText`, `stackOffsets`, `signedMin`), tested in `insights.test.ts`. `estimateOver` now returns only the average and count; the planned-against-actual bars, `byKind` and `rows` are gone, and so is `activity-charts.tsx` (its other pieces had no callers). Kind names come from `KIND_NAME` in `state/profile.ts`. New token `paper.color.planLine`.
- Device check still needed on the Pixel: the chart at 360 pt wide and with large text (value column wraps "Too few to say"); hold and slide between lanes with a tick on each; dots fade in oldest first and the average last, and Reduce Motion shows all at once; overlapping dots stay visible; TalkBack starts on the list; the no-sessions state.
- Paper frame KLL-0 was not read in this session, so sizes follow the brief; compare against the frame on the device.
- Not yet checked on the physical Android device.

## PAR-118: Links between sleep and work, with honest ranges
`computeLinks` in `packages/scheduler/src/links.ts` answers five questions written down in advance: slept 7 h or more against focused minutes that day; asleep before the usual onset against deep work overrun; a meeting ending after 18:00 against when sleep began that night; HRV above your own average against tasks done; a weekend shift over 30 minutes against lateness starting planned work on Monday. Each is a difference in means with a 90% Welch interval (`welchInterval`, Welch–Satterthwaite degrees of freedom rounded down, fixed t table, no randomness). Under 8 days on either side (for the weekend link: under 6 weeks in total, or under 2 on either side) it says "too_few". "looks_real" needs the interval to exclude zero, some spread, and the difference to reach `LINK_MIN_EFFECT`; otherwise "cant_tell".
- Sleep and HRV come from `sleepNights`, `dailyValues` and `computeBaseline`, so a rejected or missing reading leaves the day out and never counts as low. Today is left out wherever its outcome is not finished. Sessions are counted as the Estimates page counts them.
- For `looks_real` and `cant_tell`, each link also compares its groups on meeting minutes per day, tasks done or scheduled per day (`Task.completedAt` and `scheduledAt`; there is no plan history) and share of weekend days, and sets `differs` past `LINK_OTHER_LIMITS`.
- `computeLinks` takes `calendarKnownFrom: Instant | null`, the start of the earliest day a connected calendar was read for (null with no calendar; Parabolic's own events never make a day known). Days before it, or every day when it is null, are left out of `meeting_after_18`, and the meetings factor reports `comparable: false` ("Can't compare") instead of a made-up 0. The phone calendar read now reaches back 60 days (was 7), matching the health window; it is still not saved. Device check: calendar read load time and engine speed with 60 days of events.
- New register entries: `stats.welch` and `heur.links_sample`, `heur.links_conditions`, `heur.links_effect`, `heur.links_other`, all `Verified: no`.
- No screens yet; a later task builds them on this interface.
- Not yet checked on the physical Android device.

## PAR-119: What goes with your sleep, and one link
`/insight/links` ("Sleep and work") leads with the clearest link that looks real ("You focus 38 min longer after 7 hours of sleep", ranked by how far the near end of its range sits from no difference, in units of the smallest effect worth calling real). "Looks real so far" and "Can't tell yet" list each link with its condition, effect, outcome, day counts and a range row drawn on that row's own scale (the scale always holds the range, the estimate and no difference). A link with too few days shows only what it needs ("5 of 8 days needed", "4 of 6 weeks needed"), never a number. With every link too few, the page says "Nothing to report yet, on purpose" and shows progress bars for both sides. With none that look real: "Nothing clear yet".
- `/insight/links/[id]` shows the range ("Likely between 12 and 61 min more focus"), the best estimate and how sure, every day behind it as dots in two rows on one shared axis with a white average bar (hold to read a day), and "Could something else explain it?" with the other factors. The factor that defines the link (meetings for the late-meeting link, weekends for the weekend link) is left out. A "Go deeper" row on the Sleep page opens the links page.
- A link that looks real never shows without its explanation: `LinkRow.confound` carries the "that may explain part of this" line and the list shows it at 13 in textSecondary. The lead prefers the clearest link with no differing factor; if only confounded links look real one may lead, and its reason carries the line. The Sleep page's "What goes with your sleep" row carries the line too.
- Pure wording and scaling are in `state/insights-links.ts`, tested in `insights-links.test.ts`, including a test that no string says "cause" outside "doesn't prove sleep caused it", and a test that resolves the real route files so `insight/links` and `insight/links/[id]` are not taken by `insight/[metric]`.
- Device check still needed on the Pixel: the range rows and the days chart at 360 pt wide and with large text; hold and slide across days with a tick; dots fade in and Reduce Motion shows them at once; TalkBack reads each row with its range and starts on the list; the collecting, nothing-clear and signals-off states; the weekend link shows three bars while collecting.
- Paper frames L0K-0, LJ6-0 and LNM-0 were not read in this session (tools not used); sizes and wording follow the brief, so compare against the frames on the device.
- Not yet checked on the physical Android device.

## PAR-121: How often the estimate was right
`/insight/estimate-check` grades the morning estimate against the day. The outcome is the share of a day's planned tasks done on that local day (`completedAt` through the zone helpers, capped at 1); today and days with nothing planned are left out. From `ESTIMATE_MIN_DAYS` (20) days it fits share on estimate by least squares; each day's residual comes from a line fitted to all the other days. A day matched when its residual is within `ESTIMATE_MATCH_BAND` (0.2 of the plan's share) either way, a fixed band, so a poor estimate now scores poorly (random-looking data used to match about 80% by construction). Flat data cannot give NaN, and with one repeated estimate the line is the mean. "Higher estimates do go with more done" needs the fitted rise across the observed estimates to be at least `ESTIMATE_MIN_RISE` (0.15 of the plan); otherwise "Higher estimates haven't gone with more done so far." The drawn band is the line plus and minus 0.2. The page shows the last 30 days, "The morning estimate matched 24 of your last 30 recorded days", a scatter with the expected range and line, and "Where it missed" (the two largest misses, with sleep only when known). The pattern sentence needs `PATTERN_MIN_DAYS` (5) short nights (30 min or more under the usual) that all went the same way (the estimate too low). The sentence is "It tends to underrate you after a short night." and says nothing about check-ins, because only sleep readings are checked. Under 20 days the page says "Too early to grade the estimate", shows 20 progress dots and the days so far as plain dots; no day is called right or wrong. Demo mode has no records, so it shows this state.
- Today's "How sure this is" has a row "How often the estimate was right" ("24 of 30", or "6 of 20 days") that opens the page. Logic and wording are in `state/estimate-check.ts`, tested in `estimate-check.test.ts` with a leave-one-out example worked by hand, a DST day and the real route files (`insight/estimate-check` against `insight/[metric]`).
- Device check still needed on the Pixel: the scatter at 360 pt wide and with large text; hold and slide across days with a tick; TalkBack starts on the list; the collecting state with 20 progress dots and the placeholder; the row on Today and the back gesture.
- The scatter draws at once; the dots-fade-in motion from the design is not built. Paper frames L0L-0 and LNL-0 were not read in this session; sizes follow the brief.
- Not yet checked on the physical Android device.

## PAR-122: See what arrived from Health Connect
The Health Connect screen gets a "What arrived" group, shown when connected, not in demo, with Health Connect available. "Check what arrived" reads the allowed record types once: 14 days (`ARRIVAL_DAYS`), heart rate 2 days (`ARRIVAL_HR_DAYS`) because it is dense. Each signal then shows how many readings, the latest time, which apps wrote them (the Health Connect package name), for sleep how many nights came with stages and which stages, and for heart rate the usual gap between readings. Signals not allowed say "Not allowed"; a read that fails says "Could not be read". `arrival` and `arrivalLines` in `health-connect-map.ts` keep no reading values (a test checks), and the result lives only in the screen's state: nothing is saved, logged or sent (hard rule 7). It exists to answer what the Fitbit Air sends before PAR-116 and PAR-117 are built.
- Not yet checked on the physical Android device.

**PAR-084 · Bring Paper in line (2h).** Update the "Parabolic App" Paper tokens and Home frames to the new colours, tiles and skies. Paper draws one diagonal aura and the app draws two radial glows: use the app's. Add `textOnSky` (`#D5DFEE`, from PAR-085) to Paper's tokens. Acceptance: regenerate `paper-tokens.ts` from the new hash with no value changes.

## PAR-128: Health Connect's privacy link opens the Health Connect screen
Tapping Parabolic's privacy policy in Health Connect's permission dialog used to open the app at Home. The library already declares the two launches in the manifest (`androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` through Android 13, `android.intent.action.VIEW_PERMISSION_USAGE` on Android 14 and later), but Expo Router only reacts to links. A small config plugin, `apps/mobile/plugins/health-connect-rationale.js`, patches `MainActivity` so that, before React Native reads the intent, either launch becomes a `parabolic://health-connect` link, in `onCreate` and `onNewIntent`. It reads no data and adds no permission.
- **Tested:** the source transform adds both rewrites ahead of `super`, runs once, keeps the class closed and refuses a file it cannot patch; the plugin is registered in `app.json`. The Kotlin itself is only compiled by an EAS build.
- **Needs human review (AGENTS.md: native config):** a new local config plugin in `app.json`.
- Needs a new development build, then a physical Android check: open Health Connect's permission dialog, tap the privacy link, and land on Profile → Health → Health Connect with the app cold and already open; check on Android 14 or later too (the alias route). Hardware back should leave the screen without a crash.

## PAR-129: Peat-style hypothesis features, at weight 0
`packages/scheduler/src/signals/hypotheses.ts` computes the six features of the readiness design (section 7) from the signals layer: warmth, pulse and breathing trends (last 28 days minus the 28 before, at least 10 readings in each), early-morning arousal, dark wake and short days (short days is 0.5 minus the day-length rank, so the middle of the year is 0 and a missing value is neutral). Each feature is scaled by the fixed `HYPOTHESIS_UNIT` so a weight means the same everywhere. Every prior weight is 0, so `hypothesisPoints` is exactly 0 and nothing in `capacity.ts` reads this file; only calibration (work item 10) may give a feature weight. A missing input leaves the feature missing, never negative.
- **Sources:** the five `peat.*` register entries now cite the raypeat.com articles they rest on ("TSH, temperature, pulse rate, and other indicators in hypothyroidism", "Protective CO2 and aging", "Multiple sclerosis and other hormone-related brain syndromes") with the passage each relies on. I read them through a page fetcher, so all five stay `Verified: no` until a person checks the wording.
- **Pulse:** counted only when it moves with warmth. Peat himself says the pulse "is partly determined by adrenaline" and that the combination of pulse and temperature is better than either alone; a rising pulse beside a cooling trend stays the mainstream strain signal (`rhr.band`).
- **Not built, and why:** the spec's "awake minutes in the last two hours of the night". Stored sleep keeps stage totals, not when each stage happened, so early waking and a late heart-rate low stand in for it. Peat's meal-timed readings (before and after breakfast) have no equivalent in wearable data. Diet, thyroid and supplement ideas stay out (rule 8, ADR 0005).
- **Tested:** the windows, missing data, the pulse rule, early waking across the 25-hour night, sunrise and day length in Rome, Sydney and a polar night, and zero weight meaning zero points.
- **Moved:** the register verification checklist now lives in `docs/product/`, because the register test reads every file in `docs/research/`.
- **Not here:** showing "Testing on you" rows in Health, and calibration (work items 10 and 11).

## PAR-130: Calibration engine (readiness design, work item 10)
`packages/scheduler/src/calibration.ts`, pure and deterministic. It fits how much each component and each Peat-style hypothesis feature predicts the person's own focus sessions and check-ins, and proposes new weights. Nothing in the app calls it yet (work item 11), and no weight changes without an approved `calibrate` recommendation.
- **Model:** a linear probability model fitted in closed form (Gaussian prior per weight, hand-written Cholesky, no dependency). Research weights start centred on 1 (SD 0.35, clamped 0.5 to 2); hypothesis weights on 0 (SD 0.25, clamped −1 to 1). Hypothesis features go in at fixed scales (`HYPOTHESIS_UNIT`, about 10 readiness points per typical spread) so a stored weight always means the same.
- **When it proposes:** at least 20 sessions and 10 check-ins before the held-out split, at most once every 7 local days, the most recent 20% of sessions held out, and only if the new weights beat the current ones on held-out Brier score. At most two hypothesis features carry weight, chosen by |z| ≥ 2 on training data only.
- **Approval:** `decideCalibration` approves, dismisses or undoes. Undo restores the earlier weights exactly, and only for an approved proposal. `decide` in the engine leaves tasks untouched for a `calibrate` recommendation.
- **Shared types (needs human review):** `Recommendation.kind` gains `'calibrate'` and an optional `calibration` field in `packages/shared/src/types.ts`. `contracts.ts` is untouched. The weights, the new `HYPOTHESIS_UNIT` scales and the new register entries `calib.bayes` and `heur.calibration` (both `Verified: no`) also need review.
- **Process:** designed and reviewed by Opus, implemented by Sonnet; the review found the hypothesis features were on a scale that could never reach significance, a missing feature that was not neutral, and a test file whose timestamps were NaN. All fixed.
- **Before item 11:** feed, review and next-actions treat any other kind as a move (`insights.ts:169`, `review.ts:50`, `next-actions.ts:76`), so they must filter `calibrate`. The reason text uses raw feature ids; the UI must map them to plain words. Callers must leave the check-in component out of check-in rows.
- **Open:** the spec's demand term is `demandGap` for now (note added to 8.1). Nothing has been run on a device.

## PAR-131 to PAR-137: Agent layer, first slice without a network
Design: `docs/superpowers/specs/2026-11-10-agent-layer-design.md`. Decisions: ADR 0007 (model port; Hermes on the person's own machine is the first provider), 0008 (plan proposals), 0009 (verified completion). A goal becomes a brief, a model's reply becomes a validated draft, the draft becomes a proposal, an approval adds its tasks unscheduled, the day planner places them, completion is recorded against a criterion or a session, and the person confirms the goal. No screen reaches any of it yet, and no real provider exists: every test runs on a scripted one.
- **PAR-131:** new pure package `packages/agent`. `validateDraft` (hand-written, no dependency), `DRAFT_SCHEMA`, `parseDraft`. A draft holds 1 to 12 tasks with a kind, demand, an estimate of 10 to 120 min on a 5-minute grid, dependencies on earlier tasks only, a first step, a "done when" and a reason.
- **PAR-132:** `outbound` builds the `GoalBrief` (goal, "done when", today and the deadline as local dates, the objective's name and notes only if ticked). It is the only code that builds what is sent, and takes planning types only. One list of field names decides both what is sent and what the log says was sent.
- **PAR-133:** `Milestone`, `PlanProposal`, `toTasks`, `decidePlan`, `undoPlan`. Importance and the deadline come from the goal, the estimate goes through the person's bias, the draft's reason becomes `contribution`.
- **PAR-134:** `previewPlan` runs `planDays` over the plan plus the candidate tasks and says where they land and whether they fit before the deadline.
- **PAR-135:** `ModelProvider` port, scripted provider, `route`, `costUsd`, `authorize`, `reduceRun`, `runPlan`. One run is at most two provider calls. A cancelled run makes no further call.
- **PAR-136:** migration 3 (`milestones`, `plan_proposals`, `agent_events`), repositories, persistence, export version 3 (`goals`, `planProposals`, `agentEvents`), delete-everything.
- **PAR-137:** store actions in `apps/mobile/src/state/agent.ts` (`addMilestone`, `requestPlan`, `decidePlanProposal`, `completeWithCriterion`, `achieveMilestone`), `finishSession` records a session verification, and `apps/mobile/test/agent-slice.test.ts` walks the whole slice and every refusal path.
- **Tested:** 178 new tests; `npm run ci` passes (1,240 tests, Android and iOS bundle check). Leak tests build briefs and run the slice beside health samples, check-ins, calendar events and estimate days and find none of it in any request, including the repair call.
- **Needs human review (AGENTS.md):** ADRs 0007 to 0009; the rule 4 sentence in `AGENTS.md`; the new row in `docs/security/privacy-baseline.md`; `packages/shared/src/types.ts` (new record types and three optional `Task` fields; `contracts.ts` is untouched); export and delete now cover three more tables.
- **Process:** designed and reviewed by Fable, implemented by Sonnet. The review replaced a DOM type dependency with a small `CancelSignal`, made the validator return clean copies, typed the event builder, added the cancelled path and made ids safe under a pinned clock.
- **Known gaps:** undoing a verified completion from the toast restores the task but leaves its `task.verified` event in the log. Editing a draft before approving is not built (built later, PAR-156). Provider consent and connection are passed in by the caller until PAR-139. `state/handoffs.ts` still keeps saved briefs in memory only and still lists assistants with no documented API.
- **Next:** PAR-138 (screens, Paper first), PAR-139 (Hermes through the `openai_compatible` adapter, after its API is checked against the vendor's docs and a running instance), PAR-140 (spend), PAR-141 (eval).
- Not yet checked on the physical Android device. Nothing here is visible on a device until PAR-138.

## PAR-138: Goal screens
Paper: page "Goals · proposed", five boards (Objectives with goals, New goal, Goal before asking, Plan to approve, Done check). The slice from PAR-131 to 137 is now reachable in the app.
- **Objectives** lists each objective's goals, the ones waiting on the person first, and has "Add a goal".
- **New goal** (`/goal-new`, sheet): name, "done when" (required, because completion is judged against it), due date, objective, how much it matters. Saving sends nothing.
- **Goal** (`/goal/[id]`): the goal, its "done when", and whatever it waits on. Before asking, it shows the brief row by row, built from the same `planBrief` value the request sends; dates read exactly as sent. The objective's name is off until the person includes it. While a request runs it shows a waiting state with Cancel, read from the agent log, so it survives leaving the screen. A failure says what happened in one sentence and changes nothing.
- **Plan** (`/plan/[id]`, sheet): task count and total time, whether it fits before the deadline and where the first and last tasks land (the ordinary day planner, on the phone), then each task with its estimate, reason, what it waits on and its "done when". "Add n tasks" and "Decline plan"; the toast offers Undo.
- **Done check** (`/task-done`, sheet): Done on a task that has a "done when" asks "Is this true?" first. "Not yet" leaves it open. The task sheet shows "Done when".
- **Needs you:** Home's activity list gains a row for a plan waiting for approval and for a goal whose tasks are all done; both open the goal. Only the person's "Yes, the goal is met" achieves it.
- **Demo assistant:** in demo mode a built-in assistant returns one canned five-task plan for any goal after a short pause, so the flow can be walked without a model. It sends nothing. Goals made in demo mode are not saved, like everything else there.
- **Differs from the boards:** the "Objective" switch sits under the brief as "Include the objective's name" and starts off; dates in the brief are shown as `2026-11-10`, the form that is sent.
- **Tested:** `apps/mobile/test/goals.test.ts` (28 tests): goal states, the request state read from the log, the brief rows against the fields sent, deadlines across the change to winter time, the fit sentences, and the whole flow on the demo assistant including Cancel.
- **Known gaps:** editing a draft before approving was not built here (built in PAR-156). Attaching a task by hand came in PAR-159, editing and dropping a goal in PAR-158. The Home review circles still hold engine suggestions only; goals appear in the activity list below them.
- Not yet checked on the physical Android device. To check: Settings → Developer → demo data, You → Objectives → Add a goal, ask the demo assistant, approve, complete the tasks from Activity, confirm the goal.

## PAR-139: Connect an assistant (Hermes first)
ADR 0007. One adapter for anything that speaks the OpenAI chat format; Hermes Agent's API server is the first, checked against the vendor's documentation (see the ADR for what was and was not checked). No real request has been made: every test runs on a fake `fetch`.
- **Adapter** (`apps/mobile/src/assistant/openai-compatible.ts`): `POST {base}/chat/completions` with a bearer key and the two messages; no schema is sent. Its own timeout (120 s per call, because Hermes runs its full agent), the person's Cancel forwarded, one retry on 429 and 5xx after the server's `Retry-After` (at most 5 s), none on 4xx, a network error or a timeout. 401 and 403 read as a key problem. A refusal, an empty reply, an agent-side error or a body that is not a chat completion never becomes a plan. It logs nothing and returns no error text.
- **Address and key:** HTTPS only, no sign-in details or query in the address; `/v1` is added when missing. Both are kept as one item in `expo-secure-store` (already a dependency), never in the database, the export or the log.
- **Consent:** the Assistant screen (You → Assistant) names what is sent and what never is, and "Connect" needs "Allow sending" on. Consent is a versioned `Consent` record for that one address (`assistantConsent`, saved with the other settings). A request without it is refused before any call and writes no event.
- **Disconnect** revokes consent, stops any request in flight, then deletes the address and key. Delete everything does the same first.
- **Test connection** asks the address for its model list with the key. It sends no goal text and says plainly what answered.
- **Demo mode** always uses the demo assistant, so demo data is never sent.
- **Tested:** `apps/mobile/test/assistant.test.ts` (40 tests): the exact request, every status mapping, retry and no-retry, timeout, cancel, refusals and malformed replies, no console output, the address rules, consent per address, and one run through the store on a fake `fetch` beside health samples, a check-in note and a calendar event: none of it is in the request, and neither the key nor the address is in the agent log or the export.
- **Needs human review (AGENTS.md):** the consent flow and its wording (`src/app/assistant.tsx`, `state/assistant.ts`); delete everything now also deletes the assistant (`storage/use-storage.ts`); the checked-facts section of ADR 0007. No new dependency and no native config.
- **Not built:** the Anthropic adapter (it would need `@anthropic-ai/sdk`, a new dependency; one adapter is enough until Hermes has been tried), spend tracking (PAR-140) and the eval (PAR-141). The Assistant screen has no Paper board yet; it follows the Health Connect screen.
- **Open before the first real request:** Hermes must be reachable from the Pixel over HTTPS. If its certificate comes from a private authority, Android may refuse it without native config, which needs review. How long a plan takes through the full agent is unknown; the limit is 120 s per call.
- Not yet checked on the physical Android device, and not yet tried against a running Hermes.

## PAR-156: Edit a plan before approving it
The agent-layer design, step 4: "The person can remove tasks or edit titles and estimates before approving." Implemented 2026-11-17.
- **Engine:** `editDraft` in `packages/agent/src/edit.ts` (pure). Three edits: remove a task, rename it, change its estimate. Every result goes back through `validateDraft`, so an edited plan obeys the same limits as a model's reply (1 to 12 tasks, a name of 1 to 80 characters, 10 to 120 min on the 5-minute grid). A task that waited on a removed task now waits on what the removed one waited on. The last task cannot be removed; "Decline plan" is the way to add nothing.
- **Store:** `editPlanProposal` changes the waiting proposal only. It adds no task and writes no event, and it refuses once the plan is decided. `decidePlanProposal` is still the only place tasks are added (rule 4, ADR 0008); Undo returns to the edited plan.
- **Plan sheet:** "Edit" above the list turns each row into a name field, an estimate stepper and "Remove task". The fit line is worked out again after every change. "Done editing" returns to the reading view.
- **Tested:** `packages/agent/test/edit.test.ts` (10 tests) and two tests through the store in `apps/mobile/test/agent-slice.test.ts`.
- **Open:** no Paper board exists for the editing state, so the layout follows the task editor and needs a look. The stepper changes the draft's estimate, and the row shows it after the person's learned correction, so with a strong correction one step can show as more than 5 minutes. The log does not record that a plan was edited before approval; that needs a new `AgentEvent` type, which is a reviewed file.
- Not yet checked on the physical Android device. To check: demo data, a goal, ask the demo assistant, open the plan, Edit, remove one task, rename one, change an estimate, add the tasks.

## PAR-157: Set how much a task matters
Importance is the ranking's largest input and nothing could change it. Implemented 2026-12-29.
- **Editor and Capture:** "How much it matters" (Some, A lot, Most of all; stored as 40, 65, 90). It shows the word nearest the stored number and writes one only when tapped, so a task at 60 saved unchanged stays 60. Capture has it in the Edit panel; untouched, the default stays 60 (70 for two demo projects).
- **Task sheet:** a "Matters" cell.
- **Deadline sheet:** each row opens that task's editor. The question is worked out again on return.
- **Tested:** `importanceKey` in `goals.test.ts`, the edit and its limits in `task-edit.test.ts`, and a changed answer with Undo in `deadline-conflict.test.ts`.
- **Known gaps:** the word is coarse, so 60 and 65 both read "A lot", and tapping the selected word changes 60 to 65. No screen test covers the controls or the new row buttons. No Paper board exists for them.
- Not yet checked on the physical Android device. To check: set it in Capture and in the editor, read it on the task sheet, and from the deadline question open a task, change it and go back.

## PAR-158: Edit, drop and reopen a goal
Development round 5, Task 2. A goal with a typo or a passed date can be corrected, and an abandoned one leaves Objectives. Implemented 2026-12-29.
- **Store (`state/agent.ts`):** `editMilestone`, `dropMilestone`, `reopenMilestone`. Editing and dropping never change a task. The name and “Done when” are refused while a request runs or a plan waits. Dropping declines the waiting plan and logs it. Undo replaces only that goal and its plans. A reply that arrives after its goal was dropped adds no plan and is logged as a cancelled run.
- **Screens:** the goal form also edits (`/goal-new?id=`), keeping a custom date and an off-preset importance unless tapped. The goal screen has “Edit goal” and “Drop goal” (hidden while a request runs) or “Reopen goal”. Objectives lists dropped goals under each objective.
- **Tested:** `agent-slice.test.ts`, `goals.test.ts`, `persistence.test.ts`.
- **Known gaps:** drop and reopen have no log event of their own (a new `AgentEvent` type needs review), so reopening leaves no trace. A plan declined by a drop stays declined after reopening. Moving a goal to another objective is not possible.
- Not yet checked on the physical Android device.

## PAR-159: Count a hand-made task toward a goal
Development round 5, Task 3. Goals work without an assistant: add tasks to one, finish them and confirm it. Implemented 2026-12-29.
- **Rules (`state/task-edit.ts`, `state/goals.ts`):** `TaskEdit.milestoneId`, `goalOptions`, `GoalSummary.canAsk`. A waiting plan now comes before “Is the goal met?”, and `milestonesToConfirm` agrees. A repeating task cannot be attached, and a save never leaves a task on another objective’s goal. The task’s reason changes only when its goal does.
- **Screens:** the task editor has a “Goal” row. The goal screen has “Add a task” (`/capture?milestoneId=`), and asking for a plan stays possible while the goal only has hand-made tasks. Confirming a goal cancels a request still running for it.
- **Tested:** `task-edit.test.ts`, `goals.test.ts`. The screens have no tests.
- **Known gaps:** “Counts toward …” is stored as text, so renaming a goal does not update it. Capture opened from a goal keeps the goal only if it is still open. Turning on a repeat or changing the objective in the editor clears the goal, and undoing that choice before saving does not select it again.
- Not yet checked on the physical Android device.

## PAR-160: Keep the evaluation suite out of the app bundle
Round 5 speed task. The evaluation corpus and runner were exported from the package entry point, so the app parsed and evaluated 54 KB of test corpus on every launch. Implemented 2026-12-29.
- **Change:** `packages/agent/src/index.ts` no longer re-exports `./eval-cases` or `./eval`. Nothing in the app imports them. `eval.ts` still imports the `EvalCase` type from `eval-cases.ts`. The two files stay in `src`, so the purity checks in `boundary.test.ts` still cover them.
- **Tests:** `boundary.test.ts` has a new test that fails if the entry point or any other file in `src` imports the evaluation modules. `eval.test.ts` imports them by file path. The same tests run and pass.
- **Known gaps:** the suite is no longer reachable as `@parabolic/agent`. Anything that wants it must import `packages/agent/src/eval*.ts` by path, and no script does so today. Measured after integration (`perf:bundle`): start-up code 3,055 to 3,001 KB, bundle 4,367 to 4,315 KB, so `packages/agent` at start-up is about 20 KB (74 less the 54 removed).

## PAR-161: Build today's Timeline first, its neighbours after
Development round 5, Task 5. The day carousel built three days in one commit just after launch; it now builds today, then yesterday and tomorrow two frames later (`components/day/date-carousel.tsx`). Implemented 2026-12-29.
- **Before the neighbours exist:** the strip does not move. A press of Next or Previous, or a released swipe, builds them at once and runs one time when they are drawn. Leaving the Timeline cancels the waiting work.
- **Counts (Node, not the phone):** mounts stay 382 and gestures 50 after the first frame; that step takes one more commit and re-renders 19 components instead of 16. Every other scenario is unchanged. Timings are in `docs/perf/after-2026-11-17.md`.
- **Tested:** `apps/mobile/test/perf/render-smoke.test.ts`: one page and then three; a press and a swipe made before the neighbours exist; unmounting first.
- **Known gaps:** a second press made before the neighbours exist replaces the first instead of adding to it. A swipe made that early shows no drag until they are drawn. The same two-step build happens each time the Day view is mounted again, after the week grid.
- Not yet checked on the physical Android device. To check: close the app, open it, and swipe or press Next on the Timeline at once.

## PAR-162: Search finds goals, the assistant and the weather city
Search covered tasks, events, screens and settings, so a goal, the Assistant and the weather city could not be found by name. Implemented 2026-12-29.
- **Search (`apps/mobile/src/state/search.ts`):** a `goals` group after Tasks, labelled "Goals", with the flag icon and a scope chip. A goal matches by its title or its objective's name and opens `/goal/{id}`. Open goals come first; a finished goal reads "{objective} · met". A dropped goal is never listed.
- **Settings entries:** Assistant (`/assistant`) and Weather city (`/weather-city`) are in `SETTINGS`, so "hermes" and "city" find them. Both routes exist in `apps/mobile/src/app`.
- **Screen (`apps/mobile/src/app/search.tsx`):** passes `milestones` in, and the empty-state copy names goals.
- **Tested:** `apps/mobile/test/search.test.ts` has four new tests (17 in the file, all passing).
- **Known gaps:** under All, a new Settings row that ranks in the top five pushes out the fifth Settings row (the per-group cap). A goal row shows only its title and objective, with no due date or status. The search placeholder still reads "tasks, events, settings".
- Not yet checked on the physical Android device. To check: demo data, search "portfolio" or the objective's name, open the goal; search "hermes" and open Assistant; search "city" and open Weather city.

## PAR-140: Spend tracking and monthly limit
The agent-layer design, Phase 4: usage to cost, local-month total from `agentEvents`, and a monthly limit that stops and asks before sending another request. Implemented 2026-11-27.
- **Engine (`packages/agent/src/spend.ts`, `router.ts`, `run.ts`):** `DEFAULT_PRICE_PER_MTOK`, `priceFor` (matches exact, provider-prefixed, and dated model ids; unknown/local models stay at `$0` and count as unpriced replies), `monthlySpend(events, now, timeZone)` (explicit IANA zone, hard rule 2), `isOverMonthlyLimit`, and `formatUsd`. `runPlan` checks the monthly limit after consent and before emitting `run.started` or calling the provider, returning `{ status: 'blocked', reason: 'over_limit' }` unless `allowOverLimit` is explicitly set.
- **Store & persistence:** `assistantMonthlyLimitUsd` (default `$5`, persisted in `meta`, preserving explicit `null` for Off across relaunches and resetting on wipe) and `setAssistantMonthlyLimit`. Real connections in `planConnection` use `DEFAULT_PRICE_PER_MTOK`; the demo assistant sets `ignoreLimit: true`.
- **Screens:** Assistant (`You → Assistant`) shows this month’s estimated spend, replies, tokens, unpriced-reply notice, and a `$1 / $5 / $20 / Off` limit selector. Goal (`/goal/[id]`) stops when the monthly limit is reached and asks the person either to send this one request anyway (`allowOverLimit: true`) or open Assistant to change the limit.
- **Tested:** `packages/agent/test/spend.test.ts` (price matching, local-month & DST boundaries, limit blocking, override, formatting), `agent-slice.test.ts`, `assistant.test.ts`, and `persistence.test.ts` (custom limit and explicit Off across relaunch + wipe).
- Not yet checked on the physical Android device.

## PAR-141: Offline agent plan evaluation suite and deterministic rubric
The agent-layer design, evaluation harness: 25 diverse non-health benchmark goals, a pure deterministic 5-dimension rubric, suite runner, and Markdown report formatter. Offline suite implemented 2026-11-28; live paid model comparison (~$2) remains pending founder approval.
- **Corpus (`packages/agent/src/eval-cases.ts`):** `EVAL_GOALS` (25 unique non-health goals across 9 categories). Reference drafts include twenty with 3–5 tasks and five with 8–12 tasks, including a branching 12-task exhibit plan. Cases exercise share-flag combinations, forbidden-term canaries, and case-specific `now` instants for Berlin spring-forward, Rome fall-back and a Tokyo workshop.
- **Rubric & runner (`packages/agent/src/eval.ts`, `index.ts`, `plan.ts`):** pure, zero-I/O `scoreDraftQuality` (20% first-try validity, 25% checkability with lexical topic grounding, 20% estimate quality, 15% dependency graph quality penalizing transitive edges, all-empty dependencies, and rigid chains, 20% grounding & forbidden-term hygiene), `evaluateCase` (blocks forbidden briefs before any provider call; supports optional `signal`, `monthlyLimitUsd`, and local `previewPlan`), `evaluateSuite` (deterministic per-category + overall metrics), and `formatEvalReport` (Markdown summary, per-category table, and per-case table).
- **Tested:** `packages/agent/test/eval.test.ts` and `packages/agent/test/boundary.test.ts` cover all 25 reference drafts scoring 100 via `scriptedProvider`, negative tests for vague criteria, off-topic filler text, empty/redundant/chain dependencies (including a rigid 12-task chain), invented URLs/dates, forbidden-term blocking, repair billing, Markdown totals and categories, and both Berlin spring-forward and Rome fall-back schedule previews.
- **Pending:** paid live-model comparison run (~$2) requires explicit founder approval.

## Architecture evolution: a Rust core where measurements call for one

Audit, measurements, diagrams and the decision matrix: `docs/architecture/system-architecture.md`. Binding approach: ADR 0010 (proposed). This is a plan. Nothing in it is built.

Status words: **Implemented**, **In progress**, **Planned**, **Blocked** (on a named decision), **Proposed** (not decided). Priority P0 is next; P3 is not before the beta. Complexity: S is a day or less, M is under a week, L is more.

**What the audit changes in the brief's phases.**
- There is no substance engine to port. No such code exists here, and ADR 0005 and rule 8 forbid dose records. The Phase 2 pilot is therefore the day planner, the only workload with a measured problem, and the substance engine waits on decision D1.
- No measurement supports moving anything to Rust today. The engine costs about 1.3 ms per refresh at demo size in Node, and the planner's growth is an algorithm problem. So Phase 0 gates everything native.
- The agent cannot be given engine numbers while the model runs on a server (rule 7, ADR 0007). Phases 4 and 5 keep the engine on the phone and wait on decision D2 for anything more.
- The beta's critical path is not in this section. It is the on-device checks still open on almost every item above, and the first real request to Hermes.

**Order and what can run side by side.**

```mermaid
flowchart LR
  P142["PAR-142 bench harness"] --> P143["PAR-143 device baseline"]
  P142 --> P144["PAR-144 planner fix in TS"]
  P144 --> P143
  P143 --> G1{"Gate G1"}
  P145["PAR-145 golden vectors"] --> P146["PAR-146 Rust workspace, CI only"]
  D4(["D4: ADR 0010"]) --> P146
  P146 --> P147["PAR-147 native bridge spike"]
  G1 --> P147
  P147 --> P148["PAR-148 planner pilot in Rust"]
  P148 --> G2{"Gate G2: keep or delete"}
  D1(["D1: ADR 0005"]) --> P149["PAR-149 substance engine"]
  P151["PAR-151 register verified"] --> P150["PAR-150 calibration wired"]
  P152["PAR-152 plan quality measures"] --> P153["PAR-153 optimiser prototype"]
  P153 --> G1
  P139["PAR-139 first real Hermes request"] --> P140["PAR-140 spend"]
  P139 --> P141["PAR-141 eval"]
  D2(["D2: rule 7 scope"]) --> P154["PAR-154 engine results for the agent"]
  G2 --> P155["PAR-155 profile again"]
```

Four tracks share no code and can run at once: **measure** (142, 143, 144), **agent** (139, 140, 141), **physiology** (150, 151), **Rust foundation in CI only** (145, 146). The native track (147, 148) starts only through gate G1.

### Phase 0: baseline and profiling

**PAR-142 · Engine benchmark harness (3h).** Implemented 2026-11-11 · P0 · S.
- Value: every later claim about speed has a number that anyone can reproduce.
- Exists: nothing. The figures in the architecture document came from a throwaway script.
- Change: a benchmark file per engine entry point over three fixed worlds (demo, heavy at 230 tasks, extreme at 1,150), run by `npm run bench`, outside `npm run ci`. Fixtures gain a deterministic large-world builder.
- Depends on: nothing.
- Risk: timing in CI is noisy, so the harness reports and does not fail a build.
- Acceptance: one command prints median and 95th percentile for the full refresh, `planDays`, `rankNow`, `createCapacityModel`, `capacityParts`, `energyCurve`, `hypothesisFeatures` and `proposeCalibration`; two runs on one machine agree within 15%.
- Verify: run it twice; compare with the table in the architecture document.
- Done: `npm run bench` runs `packages/scheduler/bench/engine.bench.ts` through `vitest.bench.config.ts`; `largeWorld` and `BENCH_WORLDS` are in `packages/fixtures/src/large.ts`. Two runs on the M1 agreed within a few percent on medians. Not run on the Pixel: that is PAR-143.

**PAR-143 · Device baseline on the Pixel, release build (6h, human).** In Progress: the marks and the screen are built, the measuring is not done · P0 · M.
- Value: tells us whether the person waits for anything, and for what.
- Exists: nothing. PAR-007's frame-rate acceptance was never recorded.
- Change: timing marks behind a developer switch around the engine refresh, the Health Connect read, start-up to first usable screen and each database transaction. Marks hold durations and counts only, never a value (rule 7). A developer screen shows them.
- Depends on: PAR-142 for the same worlds; a `preview` EAS build.
- Risk: a development build is several times slower than release and must not be used; one phone is one data point.
- Acceptance: a recorded table for the Pixel with cold start, engine refresh (median, 95th percentile) on real data and on the heavy world, a 60-day health read, dropped frames while swiping the pager and the Day timeline, memory after ten minutes, and battery drain over one normal day with the app in use.
- Verify: Android Studio profiler or Perfetto for frames and memory, `dumpsys batterystats` for battery, the in-app marks for the rest. Agents cannot do this step.
- Done (2026-11-11, not run on the Pixel): `apps/mobile/src/state/marks.ts` holds named durations in memory (the last 200 per mark), never a value, and nothing is saved or sent. Marks: `start.native`, `start.storage`, `start.first_screen`, `db.open`, `db.transaction`, `health.read` (the whole 60-day read), and one per engine call (`engine.model`, `engine.plan`, `engine.plan_unbudgeted`, `engine.rank`, `engine.recommend`, `engine.adjustments`, `engine.curve`). Start-up marks are always taken; the rest only while "Record timings" is on. Settings → Timings (`/developer`) shows the table, runs the full refresh of `npm run bench` on the person's own data and on the three fixture worlds (`state/dev-bench.ts`), and shares the table as text through the share sheet.
- Still open, all human: a `preview` build; the recorded table; frames, memory and battery from the profiler. Two things for review: the benchmark imports `@parabolic/fixtures` outside demo mode (the repository map says demo mode only), and the switch is not saved, so it is off again after a restart.

**PAR-144 · The day planner stops slowing down with task count (4h).** Implemented 2026-11-11, not yet checked on the Pixel · P0 · S.
- Value: a long task list plans as quickly as a short one.
- Exists: `planDays` rescans and rescores every open task for each placement; `scoreTask` scans all open tasks per call (`score.ts:71`); the dependency check is a linear search (`engine.ts:139`). Measured: 0.5 ms at 23 tasks, 42 ms at 230, 740 ms at 1,150.
- Change: index tasks by id once, count what each task unblocks once, keep the open set as placements are made. No change to `WEIGHTS`, scores, tie-breaks or output.
- Depends on: PAR-142, so the gain is measured.
- Risk: a changed tie-break would silently reorder plans.
- Acceptance: plans for all three worlds are identical before and after; the generated-world test still passes; the heavy world plans at least 5 times faster.
- Verify: a test that compares the full output with a snapshot taken before the change; the harness.
- Done: tasks are indexed by id once (`indexById`), what each task unblocks is counted once (`unblocksIndex`), the candidate list shrinks as tasks are placed, and `scoreBounds` lets the planner score exactly only the candidates that could still win. The old planner is kept word for word in `packages/scheduler/test/plan-reference.ts`; `plan-parity.test.ts` compares the two on the three worlds and on 200 generated worlds (approved times, snoozes, extra and unknown dependencies, repeated ids). Heavy world: 34 ms to 2.2 ms. Extreme: 591 ms to 12.5 ms. `WEIGHTS`, scores and tie-breaks are untouched. `rankNow` uses the same indexes.

### Phase 1: Rust foundation

**PAR-145 · Golden vectors from the TypeScript engine (4h).** Implemented 2026-11-11 · P1 · S.
- Value: a fixed record of what the engine answers, useful for a Rust core, for comparing the Tauri Capacity Engine (ADR 0003), and as a regression net today.
- Exists: scenario worlds in `packages/fixtures/src/scenarios`; no stored outputs.
- Change: a script writes input and output pairs as JSON for time helpers (including both DST changes), signals, capacity, ranking and planning. A test fails when the engine's answers drift from them without the vectors being regenerated on purpose.
- Depends on: nothing. Do after PAR-144 so the planner vectors are final.
- Risk: vectors made from fixtures contain no real health data, and must stay that way.
- Acceptance: vectors cover every exported engine function the app calls; regenerating twice gives identical files.
- Verify: `npm test`.
- Done: `npm run vectors` writes eight JSON files to `packages/scheduler/test/vectors/` (1.7 MB) from 37 fixture worlds and seeded numbers; `golden-vectors.test.ts` fails on drift. Covered: the time helpers over the six clock changes of 2026 in five zones, `formatHM`, `formatDuration`, `formatDeadline`, `signalsForDay`, `computeBaseline`, `wakeTime`, `hypothesisFeatures`, `signalState`, `usualBand`, `sleepNights`, `sleepCycles`, `createCapacityModel`, `capacityParts`, `energyCurve`, `rankNow`, `recommendNow`, `lowCapacityAdjustments`, `planDays`, `nextWindow`, `freeIntervals`, `slotsFor`, `slotAt`, `nearestSlots`, `placementConflicts`, `proposeMove` and `decide` (approve, then undo), `applySession`, `proposeCalibration` and `decideCalibration` (approve, undo, reject), and `computeLinks`. Regenerating twice gave identical files.
- Known gaps: no vector reaches the `weekend_shift` link's verdicts beyond "too few", and the explanation strings are covered only where a recommendation carries them. The builders are `test/vectors/build.ts` and `build-more.ts`.

**PAR-146 · Rust workspace with parity tests, no app dependency (8h).** Approved in principle (D4, 2026-11-17), starts when gate G1 is met on the Pixel (`docs/perf/rust-plan.md`) · P2 · M. Needs human review (new toolchain).
- Value: none for the person yet. It proves the contract and the tests before any native work is paid for.
- Exists: nothing.
- Change: `core/` with one crate, `parabolic-core`, and modules `time` and `signals`. Port the statistics helpers and one capacity function. A test reads the golden vectors. A separate CI job runs format, lint and tests. `npm run ci` is untouched.
- Depends on: PAR-145; D4.
- Risk: the Rust time-zone database disagrees with the phone's `Intl`; floating-point results differ in the last bit.
- Acceptance: every ported function reproduces its vectors (exact for integers and ordering, within 1e-9 for floats) including the DST cases; a contributor without Rust can still run `npm run ci`.
- Verify: `cargo test` in CI.

**PAR-147 · Native bridge spike on the Pixel (10h, part human).** Blocked on gate G1 · P2 · M. Needs human review (native build config).
- Value: none for the person. It prices the boundary.
- Exists: no local module, no native directories.
- Change: local Expo module `apps/mobile/modules/parabolic-core`, Android first. Two functions: the core's version, and a round trip of a realistic 50 KB JSON input. EAS builds the library.
- Depends on: PAR-146; gate G1.
- Risk: EAS images may lack Rust; the generated bindings may not compile against Expo SDK 58's Kotlin; iOS can only be compile-checked.
- Acceptance: a development build installs on the Pixel and both functions answer; recorded figures for one call's round trip, the size added per ABI and the build time added; iOS compiles; with the flag off the app behaves exactly as before.
- Verify: the PAR-143 marks; APK size before and after; EAS build logs.

### Phase 2: pilot

**PAR-148 · Planner pilot in Rust (L).** Blocked on gate G1 and PAR-147 · P3.
- Value: a long list plans without a visible pause, if and only if TypeScript could not get there.
- Exists: TypeScript planner, capacity, signals and time, about 1,700 lines that must move together because the planner calls the capacity model in its inner loop.
- Change: port time, signals, capacity, scoring and `planDays`; one coarse call; a flag chooses the engine; the hooks in `state/engine.ts` keep the last plan while the next is computed.
- Depends on: PAR-147.
- Risk: the engine becomes asynchronous, which touches every screen that shows a plan; two engines to keep in step for the length of the pilot; `capacityParts` must follow any model change (PAR-109).
- Acceptance: gate G2 in the architecture document, all of it. Otherwise the module and flag are deleted.
- Verify: golden vectors; the harness on the Pixel with both engines on the same worlds.

**PAR-149 · Substance engine.** Parked (decision D1, 2026-11-17) · not prioritised.
- Value: concentration curves over the day for what a person takes.
- Exists: nothing. Not in the data model ("Not in the MVP"), no schema, no screen.
- Change: none until ADR 0005 is revisited, which needs a privacy and regulatory review of intended purpose, a DPIA and evidence the core loop retains users.
- Risk: GDPR special-category data, store review and medical-device classification, as ADR 0005 states.
- Note: a one-compartment curve is a few hundred exponentials. Whatever language the engine is in by then will be fast enough, so this is not a reason to build the Rust core.

### Phase 3: physiological intelligence

Implemented already, in TypeScript: quality gates and primary source (PAR-076), baselines and usual bands, signal state, sleep nights, regularity and cycles, capacity and its parts (PAR-109), links with intervals (PAR-118), hypothesis features at weight 0 (PAR-129), the calibration engine (PAR-130), nine metrics from Health Connect over 60 days (PAR-077).

**PAR-151 · Research register verified (human).** In progress · P1. The entries are `Verified: no`; the checklist is `docs/product/register-verification-checklist.md`. Readiness components should not merge before this. Acceptance: every entry read against its source, DOI added, `Verified: yes`.

**PAR-150 · Calibration proposals reach the person (work item 11 of the readiness design) (8h).** Planned · P1 · M.
- Value: the weights behind readiness adapt to the person, only with approval, and can be undone.
- Exists: `proposeCalibration` and `decideCalibration`, tested, with no caller.
- Change: build the session and check-in rows, call it at most weekly, show the proposal with plain words for each feature, filter `calibrate` out of the feed, review and next-actions code that treats every kind as a move.
- Depends on: PAR-151 for the entries it relies on; needs human review (weights).
- Risk: showing a hypothesis feature as if it were established.
- Acceptance: no weight changes without an approved recommendation; undo restores the earlier weights exactly; a missing feature stays neutral (rule 6).
- Verify: tests through the store; on the Pixel.

**PAR-021 · HealthKit provider.** Planned, deferred · P3. Needs an iOS device, an Apple developer account and a dependency decision.

**Raw wearable streams and Bluetooth.** Proposed · P3. Not approved (wrist concept). This is the physiology workload that could justify Rust, and it does not exist yet.

### Phase 4: intelligent scheduler

Implemented already: greedy day planner over free intervals, placement conflicts and nearest slots, postpone slots, low-capacity adjustments, approve and undo.

**PAR-152 · Measures of plan quality (5h).** Implemented 2026-11-11 · P2 · S.
- Value: a way to say one plan is better than another before building a cleverer planner.
- Change: over the scenario suite, count deadlines missed, demanding work placed in low capacity, context switches and unused budget. Report only.
- Acceptance: the measures are deterministic and printed by `npm run scenarios`.
- Done: `planQuality` in `packages/scheduler/test/plan-quality.ts` (test tooling, not part of the engine's exports) takes a plan and its input and counts deadlines due inside the plan, deadlines missed, a floor on misses, demanding minutes placed below `LOW_CAPACITY_THRESHOLD` with the mean capacity under demanding work, changes of project between consecutive tasks, and budget left unused while work waits. Times the person approved are left out of the demanding-work and budget counts. `npm run scenarios` prints one row per ranking scenario and per benchmark world (typical and short sleep) over 8 days; `plan-quality.test.ts` checks each measure on hand-made plans and that the report is the same every time. Nothing in the engine changed.
- The floor: the fewest deadlines any planner could miss under the same daily budget (Moore-Hodgson on the budget up to each deadline's day). It ignores openings, dependencies and snoozes, so the true floor may be higher; missed minus floor is the most a better planner could gain.
- First reading (fixtures, 8 days): demo world 0 of 16 deadlines missed; demo with short sleep 1 missed, floor 0; heavy world 62 of 97 missed, floor 12; heavy with short sleep 76, floor 45; extreme 442 of 472, floor 304. On short-sleep days all demanding work the planner places starts below the threshold (420 of 420 minutes in the demo world). One scenario leaves 930 budget minutes unused over 8 days: a 180-minute task never fits a 120-minute daily budget, so it is never planned.
- Limits: the heavy and extreme worlds repeat the demo's tasks and are overloaded on purpose, so their gap is an upper limit on what PAR-153 could win, not a forecast for a real list. The demo world shows almost no gap.

**PAR-153 · Constraint-based planner prototype, in TypeScript (L).** The test-side prototype stays as the measure. The deadline rule, decided and built, is below (`6d40445`) · P3.
- Value: plans that meet deadlines the greedy planner misses.
- Depends on: PAR-152 showing a real gap.
- Change: a second planner behind the `planDays` contract, same inputs and outputs, fixed events never moved (rule 3), every placement explained (rule 5).
- Risk: an optimiser that cannot say why is not allowed; search time.
- Acceptance: better on PAR-152's measures with no rule broken; if it misses the gate G1 budget on the heavy world it becomes the first real Rust candidate.
- Prototype (2026-11-11): `planGuarded` in `packages/scheduler/test/plan-guarded.ts` is `planDays` with one extra rule, and not a search. Before each placement it works out which deadlines can still all be met (the same count as PAR-152's floor) and how much room each has to spare; a candidate that would use room an earlier deadline needs is set aside for that slot, and the best-scoring of the rest is placed by the same score and tie-break. A task that a deadline waits on inherits that deadline. Each placement the guard changed carries a reason (rule 5). With the guard off it gives `planDays` exactly, which is tested on every fixture world. `WEIGHTS` and the engine are untouched.
- Reading (fixtures, 8 days, deadlines missed, day planner → guarded, floor): demo 0 → 0 (0); demo with short sleep 1 → 0 (0); heavy 62 → 18 (12); heavy with short sleep 76 → 50 (45); extreme 442 → 320 (304); extreme with short sleep 453 → 397 (388). `npm run scenarios` prints the full table.
- What it costs: in the overloaded worlds demanding work is crowded out (heavy world: 1,625 planned demanding minutes fall to 815) and changes of project rise (10 to 38), because the rule that decides which deadlines to give up drops the longest task first and takes no account of importance. In the demo world the plan is the same, or better by one deadline.
- Time, Node on the M1, median: demo 0.22 ms (day planner 0.15), heavy 6.4 ms (2.3), extreme 77 ms (12). Not measured on the Pixel.
- Time of what was built, `findDeadlineConflict` (2026-11-18, `npm run bench`, with one `planDays` inside; the app passes the plan it has): demo 0.15 ms, heavy 4.6 ms (72 tasks late), extreme 24.6 ms (525 late). Not measured on the Pixel.
- Still open for the prototype: openings too short for the tight task are counted as room; the deadlines beyond the planned days are ignored. `planGuarded` stays on the test side and is not what was built below.
- **The deadline rule, decided 2026-11-17 and implemented:** ask, never drop.
  - **Engine** (`packages/scheduler/src/deadlines.ts`, pure): `findDeadlineConflict(input, days, opts, accepted)` reads the plan exactly as `planDays` makes it and returns the tasks that would be late, a suggestion, the tasks that then fit, and one sentence of reason (rule 5). It changes nothing. The suggestion is importance-weighted: it holds a task back only when that costs less importance than the lateness it removes, least important first (ties: the longer task, then the id), and it never gives up a more important task to save a less important one. A task that is late whatever is done is named too, and nothing is moved for it.
  - **The answer:** `decideDeadlineConflict(conflict, 'accepted', tasks, at)` holds back the suggested tasks until the deadline they make room for (`snoozedUntil`) and returns the ids now knowingly late. `'declined'` returns the same task list. Held back is not dropped: the task stays on the list and is planned after.
  - **App:** `answerDeadlineConflict` in the store is the only caller. Accepting shows a toast whose Undo restores the task list and the accepted list exactly. "Not now" changes no task and only quiets the question until the app restarts. Accepted ids are saved (`lateAccepted`), so the app does not ask twice.
  - **Screens:** a "needs your answer" row in Home's activity list, and a sheet: "1 task fits, 1 task would slip. OK?", what would be done in time, what would slip and until when, the reason, "Let it slip" and "Not now".
  - **`planDays` is untouched.** It leaves no task out and moves none because of a deadline, so its golden vectors still match and were not regenerated. The two new functions have no golden vectors yet; adding them means regenerating on purpose, with that as the stated reason.
  - **Tested:** `packages/scheduler/test/deadlines.test.ts` (18): no silent drops, the suggestion follows importance and not list order or length, the plan changes only after acceptance, undo, no repeat question, and the planned days counted in local days across the clock change. `apps/mobile/test/deadline-conflict.test.ts` (10): the same through the store, and the words.
  - **Limits:** it tries at most 6 candidates over 4 rounds, so on a very long list it may name more tasks as simply late than a full search would. Only tasks with a deadline are suggested to wait; a task without one that takes the time is not. The search re-plans up to about 25 times when there is a conflict: about 4 ms at a real list's size in Node, not measured on the phone (mark `engine.deadlines` in Settings → Timings).
  - **Found on the way, not changed:** `planDays` stops filling an opening as soon as no task is ready at its cursor, so a task snoozed until later in that same opening is not placed in it. Changing that changes plans and the golden vectors, so it is left for a decision.
  - **Needs human review:** the rule 4 sentence in `AGENTS.md`; the wording on the sheet; no Paper board exists for the sheet or the row. Not checked on the physical Android device.

**PAR-154 · Engine results for the agent.** Decided 2026-11-17 (D2, ADR 0011): never for a remote server; for a person's own, approved server the rule and its tests exist, the screen and the consent do not · P3. Today the phone runs the planner on a model's draft after the reply (`previewPlan`), and nothing derived from health is sent. Letting the agent ask for a schedule means either a loop on the phone or a channel from Hermes to the phone, both ruled out by ADR 0007, and it sends health-derived numbers to a server.

### Phase 5: agent intelligence

Implemented or in progress: the model port, the `openai_compatible` adapter, consent per address, validated drafts, `PlanProposal` and `decidePlan`, the append-only run log, routing and policy (PAR-131 to PAR-139, committed on `feat/par-131-137-agent-slice` on 2026-11-17), and editing a plan before approving it (PAR-156).

- **PAR-139, first real request to Hermes.** In progress · P0 · human. No request has ever left a phone. Acceptance: a plan comes back from Daniel's Hermes over HTTPS on the Pixel; the time it takes is recorded.
- **PAR-140, spend.** Implemented 2026-11-27, not yet checked on the Pixel · P1. **PAR-141, eval.** Offline suite & deterministic rubric implemented 2026-11-28 (`packages/agent/src/eval.ts`, `eval-cases.ts`); live paid run (~$2) still pending approval · P1.
- **Hand-off contract (ADR 0006).** Proposed; the ADR is a draft.
- **Memory and retrieval on the phone.** Proposed · P3. Today Hermes keeps its own memory of what it is sent, outside the app's export and delete.
- **A model on the phone.** Proposed · P3. To be evaluated on its own, apart from the Rust work. It is the only way to reason over health-derived numbers without changing rule 7.

### Phase 6: optimisation and scaling

**PAR-155 · Profile the whole app again (human).** Planned, after gate G2 or the beta, whichever is first · P2. Repeat PAR-143 and compare.

**Sync.** Blocked on ADR 0003 (decision D3), then ADR 0002.

**Background refresh and notifications.** Proposed · P3. Nothing runs while the app is closed and no dependency for it is installed. Both platforms limit how often and how long background work may run, so this cannot carry anything the plan depends on.

## PAR-166: Load less at launch, and measure what really runs
A launch ran 3,353 KB of code before the first screen, much of it for screens not yet open and packages the app never uses. Implemented 2026-12-29.
- **Metro (`apps/mobile/metro.config.js`, new):** inline requires; `expo-symbols`, `@expo/ui` and nine Reanimated animation presets resolve to empty modules. `@expo/ui/community/masked-view` stays, because the animated numbers fade their edges with it. `apps/mobile/test/bundle-stubs.test.ts` fails if shipped code starts using anything left out.
- **Measuring (`apps/mobile/test/perf/startup-run.cjs`, `npm run perf:startup`):** runs the export in Node and counts the code that runs, at the first screen and when settled. It exits 1 if the app logs an error or Home does not render. `bundle-report.mjs` no longer reports a static start-up count.
- **Result:** first screen 3,353 → 2,024 KB, app code 689 → 349 KB, whole bundle 4,325 → 4,101 KB. Details in `docs/perf/after-2026-11-17.md`.
- **Known gaps:** the whole bundle is 1 KB over the 4,100 KB aim, and app code is above the 330 KB target until PAR-167. A new library that uses a left-out module gets an empty one; the test reads only the app, `number-flow`, the bottom sheet and the router.
- Not yet checked on the physical Android device. To check: restart Metro with `npx expo start -c`, cold-start, open every screen, and look at the edge fade on the animated numbers.

## PAR-163: Missed tasks come back, and the day gets a review (2026-12-29)
A task whose planned time passed used to drop out of the plan: the planner only places tasks without a time, and drew a planned one only until it ended.
- **Rule (`state/day-review.ts`):** `missedTasks` is every open task whose planned time plus estimate is over, unless it is snoozed. Nothing moves without a tap.
- **Timeline:** a missed task stays on its own day as a fixed, past block noted "Not done", or "Snoozed" while it is snoozed. It cannot be dragged, adds no load and opens the task. A task in its last minutes, which the planner has already stepped past, stays on screen too.
- **Home:** one row, "2 tasks didn't happen", leads the list. After the workday, a quiet "Review today" row shows if anything was planned, done or missed.
- **Review (`/day-review`, "Today so far"):** what got done and the focus minutes; each missed task with "Done", "New time" and "Back in the queue"; "Put all {n} back in the queue"; tomorrow's first three.
- **Undo:** putting tasks back clears only the planned time; Undo returns it to tasks still open and unplanned.
- **Repeating tasks:** one put back in the queue has no time itself, and the repeats after it get the old time of day back (`repeatTimes`, saved in `meta`, not exported).
- **Tested:** `day-review.test.ts`, `timeline.test.ts`, `activity.test.ts`, `store.test.ts`.
- Not yet checked on the physical Android device.

## PAR-186: Readings open inside Health, and the night comes out of its bar (2026-12-31)
Sleep, HRV and resting heart rate were pages pushed over Health, with a header of their own. They now open in its place, under the shared top, as in the prototype.
- **The number you tap grows into the headline,** and shrinks back into its row when you go back, also after scrolling. Android's back does the same. Leaving Health puts the list back.
- **Sleep:** the 14 nights stand as columns over a band from your usual bedtime to your usual waking, and grow down one after another. "Last night" takes the bar apart: each phase leaves it for its own lane, then heart rate is drawn.
- **HRV and resting heart rate** share one chart: a smooth line over your usual range. Resting heart rate was bars of the difference; the difference is still said when you hold a day.
- **Chart or List** no longer sits beside the choice of nights. With a screen reader on it does, and starts on the list.
- **Every segmented control** has one thumb that slides, in the quiet grey of the prototype.
- A link to `/insight/sleep` still opens the page on its own, with a title and a way back.
- **Tested:** `readings-in-place.test.ts`, `insights-signal.test.ts`, `night-in-place.test.ts`.
- Not yet checked on the physical Android device. Compared in a browser build only. To check: the number starting exactly on the row, the bar coming apart at full speed, back in the middle of opening, and holding a chart inside the scrolling page.

## PAR-185: One top for every page, and the prototype's look and motion (2026-12-31)
Daniel's verdict on the Pixel build: far from the prototype. Home, Day and Health each had a header, a week strip and a sky of their own, so changing page swapped a whole screen. Now app and prototype were put side by side at the same size and the app rebuilt from the differences.
- **One top (`components/top/`):** the ring with the score, the date, the month and the week lie over the pager and stay put. Off Home the wordmark leaves and the rest rises 42 pt. The month opens from its name or by dragging the strip, on every page. The selected day is a pill that stretches as it moves.
- **Pages change in place:** Home's blocks lift away, the next page rises, both driven by the pager position, so they follow the finger. Home to Health never passes through Day. Springs are the prototype's (`flow` in `motion.ts`).
- **One glow, blue at every hour.** Night was violet and evening orange. It is drawn once for all pages, on layers under half the old height.
- **Day:** one line of its own: what is open (tap for the other views), "Add at", and the energy switch, which now says "Simulated". The curve is bright at its edge and swells out of the rail; a waking dip no longer collapses it to nothing. What has passed is dimmed. "Now" brings you back when you scroll away.
- **Health:** no title and no second strip, smaller rings that fill a beat apart, a quiet button.
- **Removed from Day:** the gutter markers and wake glow, the note over the hour labels, buffer stripes, the dashed "min open" card (Activity still suggests the next task), the side-panel button when upright, and arrows in the day view (a screen reader steps from the view button). The sticky mini header on Home.
- **Type scale:** gains 10, 12, 14, 18, 24, 26 and 38 pt, and a 14 pt corner.
- **Different from the prototype:** month rows are 44 pt, not 36, to keep the touch target. No substance curve yet.
- **Tested:** `one-top.test.ts`, `health-tab.test.ts`, `drift.test.ts` (3:1 text contrast on the new glow), `render-smoke.test.ts`. Over the 400-line bound (about 700 added, 950 removed), because the pages could not lose their headers one at a time.
- Not yet checked on the physical Android device. Compared in a browser build only. To check: smoothness of page changes and the month, dragging the strip, pulling Home down for suggestions, pinch on Day with the month open, and turning the phone.

## PAR-183: Last night opens inside the Sleep page (2026-12-30)
The night breakdown was a page of its own, behind "Go deeper". The Sleep page now has a switch, "14 nights" and "Last night", and the phases, heart rate and ranges take the chart's place. From the prototype.
- The night's detail is still read only while it is on screen, and never stored (rule 7).
- With no reading for last night there is no switch. The old `/insight/night` page is gone.
- **Different from the prototype:** the bar does not fly apart into its phases; the views swap.
- **Tested:** `night-in-place.test.ts`.
- Not yet checked on the physical Android device: the switch, holding the night chart to read it, and scrolling past it.

## PAR-182: An APK for the Pixel without a computer (2026-12-30)
"Parabolic Preview" (`studio.dfrnt.parabolic.preview`) is a release build that installs beside the real app with its own empty data, so nothing has to be uninstalled. `app.config.js` turns it on with `PARABOLIC_PREVIEW=1`.
- **From Expo's website:** the `pixel` profile in `eas.json`. Builds, Build from GitHub, base directory `apps/mobile`. No on-device speech in this one: the TinyASR library is not built there.
- **From GitHub:** Actions, Pixel APK, Run workflow; the APK is under Artifacts. It includes the pinned TinyASR library of ADR 0012.
- Both are signed with the Android template's debug key, which is public. For testing only.
- Neither has finished a run yet. On 2026-12-30 GitHub left every job in the fork queued with no runner.

## PAR-181: A lighter build (2026-12-30)
- **Health costs nothing off screen.** Once opened it stays built, and it recalculated on every clock tick and day change behind the other pages. It now holds still until it is shown again. With Health opened earlier, a clock tick re-renders 59 components instead of 100 (`npm run perf:render`).
- **Native modules nothing used are gone:** `expo-image` (it brought the Glide, AVIF and SVG libraries into the APK), `expo-web-browser`, `expo-device`. `expo-glass-effect` is no longer asked for directly; Expo Router still brings it. A new native build is needed to see the difference.
- **Code nothing called is gone,** including the tint helpers left over from PAR-177.
- **The preview APK is arm64 only** (`eas.json`), which is what the Pixel is. Production builds are unchanged.
- With PAR-180, the Android JavaScript bundle goes from 4,548 KB to 4,471 KB minified, and 2,430 to 2,409 modules. Most of the rest is React Native, Reanimated and Expo Router.
- Not done: Reanimated's direct path for transforms (`docs/perf/baseline-2026-11-17.md`, point 8). It may break presses, so it needs the phone.
- **Tested:** `health-tab.test.ts`.
- Not yet checked on the physical Android device.

## PAR-180: Hermes and the assistant connection are removed (2026-12-30)
Decided by Daniel. The app could connect to Hermes (or another server) and ask it for a plan for a goal. That connection, its settings screen, the plan-approval sheet, the monthly spend limit and `packages/agent` are gone.
- **Kept:** goals, their tasks, "Done when", and confirming a goal. Add a goal's tasks with "Add a task".
- **A phone that had an assistant connected:** its address and key are deleted from secure storage at the next launch.
- **Plans drafted earlier** stay in the database and in the export, but nothing shows them. Tasks from an approved plan are ordinary tasks and stay.
- **Nothing leaves the phone for an assistant any more,** so rule 7 in `AGENTS.md` loses its exception. ADRs 0006, 0007, 0008 and 0011 are marked withdrawn.
- Not to be confused with the Hermes JavaScript engine that React Native runs on. That stays; the app needs it.
- **Tested:** `goal-actions.test.ts`, `goals.test.ts`.
- Not yet checked on the physical Android device.

## PAR-179: The readiness ring opens Health (2026-12-30)
Decided by Daniel: the ring on Home opens the Health tab, as in the prototype. The Insights sheet, which showed the same readings again over a blur of Home, is removed with its grow-from-the-ring animation.
- The links on Profile and Next actions go to Health too. Search has one entry, Health, which still answers to "insights". An old `/insights` link lands on Health.
- "See today in detail" and the reading pages (`/insights-today`, `/insight/…`) are unchanged.
- **Tested:** `health-tab.test.ts`.
- Device check needed on the Pixel: the ring to Health slides past the Timeline without a stutter; Profile and Next actions go to Health with no second Home behind it; back from Health goes to Home.
- Not yet checked on the physical Android device.

## PAR-178: Health is its own tab (2026-12-30)
Health was four screens deep: Home, profile, Health intelligence, Health Connect. It is now a main page beside the Timeline, and the main pages are named tabs (Home, Day, Health) with a round search button, in place of the Search pill that turned into dots.
- **On it:** the rings, the week and every reading of Insights for the day Home and the Timeline show; one button for the next useful step (connect, then today's check-in); Health Connect and "Adapt to health signals"; and the existing "Capacity and baselines" page.
- **Cost:** built on the first visit and kept. Its sky stops off screen, as on Home (PAR-174).
- **Unchanged:** a sideways swipe on the Timeline still changes the day, so Health is reached from its tab; a swipe right on Health goes back to the Timeline.
- **Not ported yet:** the prototype's reading detail and night phases opening in place.
- **Tested:** `health-tab.test.ts`.
- Device check needed on the Pixel: the tabs clear the plus button at 360 pt wide and with large text; the thumb follows the finger; going from Home to Health does not stutter on the first visit; "Energy · simulated" sits clear of the tabs.
- Not yet checked on the physical Android device.

## PAR-177: The energy curve fills the day, and "Add at" (2026-12-30)
The curve was a strip 58 pt wide behind the hour labels. It now reaches out from the rail behind the blocks, up to 74% of the space there, with Peak, Dip and Second wind named on it. "Add at 16:45" under the header opens a draft on the free hour with the most energy.
- **Memory:** `react-native-svg` on Android keeps a bitmap as big as the view: about 35 MB a page for this width at 3.2x zoom (worked out, not measured). The curve is about 60 plain views with a gradient each instead (`components/day/energy-shape.ts`), so it holds no bitmap at any zoom. The old strip's full-height SVG is gone too.
- **Pinch:** the slices stretch with the grid, like the hours; the names use the counter-scale of PAR-176. One layout when the fingers lift.
- **"Add at"** reads the plan's own open time, so it never covers an event, a planned task or a buffer. It starts on a quarter hour, and nothing is added until Save. Past days, and days with no free hour or no plan, show no button.
- **Names:** the first dip after the peak and the first rise after that dip. Other turning points (end of sleep inertia, wind-down) keep their dot in the gutter.
- **Different from the prototype:** the fill is one flat tint, not brighter towards the edge, because slices at different angles would show seams.
- Follow-up: `energyColor` and `energyGradientStops` in `energy-tint.ts` are no longer used by the app and can go.
- **Tested:** `energy-wave.test.ts`.
- Device check needed on the Pixel, in a release build: no hairlines between slices at rest or during a pinch; the line is smooth at 3.2x; block text stays readable over the curve; "Add at" does not get in the way at the top of the day; memory while paging days at 3.2x (`adb shell dumpsys meminfo <package>`).
- Not yet checked on the physical Android device.

## PAR-176: Pinching the hours no longer squashes the text
A pinch already stretched the whole grid with one transform instead of laying it out on every frame, but everything in it stretched too: titles, hour labels, the now line, markers. Each of those now scales the other way by the same amount (`components/day/pinch-scale.tsx`), in the Day, 3-day and week views and on a draft. A title in a tall block stays at its top edge; in an ordinary block it stays centred.
- Still one layout when the fingers lift, and no React render while they move.
- Not changed: a block's rounded corners still stretch slightly until the fingers lift, because React Native has no separate horizontal and vertical radius.
- More views now get a new transform on each frame of a pinch (every hour row and block on the current day; before, two views). None of them is laid out again, but the cost on the phone is not measured.
- Device check needed on the Pixel, in a release build: pinch slowly and quickly in the Day and week views; text keeps its shape; nothing jumps as the fingers lift; it is no slower than before.
- Not yet checked on the physical Android device.

## PAR-175: Sleep shows the whole night, and a short night is called short
The chart under "When you slept" cut every night at 08:00, so a wake time of 09:22 ran off the edge. Its axis now fits the 14 nights: 22:00 to 08:00 at least, widened to the hour past the earliest bedtime and the latest wake time, and never past 20:00 to 14:00.

The usual range is the spread of past nights, so a night 1h 48m under the usual could read "In your usual range" beside a loss of 22 points. A night `SHORT_NIGHT_MIN` (30 minutes) or more under the usual now says so: "1h 48m under your usual" on the Insights row, "1h 48m less than usual" on the Sleep page, "Below your usual" on the ring.
- What counts as a night is unchanged: sleep that touches 22:00 to 08:00. Day sleep and naps are still left out of the chart, and never widen it.
- Wording only. The capacity model, the points and the baselines are not touched.
- **Confirmed by Daniel (2026-12-30):** 30 minutes as the line between "in range" and "under".
- Device check still needed on the Pixel: a night past 08:00 is whole, the last axis label is not cut at 360 pt wide, and the bands still line up with the bars.
- Not yet checked on the physical Android device.

## PAR-174: The Timeline can go idle (2026-12-30)
In a screen recording from the phone the Timeline drew about 110 frames a second while nothing on it moved. One cause is in the code: the sky's frame callback on Home (PAR-085) kept running while Home was off screen. It changed nothing there, but an active callback still asks for every refresh of the display.
- **Now:** the callback is switched off when Home is fully off screen, in the background, and when another screen covers it. It starts again as soon as an edge of Home shows, and the glow is moved to the right place first, so it does not jump.
- **Unchanged:** how the sky looks and drifts while it can be seen, and Reduce Motion.
- **Tested:** `glow-idle.test.ts`.
- Not yet checked on the physical Android device. To check: open Home, go to the Timeline, leave it still for ten seconds, and confirm the frame count stops rising (`adb shell dumpsys gfxinfo <package>`). Swipe slowly back to Home and look for any jump in the glow. If the count still rises, something else is drawing too.

## PAR-173: LiquidFab, one liquid button for adding and talking (2026-12-30)
Daniel's `LiquidFab` replaces the plus, its dial and the walkie-talkie dock of PAR-172. Plan, wiring and changes to the component: `docs/PLAN_LIQUIDFAB.md`.
- **Tap** opens the same actions, with "Add a task" on the pill. At most five, so nothing overflows. **Hold** talks: let go to send, slide left to cancel, slide up for hands-free.
- **The card** tags the change NEW, MOVE, FOCUS or CARRY and gives its reason. **Discard, Adjust, Apply.** The Apply button names what it does ("Add task", "Approve move", "Start focus"). Tapping a change is the same as Adjust. The trash glyph only means discard: nothing here deletes a task.
- **Adjust:** a new task opens Capture with the words. Anything else opens the full voice card on the same words, with other times and tasks.
- **Unclear words:** at most three choices and no Apply. Choosing one still needs Apply. Adjust shows the rest.
- **Unchanged:** speech, the parser, the store actions, exact Undo, the 30 s limit (also hands-free), `lastError`, and no audio on disk or words in logs.
- **Different from PAR-172:** holding over an open card drops it and does not start a new recording. The card takes at least about 0.6 s to resolve. Rotating the phone drops a card. Android's special vibration patterns are gone; the ordinary haptics remain.
- **Colour:** Daniel decided on 2026-12-30 to drop the component's violet and keep it simple. The orb, glow, bars and glass are cool neutrals from `paper.color`; cobalt marks only the charging ring, the hands-free lock and a pressed action; `danger` marks cancel.
- **Known limits:** one change per utterance. On web, Skia is not loaded, so a plain plus with the same actions stands in.
- **Size and render cost:** Android bundle 4,072 → 4,541 KB minified, 6,217 → 6,909 KB bytecode, 2,155 → 2,425 modules (`perf:bundle`, without Skia's native library). A page change re-renders 13 more components, all of them in the button; commits and the pages' own renders are unchanged (`perf:render`).
- **Tested:** `liquid-engine`, `liquid-fab`, `voice-reply`, `use-proposal` and `voice-fab` tests, with Skia stubbed.
- **New dependency, awaits human review:** `@shopify/react-native-skia` 2.14.0. It is native, so a **new development build** is needed.
- Not yet built or checked on the physical Android device; the list is in `docs/asr/DEVICE_CHECK.md`.

## PAR-172: The plus morphs into a dial, or into a walkie-talkie (2026-12-30)
**The button, dial, dock and card described here were replaced by PAR-173.** The voice rules still apply.

Spec: `docs/asr/FAB_WALKIE_SPEC.md`. Plan and state machine: `docs/PLAN_FAB.md`. Replaces PAR-069's hold.
- **Tap** opens the same actions as before, now growing out of the button. **Hold 260 ms** talks at once. Sliding to an action during a hold is gone; every action is one tap away.
- **Talking:** the button becomes a 332×64 dock with the orb under the thumb, 30 bars driven by the microphone level, and the words above it. Let go to send, slide 100 pt left to cancel, 70 pt up to lock hands-free. The 30 s limit stays and is enforced natively.
- **The card** replaces the `/voice-action` sheet. It shows the change with a NEW, MOVE, FOCUS or CARRY badge, its reason, and Approve, Adjust, Decline. A new task can be added from the card with what Capture's default Add would write. Nothing is written before that, and Undo restores exactly.
- **No fixed waits:** the prototype's 1.5 s and 2 s steps are not in the app. The card fills as soon as the final pass returns; the most the animation can add is 460 ms after release.
- **Springs** (`fabSpring`, `withMomentum`): `withSpring` drops velocity that points away from a new target, so these run on a small spring of our own through Reanimated's public `defineAnimation`.
- **Fixed on the way:** letting go while the microphone was still opening used to close without a word.
- **Rules:** `state/fab-hold.ts`, `state/waveform.ts`, `state/dial.ts`, `state/capture-add.ts`; all pure except adding.
- **Known limits:** the grammar takes one change at a time, so the card always says "1 change ready". On Android, TalkBack can still reach the page behind the card.
- No native change, dependency or permission: a JavaScript reload is enough.
- Not yet checked on the physical Android device; the list is in `docs/asr/DEVICE_CHECK.md`.

## PAR-171: Hold to talk with on-device TinyASR (2026-12-30)
Hold the plus button, say a task or a command in English or Russian, and get an editable task or a plan change to approve. Speech is recognised on the phone by TinyASR, through a local Expo module (ADR 0012).
- **Rules (`packages/capture`, `apps/mobile/src/state`):** English or Russian only, one intent per utterance. No voice deletion. Nothing is written before Approve or Add. Undo restores the task exactly. Fixed events and the task in an open focus session never move. An ambiguous utterance always asks.
- **Screens:** Settings → Voice (language, pack download, delete); the hold menu; the preview sheet (Approve, Adjust, Decline); Capture's "Check this text" and Undo on "Added to your queue".
- **Known limits:** no half-hour Russian forms ("полтретьего") and no ordinal dates ("двенадцатого ноября"). An interrupted download starts again. Hold-to-talk is off on dev clients built before the module. The platform recogniser is gated off. Android arm64 only.
- **Tested:** unit tests for the Russian dates, the command grammar, the preview rules, the store action and the voice settings. Kotlin `PcmQueue` and `PackInstaller` tests run on a plain JVM.
- **Size and render cost:** Android bundle 4,006 → 4,072 KB minified, 6,088 → 6,217 KB bytecode, 2,140 → 2,155 modules (`perf:bundle`, without the native library or the pack). Mounts, renders and commits are unchanged in every `perf:render` scenario.
- **Not yet built or checked:** the Kotlin and C have never been built by Gradle or the NDK, and nothing has been checked on the physical Android device. ADR 0012, `docs/security/` and the module's native config (its Gradle files, manifest and `ACCESS_NETWORK_STATE`) await human review. To check: `docs/asr/DEVICE_CHECK.md`.

## PAR-170: Importance default and goal label
A new task starts at "A lot" (65) instead of 60, which the picker showed as "A lot" and wrote back as 65. Tapping the option already shown now keeps the stored number. The goal line under a task follows the goal's current name. Implemented 2026-12-29.
- **Picker (`apps/mobile/src/state/goals.ts`):** `DEFAULT_IMPORTANCE` (65) and `pickImportance(current, key)`. Capture and the task editor both write through it. Capture no longer gives 70 to the demo projects, and works out the kind from effort alone.
- **Goal line (`apps/mobile/src/state/task-edit.ts`):** `contributionLine(task, milestones)` for display only. A hand-made task shows "Counts toward {current goal name}."; a plan task keeps its own reason; other stored text stays as it is. Stored tasks are not rewritten. The task sheet (`app/task/[id].tsx`) shows it.
- **Capture copy:** "Not linked to a goal.", the wording the editor uses.
- **Tested:** `apps/mobile/test/goals.test.ts` and `task-edit.test.ts`, the new cases only.
- **Known gap:** the goal form (`app/goal-new.tsx`) has the same tap-writes-preset pattern for a goal's importance. Not changed here.
- Not yet checked on the physical Android device. To check: new task from Capture shows "A lot"; a task at 60 stays 60 after opening its editor and tapping "A lot"; rename a goal and open a task on it.

## PAR-164: A focus session survives the app closing (2026-12-29)
A running session existed only inside its screen, so Android closing the app lost it.
- **Rule (`state/active-focus.ts`):** the open session is saved on start, pause, resume, a longer length and finish, never on the 250 ms tick. While it runs, the minutes come from when it last started, never more than planned and never less than already counted.
- **Screen (`app/focus/[id].tsx`):** opened for a saved session it goes straight to running, paused or review, with no countdown. Finishing early is saved too (`ended`), so it reopens on the review. Discard clears it, from the session or from its review (there with Undo).
- **Home:** the first row, "{task} · {n} min in", opens it. Opening Focus for another task opens this one, with "Finish or discard this session first."
- **Missed:** the task being focused on is not missed. It leaves the Home row, the review sheet and "Back in the queue", and stays on the Timeline as a plain block.
- **Cleared:** saving the review records the session and clears it in one write, so it is never recorded twice. Deleting the task clears it (Undo brings both back), and a session whose task is done or gone is dropped on load.
- **Data:** stored in the `meta` table as `activeFocus`, no migration. A broken value is ignored. It is working state: not exported, not written in demo mode, removed by delete everything.
- **Known limits:** the end of a session still makes no sound in the background (needs a notification module and a new build).
- **Done elsewhere (review fix, 2026-12-30):** marking the focused task done from any other screen records the minutes so far (from one minute up) and closes the session in the same write. Undo restores the task, the session and the record exactly.
- **Tested:** `active-focus.test.ts`, `persistence.test.ts`. The screen itself has no automated test.
- Not yet checked on the physical Android device. To check: start a session, kill the app, reopen after a few minutes and open the row; kill it after the planned length and see the review with the planned minutes.

## PAR-167: Unfinished surfaces and demo data behind one flag (2026-12-29)
Holding co. always showed a made-up organisation, Delegate led nowhere and every build carried the demo fixtures.
- **Flag:** `EXPO_PUBLIC_PARABOLIC_LABS=1` (`LABS` in `state/labs.ts`). Without it there is no Holding co. page, swipe or dot, no Delegate in the plus menu, search or Due page, and no demo data, demo clock or benchmark. Timings stays.
- **Links:** a link to a hidden screen opens Home (`app/+native-intent.ts`).
- **Bundle:** demo data comes from a source (`state/demo.ts`) that only a labs build installs. A production build also leaves out the Holding co. and Delegate routes (`metro.config.js`). Checked in the source map: no `packages/fixtures`, `state/holding*` or `components/holding` module.
- **Measured (Node, not the phone):** whole bundle 4,101 KB before, 3,978 KB now, **28 KB over the 3,950 KB target**. Nothing the app uses was removed to close it. First screen 2,024 to 2,031 KB.
- **Your data:** demo mode was never saved, so a phone left in it opens on its own data.
- **Turning labs on:** set the variable when starting the dev server or building. Tests always have the demo world (`test/setup-demo.ts`).
- **Tested:** `labs.test.ts`, `perf/render-smoke.test.ts`. Exports with labs off, on and off again.
- Not yet checked on the physical Android device. To check: swiping right on Home does nothing; the plus menu has four actions; Settings has no Developer group; `parabolic://delegate` opens Home.

## PAR-169: Neighbour days on arrival, and the early swipe (2026-12-29)
The launch built yesterday and tomorrow for a Timeline nobody had opened, and a swipe made before they existed ignored the finger, then jumped to it.
- **Neighbours (`components/day/date-carousel.tsx`):** built two frames after the Timeline comes into view (swipe, dot, search or a plus-menu action), and at once on a press or the start of a swipe. The week and 3-day grids wait the same way for their off-screen days.
- **Early swipe (`dragPosition` in `state/timeline.ts`):** when the neighbours arrive under a finger, the page moves from where the finger is. Release still judges the whole swipe.
- **Presses:** two quick presses of Next move two days, and Next then Previous ends where it began. They run one day at a time.
- **Side panel:** built the first time it is opened. The quarter view and the quick-create sheet already load only then (inline requires).
- **Measured (Node, not the phone):** 175 mounts after the first frame, from 351; **above the 155 target** (what is left is today's page). The first arrival mounts 176. App code at the first screen is unchanged at 356 KB, **above the 330 KB target**: nothing in this change runs at the first screen.
- **Tested:** `timeline.test.ts`, `perf/render-smoke.test.ts`. The gestures and springs themselves do not run in Node.
- Not yet checked on the physical Android device. To check: cold-start, swipe to the Timeline and at once swipe a day, press Next twice quickly, swipe to a neighbour and see it sits at the same hour (not midnight), open the side panel and see it slide in, and the same in the week view.

## PAR-165: Import a backup, and never open empty by mistake (2026-12-29)
Export existed without import, a database that failed to open showed an empty app, and one broken row failed the whole load.
- **Import (`state/import.ts`, `storage/import-file.ts`, "Your data"):** pick a file, see its date and counts, then "Replace my data" or "Cancel", with a link to export first. It replaces everything that is exported, in one write, and the toast's Undo puts the phone back as it was, including a task added since. A file is taken whole or not at all: not an export, newer version, a record that can't be read, a repeated id, unreadable settings, a missing list or over 20 MB each say so and change nothing.
- **Left alone:** consents, health readings, calendar choice and events, time zone, view preferences. "Adapt to health" comes on only if this phone already has consent. An open focus session is cleared (Undo brings it back). Off in demo and memory mode.
- **Export version 4:** adds `name`, `lateAccepted`, `weatherPlace`, and `incomplete: true` when made in memory mode or with unreadable rows. Versions 1 to 3 still load.
- **Blocked storage (`components/storage-blocked.tsx`):** when the database can't be opened, or is from a newer app, only that screen is shown: "Try again" or "Continue without saving" (memory mode, with a fixed line on Home). Calendar and health are not read meanwhile. Delete everything is off in memory mode.
- **Unreadable rows:** the rest load; "Your data" shows the count. The rows stay in the database, and their text is copied to `meta` if a write goes over them.
- **After the toast:** "Your data" keeps "Undo the import" until the app closes, the data is reloaded or deleted, or another import. It asks once more, because later changes go too. Not saved.
- **File picker:** a picker that fails says "Couldn’t read that file. Nothing was changed."; only closing it counts as cancelling. It calls the native `pickFileAsync` directly, because `File.pickFileAsync({})` reports every failure as cancelled.
- **Weather city:** now saved with the rest, in the same write (`keepWeatherPlace`).
- **One id per record (review fix, 2026-12-30):** two tasks captured within five minutes with titles of the same length shared an id, so one was lost on the next launch. Ids now end in a random part, for time blocks too, and `addTask` never accepts a taken id. An export made before this that holds such a pair is still refused.
- **Reloads and retries (review fixes):** a change made while the data reloads after a failed write is kept. A consent that could not be saved does not stay in force. A second "Try again" cannot leave two databases open. A plan request still running when data is replaced or deleted is ignored.
- **Links:** a task whose objective, goal or dependency is missing is imported as it is; the app already shows those.
- **Tested:** `import.test.ts`, `persistence.test.ts`, `export-delete.test.ts`, `packages/database/test/database.test.ts`. The screens and the file picker have no automated test.
- Not yet checked on the physical Android device. To check: export, delete everything, import the file from Downloads and from Drive; cancel the picker; pick a photo; Undo; "Nothing is being saved" and the toast's three lines fit.

## PAR-168: A real first run, and objectives you can add (2026-12-29)
Setup was switched off, so no phone counted as set up, and nothing but setup could make an objective.
- **First launch:** an empty phone opens on setup; `SKIP_ONBOARDING` is gone. A phone with tasks or objectives counts as set up once its data has loaded (`markSetUp`), and so does an imported backup. Never while storage is loading, blocked or memory. Setup ends on Home, Back does not return to it, and Delete everything leads to it again. "Replay setup" no longer clears the flag.
- **Setup copy:** no demo names, no feed, and no promise the app does not keep (sending is off unless turned on; health is asked for first).
- **Objectives (`addProject`, `renameProject`):** add and rename on the Objectives screen, with Undo. Undo of an add is refused in words once a task or goal uses it. A new goal with no objective asks for one first. Ids stay unique for names with no Latin letters.
- **First task:** an empty Home has one card with "Add your first task", and "Connect your calendar" while access is missing. A task written before any objective shows "No objective" and is attached in the task editor. "Project" is now called "Objective" in Capture and task editing.
- **Also:** New goal keeps a stored importance when the shown choice is tapped. A toast from a refused Undo is no longer cleared by the same tap.
- **Measured (Node, not the phone):** the startup run now answers as a set-up phone whose database opens. First screen 1,988 KB (previous commit, same run: 1,984), app code 379 (375), whole bundle 4,001 (3,996). **Above the 330 KB app code and 3,950 KB bundle targets.** Figures recorded before this used a run where the database did not open.
- **Tested:** `onboarding.test.ts`, `first-launch.test.ts`, `store.test.ts`, `perf/first-run.test.ts` (every main screen on an empty store).
- Not yet checked on the physical Android device. To check: a wiped phone shows setup with no flash of Home, and an existing one Home with no flash of setup; Skip halfway, then Back; add and rename an objective with the keyboard open; add a goal with no objective; Delete everything; the card does not cover "Nothing is being saved".

# Pixel Verification Session Checklist (Phase A)

> PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`.

One consolidated physical-device session on the Pixel to clear all open phone-only gates on `perf/motion` before starting Phase B (`PAR-154`, Goals) or Phase C (`PAR-150`, `PAR-014`).

Agents cannot run on the physical Pixel; every item below requires human verification in a release/preview build.

---

## 1. Build & Launch (PAR-143 cold start + native deps)

- [ ] **Review native dependencies added earlier on `perf/motion`** (`apps/mobile/package.json`):
  - `number-flow-react-native` (`^1.1.0`)
  - `@swmansion/react-native-bottom-sheet` (`^0.5.1`)
  - Confirm both are intentional, pin exact versions if desired, and verify Android release bundling succeeds.
- [ ] **Install EAS `preview` (release JS / Hermes) build** on the Pixel.
- [ ] **Cold start twice:** observe launch smoothness, first frame (Home only, then Timeline two frames later), and swipe straight to Timeline immediately after launch.

---

## 2. Engine & Startup Timings — PAR-143 (Rust Gate G1)

Open **Settings → Timings** after normal use (Home, Timeline, switching days, completing a task) and record p50 / p95:

| Mark | Recorded p50 | Recorded p95 | Gate / Notes |
| --- | --- | --- | --- |
| `start.first_screen` | | | Baseline for optional `inlineRequires` |
| `engine.model` | | | Should be 0 on task completion |
| `engine.rank` | | | |
| `engine.plan` | | | **Rust Gate G1:** if > 8 ms p95 on real tasks, open `PAR-146..148`; otherwise keep TS scheduler |
| `engine.curve` | | | Should be 0 on task completion & 5-min ticks |
| `engine.deadlines` | | | |

---

## 3. Hermes End-to-End Smoke — PAR-139

- [ ] Run one full live conversation turn (streaming response, tool call / proposal card).
- [ ] Confirm **approval-only** invariant: nothing in the plan mutates until you tap Approve, and fixed events stay immovable.
- [ ] Confirm **privacy** invariant: no Health Connect / energy data appears in outbound payloads.
- [ ] Record pass/fail in `docs/product/backlog.md` (unblocks `PAR-154` server toggle + second consent).

---

## 4. Motion, Gestures & Perf Passes 1–3 Check

### Core gestures & navigation
- [ ] **Home ⇄ Timeline:** horizontal pager smooth; FAB "Start focus" subtitle shows current top task.
- [ ] **Home → Timeline focus jump:** entering Timeline scrolls today to `now` (and off-today to waking).
- [ ] **Day swipes:** swipe 3 days forward rapidly in a row; header date updates immediately on release (`TitleFlow` NumberFlow roll); swiping to a neighbour preserves the scrolled hour; scrolling a non-today day immediately after swiping does not jump back to morning.
- [ ] **View switches (Day → 3-day → Week → Month → Quarter → Day):** header title roll and chevron spring stay smooth (no blink/remount); landscape rotation shows `LandscapeBar` cleanly and hides it while typing a quick-create draft.
- [ ] **Pinch-to-zoom on Timeline:** pinch on today and on a swiped neighbour; neighbours stay at the same hour; verify whether Fabric layout during pinch is acceptable or needs follow-up.
- [ ] **Long-press & drag a flexible task:** live time + energy % pill follows the snapped slot; releasing opens the move preview sheet without mutating early; fixed events remain immovable.
- [ ] **Quick-create sheet & keyboard focus:** tap an empty slot on Day and Week; bottom sheet + keyboard + draft camera align cleanly; discarding a titled draft prompts confirmation; saving checks task conflicts.

### Pass 3 & UI polish checks
- [ ] **Energy curve toggle:** toggling Energy off/on plays fade-out / fade-in transitions on the gutter and markers; `ENERGY · SIMULATED` badge appears only when no recovery baseline exists.
- [ ] **Complete the top task:** Home brief, Activity list, Timeline open-window suggestion (including its `reason` text!), and FAB "Start focus" all advance to the next ranked task cleanly.
- [ ] **Side panel & MiniCalendar:** opens smoothly, highlights today, switches views, and navigates to You / Calendars.
- [ ] **Home scroll opacity check (open item from Pass 1):** scroll Home up and down slowly and note whether any opacity drift is the compact header fade (`40–90 pt`) or diagonal pager dimming.
- [ ] **Bottom sheets & NumberFlow:** inspect all sheets converted to `@swmansion/react-native-bottom-sheet` and `NumberFlow` digits for clipping, dark-theme contrast, and TalkBack labels.

### Round 5 checks (29 Dec, PAR-157 to PAR-162)
- [ ] **How much it matters:** set it in Capture (Edit) and in the task editor; the task sheet shows it under "Matters" and the ranking follows.
- [ ] **Deadline question:** tap a row, change how much that task matters, go back; the suggestion is worked out again. With TalkBack, each row reads its title, its reason and "Open to change how much it matters."
- [ ] **Edit, drop, reopen a goal:** edit the name and date; drop it and press Undo; drop it again, find it under "Dropped goals" on Objectives, reopen it. Its tasks stay on the list throughout.
- [ ] **A goal without an assistant:** open a goal, "Add a task", finish the task, then confirm the goal. In the task editor, attach another task with the "Goal" row.
- [ ] **Day swipe straight after a cold start:** close the app, open it, go to the Timeline and swipe or press Next at once. The day changes, no empty page shows, and the page does not jump under the finger.
- [ ] **Search:** a goal's name, "hermes" and "city" each find the right screen.

### Round 6 checks (30 Dec, PAR-163 to PAR-170)

In this order. The import and first-run checks erase data, so export first and keep the file somewhere other than the phone.

- [ ] **Restart Metro with a clean cache:** stop it, then `npx expo start -c` from `apps/mobile`. Metro reads the new `metro.config.js` only when it starts. If the app crashes at launch afterwards, delete that file, restart the same way, and note the error: inline requires were only proven in Node.
- [ ] **Cold start, then open every screen:** Home, Timeline (all five views), Next actions, Insights, Objectives, Goals, Search, Capture, Settings, Timings, Your data, You. Nothing made up shows: no page left of Home, no Delegate in the plus menu, no demo switches. No frame of setup appears first.
- [ ] **Bundled icons and digits:** the rolling digits still fade at their edges, and sheets, toasts and cards still animate in and out (unused animations and packages were left out).
- [ ] **Miss a task and bring it back:** plan a 10-minute task for now and let its time pass. It stays on the Timeline as "Not done" and Home says "1 task didn't happen". Put it back in the queue, press Undo, then put it back again: it gets a new place in the plan. Do the same with a daily task, finish it, and check that tomorrow's has the old time.
- [ ] **Review today:** after the workday ends, "Review today" is on Home. Undo can be reached while the sheet is open.
- [ ] **Close the app during a focus session:** start one, swipe the app away, wait two minutes, open it. Home's first row shows the right minutes and opens the session with no countdown. Repeat with it paused, and once after the planned length has run out: it opens on the review with the planned minutes, not more. "Discard session" there works, with Undo. Starting focus on another task opens this one, and the message can be seen.
- [ ] **Finish the focused task elsewhere:** start a session, leave it, and mark the same task done from Home. The message says how long was logged, the session is no longer open, and Undo brings both back.
- [ ] **Capture two tasks quickly:** add two with titles of the same length within a few seconds ("Buy milk", "Pay rent"), then close and reopen the app. Both are there.
- [ ] **Swipe on the Timeline straight after arriving:** the page does not jump under the finger. The next day opens at the same hour, not at midnight. Two quick presses of the arrow move two days. The week view and the side panel open cleanly the first time.
- [ ] **Importance and goal name:** tapping the option already shown changes nothing. Rename a goal; its hand-made tasks show the new name.
- [ ] **Export, then delete everything:** the export opens as a readable file. After deleting, the app opens on setup.
- [ ] **First run:** go through setup once and skip it once (delete everything in between). Both end on Home, Back does not return to setup, and the calendar is asked for only after a tap. Add an objective and a goal, with the keyboard open.
- [ ] **Import the export:** from Downloads and from Drive. Tasks, goals, sessions, check-ins and settings are back. Press Undo in the message, import again, close the message, and use "Undo the import" in Your data. Import once more to finish. Cancelling the picker shows nothing; picking a photo says it isn't an export.

---

## 5. Founder Decisions to Unblock Phases B–D

Record decisions after the Pixel session:

1. **Branch hygiene:** Consolidate `perf/motion` (~192 commits ahead of `feat/par-131-137-agent-slice`, no local `main`) into a clean base branch before starting new feature work.
2. **Rust Gate G1 (from Section 2):** Keep TypeScript scheduler or trigger `PAR-146..148`?
3. **Optional Android flags (`docs/perf/after-2026-11-17.md`):** Test `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (needs `Press` tap-test across all screens/sheets) and/or Metro `inlineRequires`?
4. **Goals (#14–#15):** built in round 5 on assumed answers; confirm or reverse them. Dropping a goal keeps its open tasks and declines a waiting plan. Editing a goal never changes its tasks. An attached task needs no "Done when", and a repeating task cannot be attached.
5. **PAR-150 data gate:** Keep calibration UI deferred until `PAR-151` register verification + real-usage threshold (20 focus sessions + 10 check-ins) are met.

# LiquidFab: integration plan (PAR-173)

> PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`.

**Goal:** Daniel's `LiquidFab` replaces the plus button, its dial and the walkie-talkie dock. Speech, the parser, the store actions and every safety rule stay as they are.

**Supersedes** the UI half of `docs/PLAN_FAB.md`. Branch `dev/asr-tinyasr`, base `a2fc5ea`. No push, no Gradle or NDK here. Skia is native, so this needs a **new development build** (made on the VPS).

## Shape

```
MainPager
└─ VoiceFab  (components/fab/voice-fab.tsx)      dial items, insets, no-voice route
   ├─ useFabActions   (fab/actions.tsx)           the actions and the button's place; shared with web
   ├─ useVoiceSession (fab/use-voice-session.ts)  one hold: dictation, turns, toasts, errors
   ├─ useProposal (fab/use-proposal.ts)           words → preview → approve; shared with VoiceCard
   ├─ replyView (state/voice-reply.ts)            preview → rows, note, labels. Pure
   ├─ LiquidFab (components/liquid-fab)           everything that moves; wraps the pages as children
   └─ AdjustSheet (fab/adjust-sheet.tsx)          the existing VoiceCard, over everything
```

LiquidFab owns the phase and the gesture. The session never sets a phase; it can only ask it to `stop()`.

## How each prop is wired

| Prop | Wiring |
| --- | --- |
| `children` | The three pages, the edge strip and `PagerIndicator`, so all of it recedes. `RotationVeil` stays outside, on top. |
| `items` (bottom first, max 6) | `event`, `focus` and `next`. With "Add a task" on the pill that is 4 actions, so **nothing overflows**. |
| `onAdd` | Timeline + quick create, as today's "Add a task". |
| `onSelect(key, at)` | Runs the same action as today. `at` is the finger's point, which Focus opens from. |
| `level` | The shared value `useDictation` already drives from the native `onLevel` RMS (100 ms), smoothed on the UI thread by `withMomentum`. LiquidFab samples it every 46 ms. |
| `transcript` | TinyASR partials, then the final text. Cleared in `onTalkStart` and when the card has gone (`onSettled`), never in `onTalkEnd`. |
| `changes` | `null` while listening and thinking, then rows from `replyView`. |
| `message`, `note`, `applyLabel`, `canApply` | From `replyView`: "1 change ready" or "Choose a task"; the reason and warnings (AGENTS.md rule 5); "Add task", "Approve move", "Start focus"; false for choices and problems. |
| `talkStatus` | "Listening · EN" or "Hands-free · RU". At the cap: "30 seconds is the most. Let go to add." or "… Tap send to add." |
| `onTalkStart` | New turn, clear words and reply, `dictation.start()`. |
| `onTalkEnd('send')` | `dictation.finish()`, then the local EN/RU parser through `voicePreview`. |
| `onTalkEnd('cancel', interrupted)` | `dictation.cancel()`. `interrupted` separates "you cancelled" from "the system took the touch or the app". |
| `onApply` | `proposal.approve()`: `addDraft`, `applyVoiceMove` or `openFocus`, each with the Undo it has today. Returns `false` when refused, and the card stays, rebuilt. |
| `onAdjust`, `onChangePress` | See Adjust. |
| `onDiscard` | Drops the words. Writes nothing. |
| `bottomInset`, `rightInset` | Put the button's centre level with the page pill; landscape moves both toward the corner. |
| `hidden` | While a draft event's sheet has the bottom of the screen. The pages stay mounted. |

## Adjust

An **Adjust button** sits between Discard and Apply, and tapping a change row does the same thing.

- New task, or words too short to be one: Capture, prefilled with the words.
- Move, carry, focus, choose a time, choose a task, problem: the card goes and `AdjustSheet` opens with the existing `VoiceCard` on the same words and choice: editable words, other times that day, other tasks, "Show all", "Did you mean", "Open as capture", Approve, Decline.

The words pass between the two in memory only: never in a route, the store or a log. (Capture's `title` parameter is what it already was.)

## Ambiguous input

`voicePreview` never guesses. When it returns `pick` or `times`, LiquidFab shows up to **3 choice rows** and **no Apply button**. Tapping one reads the same command with that choice, and the card turns into the ordinary one-change card, which still needs Apply. More candidates than 3: the note says so, and Adjust lists them all. "Did you mean …?" is one choice row.

## Access and interruptions

| Case | Behaviour |
| --- | --- |
| TalkBack | Button "Open quick actions", with the action **"Add a task by voice"** → straight to hands-free with "Send" and "Cancel recording" buttons. The result is announced. The pages are hidden while anything is open. The words read as one sentence, not word by word. |
| Reduce Motion | Critically damped springs, no shock ring, no stretch, and the plasma and hint stop drifting. |
| Back | Closes the dial, cancels a recording, or drops the card or Adjust. |
| App left (`background`, `inactive`) | Cancels an armed press or a recording (held or locked), closes the dial. A finished card stays. |
| Call or lost audio focus | Native `onStopped` → `dictation.problem` → message, `lastError`, `stop()`. |
| Microphone prompt | On the first hold. The dialog takes the touch, so the hold cancels; then "Microphone allowed. Hold the plus again to talk." or where to allow it. |
| Any other failure | One toast per hold, code in `lastError` (Settings → Voice). Never silent. |
| 30 s | Native cap, held or locked. The words wait; nothing is sent by itself. |
| Rotation while busy | The engine resets: a recording is cancelled, a card is dropped, and the session is told. |
| Unmount | The loop stops and the microphone closes. |

The trash glyph is only the slide-to-cancel hint. No code path from LiquidFab deletes a task; `removeTask` is reachable only from the Undo of an add.

## Changes to Daniel's files

Kept minimal, listed again in the final report. Shader geometry and choreography are untouched. Colours were later moved from violet to the `paper.color` neutrals (Daniel, 2026-12-30).

`LiquidFab.tsx`: Gesture Handler 3 `useManualGesture` (repo rule); new optional props `hidden`, `rightInset`, `canApply`, `applyLabel`, `note`, `talkStatus`, `onAdjust`, `onChangePress`, `onSettled`; `onApply` may return `false`; `onTalkEnd` second argument; `onSelect` second argument; `ref.stop()`; TalkBack labels; `inactive`; one Canvas instead of two; stop on unmount; the card has a real height so Android can touch and read its buttons; type and corner scale.
Its frame loop sits in a hook of its own, so React Compiler compiles the component.
`engine.ts`: `resolve` again in `reply` refits the card; `foot` (height of the note); `stop` and `interrupt`; frozen clock under Reduce Motion; press released when the phase changed under the finger; cancel arms at 100 and disarms at 88.
`backdrop.ts`: drop the last snapshot when a new press starts, so an old page never flashes.

## Tests and Skia in Vitest

`test/perf/stubs.ts` gains `skia()`: `Skia` answers every call with itself, views are host elements, `makeImageFromView` resolves to null. `setup.ts` mocks `@shopify/react-native-skia` with it, for every test and for `perf:render`. `runFrames(ms)` drives the real engine loop on a made-up 16 ms clock together with the fake timers, so the tests use the real springs and phases.

- `liquid-engine.test.ts`: every path of the engine, pure.
- `liquid-fab.test.ts`: the component through its real gesture callbacks.
- `voice-reply.test.ts`: every kind of preview → rows.
- `voice-fab.test.ts`: the behaviours `fab-walkie.test.ts` holds, on LiquidFab with the real store and parser and a scripted microphone.
- `voice-card.test.ts`: unchanged assertions after the logic moves to `useProposal`.

## Tasks

1. **LiquidFab ready to wire** (component, engine, backdrop, mocks, engine and component tests, Skia dependency).
2. **One proposal, two looks** (`use-proposal.ts`, `voice-reply.ts`, `voice-card.tsx`, tests).
3. **Swap the button** (`voice-fab.tsx`, `voice-fab.web.tsx`, `use-voice-session.ts`, `adjust-sheet.tsx`, `main-pager.tsx`, tests).
4. **Remove what it replaced**: `fab-menu.tsx`, `fab/dial.tsx`, `fab/dock.tsx`, `fab/panel.tsx`, `fab/use-walkie.ts`, `state/dial.ts`, `state/waveform.ts`, `state/fab-hold.ts` (its `dictatedTitle` moves to `state/capture.ts`), unused springs and haptics, `fab-walkie`, `fab-dial`, `fab-hold`, `waveform` tests. Kept: `momentum.ts` and `spring-step.ts` (they smooth the level), `voice/*`, `voice-action.ts`, `capture-add.ts`, `voice-card.tsx`.
5. **Documents and numbers.**

Tasks 1 and 2 touch different files and run side by side.

## Web

Skia needs CanvasKit on web, which this app does not load, and talking is not available there. `voice-fab.web.tsx` shows a plain plus with the same actions.

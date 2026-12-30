# AGENTS.md: rules for Codex, Claude Code and any other coding agent

Parabolic is a local-first, explainable personal execution app. This file is the contract for anyone, human or agent, who changes this repository. App-level Expo guidance lives in `apps/mobile/AGENTS.md`; read both.

## How work arrives

- One bounded GitHub issue per change (`PAR-0xx`). Do not widen scope. If you find adjacent work, open a new issue in the PR description.
- A change is done only when `npm run ci` passes **and** the feature has been checked on the physical Android test device. Agents cannot do the second step; say so in the PR instead of claiming it.
- Keep PRs under ~400 changed lines where possible.

## Repository map

| Path | What it is | Who may depend on it |
| --- | --- | --- |
| `packages/shared` | Domain types, time-zone helpers, integration contracts | everything |
| `packages/scheduler` | Capacity model, ranking, day planning, recommendations, learning. Pure TypeScript. | apps, fixtures |
| `packages/fixtures` | Deterministic demo data and mock providers | tests, apps (demo mode only) |
| `apps/mobile` | Expo Router app (SDK 58, React Native 0.88, New Architecture) | nothing |
| `docs/decisions` | Architecture decision records. Read before changing anything they cover. | |

## Hard rules: never break these

1. **The scheduler stays pure.** No React, React Native, Expo, network, storage, `Date.now()`, `Math.random()` or machine time zone inside `packages/scheduler` or `packages/shared`. Inputs in, outputs out. Same input, same output.
2. **Time is absolute plus a zone.** Store epoch ms. Convert with `@parabolic/shared` helpers and an explicit IANA zone. Never `new Date().getHours()` in domain code. New time logic needs a DST test (see `packages/shared/test/time.test.ts`).
3. **Fixed events are never moved or overlapped.** `CalendarProvider` has no write methods by design. Do not add any. The generated-world test in `packages/scheduler/test/engine.test.ts` must keep passing.
4. **Nothing changes the user's plan without approval.** Engine outputs are `Recommendation` records. Only `decide(rec, 'approved')` changes tasks, and `'undone'` must restore the previous state exactly. When tasks cannot all be done by their deadlines the engine asks (`findDeadlineConflict`): only `decideDeadlineConflict(conflict, 'accepted')` holds a task back, no task is ever dropped, and undo restores the task list exactly.
5. **Every recommendation is explained.** No UI may show a ranked task without its `reason`.
6. **Unknown is not poor.** Missing health signals are neutral and lower confidence; they never lower capacity. HRV and resting HR only count against the user's own baseline.
7. **Health data stays on the device.** No health sample, subjective report or intervention record is sent to any server or LLM. Not in logs, analytics, crash reports or prompts. Numbers the engine works out from health follow the same rule.
8. **No intervention, compound or dose logging in the MVP.** See ADR 0005. Do not add schemas, screens or fields for it.
9. **No streaks, badges, infinite feeds or engagement mechanics.** The feed's five-card checkpoint stays.

## Archived demo screens

PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`. The LABS flag still controls the separate demo data, demo clock and benchmark.

## Changes that need human review before merge

- Anything under `docs/decisions/`, `docs/security/`, `packages/shared/src/contracts.ts`
- Scoring weights (`WEIGHTS`), capacity formula constants, `LOW_CAPACITY_THRESHOLD`
- New dependencies (state why; prefer Expo modules; pin to the SDK's bundled version)
- Native config: `app.json` plugins, permissions, `eas.json`
- Anything touching consent, export or delete flows

## Commands

```bash
npm install                 # workspace install (root only)
npm run ci                  # typecheck + lint + tests + Android/iOS bundle check
npm test                    # vitest, all packages
npm run bench               # engine timings (median, p95); reports only, not part of ci
npm run vectors             # rewrite the golden vectors after an intended engine change; review the diff
npm run typecheck
npm run lint
npm start -w @parabolic/mobile   # Expo dev server (requires a development build; Expo Go lacks native modules we add in Sprint 1)
```

Adding an Expo package: `npx expo install <pkg>` from `apps/mobile`. If the network blocks Expo's API, read the pinned version from `node_modules/expo/bundledNativeModules.json` and install that exact version.

## Conventions

- TypeScript strict with `noUncheckedIndexedAccess`. No `any`; no non-null `!` unless an invariant is commented.
- `import type` for types (`verbatimModuleSyntax`).
- Domain names follow `docs/architecture/data-model.md`. Do not invent synonyms.
- UI copy: plain, active voice, sentence case; controls say what happens ("Approve move"), toasts confirm it ("Moved to tomorrow 10:30").
- Tests describe behaviour ("places tasks before their same-day deadlines"), not implementation.

# Agent layer: audit and design

> PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`.

- Status: Approved by Daniel on 2026-11-10, with one change: Hermes runs as the agent on his own machine and the phone is its interface (section 3, ADR 0007). Decisions are recorded in ADRs 0007 to 0009. Phase 2 (PAR-131 to 137) is being built on `feat/par-131-137-agent-slice`.
- Date: 2026-11-10
- Baseline when written: branch `feat/sprint-2-with-colour` at `f7259c0`, `npm test` 1,062 passed, 6 todo.

## 1. Summary

The app has no agent, no model call and no backend. It does have the three hard parts an agent layer normally lacks: a deterministic, health-aware scheduler; an approve/undo gate that every plan change already goes through; and an encrypted local store with export and delete.

So the design is small. A model does one job, turning a stated goal into a task graph. Everything else stays in code that already exists or follows its patterns:

| Concern | Decision for the first product |
| --- | --- |
| Agent runtime | One structured model call, validated on the phone, with one repair retry. No tool-calling loop. About 600 lines in a new pure package, `packages/agent`. |
| Hermes | The agent, on the person's own machine, reached through the model port. The phone is its interface and keeps health data, the schedule and approval (section 3). |
| Model router | A static table from job to provider, model and limits. One job exists. |
| Memory | The SQLCipher store: goals, proposals, decisions, events. No vectors, no chat history. |
| Task scheduler | `packages/scheduler` as it is, plus one pure preview function. |
| Tool permissions | A policy function at the single point where a proposal becomes tasks. The model has no tools. |
| Events | An append-only `agent_events` table and a pure reducer. No bus, no queue, no server. |

Health awareness comes from the scheduler, never from the model. The model sees the goal text and a date. The engine, on the phone, places the resulting tasks against capacity. Rule 7 holds by construction, not by filtering.

## 2. Audit

### Works, keep

| Area | Where | Why it matters here |
| --- | --- | --- |
| Deterministic planning | `packages/scheduler/src/engine.ts` (`rankNow`, `planDays`, `slotsFor`, `proposeMove`) | Allocation already exists and is health-aware. The agent does not schedule. |
| Approve, dismiss, undo | `engine.ts:308` `decide`, `store.ts:334` | The consequential-action gate. The plan gate copies its shape. |
| Explained outputs | `Recommendation.reason`, `Task.contribution` | Every agent-made task gets a reason through the same fields. |
| Encrypted store | `packages/database` (JSON doc tables, ordered migrations), `state/persistence.ts` | New records are two doc tables and one migration. |
| Read-only providers | `packages/shared/src/contracts.ts` | The pattern for the model port: interface, mock, adapter. |
| Consent, export, delete | `Consent`, `state/export.ts`, `clearAll` | Provider consent and the new tables plug into these. |
| Estimate learning | `learning.ts` (`estimateMin = baseEstimateMin × bias`) | Corrects the model's time estimates from the person's own sessions, with no history sent anywhere. |
| Boundary tests | `packages/scheduler/test/signals-boundary.test.ts` | The pattern for proving the agent package cannot import health code. |
| Capture parser | `packages/capture` | Rules first. A model is not needed to add one task. |

### Missing

- Any model call, provider adapter, key storage or provider consent. `contracts.ts` has no `AssistantProvider`; ADR 0006 is a draft only.
- A goal with a deadline and a done-criterion. `Project { id, name, goal }` is an area. `Task.milestoneId` exists but no `Milestone` type does.
- A record of how a task was finished. `complete(id)` is one tap with no criterion and no evidence.
- A record of agent activity. Holding co. and Delegate show demo or in-memory data.
- A backend, sync, notifications and background execution. The only network call in the app is Open-Meteo (`weather/open-meteo.ts`).
- A `main` branch and a git remote in this checkout. AGENTS.md describes GitHub issues and CI on pull requests; here the only gate that can run is `npm run ci` locally.

### Replace or fix

| Item | Problem | Action |
| --- | --- | --- |
| `state/handoffs.ts` `ASSISTANTS` | Lists Claude Duet, ChatGPT Dots and Grok Bot, defaulting to Grok. ADR 0006 says none has a confirmed third-party API. | Replace the menu with providers that have a documented API. Leave consumer assistants out until a vendor documents a way in. |
| `state/handoffs.ts` store | In memory only; a saved brief is lost on restart, and is absent from export and delete. | Fold into the persisted proposal records (PAR-136), or persist it. |
| ADR 0006 `AssistantProvider` | Models a hand-off to an always-on outside agent (`send`, `result`, `withdraw`). The first product needs a stateless completion. | Keep 0006's rules. Narrow its contract to `ModelProvider` (ADR 0007). Shelve the hand-off contract. |
| Holding co. (`state/holding.ts`) | Eleven agents, teams and a chief of staff, all demo. It implies an orchestration layer that does not exist and is not needed yet. | Keep it as demo. Do not build toward it. Later it can read `agent_events`. |
| Two `decide` functions, two `Decision` types, two `Level` types | `engine.ts` and `holding.ts`; `delegate.ts` and `holding.ts`. | The plan gate gets its own name, `decidePlan`. Do not add a third `decide`. Unify the Holding names when it gets real data. |
| New `Recommendation` kinds | `insights.ts:169`, `review.ts:50` and `next-actions.ts:76` treat any unknown kind as a move (noted in PAR-130). | Plans are a separate record, `PlanProposal`, not a new kind. |

## 3. Hermes

The repo uses "Hermes" for Hermes Agent, the self-hosted agent from Nous Research (ADR 0006, `holding.ts`). It is not the Hermes JavaScript engine, which the app already runs on and which needs no evaluation.

Hermes Agent is a Python server. It cannot run on the phone. Secondary sources describe an OpenAI-compatible HTTP API on the gateway (off by default, bound to localhost, behind an API key), its own memory under `~/.hermes/`, and a cron tied to the gateway process. These need checking against the vendor's docs before an adapter is written.

**Decided on 2026-11-10:** Hermes runs as the agent on a machine the person controls (a VPS, a homelab or a Mac at home), and the phone is the interface to it. ADR 0007 records this.

The split of work:

| Hermes, on the person's machine | The phone |
| --- | --- |
| The model, its tools and any multi-step or long-running work | Health data, capacity and the calendar, which never leave it |
| Its own memory of what it was sent | The schedule: placement against capacity |
| | Approval: nothing Hermes returns changes the plan until approved |
| | The record: goals, proposals, decisions, events, with export and delete |

The phone reaches it through one `openai_compatible` adapter (a base URL and a key), which also covers OpenRouter, Ollama and OpenAI. It is the first real provider (PAR-139).

What this setup costs, and the design accepts:

- **It is single-user.** Every person would need to host a server. That is right for now and wrong for a beta; people without a server need another provider or the proxy in phase 5.
- **Hermes's memory is outside the app's delete and export.** The consent screen says so.
- **The phone must reach the machine**, over a tailnet or HTTPS. Android blocks plain HTTP by default; allowing it is native config that needs review.
- **Nothing arrives while the app is closed.** Hermes's cron can run, but there is no push channel; the phone reads results when it is open.
- **Rule 7 still applies to it.** ADR 0006 already says a self-hosted endpoint counts as a server. Sending capacity or check-ins to the person's own Hermes would be a rule change, decided separately.

Later, work that runs for longer than one reply (research, a draft) goes through ADR 0006's hand-off contract, with Hermes as its first implementation.

## 4. Architecture

As built in PAR-131 to 137, four details differ from the sketches below: the stored record types (`Milestone`, `PlanDraft`, `PlanProposal`, `AgentEvent`) live in `packages/shared/src/types.ts` with the other entities; `outbound` takes `now` and `timeZone` and derives the local dates itself; `PlanPreview` lists `taskId`s, not draft keys; and the port takes a small `CancelSignal` instead of a DOM `AbortSignal`, with `cancelled` added to the failure kinds. The code is the reference.

As built in PAR-138 and 139: the screens are `/goal-new`, `/goal/[id]`, `/plan/[id]`, `/task-done` and `/assistant`; the adapter lives in `apps/mobile/src/assistant/` because `packages/agent` makes no network call; the address and key are in secure storage and consent is a `Consent` record per address; a built-in demo assistant serves demo mode. Only the `openai_compatible` adapter exists.

```
            phone                                         outside
┌──────────────────────────────────────────────┐
│ UI: Goal screen, proposal sheet, Needs you   │
│                 │                            │
│ store actions (state/agent.ts)               │
│                 │                            │
│ packages/agent (pure)                        │
│   outbound()  ── GoalBrief ──► ModelProvider ├──► Anthropic API
│   validate()  ◄─ text ──────── (adapters in  │    or an OpenAI-compatible
│   toTasks(), previewPlan(), decidePlan()     │    endpoint (Hermes, OpenRouter)
│   run reducer, authorize(), route()          │
│                 │                            │
│ packages/scheduler (pure, unchanged)         │
│   planDays over capacity, events, tasks      │
│                 │                            │
│ packages/database: milestones, plan_proposals,│
│   agent_events (SQLCipher)                   │
└──────────────────────────────────────────────┘
Health samples, check-ins, capacity, calendar: never cross the right-hand edge.
```

### 4.1 Runtime

`packages/agent` is pure, like the scheduler: callers pass `now`, ids and settings. It holds the brief builder, prompt, schema, validator, run reducer, policy, router and plan functions. The adapters that touch the network live in `apps/mobile/src/agent/`.

There is no agent loop. One run is: build brief, call the provider once, validate, and on a validation failure call once more with the errors. Two model calls is the hard ceiling for a run. The model returns data; code decides what happens to it.

A loop with tools becomes worth building when a job needs information the model must fetch for itself. No job in the first product does.

### 4.2 Model port and router

```ts
// packages/agent/src/ports.ts
export type ProviderId = 'anthropic' | 'openai_compatible' | 'scripted';
export type JobId = 'plan.decompose';

export interface ModelRequest {
  job: JobId;
  system: string;
  user: string;
  /** Sent where the provider supports it. The caller validates the reply either way. */
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  effort: 'low' | 'medium' | 'high';
}
export interface Usage { inputTokens: number; outputTokens: number }
export type ModelResult =
  | { status: 'ok'; text: string; usage: Usage; model: string }
  | { status: 'refused' }
  | { status: 'failed'; kind: 'offline' | 'timeout' | 'auth' | 'rate_limited' | 'server' | 'bad_request'; httpStatus?: number };

/** Stateless. No method can read or change the plan, the calendar or health data. Errors are values and carry no content. */
export interface ModelProvider {
  readonly id: ProviderId;
  readonly label: string;
  complete(req: ModelRequest, model: string, signal: AbortSignal): Promise<ModelResult>;
}

// packages/agent/src/router.ts
export interface Route { provider: ProviderId; model: string; effort: ModelRequest['effort']; maxOutputTokens: number; timeoutMs: number }
export interface RouterConfig {
  routes: Record<JobId, Route[]>;                                   // tried in order
  pricePerMTok: Record<string, { input: number; output: number }>;  // for the spend estimate only
  monthlyLimitUsd: number | null;
}
export function route(job: JobId, cfg: RouterConfig, connected: ProviderId[], spentUsd: number):
  { route: Route } | { blocked: 'no_provider' | 'over_limit' };
```

The router is a lookup. No classifier, no cascade, no per-request model choice. A second route exists only as a fallback when the first provider is not connected.

### 4.3 What leaves the phone

```ts
// packages/agent/src/outbound.ts: the only code that builds an outgoing request body
export interface GoalBrief {
  goal: string;
  doneWhen?: string;
  /** Local dates, 'YYYY-MM-DD'. No instant, no time zone. */
  today: string;
  deadline?: string;
  projectName?: string;   // only if ticked
  notes?: string;         // only if ticked
}
export function outbound(a: { milestone: Milestone; project?: Project; today: string; shares: { projectName: boolean; notes: boolean; notesText?: string } }): GoalBrief;
```

`outbound` takes planning types only. Its signature cannot receive a `HealthSample`, `SubjectiveReport`, `CapacityEstimate`, `FixedEvent` or `EstimateDay`. A boundary test stops `packages/agent` importing the capacity, signals or calibration modules, and stops `apps/mobile/src/agent/` importing `health/`, `calendar/` or the insights state.

The schedule itself is derived from health (capacity decides placement). For that reason the placed plan is never sent back to a model in this design, including in the repair retry.

### 4.4 What comes back

```ts
// packages/agent/src/draft.ts
export interface DraftTask {
  key: string;            // 't1'…; local to the draft
  title: string;          // ≤ 80 chars
  kind: WorkKind;
  demand: Demand;
  estimateMin: number;    // 10…120, multiple of 5
  dependsOn: string[];    // keys of earlier tasks; no cycles
  firstStep: string;      // ≤ 120
  doneWhen: string;       // ≤ 160, something the person can check
  reason: string;         // ≤ 160, how it moves the goal; becomes Task.contribution (rule 5)
}
export interface PlanDraft {
  summary: string;        // ≤ 200
  tasks: DraftTask[];     // 1…12
  questions: string[];    // ≤ 3; shown, never blocking
}
export function validateDraft(raw: unknown): { ok: true; draft: PlanDraft } | { ok: false; errors: string[] };
```

The validator is hand-written (about 80 lines), in keeping with the repo's no-dependency habit; `zod` is present only transitively. The JSON Schema sent to providers is a constant beside it, and a test checks the two agree on a table of cases.

The model does not set importance, urgency, deadlines or times. Importance comes from the person, deadline from the goal, time from the engine. A model that could set importance would control ranking.

### 4.5 Records

```ts
// packages/shared/src/types.ts (needs review)
export interface Milestone {
  id: Id; projectId: Id; title: string;
  doneWhen: string; deadline?: Instant; importance: number;
  status: 'open' | 'achieved' | 'dropped';
  createdAt: Instant; achievedAt?: Instant;
}
export interface TaskVerification { method: 'criterion' | 'session'; at: Instant; criterion?: string; sessionId?: Id }
// Task gains: doneWhen?: string; proposalId?: Id; verification?: TaskVerification   (milestoneId already exists)

// packages/agent/src/plan.ts
export interface PlanProposal {
  id: Id; milestoneId: Id; createdAt: Instant;
  source: { provider: ProviderId; model: string };
  draft: PlanDraft;
  decision?: 'approved' | 'declined'; decidedAt?: Instant;
  taskIds: Id[];                       // filled on approval
}
export function toTasks(p: PlanProposal, m: Milestone, bias: EstimateBias, at: Instant): Task[];   // ids `${p.id}~${key}`; deps mapped to ids
export function decidePlan(p: PlanProposal, d: 'approved' | 'declined', tasks: Task[], ctx: { milestone: Milestone; bias: EstimateBias; at: Instant }):
  { tasks: Task[]; proposal: PlanProposal };
```

`Milestone` is the domain name because `Task.milestoneId` already points at it. The UI says "Goal".

Memory is these records and nothing else. What the agent "knows" about the person is what the store holds and what the person can export and delete.

### 4.6 Scheduling

Approved tasks are added without `scheduledAt`. `planDays` then places them like any other flexible task, re-scored each day against capacity. That is the allocation, and it needs no new scheduling code. Pinning a dozen tasks to fixed times two weeks out would be wrong the first morning capacity changed.

One new pure function shows the person the consequence before they approve:

```ts
// packages/agent/src/preview.ts
export interface PlanPreview {
  totalMin: number;
  placed: { key: string; start: Instant; end: Instant }[];
  unplaced: string[];                 // keys with no slot inside the horizon
  fitsBeforeDeadline: boolean | null; // null: no deadline, or the deadline is beyond the horizon
  horizonDays: number;
}
export function previewPlan(tasks: Task[], input: EngineInput, deadline: Instant | undefined, horizonDays?: number): PlanPreview;
```

It runs `planDays` over the current input plus the candidate tasks and reads back where they landed. Horizon is capped at 28 days. The preview stays on the phone.

### 4.7 Permissions

```ts
// packages/agent/src/policy.ts
export type Action = 'model.send_brief' | 'plan.propose' | 'plan.apply' | 'milestone.achieve'
  | 'health.read' | 'calendar.read' | 'calendar.write' | 'external.send';
export type Verdict = 'allow' | 'ask' | 'deny';
export const LOCKED: Partial<Record<Action, Verdict>> = {
  'plan.apply': 'ask', 'milestone.achieve': 'ask',
  'health.read': 'deny', 'calendar.read': 'deny', 'calendar.write': 'deny', 'external.send': 'deny',
};
export function authorize(action: Action, consented: boolean): Verdict;
```

`model.send_brief` is `ask` until consent for that provider is recorded, then `allow`; the screen still shows what will be sent each time. `plan.propose` is `allow` because a proposal changes nothing. The locked entries have no setting. This matches Holding co.'s `LOCKED_RULES` and its `alone / ask / never` vocabulary.

### 4.8 Events and the run state machine

```ts
// packages/agent/src/events.ts
export type AgentEvent = { id: Id; at: Instant; runId: Id } & (
  | { type: 'run.started'; milestoneId: Id; provider: ProviderId; model: string; fields: string[] }   // field names sent, not their content
  | { type: 'run.reply'; valid: boolean; usage: Usage; costUsd: number; errorCount: number }
  | { type: 'run.failed'; kind: string }
  | { type: 'plan.proposed'; proposalId: Id; taskCount: number }
  | { type: 'plan.decided'; proposalId: Id; decision: 'approved' | 'declined' | 'undone' }
  | { type: 'task.verified'; taskId: Id; method: 'criterion' | 'session' }
  | { type: 'milestone.achieved'; milestoneId: Id }
);
export type RunState = 'drafting' | 'repairing' | 'proposed' | 'failed' | 'interrupted';
export function reduceRun(events: AgentEvent[], now: Instant, timeoutMs: number): RunState;
```

The log is the audit trail and the source for spend totals. A run with `run.started` and nothing after it for longer than the timeout reads as `interrupted`, which is how a kill mid-request shows up on the next launch. Proposal ids derive from the run id, so a reply that arrives twice produces one proposal.

Calls run in the foreground. There is no background task, push or cron in this design: Android's background window is too short and unreliable for a model call, and nothing in the slice needs to happen while the app is closed.

## 5. Vertical slice

1. **State a goal.** Goal screen: title, "done when", optional deadline, objective, importance. Saved as a `Milestone`. Nothing is sent.
2. **Ask for a plan.** First use of a provider shows the consent screen (provider, the exact fields, where it is processed). Each send shows the brief. `run.started` is written, then the call is made.
3. **Draft.** The reply is validated. Invalid: one repair call. Still invalid, refused, offline or timed out: a plain error, no change, retry offered. Valid: a `PlanProposal` and `plan.proposed`.
4. **Preview.** `previewPlan` shows total time, where the first tasks land and whether it fits before the deadline. The person can remove tasks or edit titles and estimates before approving.
5. **Approve.** "Add 7 tasks" calls `decidePlan(p, 'approved')`. Tasks appear in the plan with their reason. The toast offers Undo, which restores the task list exactly. Declining keeps the proposal as declined and adds nothing.
6. **Allocate.** The existing day plan places the tasks. No extra step.
7. **Complete and verify.** Finishing a task that has `doneWhen` asks "Done when: … Is that true?" and records `verification.method = 'criterion'`. Finishing through a focus session with outcome `done` records `'session'` with the session id. "Not yet" leaves the task open.
8. **Achieve.** When every task of the milestone is done, Needs you shows "All 7 tasks are done. Is '<doneWhen>' true?". Approving sets the milestone to `achieved` and writes `milestone.achieved`. Completion is a claim the person confirms against a written criterion, or work the app observed. No model judges it.

## 6. Tickets

Each is one PR under about 400 changed lines. "Builder" is the model that should write it; section 8 explains the split. Every ticket ends with `npm run ci` green; UI tickets also need the Pixel check, which an agent cannot do.

| ID | Item | Depends on | Builder |
| --- | --- | --- | --- |
| PAR-131 | `packages/agent` skeleton; `PlanDraft`, JSON Schema, `validateDraft`; boundary test | none | Sonnet |
| PAR-132 | `GoalBrief`, `outbound`, prompt builder; leak tests | 131 | Sonnet, Fable review |
| PAR-133 | `Milestone`, `Task` fields, `PlanProposal`, `toTasks`, `decidePlan` | 131 | Sonnet, Opus review |
| PAR-134 | `previewPlan` | 133 | Sonnet, Opus review |
| PAR-135 | `ModelProvider` port, scripted provider, `route`, `authorize`, events, `reduceRun`, `runPlan` orchestration | 131, 132 | Sonnet |
| PAR-136 | Migration 3 (`milestones`, `plan_proposals`, `agent_events`), repositories, persistence, export v3, delete | 133, 135 | Sonnet, Fable review |
| PAR-137 | Store actions (`state/agent.ts`), completion verification, end-to-end test with the scripted provider | 133 to 136 | Sonnet |
| PAR-138 | Goal screen, proposal sheet, verification prompt, Needs you rows | 137 | Sonnet; design in Paper first |
| PAR-139 | Adapters (`openai_compatible`, `anthropic`), key in `expo-secure-store`, provider consent and connection screens | 135, ADR 0007 accepted | Sonnet, Fable review |
| PAR-140 | Spend: usage to cost, monthly total, limit that stops and asks | 135, 139 | Sonnet |
| PAR-141 | Eval: 20 goals, scored drafts, pick the default model | 139; costs about $2 | Opus designs, Haiku runs |

Acceptance and tests:

**PAR-131.** Accepts a valid draft; rejects more than 12 tasks, an unknown kind, an estimate off the 5-minute grid or outside 10 to 120, a dependency on a missing or later key, a cycle, over-long strings and extra fields, each with a named error. Tests: table of 20 or more cases; schema and validator agree on every case; the package imports only `@parabolic/shared` and `@parabolic/scheduler` and contains no `fetch`, `Date.now` or `Math.random`.

**PAR-132.** `outbound` copies the title and "done when"; includes the project name and notes only when ticked; writes dates as local dates in the given zone. Tests: built from a store full of samples, check-ins, events and estimate days, the serialised brief contains none of their values (field by field and by string search); a DST-day deadline yields the right local date; the prompt is byte-stable for the same brief.

**PAR-133.** `toTasks` gives deterministic ids, maps dependencies, sets `baseEstimateMin` from the draft and `estimateMin` through the bias, copies `reason` to `contribution`, takes importance and deadline from the milestone. `decidePlan('approved')` adds exactly those tasks; `'declined'` adds none; approving twice adds nothing more. Tests: undo (the previous array) is identical; no existing task changes; every added task has a non-empty `contribution`.

**PAR-134.** Tests: placed blocks never overlap a fixed event (reuse the generated-world generator); a dependent task is placed after its blocker; a plan too large for the horizon reports `unplaced` and `fitsBeforeDeadline: false`; same input, same output; both 2026 DST transitions.

**PAR-135.** `runPlan(deps)` makes at most two provider calls; a refused, offline or timed-out result ends in `failed` with no proposal; an invalid then valid reply ends in `proposed`; the repair request contains the validation errors and the original brief only. `route` returns `no_provider` and `over_limit` correctly. `authorize` never returns `allow` for a locked action. `reduceRun` reads a stale run as `interrupted`. Tests use the scripted provider and a fixed clock.

**PAR-136.** Kill and relaunch keeps milestones, proposals and events. Export includes all three; delete-everything leaves none; a database at version 2 migrates to 3 with data intact. Events hold no brief or draft text beyond what the proposal record already stores.

**PAR-137.** One test walks the slice: goal, scripted draft, proposal, preview, approve, tasks ranked with reasons, complete with criterion, complete through a session, milestone achieved. A second walks every refusal path: decline, undo, failed run, "not yet". Demo mode writes nothing.

**PAR-138.** Controls say what happens ("Add 7 tasks", "Ask Claude for a plan"). No task appears without its reason. The brief is visible before every send. Needs the Pixel check.

**PAR-139.** Hermes first, through `openai_compatible`; check its API against the vendor's docs and a running instance before writing the adapter. The connection screen takes an HTTPS address and a key, and a "Test connection" control says plainly whether the machine answered. A missing key or unreachable endpoint shows "not connected" and never throws. No request or response body reaches a log. Revoking consent deletes the key. Tests against a fake `fetch`: status mapping (401, 429, 5xx, timeout, abort), no retry on 4xx, one retry on 429 and 5xx. New dependency to review: `@anthropic-ai/sdk`, to be confirmed working on React Native 0.88 in a development build before it is chosen over the compatible adapter alone.

**PAR-140.** Cost is computed from reported usage and the price table; a run that would start over the monthly limit is blocked and says so.

**PAR-141.** Rubric: valid first time, tasks are checkable, estimates plausible, dependencies sensible, no invented facts. Needs approval because it spends money.

## 7. Risks

| Risk | Where | Control |
| --- | --- | --- |
| Health data reaches a model | Any future field added to the brief | One exit point with a planning-only signature; leak tests; import boundary tests; the placed schedule is never sent. |
| Planning text goes to a new company | Goal title, "done when", optional notes | Off by default; consent per provider naming the fields; brief shown before each send; `privacy-baseline.md` and the DPIA must be amended before any external user. |
| The person types health details into a goal | Free text | Their own choice, shown to them before sending. The consent screen says the text is sent as written. |
| Retention at the provider | Provider policy | State it on the consent screen. Fable-class models require 30-day retention on the API, which is one reason they are not the runtime default. Check each provider's terms and region options before the beta. |
| A key in the app | Bring-your-own key | `expo-secure-store` only; never in logs or export. A shipped shared key is not acceptable; users without a key need the proxy (Phase 3). |
| Model output treated as instructions | Draft fields | Output is data: validated, length-limited, rendered as text, applied only by `decidePlan` after approval. No tool calls exist to hijack. |
| Wrong or padded plans | Model quality | Preview before approval; tasks editable; the person sets importance; estimates corrected by their own bias. |
| App killed mid-call | Android | `interrupted` state on next launch; nothing applied; retry. |
| Slow reply | 5 to 30 s expected, unmeasured | Honest waiting state with Cancel; the person can leave the screen; no streaming in the first version. |
| Cost | About $0.05 a plan on Opus 5.5, $0.03 on Sonnet 5.5, under $0.01 on Haiku 5.5 (estimates from list prices and about 1.2k input, 2.5k output tokens) | Two-call ceiling, output cap, monthly limit. At a few plans a week this is cents per person; the cost risk is an unbounded loop, which this design does not have. |
| Self-hosted endpoint | Hermes on a shared or backed-up server | Treated as a third party for consent and logging, as ADR 0006 already says. |
| The agent's own memory | Hermes keeps the goal text it is sent | Outside the app's export and delete; stated on the consent screen. Only the brief is ever sent. |
| The home machine is unreachable or exposed | Phone off the tailnet; a gateway opened to the internet | HTTPS or a tailnet only; a key in `expo-secure-store`; a "not connected" state; the app works fully without it. |
| A reply written by an agent with tools | Hermes may have browsed or run code to answer | The reply is still only data: validated, length-limited, shown as text, applied by `decidePlan` after approval. |

## 8. Which model does what

Building this:

| Work | Model | Why |
| --- | --- | --- |
| This design, the ADRs, changes to rules 4 and 7 wording, review of PAR-132, 136 and 139 | Fable | Privacy boundary and approval semantics; a mistake here is expensive and hard to see. |
| Review of `decidePlan` undo and `previewPlan` against the engine's invariants | Opus | Needs careful reading of `engine.ts`, not design. |
| Implementing every ticket from the interfaces above, with tests | Sonnet | The interfaces and acceptance are fixed; this is how PAR-130 was built. |
| Searches, fixture tables, backlog entries, running the eval | Haiku | Mechanical. |

In the product, for `plan.decompose`: the first route is the person's Hermes, which uses whatever model it is configured with. The figures below apply to that model if it is a Claude model, and to a direct Anthropic route if one is added: `claude-opus-5-5` at medium effort. At about five cents a plan, cost is not a reason to start lower; latency might be, and PAR-141 measures whether Sonnet or Haiku holds the quality. Fable is not justified for a twelve-task decomposition.

## 9. Decision records

Written on 2026-11-10 in `docs/decisions/`. The summaries below are the proposal as first drafted; the ADR files are the record.

**ADR 0007: Planning calls a model through a stateless port; Hermes on the person's own machine is the first provider.** `ModelProvider` is the contract for planning. Keeps every rule from 0006 (one exit point, consent per provider, keys in secure store, no content in logs, off by default, self-hosted counts as a server). 0006's hand-off contract stays a draft for delegated work. Consumer assistants wait for a documented API.

**ADR 0008: Agent output is a `PlanProposal`; only `decidePlan` adds tasks.** Extends rule 4 to cover adding tasks, with exact undo. The model never sets importance, deadline or time. Tasks are added unscheduled and placed by the engine. Consequence: AGENTS.md rule 4 gains one sentence; `data-model.md` gains `Milestone`, `PlanProposal`, `AgentEvent` and three `Task` fields.

**ADR 0009: Completion is verified by criterion or by session, never by a model.** Records the method. A milestone is achieved only by the person's confirmation against its written criterion.

**Amendment to `docs/security/privacy-baseline.md`:** a row for planning text sent to a model provider (opt-in, per-provider consent, fields named), and the DPIA scope.

## 10. Phases

1. **Decide.** Approve or change this document. No code.
2. **Slice without a network (PAR-131 to 137).** Pure package, records, persistence, store wiring, end-to-end test on a scripted provider. No spend, no new dependency, no native change.
3. **Screens (PAR-138).** After a Paper pass. Needs the Pixel.
4. **First real provider (PAR-139 to 141).** Hermes on Daniel's machine. Needs a running Hermes reachable from the Pixel over HTTPS or a tailnet, its API checked against the vendor's docs, and approval for whatever the model behind it costs.
5. **Beta-gated, not designed here.** A stateless proxy for people without a key; Holding co. reading `agent_events`; a replan prompt when a milestone slips.

## 11. Not building

| Idea | Why not now |
| --- | --- |
| Multi-agent organisation (Atlas and teams) | One job exists. The UI is demo and can stay demo. |
| Tool-calling loop, MCP | No job needs the model to fetch anything. Adds injection surface and unbounded cost. |
| Vector memory, embeddings, chat history | Nothing to retrieve that the store does not already hold as records. |
| Background agents, cron, push | Unreliable on Android for this; nothing must happen while the app is closed. |
| Calendar write | Rule 3. |
| A model that reads capacity or health to plan "smarter" | Rule 7. The engine already does this on the phone. |
| A model judging whether a task is done | Sends evidence off the phone and claims an authority it does not have. |
| Dynamic model routing or cascades | One job; a table is enough. |
| Streaming | A draft is only useful once whole and valid. |
| Sync of the new records | Waits on ADR 0002 and 0003, as everything else does. |

## 12. Initial test plan

- **Pure unit tests** for every function in `packages/agent`, fixed clock, `TZ=UTC`, explicit IANA zones, both 2026 DST transitions wherever a date is derived.
- **Leak tests** (PAR-132): a store loaded with health samples, check-ins, calendar events and estimate days; assert none of it appears in any request the scripted provider receives across the whole end-to-end run, including the repair call.
- **Boundary tests**: import lists for `packages/agent/src` and `apps/mobile/src/agent`.
- **Invariant tests**: approve then undo is identity; no approval, no task change; every added task has a reason; preview never overlaps a fixed event (generated worlds); at most two provider calls per run.
- **Persistence tests**: migrate 2 to 3, round-trip, export v3 contents, delete leaves nothing.
- **Adapter tests** against a fake `fetch`. No test calls a real provider.
- **Manual, with approval**: one real call per provider from a development build; the Pixel check for PAR-138 and 139.

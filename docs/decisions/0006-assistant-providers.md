# 0006: Hand briefs to outside assistants through one contract

> PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`.

- **Withdrawn 2026-12-30 (PAR-180), decided by Daniel:** the app no longer connects to any assistant. Kept as history.
- Status: Proposed (draft, needs human review: AGENTS.md lists `docs/decisions/`, `packages/shared/src/contracts.ts`, consent flows and new dependencies)
- Date: 2026-11-03
- See also: ADR 0007 (2026-11-10) adds a separate, stateless `ModelProvider` port for planning and keeps every rule below. This hand-off contract stays a draft for delegated work, Hermes first.

## Context
Delegate (PAR-042, PAR-043) already prepares briefs and saves them on the phone. Its provider menu names Claude Duet, ChatGPT Dots and Grok Bot, all "not connected". Nothing leaves the device today. The backlog makes connecting any assistant wait on this decision: which providers, what may be sent, consent, key storage and logging.

The candidates are not the same kind of thing:

| Provider | What it is | Way in, as far as we know |
| --- | --- | --- |
| Hermes Agent (Nous Research) | Open-source (MIT) agent the person runs on their own server | The person's own endpoint |
| Claude Duet (Anthropic) | Always-on personal agent in its own app (research preview) | No third-party way in confirmed; Anthropic's developer API is the fallback |
| OpenAI dots | Always-on agents inside ChatGPT, each with connected apps | No third-party way in confirmed; OpenAI's API, or a connector if dots accept outside ones |
| Grok Bot (xAI) | Always-on "teammates" (beta) | Unconfirmed; known only from secondary reporting |

Product facts above come from press coverage, not vendor developer documentation. Each one must be checked against the vendor's own docs before its adapter is built.

## Decision
1. **One contract.** Add `AssistantProvider` to `packages/shared/src/contracts.ts`. Each provider is an adapter behind it, and Delegate's menu only picks one. Like `CalendarProvider`, the contract has no way to change the plan, the calendar or health data.

   ```ts
   export interface AssistantProvider {
     readonly id: 'hermes' | 'claude' | 'openai' | 'xai';
     readonly label: string;
     /** Signed in or configured, and consent recorded for this provider. */
     status(): Promise<'not_connected' | 'connected' | 'needs_consent' | 'unreachable'>;
     /** Sends one brief built by `outbound()`. Returns the provider's reference for it. */
     send(brief: OutboundBrief): Promise<{ ref: string }>;
     /** What came back, if anything. Never applied; it becomes a suggestion. */
     result(ref: string): Promise<AssistantResult | null>;
     /** Forget a brief on the provider's side where it allows that. */
     withdraw(ref: string): Promise<void>;
   }
   ```

2. **One exit point.** A pure function `outbound(handoff, task) → OutboundBrief` is the only code that builds what leaves the phone. It copies the task title and, only when the person ticked them in `Handoff.shares`, the notes and the deadline. `OutboundBrief` has no field that could hold a health sample, subjective report, capacity value, reason built from them, calendar event or location. Adapters accept only `OutboundBrief`.

3. **What comes back is a suggestion.** `AssistantResult` (a draft text, a file reference, or a proposed time) appears in the review row on Home and under "Waiting" on Due and waiting. Nothing changes until the person approves it, and approval goes through the existing `decide` path (rule 4). Every result shows why it exists: the brief it answers (rule 5).

4. **Acting stays with the person.** Tasks Delegate marks "You confirm" (book, order, pay, send, submit) can only be prepared. The final step happens in the provider's own app, or by the person in Parabolic; an adapter never asks a provider to pay, sign, send or delete.

5. **Order of work.** Hermes first: it is self-hosted, so no new company receives task content, and it can be tested end to end. Then providers with a confirmed developer API. A consumer agent (Duet, dots, Grok Bot) is added only after its vendor documents a way for third-party apps to reach it.

## Rules
- **Health data never leaves.** Enforced by the `OutboundBrief` type and by tests that build briefs from a store full of samples and check-ins and assert none of it appears, field by field and as a string search. A lint rule keeps provider modules from importing health, capacity or check-in code.
- **Consent per provider, before the first send.** One screen names the provider, says exactly which fields go (title, and notes or deadline only if chosen) and where they are processed. Recorded as a versioned `Consent` (privacy baseline). Revoking stops sending at once, withdraws open briefs where the provider allows it, and deletes stored keys.
- **Keys** (API keys, tokens, a Hermes address and secret) live only in `expo-secure-store`. They are never written to logs or exports.
- **No logging of content.** Briefs and results are never logged, sent to analytics or included in crash reports. Errors carry the provider id and status code only.
- **Self-hosted counts as a server.** A Hermes endpoint is treated like any third party for consent and logging, because the person's server may be shared, hosted or backed up elsewhere.
- **Off by default.** With no provider connected, Delegate behaves exactly as today.
- Every adapter is optional at runtime. A missing native module or an unreachable endpoint shows "not connected" and never crashes the app.

## Consequences
- New code: the contract, `outbound()`, one adapter per provider, a consent screen and a connection screen per provider.
- New dependencies are likely, at least a network client for streaming results. Each needs human review and an SDK-bundled version where one exists.
- Briefs and results become planning data (privacy baseline, "Planning" class): on-device, encrypted, and synced only under ADR 0002.
- The DPIA in the privacy baseline must cover sending task content to each provider, including where each processes data.

## Open questions for review
1. Which providers to support first, beyond Hermes.
2. Whether a self-hosted Hermes may receive notes by default, or must be opted into like the others. This draft says opted in.
3. Whether results may include files, and where they are stored.
4. Whether any provider may receive the person's free/busy times (not event titles) to propose a slot. This draft says no, because the engine already finds slots on the phone.
5. Retention: how long briefs and results are kept on the phone, and whether withdrawing is required before a provider is allowed.

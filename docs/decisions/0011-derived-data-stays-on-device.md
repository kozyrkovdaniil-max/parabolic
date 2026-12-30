# 0011: Health data and engine results stay on the phone, except to a server the person owns and has approved for it

- **Withdrawn 2026-12-30 (PAR-180), decided by Daniel:** no server receives anything from the app, so the exception for a person’s own server is gone from rule 7. Kept as history.
- Status: Accepted. Decision D2, made by Daniel on 2026-11-17. This wording, the rule 7 sentence and the consent text still need his read before merge (`docs/decisions/` and consent flows need human review).
- Date: 2026-11-17
- Narrows and makes testable: rule 7 in `AGENTS.md`, ADR 0006, ADR 0007 point 5.

## Context
ADR 0007 said nothing derived from health crosses the model port, and called any change a separate decision. Decision D2 asked whether the person's own Hermes may receive numbers the engine works out from health (capacity, the placed schedule), which PAR-154 needs.

## Decision
1. **The answer is no, by default and for every remote server.** Health samples, check-ins, calendar events, the placed schedule, and any number the engine works out from them are not sent to a model provider.
2. **One exception.** A server may receive engine results only when all of these hold:
   - the person connected it themselves;
   - the person has said the machine is their own (`ownership: 'user_owned'`); anything not declared is `remote`;
   - consent to send goal briefs to that address is recorded and not revoked;
   - a second, separate consent for that same address to receive engine results is recorded and not revoked.
   A missing answer to any of them is a no.
3. **What can go, when all four hold: two numbers.** Today's readiness (0 to 100) and the focus minutes that fit today, rounded (`EngineSummary`). Raw health samples, check-ins, calendar events and the placed schedule are never sent, to anyone: no type that holds them can reach the code that builds a request.
4. **Two checks, both in pure code.** `mayReceiveDerived` in `packages/agent/src/policy.ts` is the rule. `outbound`, the one place a request is built, applies it, so a caller cannot send engine results by passing them in. `runPlan` applies it again and removes engine results from a brief before the first call unless it was told the rule passed.
5. **The log names the field, never the values.** `run.started.fields` gains `engine` when it was sent.
6. **Nothing turns it on yet.** No screen lets a person declare a server their own or give the second consent, and no caller hands engine results to a request. Until that is designed and reviewed, every connected assistant is `remote` and receives the goal brief only.

## Consequences
- PAR-154 (engine results for the agent) stays blocked for remote servers for good. For a person's own server it is now possible in principle and needs: the "this is my own machine" declaration and the second consent on the Assistant screen (a consent flow, so reviewed), where the consent record is kept, and the caller that supplies the two numbers.
- "User-owned" is what the person declares. The app cannot verify who owns a machine; an HTTPS address is still required for every server.
- The app's delete does not reach what a server has already been sent. The consent text must say so.
- Tests: `packages/agent/test/derived.test.ts` (every combination of ownership and the two consents; the repair call; the log) and `apps/mobile/test/assistant.test.ts` (through the store and the real adapter on a fake `fetch`: a default address gets no engine data even when a caller supplies it; a remote server with the extra consent gets none; an owned server without it gets none; only an owned server with both consents gets the two numbers, and still nothing else about health).

# 0007: Planning calls a model through a stateless port; Hermes on the person's own machine is the first provider

- **Withdrawn 2026-12-30 (PAR-180), decided by Daniel:** the app no longer connects to any assistant. Kept as history.
- Status: Accepted (decision approved by Daniel on 2026-11-10; this wording still needs his read before merge)
- Date: 2026-11-10
- See also: ADR 0011 (2026-11-17, decision D2) settles what a person's own server may receive beyond the goal brief, and how that is enforced.

## Context
The first agent feature turns a stated goal into a list of tasks (design: `docs/superpowers/specs/2026-11-10-agent-layer-design.md`). ADR 0006 covers a different job, handing a brief to an outside assistant and reading a result later, and is still a draft.

The intended setup is Hermes Agent (Nous Research) running on a machine the person controls, such as a VPS, a homelab or a Mac at home, with the phone as the interface to it. Hermes is a Python server and cannot run on the phone.

## Decision
1. **Roles.** Hermes is the agent. It holds the model, its tools and any long-running work. The phone is its interface, and stays the authority for three things: health data, the schedule and approval. Nothing Hermes returns changes the plan until the person approves it on the phone.

2. **One port.** `ModelProvider` in `packages/agent/src/ports.ts` is the only way the app reaches a model. It is one request and one reply, with no state. It has no method that can read or change the plan, the calendar or health data. Errors are values and carry no content.

   ```ts
   export interface ModelProvider {
     readonly id: ProviderId; // 'openai_compatible' | 'anthropic' | 'scripted'
     readonly label: string;
     complete(req: ModelRequest, model: string, signal: AbortSignal): Promise<ModelResult>;
   }
   ```

3. **One adapter first.** `openai_compatible` takes a base URL and a key. It reaches Hermes through its OpenAI-compatible API, and reaches any other endpoint that speaks the same protocol. A direct Anthropic adapter comes second, and only if it is needed.

4. **No loop on the phone.** One run is at most two calls: the request, and one repair when the reply fails validation. Any tool use or multi-step work happens inside Hermes. The phone sees one reply and validates it as data.

5. **The rules of 0006 carry over unchanged.** One exit point (`packages/agent/src/outbound.ts` holds every function that builds an outgoing body), consent per provider before the first send, keys only in `expo-secure-store`, no content in logs, off by default, and a self-hosted endpoint counts as a server.

6. **0006 stays a draft for delegated work.** Its hand-off contract (`send`, `result`, `withdraw`) is the next contract after this one, with Hermes first, as 0006 already orders. Consumer assistants (Claude Duet, ChatGPT dots, Grok Bot) leave the Delegate menu until a vendor documents a way in.

## Consequences
- **Health-aware placement stays on the phone.** Hermes never receives capacity, check-ins, calendar events or the placed schedule, which is derived from health. Letting the person's own Hermes see them would be a change to rule 7 and is a separate decision.
- **Hermes remembers what it is sent.** Its own memory keeps the goal text. The app's export and delete do not reach it. The consent screen must say so.
- **The phone must reach the machine.** That means a private network (a tailnet) or HTTPS. Android blocks plain HTTP by default, and allowing it is native config that needs review, so HTTPS is the default.
- **Nothing arrives while the app is closed.** There is no push channel. A reply is read while the app is open.
- **Cost and model choice sit with Hermes.** The phone records usage when the endpoint reports it and cannot enforce a model.

## What was checked, and what was not
Checked on 2026-11-10 against the vendor's own page (`hermes-agent.nousresearch.com/docs/user-guide/features/api-server`), read through a page fetcher:
- The API server is off by default (`API_SERVER_ENABLED`), needs `API_SERVER_KEY` in every deployment, and listens on `127.0.0.1:8642` until the person changes `API_SERVER_HOST`.
- `POST /v1/chat/completions` takes a bearer key, `model`, `messages` and `stream`, and returns the usual `choices[0].message.content` with `usage.prompt_tokens` and `usage.completion_tokens`. `finish_reason` can be `error` or `cancelled`. `GET /v1/models` lists the profile, `hermes-agent` by default.
- Each request runs the full agent with its tools and memory, and a request with no session header is filed under a session derived from the system prompt and the first user message. So Hermes keeps what it is sent, which the connection screen says.
- `response_format`, `max_tokens` and `temperature` are not documented. The adapter sends no schema and relies on its own validation and the one repair call.
- The page says nothing about HTTPS. The API server speaks plain HTTP on its own machine; the person must put HTTPS in front of it (a reverse proxy, or their private network's HTTPS) because the app accepts `https://` addresses only.

Not checked: any of the above against a running instance, how long a plan request takes, what a missing or wrong key returns (the page does not say; the adapter treats 401 and 403 alike), and whether a certificate from a private authority is accepted by Android without native config. These need Daniel's Hermes and the Pixel.

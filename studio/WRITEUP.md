# Creative Agent Studio — Write-Up

## User problems
- First-time users don't know what to ask for.
- Generation takes time, and a silent screen looks broken.
- Generation costs money, and lost work means paying again.

## Version 1 (shipped)
Streaming chat, image and video results, questions and approvals,
image upload and URL, history with resume, cancel, spend limit, retry.

## Version 2 (in priority order)
1. Login: history follows you across devices.
2. Video upload: edit your own clips.
3. Model selection: trade quality against speed and cost.
4. Saved skills: repeat a recipe in one click.
5. Audio and 3D: more kinds of output.

## Trade-offs
`localStorage` over a database, to fit the time budget. The spend limit is per browser, so it is a reminder, not real protection.

## What I learned
[Add after live testing]

---

## Architecture

The application keeps all fal credentials and SDK calls on the Next.js server (`lib/fal.ts`) and treats the browser as a thin, resilient snapshot renderer. Every streaming endpoint (`/api/chat`, `/api/answer`, `/api/responses/[id]`) emits newline-delimited JSON (`application/x-ndjson`) where each line is a full `Snapshot` produced by `toSnapshot(r)` in `lib/snapshot.ts`.

## Key Design Decisions

1. **Explicit Snapshot Serialization (`toSnapshot`)**
   `AgentResponseView` exposes computed getters (`output_text`, `artifacts`, `pending_inputs`) that `JSON.stringify` drops. `toSnapshot` materializes these fields explicitly into a plain object so client components receive a consistent, typed `Snapshot`.

2. **Full-Snapshot Replacement**
   Because `fal.agent.stream` and `responses.stream` yield full snapshots rather than text deltas, the client replaces `turn.snapshot` on every line instead of appending text. This makes reconnection and resume after page reload idempotent.

3. **Idempotent Input Answering**
   When a turn enters `waiting_for_input`, the client generates a `crypto.randomUUID()` `idempotencyKey` and stores the pending submission `{ responseId, inputRequestId, answer, idempotencyKey }` on the turn. If `/api/answer` fails, clicking **Retry** resends the exact same `idempotencyKey` and payload so the server never double-submits an answer. Question cards auto-scroll into view (`block: "end"`) so the submit button is immediately reachable.

4. **Explicit Cancellation vs Stream Abort**
   Closing or aborting a browser `fetch` stream only stops local observation. Active cancellation calls `POST /api/responses/[id]/cancel` (`fal.agent.responses.cancel(id)`) first, then aborts the local `AbortController`.

5. **Local-First History & Auto-Resume**
   Conversations are saved to `localStorage` as soon as a turn starts and updated on every snapshot (so `snapshot.id` is persisted immediately). On mount or conversation switch, any turn still in `queued`, `running`, or `cancelling` automatically reconnects via `GET /api/responses/[id]`.

6. **Real Cost Tracking (`usage.cost`)**
   Per `AgentResponse` in the SDK, USD cost lives at `usage.cost` (`settled ?? reserved ?? estimated`). When cost is absent (such as unpriced responses or `MOCK_AGENT=1` runs flagged with `isMock: true`), the UI displays `cost unavailable` rather than `$0.00` and excludes mock runs from the browser spend limit.

7. **Passcode & Rate-Limit Guards (`lib/guard.ts`)**
   Every `/api/*` route checks `APP_PASSCODE` (via `x-app-passcode`) when configured, and `/api/chat`, `/api/answer`, and `/api/upload` enforce a per-IP sliding-window rate limit (`RATE_LIMIT_MAX`). On a `401`, the UI opens the passcode input in the header so users can authenticate and retry without losing their turn.

8. **Offline Mock Mode (`MOCK_AGENT=1`)**
   A server-side mock generator (`lib/mock.ts`) mirrors the `Snapshot` contract (`queued`, `running`, `waiting_for_input` clarification/approval, operation progress, SVG image artifact, cancellation, and `"fail"` error recovery), enabling full UI and route verification without spending fal credits.

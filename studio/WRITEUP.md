# Creative Agent Studio — Write-Up

## Version 1 (shipped)
Streaming chat (`application/x-ndjson`), image generation and editing, clarification questions and approvals, image upload and URL attach, conversation history with auto-resume, cancel, and idempotent retry.

## Version 2 (shipped)
Supabase email/password login, cross-device `conversations` table with Row-Level Security, server-only `response_owners` ownership checks, images-only model enforcement (`fal-ai/flux/schnell` pinned default), **Edit this** workflow, and **Before / After** toggle on edited results.

## User problems
- First-time users don't know what to ask for — solved with a sign-in before/after showcase and clickable image example prompts.
- Generation takes time, and a silent screen looks broken — solved with live status pills, operation progress bars, and auto-resume on reload.
- Iterating on an image shouldn't require re-uploading — solved with **Edit this** (attaches the result straight to the composer) and a **Before / After** toggle.

## Architecture & Key Decisions
1. **Server-only secrets & streaming**: `FAL_KEY` and `SUPABASE_SERVICE_ROLE_KEY` never leave the server. `/api/*` routes stream full `Snapshot` objects (`toSnapshot`) as NDJSON, and the client replaces turn state on every snapshot rather than appending text.
2. **Auth & strict ownership (`requireAuth` + `response_owners`)**: Every `/api/*` route verifies the Supabase Bearer JWT (`requireAuth`). `conversations` is protected by RLS (`auth.uid() = user_id`), while response ownership lives in a separate `response_owners` table with RLS enabled and no client policies—only the server reads/writes it via the service-role key before `retrieve`, `answer`, `cancel`, or continuing a `conversationId`.
3. **Images-only enforcement**: `POST /api/chat` pins `text-to-image` to `fal-ai/flux/schnell` (overridable only from the 4 allowed image models), prepends a server-side policy instruction (hidden from the chat bubble), returns a friendly note on video requests, and cancels any operation whose model name is outside the 6 allowed image/edit models.
4. **Idempotent answering & cancellation**: Pending answers carry a `crypto.randomUUID()` `idempotencyKey` reused on retry. Cancelling calls `fal.agent.responses.cancel(id)` on the server before aborting the local stream.

## Trade-offs
- `response_owners` uses a server-side service-role lookup so a user cannot spoof ownership by writing another user's `response_id` into their own `conversations` JSON.
- Image-only enforcement cancels disallowed operations during streaming, which protects the key but assumes the agent emits `fal.operation` items before completing.

## What I learned
[Add after live testing]

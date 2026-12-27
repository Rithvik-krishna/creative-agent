# Retake

An authenticated Next.js (App Router) + TypeScript image-creation and photo-editing studio powered by `@fal-ai/client@1.11.0-alpha.4` and Supabase.

**Live demo:** [https://retake-agent.vercel.app](https://retake-agent.vercel.app) — sign-ups are disabled. Login details are shared in the submission email.

**Demo video:** [retake trailer.mp4](studio/public/examples/retake%20trailer.mp4) ([watch on Vercel](https://retake-agent.vercel.app/examples/retake%20trailer.mp4))

## Version 1 (shipped)
- **Supabase login & cross-device history**: Email/password sign-in, `conversations` table with Row-Level Security (`auth.uid() = user_id`), URL-synced chats (`/?chat=<id>` with Back/Forward support), and server-only `response_owners` verification (`SUPABASE_SERVICE_ROLE_KEY`) on every API route
- **Streaming image generation & editing**: Full-snapshot NDJSON streaming (`application/x-ndjson`), `4:3` animated generating panel with elapsed seconds and indeterminate sweep, lightbox preview, and direct Blob download
- **Images-only model policy**: Image picker limited to `fal-ai/flux/schnell` (default), `fal-ai/flux/dev`, `google/nano-banana-2.1`, and `openai/gpt-image-2` (plus `google/nano-banana-2.1/edit` and `openai/gpt-image-2/edit` for edits), with server-side operation allowlist enforcement and a friendly note on video requests
- **Iterate & compare**: **Edit this** button and context-aware `Try:` edit suggestions under finished images, **Before / After** drag slider (or side-by-side uncropped view when aspect ratios differ), direct download, copy image link, and bookmarked saved prompts (this browser only)
- **Questions, approvals & resilience**: Interactive clarifications (`multiple`, `allow_text`) and approvals (`accepted_answers`), image upload (`fal.storage.upload`, PNG/JPEG/WebP/GIF ≤ 10 MB), URL attach, cancel, idempotent retry (`idempotencyKey`), dark/light theme toggle, offline mock mode (`MOCK_AGENT=1`), and per-IP rate limiting

## Version 2 (not built yet)
- **Video generation and upload**: creators need motion (our key has no video models)
- **Cost shown before generating**: users know the price before paying
- **Saved skills**: repeat a favourite look in one click
- **Shareable result links**: send work to a client without downloading
- **Audio and 3D**: more formats in the same chat

## Setup

1. Install dependencies:
   ```bash
   cd studio
   npm install
   ```
2. Run [`studio/supabase/schema.sql`](./studio/supabase/schema.sql) in your Supabase SQL Editor to create `conversations` (RLS enabled) and `response_owners` (RLS enabled, no client policies).
3. Create `studio/.env.local` (see [`studio/.env.example`](./studio/.env.example)):
   ```env
   FAL_KEY=your_fal_api_key
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```
   Optional environment variables:
   - `MOCK_AGENT=1` — stream mock responses without calling fal
   - `APP_PASSCODE` — require an `x-app-passcode` header if set (leave unset for normal login)
   - `RATE_LIMIT_MAX=30` — max requests per 10-minute window per IP on `/api/chat`, `/api/answer`, `/api/upload`, and `/api/skills`
4. Create a user account in Supabase (sign-up is disabled in the UI):
   - In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
   - Enter the reviewer email and password (auto-confirmed) and share those credentials.
5. Start the dev server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

## Deploying (Vercel)

1. Import the repository in Vercel and set **Root Directory** to `studio`.
2. Add the environment variables: `FAL_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (and `RATE_LIMIT_MAX` if you want to override `30`).
3. Streaming routes (`/api/chat`, `/api/answer`, `/api/responses/[id]`) export `maxDuration = 300` so long generations aren't cut off.

## Architecture & API Routes

- **Server-only secrets & snapshots**: `FAL_KEY` and `SUPABASE_SERVICE_ROLE_KEY` stay on the server. `toSnapshot()` in [`studio/lib/snapshot.ts`](./studio/lib/snapshot.ts) materializes `AgentResponseView` getters into plain JSON streamed as NDJSON; the client replaces turn state on each snapshot rather than appending text.
- **Auth & response ownership**: Every `/api/*` route verifies the Supabase Bearer JWT via `requireAuth()`. `conversations` is protected by RLS (`auth.uid() = user_id`), while `response_owners` has RLS enabled with no client policies and is queried/written only by the server via `SUPABASE_SERVICE_ROLE_KEY` before `retrieve`, `answer`, `cancel`, or continuing a `conversationId`.
- **Images-only enforcement**: `POST /api/chat` defaults `text-to-image` to `fal-ai/flux/schnell` (or the user's selected allowed image model), prepends a preference note (`MODEL_POLICY_INSTRUCTION`), returns a friendly message on video requests, and cancels any operation whose model is outside the 6 allowed image/edit models.

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/chat` | `POST` | Starts an image turn (`fal.agent.stream`), registers `response_id` ownership, enforces allowed models, and streams NDJSON snapshots. |
| `/api/answer` | `POST` | Verifies response ownership, submits an answer (`responses.answer` with `idempotencyKey`), and streams `responses.stream(id)`. |
| `/api/responses/[id]` | `GET` | Verifies response ownership, retrieves the snapshot, and resumes streaming if unfinished. |
| `/api/responses/[id]/cancel` | `POST` | Verifies response ownership and cancels the active response (`responses.cancel`). |
| `/api/upload` | `POST` | Validates image type/size and uploads via `fal.storage.upload`. |
| `/api/models` | `GET` | Returns the 4 allowed `text-to-image` models. |
| `/api/conversations` | `GET`, `POST` | Lists and upserts the signed-in user's conversations under RLS, preserving client `updatedAt`. |
| `/api/conversations/[id]` | `DELETE` | Deletes a conversation owned by the signed-in user. |

See [`studio/WRITEUP.md`](./studio/WRITEUP.md) for the product write-up.

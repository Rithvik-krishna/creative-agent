# Retake

An authenticated Next.js (App Router) + TypeScript image-creation and photo-editing studio powered by `@fal-ai/client@1.11.0-alpha.4` and Supabase.

**Live demo:** [https://retake-agent.vercel.app](https://retake-agent.vercel.app) — sign-ups are disabled. Login details are shared in the submission email.

**Demo video:** [retake trailer.mp4](public/examples/retake%20trailer.mp4) ([watch on Vercel](https://retake-agent.vercel.app/examples/retake%20trailer.mp4))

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
2. Run [`supabase/schema.sql`](./supabase/schema.sql) in your Supabase SQL Editor to create `conversations` (RLS enabled) and `response_owners` (RLS enabled, no client policies).
3. Create `studio/.env.local` (see [`.env.example`](./.env.example)):
   ```env
   FAL_KEY=your_fal_api_key
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```
   Optional: `MOCK_AGENT=1`, `APP_PASSCODE` (leave unset for normal login), `RATE_LIMIT_MAX=30`.
4. Create the reviewer account in Supabase (sign-up is disabled in the UI):
   - Go to **Authentication → Users → Add user → Create new user** and enter an email and password.
5. Run `npm run dev` and open `http://localhost:3000`.

## Deploying (Vercel)

- Set **Root Directory** to `studio`.
- Set `FAL_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- Streaming routes (`/api/chat`, `/api/answer`, `/api/responses/[id]`) export `maxDuration = 300`.

See [`WRITEUP.md`](./WRITEUP.md) for the product write-up.

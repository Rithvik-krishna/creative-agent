# Creative Agent Studio

An authenticated Next.js (App Router) + TypeScript image-creation and photo-editing studio powered by `@fal-ai/client@1.11.0-alpha.4` and Supabase.

## Version 1 (shipped)
- Streaming chat with full-snapshot replacement (`application/x-ndjson`)
- Image generation and editing (`Image 1`, `Image 2`, lightbox preview, download)
- Interactive clarification questions (`multiple`, `allow_text`) and approvals (`accepted_answers`)
- Image upload (`fal.storage.upload`, PNG/JPEG/WebP/GIF ≤ 10 MB) and URL attach
- Conversation history with auto-resume on reload, cancel, and idempotent retry
- Offline mock mode (`MOCK_AGENT=1`) and per-IP rate limiting

## Version 2 (shipped)
- **Supabase login & cross-device history**: Email/password sign-in, `conversations` table with Row-Level Security (`auth.uid() = user_id`), and server-only `response_owners` verification (`SUPABASE_SERVICE_ROLE_KEY`) on every API route
- **Images-only model policy**: Image model picker limited to `fal-ai/flux/schnell` (pinned default), `fal-ai/flux/dev`, `google/nano-banana-2.1`, and `openai/gpt-image-2` (plus `google/nano-banana-2.1/edit` and `openai/gpt-image-2/edit` for edits), with server-side operation allowlist enforcement and a friendly note on video requests
- **Iterate & compare**: **Edit this** button on every generated image and a **Before / After** toggle on edited results

## Setup

1. Install dependencies:
   ```bash
   cd studio
   npm install
   ```
2. Run [`supabase/schema.sql`](./supabase/schema.sql) in your Supabase SQL Editor.
3. Create `studio/.env.local` (see [`.env.example`](./.env.example)):
   ```env
   FAL_KEY=your_fal_api_key
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```
4. Run `npm run dev` and open `http://localhost:3000`.
5. Run `npm run build` for a production build.

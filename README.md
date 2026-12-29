<p align="center">
  <img src="studio/public/examples/retake-banner.gif" alt="Retake. Describe it. Then say what to change." width="100%" />
</p>

<p align="center">
  <a href="https://retake-agent.vercel.app"><img src="https://img.shields.io/badge/LIVE%20DEMO-OPEN-1F4BFF?style=for-the-badge" alt="Live Demo" /></a>
  <img src="https://img.shields.io/badge/FAL-AGENT%20SDK-0F172A?style=for-the-badge" alt="fal Agent SDK" />
  <img src="https://img.shields.io/badge/NEXT.JS-APP%20ROUTER-1E293B?style=for-the-badge" alt="Next.js App Router" />
  <img src="https://img.shields.io/badge/SUPABASE-AUTH%20%2B%20RLS-166534?style=for-the-badge" alt="Supabase Auth and RLS" />
  <img src="https://img.shields.io/badge/MODELS-FLUX%20%C2%B7%20NANO%202.1%20%C2%B7%20GPT--IMAGE-172554?style=for-the-badge" alt="Allowed Image Models" />
</p>

<p align="center">
  <a href="https://retake-agent.vercel.app"><strong>Live demo</strong></a> &nbsp;·&nbsp;
  <a href="https://www.loom.com/share/630a45b8590b49008fcc338244585b82"><strong>Demo video (Loom)</strong></a> &nbsp;·&nbsp;
  <a href="https://retake-agent.vercel.app/examples/retake%20trailer.mp4"><strong>Watch trailer</strong></a> &nbsp;·&nbsp;
  <a href="#run-it"><strong>Run it</strong></a> &nbsp;·&nbsp;
  <a href="#how-it-works"><strong>How it works</strong></a>
</p>

<p align="center">
  <a href="https://retake-agent.vercel.app/examples/retake%20trailer.mp4">
    <img src="studio/public/examples/trailer-preview.webp" alt="Retake demo trailer preview" width="760" />
  </a>
  <br />
  <sub>The preview above is silent. Click it to play the full 35-second trailer with sound. · Sign-ups are disabled on the live app; login details are shared in the submission email.</sub>
  <br />
  <a href="https://www.loom.com/share/630a45b8590b49008fcc338244585b82"><strong>Watch full walkthrough (Loom)</strong></a> &nbsp;·&nbsp;
  <a href="https://retake-agent.vercel.app/examples/retake%20trailer.mp4"><strong>Watch the trailer with sound (MP4, 35 s)</strong></a>
</p>

## What is Retake
- **Describe an image, or upload a photo and say what to change.** Built on `@fal-ai/client@1.11.0-alpha.4` and Next.js App Router with `FAL_KEY` kept strictly on the server.
- **Iterate in the same thread.** Click **Edit this** or a context-aware `Try:` suggestion under any result, then drag the **Before / After** slider to compare.
- **Never lose work on refresh.** Every response streams full NDJSON snapshots, persists to Supabase under Row-Level Security, and resumes automatically via `/?chat=<id>`.
- **Images-only guardrails.** Defaults `text-to-image` to `fal-ai/flux/schnell`, lets you switch between four allowed image models, and enforces the allowlist server-side.

## Version 1 (shipped)

|  |  |  |
| --- | --- | --- |
| **Streaming chat & resume** Full-snapshot NDJSON streaming (`application/x-ndjson`), `4:3` generating panel with persisted timer, auto-reconnect, and cancel. | **Edit this & Before/After** One-click **Edit this**, context-aware `Try:` links, drag slider when aspect ratios match, and uncropped side-by-side view when they differ. | **Questions & approvals** Interactive clarification cards honouring `multiple`, `allow_text`, and `accepted_answers`, with `idempotencyKey` retries. |
| **Image upload & URL attach** Upload PNG/JPEG/WebP/GIF (≤ 10 MB) via `fal.storage.upload`, paste an image URL, download directly, or copy image link. | **Images-only model policy** Picker for `fal-ai/flux/schnell`, `fal-ai/flux/dev`, `google/nano-banana-2.1`, `openai/gpt-image-2` (plus `/edit`), enforced on the server. | **Supabase auth & RLS** Email/password login, cross-device `conversations` under RLS, URL-synced `/?chat=<id>`, and server-only `response_owners` checks. |
| **Examples & saved prompts** Real before/after sign-in showcase, clickable starter prompts (auto-opening file picker for photo edits), and bookmarked prompts (`localStorage`). | **Dark & light theme** Sun/moon theme toggle, responsive layout down to `390px`, keyboard focus rings, and touch-friendly controls. | **Rate limits & mock mode** Per-IP rate limiting in `lib/guard.ts`, friendly video-request guard in `lib/policy.ts`, and `MOCK_AGENT=1` offline testing. |

## Version 2 (not built yet)
- **Video generation and upload**: creators need motion (our key has no video models)
- **Cost shown before generating**: users know the price before paying
- **Saved skills**: repeat a favourite look in one click
- **Shareable result links**: send work to a client without downloading
- **Audio and 3D**: more formats in the same chat

## How it works

**One turn end to end:**

```mermaid
sequenceDiagram
  participant U as Browser (React)
  participant N as Next.js /api/*
  participant S as Supabase (Auth + RLS)
  participant F as fal Agent SDK
  U->>N: POST /api/chat (Bearer JWT, prompt, attachments)
  N->>S: requireAuth() + verifyConversationOwnership()
  alt video requested
    N-->>U: NDJSON friendly images-only message
  else image request
    N->>F: fal.agent.stream(input, model overrides)
    F-->>N: AgentResponseView chunks
    N->>S: registerResponseOwnership(response_id, user_id)
    N->>N: inspectSnapshotOperations() allowlist check
    N-->>U: NDJSON full Snapshot (replace turn state)
  end
  U->>S: POST /api/conversations (save turns + startedAt)
```

**Architecture & API routes**

| Route | Method | What it does |
| --- | --- | --- |
| `/api/chat` | `POST` | Validates prompt/attachments, checks conversation ownership, registers `response_owners`, enforces allowed image models, and streams NDJSON snapshots. |
| `/api/answer` | `POST` | Verifies response ownership, submits `responses.answer` with `idempotencyKey`, and streams `responses.stream(id)`. |
| `/api/responses/[id]` | `GET` | Verifies response ownership, fetches the snapshot, and resumes streaming if unfinished. |
| `/api/responses/[id]/cancel` | `POST` | Verifies response ownership and cancels the active run (`responses.cancel`). |
| `/api/upload` | `POST` | Validates image MIME type and size (≤ 10 MB) and uploads via `fal.storage.upload`. |
| `/api/models` | `GET` | Lists the 4 allowed `text-to-image` models. |
| `/api/conversations` | `GET`, `POST` | Lists and upserts the signed-in user's conversations under RLS, preserving `updatedAt`. |
| `/api/conversations/[id]` | `DELETE` | Deletes a conversation owned by the signed-in user. |

## Run it

1. **Prerequisites:** Node `22.22+`, a Supabase project, and a `FAL_KEY` with `AGENT` permissions (or `MOCK_AGENT=1` for offline mode).
2. **Clone and install:**
   ```bash
   git clone https://github.com/Rithvik-krishna/creative-agent.git
   cd creative-agent/studio
   npm install
   ```
3. **Create the Supabase tables:**
   Run [`studio/supabase/schema.sql`](./studio/supabase/schema.sql) in the Supabase SQL Editor to create `conversations` (RLS enabled) and `response_owners` (RLS enabled, server-only via service role).
4. **Create `studio/.env.local`** (see [`studio/.env.example`](./studio/.env.example)):
   ```env
   FAL_KEY=your_fal_api_key
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```
5. **Create a user account in Supabase** (sign-up is disabled in the UI):
   In Supabase Dashboard → **Authentication → Users → Add user → Create new user** (auto-confirmed).
6. **Start the app** (on `http://localhost:3000`):
   ```bash
   npm run dev
   ```

**Environment variables** (names only, see [`studio/.env.example`](./studio/.env.example))

| Group | Variables |
| --- | --- |
| Required | `FAL_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Optional | `MOCK_AGENT` (`1` for offline mock snapshots), `APP_PASSCODE` (extra `x-app-passcode` header guard), `RATE_LIMIT_MAX` (default `30` per 10-minute window per IP) |

**Troubleshooting**

| Problem | Fix |
| --- | --- |
| `403 Account is locked` | Top up credits or unlock billing on `fal.ai/dashboard`, or rotate `FAL_KEY` |
| `403 This API key requires the AGENT preset permissions` | Create a fal API key with `AGENT` permissions, or test locally with `MOCK_AGENT=1` |
| Long run cut off before finishing | `maxDuration = 300` is set on streaming routes; UI auto-reconnects via `GET /api/responses/[id]` |
| Cannot sign up in the UI | Sign-ups are intentionally disabled; create users in the Supabase Dashboard |

## Deploy

- **Vercel** with **Root Directory** set to `studio` (`export const maxDuration = 300` on `/api/chat`, `/api/answer`, and `/api/responses/[id]`).
- Add `FAL_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in Vercel Project Settings → Environment Variables.
- **Live deployment:** [https://retake-agent.vercel.app](https://retake-agent.vercel.app)

## Tests

```bash
cd studio
npm run build                                        # TypeScript + production build check
node --experimental-strip-types scripts/test-policy.mjs  # video-request policy unit tests
```

---

**Retake** · Built on `@fal-ai/client` and Next.js App Router · Product write-up: [`studio/WRITEUP.md`](./studio/WRITEUP.md)

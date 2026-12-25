# Creative Agent Studio

A Next.js (App Router) + TypeScript creative agent chat app built on `@fal-ai/client@1.11.0-alpha.4`.

`FAL_KEY` stays strictly on the server. The browser talks only to Next.js `/api/*` routes, which stream newline-delimited JSON (`application/x-ndjson`) snapshots from the fal Agent SDK.

## Setup

1. Install dependencies:
   ```bash
   cd studio
   npm install
   ```
2. Create `studio/.env.local` (see [.env.example](.env.example)):
   ```env
   FAL_KEY=your_fal_api_key_with_agent_permissions
   ```
   Optional environment variables:
   ```env
   # Run offline without calling fal or spending credits
   MOCK_AGENT=1

   # Protect all /api/* routes with a shared passcode (sent via x-app-passcode)
   APP_PASSCODE=your_passcode

   # Max requests per 10-minute window per IP on /api/chat, /api/answer, and /api/upload (default: 30)
   RATE_LIMIT_MAX=30
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
4. Production build:
   ```bash
   npm run build
   npm run start
   ```

## API Routes

| Route | Method | Guards | Purpose |
| --- | --- | --- | --- |
| `/api/chat` | `POST` | `APP_PASSCODE` + Rate limit | Starts a turn (`fal.agent.stream`) with optional image attachments and streams full `Snapshot` objects as NDJSON. |
| `/api/answer` | `POST` | `APP_PASSCODE` + Rate limit | Submits a clarification or approval (`fal.agent.responses.answer` with `idempotencyKey`), then streams `fal.agent.responses.stream(id)`. |
| `/api/responses/[id]` | `GET` | `APP_PASSCODE` | Retrieves a response (`responses.retrieve`) and resumes streaming if unfinished (`queued`, `running`, `cancelling`). |
| `/api/responses/[id]/cancel` | `POST` | `APP_PASSCODE` | Cancels an active response (`responses.cancel`). |
| `/api/upload` | `POST` | `APP_PASSCODE` + Rate limit | Validates image type (`PNG`, `JPEG`, `WebP`, `GIF`) and size (≤ 10 MB), then uploads via `fal.storage.upload`. |

## Features (V1)

- **Live Thread UI**: Multi-turn conversation thread, friendly status pills (`Queued`, `Generating…`, `Needs your input`, `Done`, `Failed`, `Cancelled`), operation progress bars, image lightbox, video/audio/file cards, and clickable example prompts.
- **Clarifications & Approvals**: Honours `multiple` (checkbox vs radio) and `allow_text` on clarification questions, requires every question to be answered, auto-scrolls the card so **Submit answer** is visible, and shows only `accepted_answers` on approvals. Reuses the same `idempotencyKey` and body when retrying a failed answer.
- **Image Upload & URL Attach**: Upload images via `/api/upload` or attach `http(s)://` image URLs from a two-row composer, sent as `[{ role: "user", content: [{ type: "input_text" }, { type: "input_image", image_url }] }]`.
- **History & Resume**: Persists conversations in `localStorage` (`creative-agent:conversations:v1`), saves response IDs as soon as they arrive, and automatically resumes unfinished responses on page reload or conversation switch.
- **Spend Tracking & Passcode Guard**: Reads real USD cost from `AgentResponse.usage.cost` (`settled ?? reserved ?? estimated`), displays `cost unavailable` when absent (and never counts mock runs), enforces a configurable browser spend limit (default `$5.00`), and supports `APP_PASSCODE` from the header **Passcode** pill (or automatically on a `401` response).

## Known Risks & V2

- `@fal-ai/client` is pinned at `1.11.0-alpha.4`.
- `localStorage` history is per browser, and hosted media URLs can expire.
- Deployment host must support long-lived streaming responses.
- Enable `APP_PASSCODE` before exposing a public URL so visitors cannot spend your fal credits.
- **V2**: Login, model selection, video upload, saved skills, audio/3D workflows.

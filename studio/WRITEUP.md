# Retake — Write-Up

## User problems
- First-time users don't know what to ask for, especially when starting from a blank prompt.
- Image generation takes time, and a silent or frozen screen looks broken.
- Iterating on a result shouldn't force users to download and re-upload every image.
- Refreshing the page or switching devices shouldn't lose active runs or past work.

## Features chosen and why
- **Examples & "Or try one of these"**: Real before/after showcase on sign-in plus clickable image and photo-edit prompts (which open the file picker when a photo is required) solve the blank-page problem.
- **Calm generating state & auto-resume**: A `4:3` animated logo panel with an indeterminate sweep bar and elapsed-seconds timer (plus `"Still working..."` after `45s`) reassures users during generation, while `/?chat=<id>` URLs and `GET /api/responses/[id]` resume unfinished runs after a reload.
- **Edit this, quick chips & Before/After**: One-click **Edit this** and follow-up chips (`Change background`, `Warmer light`, `Make it 4:3`) keep iteration inside the thread. Edited results show a **Before / After** drag slider when aspect ratios match (within `0.05`) and fall back to a top-aligned, uncropped side-by-side view when they differ.
- **Supabase auth & strict ownership**: Keeps history across devices under RLS (`conversations`), while a server-only `response_owners` table blocks one user from retrieving, answering, cancelling, or continuing another user's response.

## Version 1
- Email/password login via Supabase and cross-device chat history (`/?chat=<id>`)
- Streaming image generation and editing (`fal-ai/flux/schnell` default, plus `fal-ai/flux/dev`, `google/nano-banana-2.1`, `openai/gpt-image-2`, and their `/edit` variants)
- Interactive clarification questions (`multiple`, `allow_text`) and approvals
- Image upload and URL attach, **Edit this**, quick edit chips, **Before / After** slider or side-by-side comparison, direct download, copy image link, saved prompts (this browser only), cancel, and retry
- Dark/light theme toggle, offline mock mode (`MOCK_AGENT=1`), and per-IP rate limiting

## Version 2
- **Video generation and upload**: creators need motion (our key has no video models)
- **Cost shown before generating**: users know the price before paying
- **Saved skills**: repeat a favourite look in one click
- **Shareable result links**: send work to a client without downloading
- **Audio and 3D**: more formats in the same chat

## Trade-offs
- **Separate `response_owners` table over storing `response_id` inside `conversations`**: Prevents a user from spoofing ownership by writing someone else's `response_id` into their own `conversations` JSON, at the cost of one extra service-role lookup per `retrieve`/`answer`/`cancel`.
- **Stream-time model enforcement**: Cancelling a disallowed operation during streaming protects the image-only key without needing a custom fal proxy, assuming the agent emits `fal.operation` events before completing.
- **In-memory rate limiting**: Simple per-IP buckets in `lib/guard.ts` require no Redis in V1, but reset across serverless cold starts.

## What I learned
The agent picks its own models and writes its own replies, so prompt instructions alone weren't enough—I had to enforce model and policy checks on the server. Live testing also surfaced issues that mock mode hid: video requests slipping past keyword filters, the elapsed timer resetting on refresh, and a Before/After slider that cropped and misled whenever an edit changed the image's aspect ratio.

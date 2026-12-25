# Technical plan
Next.js (App Router) + TypeScript. One app: the server holds FAL_KEY; the browser reads newline-delimited JSON snapshots.

Browser -> /api/* -> fal Agent SDK

## Routes
- POST /api/chat: new turn (done)
- POST /api/answer: responses.answer, then responses.stream on the same response ID
- GET /api/responses/[id]: resume after refresh
- POST /api/responses/[id]/cancel
- POST /api/upload: fal.storage.upload, type and size checked

## State
localStorage: conversations [{id, title, updatedAt, turns:[{prompt, attachments, snapshot}]}]. No database in V1.

## Order (time boxes, about 12 h)
1. Run scaffold with a real key (1 h)
2. Thread UI, progress and media cards (3 h)
3. Questions and approvals (2 h)
4. Upload and URL attach (2 h)
5. History and resume (2 h)
6. Errors, example prompts, spend limit, README, write-up (2 h)

## Version 2
Login, model selection, video upload, saved skills, audio/3D.

## Risks
- Alpha SDK: keep version pinned.
- Public link spends your credit: add a passcode and rate limit before deploying.
- localStorage history is per browser, and media URLs can expire.
- Host must allow long streaming requests.

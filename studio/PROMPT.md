Read PLAN.md and the existing code first. We are building a creative agent chat app on @fal-ai/client@1.11.0-alpha.4.

Rules:
- Do not guess SDK methods. Check node_modules/@fal-ai/client/src/agent/*.d.ts and https://fal.ai/docs/documentation/agent/sdk
- FAL_KEY stays server-side. Keep the SDK version pinned.
- stream() yields full snapshots: replace state, never append text.
- Closing a stream does not cancel the task; use responses.cancel.
- Answering uses the same response ID, then responses.stream(id). Send an idempotencyKey; reuse it with the same body on retry.
- No database, auth or UI library.

Work through PLAN.md's order, one step at a time. After each step: run `npm run build`, tell me how to test it, explain the code in plain words, and wait for my OK.

Details:
- Questions: honour `multiple` and `allow_text`; answer every question once. Approvals: show only accepted_answers.
- Attachments: input is [{role:"user", content:[{type:"input_text"}, {type:"input_image", image_url}]}].
- History: save the response ID as soon as it arrives; resume unfinished ones on reload.
- Every failure shows a readable message and a way to retry.

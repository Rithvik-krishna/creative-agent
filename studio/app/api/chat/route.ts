import type { AgentInputContent, AgentRequest } from "@fal-ai/client";
import { fal } from "@/lib/fal";
import { toSnapshot } from "@/lib/snapshot";
import { formatAgentError } from "@/lib/errors";
import { isMockMode, mockChatStream } from "@/lib/mock";
import { checkRequestGuard } from "@/lib/guard";

type AttachmentPayload = { url: string };

function isValidImageUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url.trim()) return false;
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    (isMockMode() && url.startsWith("data:image/"))
  );
}

export async function POST(req: Request) {
  const blocked = checkRequestGuard(req);
  if (blocked) return blocked;

  const { message, conversationId, attachments } = await req.json();
  if (typeof message !== "string" || !message.trim() || message.length > 4000) {
    return Response.json({ error: "Enter a message under 4000 characters." }, { status: 400 });
  }

  let validAttachments: AttachmentPayload[] = [];
  if (attachments !== undefined) {
    if (!Array.isArray(attachments) || attachments.length > 6) {
      return Response.json({ error: "Up to 6 image attachments are allowed." }, { status: 400 });
    }
    for (const item of attachments) {
      if (!item || typeof item !== "object" || !isValidImageUrl((item as AttachmentPayload).url)) {
        return Response.json({ error: "Each attachment must have a valid image URL." }, { status: 400 });
      }
      validAttachments.push({ url: (item as AttachmentPayload).url });
    }
  }

  if (!isMockMode() && !process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  const input: AgentRequest["input"] =
    validAttachments.length > 0
      ? [
          {
            role: "user",
            content: [
              { type: "input_text", text: message },
              ...validAttachments.map(
                (a): AgentInputContent => ({ type: "input_image", image_url: a.url })
              ),
            ],
          },
        ]
      : message;

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(c) {
      const send = (d: unknown) => c.enqueue(enc.encode(JSON.stringify(d) + "\n"));
      try {
        if (isMockMode()) {
          for await (const snap of mockChatStream(message, conversationId)) {
            send(snap);
          }
        } else {
          const stream = fal.agent.stream({
            input,
            ...(conversationId ? { conversation: conversationId } : {}),
            fal: { on_ambiguity: "ask" },
          });
          for await (const r of stream) send(toSnapshot(r));
        }
      } catch (e) {
        console.error(e);
        send({ error: { message: formatAgentError(e) } });
      }
      try {
        c.close();
      } catch {}
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache" },
  });
}

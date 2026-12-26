import type {
  AgentGenerationSettingsOverrides,
  AgentInputContent,
  AgentRequest,
} from "@fal-ai/client";
import { fal } from "@/lib/fal";
import { toSnapshot } from "@/lib/snapshot";
import { formatAgentError } from "@/lib/errors";
import { isMockMode, mockChatStream } from "@/lib/mock";
import { checkRequestGuard } from "@/lib/guard";
import { registerResponseOwnership, requireAuth, verifyConversationOwnership } from "@/lib/supabase";
import {
  inspectSnapshotOperations,
  isVideoRequest,
  MODEL_POLICY_INSTRUCTION,
  PINNED_TEXT_TO_IMAGE_MODEL,
  VIDEO_NOT_SUPPORTED_MESSAGE,
} from "@/lib/policy";

type AttachmentPayload = {
  url: string;
  mimeType?: string;
  kind?: "image" | "video";
};
type ModelsPayload = { image?: string; video?: string };

function isValidAttachmentUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url.trim()) return false;
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    (isMockMode() && (url.startsWith("data:image/") || url.startsWith("data:video/")))
  );
}

function isVideoAttachment(att: AttachmentPayload): boolean {
  if (att.kind === "video") return true;
  if (att.mimeType === "video/mp4" || att.mimeType === "video/webm") return true;
  return /\.(mp4|webm)(\?.*)?$/i.test(att.url);
}

function buildModelOverrides(
  models: unknown
): AgentGenerationSettingsOverrides | undefined {
  if (!models || typeof models !== "object") return undefined;
  const m = models as ModelsPayload;
  const groups: NonNullable<AgentGenerationSettingsOverrides["groups"]> = {};

  if (typeof m.image === "string" && m.image.trim()) {
    groups["text-to-image"] = { model: m.image.trim() };
  }

  return Object.keys(groups).length > 0 ? { groups } : undefined;
}

export const maxDuration = 300;

export async function POST(req: Request) {
  const blocked = checkRequestGuard(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { message, conversationId, attachments, models, skills } =
    await req.json();
  if (typeof message !== "string" || !message.trim() || message.length > 4000) {
    return Response.json({ error: "Enter a message under 4000 characters." }, { status: 400 });
  }

  let validConversationId: string | undefined;
  if (conversationId !== undefined && conversationId !== null) {
    if (typeof conversationId !== "string") {
      return Response.json(
        { error: "Couldn't continue this chat session. Please start a new chat and try again." },
        { status: 400 }
      );
    }
    const trimmed = conversationId.trim();
    if (trimmed) {
      const forbidden = await verifyConversationOwnership(authRes.auth, trimmed);
      if (forbidden) return forbidden;
      validConversationId = trimmed;
    }
  }

  let validSkills: string[] = [];
  if (skills !== undefined) {
    if (!Array.isArray(skills) || skills.length > 10) {
      return Response.json({ error: "Up to 10 skills can be activated at once." }, { status: 400 });
    }
    for (const s of skills) {
      if (typeof s !== "string" || !s.trim()) {
        return Response.json({ error: "Each skill name must be a non-empty string." }, { status: 400 });
      }
      validSkills.push(s.trim());
    }
  }

  let validAttachments: AttachmentPayload[] = [];
  if (attachments !== undefined) {
    if (!Array.isArray(attachments) || attachments.length > 6) {
      return Response.json({ error: "Up to 6 attachments are allowed." }, { status: 400 });
    }
    for (const item of attachments) {
      if (!item || typeof item !== "object" || !isValidAttachmentUrl((item as AttachmentPayload).url)) {
        return Response.json({ error: "Each attachment must have a valid media URL." }, { status: 400 });
      }
      const att = item as AttachmentPayload;
      validAttachments.push({
        url: att.url,
        ...(typeof att.mimeType === "string" ? { mimeType: att.mimeType } : {}),
        ...(att.kind === "image" || att.kind === "video" ? { kind: att.kind } : {}),
      });
    }
  }

  if (!isMockMode() && !process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  const generationOverrides = buildModelOverrides(models);
  // Keep the policy instruction server-side so it never appears in the user's visible chat bubble.
  const promptWithPolicy = `${MODEL_POLICY_INSTRUCTION}\n\n${message}`;

  const input: AgentRequest["input"] =
    validAttachments.length > 0
      ? [
          {
            role: "user",
            content: [
              { type: "input_text", text: promptWithPolicy },
              ...validAttachments.map((a): AgentInputContent =>
                isVideoAttachment(a)
                  ? {
                      type: "input_file",
                      file_url: a.url,
                      ...(a.mimeType ? { mime_type: a.mimeType } : {}),
                    }
                  : { type: "input_image", image_url: a.url }
              ),
            ],
          },
        ]
      : promptWithPolicy;

  const enc = new TextEncoder();
  let registeredId: string | null = null;
  const seenOpModels = new Set<string>();

  const body = new ReadableStream({
    async start(c) {
      const send = (d: unknown) => c.enqueue(enc.encode(JSON.stringify(d) + "\n"));
      const ensureOwned = async (responseId: string, falConvId: string) => {
        if (registeredId === responseId) return;
        registeredId = responseId;
        await registerResponseOwnership(authRes.auth, responseId, falConvId);
      };
      const cancelResponse = async (id: string) => {
        if (!isMockMode()) {
          await fal.agent.responses.cancel(id).catch(() => {});
        }
      };
      try {
        if (isVideoRequest(message)) {
          send({
            id: `local_note_${crypto.randomUUID().slice(0, 8)}`,
            status: "completed",
            phase: "finished",
            conversationId: validConversationId || "",
            text: VIDEO_NOT_SUPPORTED_MESSAGE,
            artifacts: [],
            finalArtifactIds: [],
            pending: [],
            operations: [],
            activities: [],
            activatedSkills: [],
            usage: null,
            error: null,
            isMock: isMockMode(),
          });
        } else if (isMockMode()) {
          for await (const snap of mockChatStream(message, validConversationId, validSkills)) {
            if (snap.id) await ensureOwned(snap.id, snap.conversationId || validConversationId || "");
            const policyErr = await inspectSnapshotOperations(snap, seenOpModels, cancelResponse);
            if (policyErr) {
              send({ error: { message: policyErr } });
              break;
            }
            send(snap);
          }
        } else {
          const stream = fal.agent.stream({
            input,
            ...(validConversationId ? { conversation: validConversationId } : {}),
            fal: {
              on_ambiguity: "ask",
              generation_settings_overrides: {
                groups: {
                  "text-to-image": {
                    model:
                      generationOverrides?.groups?.["text-to-image"]?.model ||
                      PINNED_TEXT_TO_IMAGE_MODEL,
                  },
                },
              },
              ...(validSkills.length > 0 ? { skills: validSkills } : {}),
            },
          });
          for await (const r of stream) {
            const snap = toSnapshot(r);
            if (snap.id) await ensureOwned(snap.id, snap.conversationId || validConversationId || "");
            const policyErr = await inspectSnapshotOperations(snap, seenOpModels, cancelResponse);
            if (policyErr) {
              send({ error: { message: policyErr } });
              break;
            }
            send(snap);
          }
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

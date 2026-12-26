import type { AgentAnswer } from "@fal-ai/client";
import { fal } from "@/lib/fal";
import { toSnapshot } from "@/lib/snapshot";
import { formatAgentError } from "@/lib/errors";
import { isMockMode, mockAnswerStream } from "@/lib/mock";
import { checkRequestGuard } from "@/lib/guard";
import { requireAuth, verifyResponseOwnership } from "@/lib/supabase";
import { inspectSnapshotOperations } from "@/lib/policy";

function isValidAnswer(answer: unknown): answer is AgentAnswer {
  if (!answer || typeof answer !== "object") return false;
  const a = answer as Record<string, unknown>;
  if (a.kind === "approval") {
    return a.decision === "approve" || a.decision === "reject";
  }
  if (a.kind === "answers" && Array.isArray(a.answers)) {
    return a.answers.every(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof (item as Record<string, unknown>).question_id === "string" &&
        Array.isArray((item as Record<string, unknown>).selected_option_ids)
    );
  }
  return false;
}

export const maxDuration = 300;

export async function POST(req: Request) {
  const blocked = checkRequestGuard(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { responseId, inputRequestId, answer, idempotencyKey } = await req.json();

  if (
    typeof responseId !== "string" ||
    !responseId.trim() ||
    typeof inputRequestId !== "string" ||
    !inputRequestId.trim() ||
    typeof idempotencyKey !== "string" ||
    !idempotencyKey.trim() ||
    !isValidAnswer(answer)
  ) {
    return Response.json({ error: "Invalid answer payload." }, { status: 400 });
  }

  if (!isMockMode() && !process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  const forbidden = await verifyResponseOwnership(authRes.auth, responseId);
  if (forbidden) return forbidden;

  const enc = new TextEncoder();
  const seenOpModels = new Set<string>();
  const body = new ReadableStream({
    async start(c) {
      const send = (d: unknown) => c.enqueue(enc.encode(JSON.stringify(d) + "\n"));
      const cancelResponse = async (id: string) => {
        if (!isMockMode()) {
          await fal.agent.responses.cancel(id).catch(() => {});
        }
      };
      try {
        if (isMockMode()) {
          if (responseId.includes("fail")) {
            throw new Error("Mock answer failure.");
          }
          for await (const snap of mockAnswerStream(responseId, answer)) {
            const policyErr = await inspectSnapshotOperations(snap, seenOpModels, cancelResponse);
            if (policyErr) {
              send({ error: { message: policyErr } });
              break;
            }
            send(snap);
          }
        } else {
          await fal.agent.responses.answer(
            responseId,
            { input_request_id: inputRequestId, answer },
            { idempotencyKey }
          );
          const stream = fal.agent.responses.stream(responseId);
          for await (const r of stream) {
            const snap = toSnapshot(r);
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

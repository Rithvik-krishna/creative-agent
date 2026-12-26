import { fal } from "@/lib/fal";
import { toSnapshot } from "@/lib/snapshot";
import { formatAgentError } from "@/lib/errors";
import { isMockMode, mockAnswerStream } from "@/lib/mock";
import { checkPasscode } from "@/lib/guard";
import { requireAuth, verifyResponseOwnership } from "@/lib/supabase";
import { inspectSnapshotOperations } from "@/lib/policy";

export const maxDuration = 300;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = checkPasscode(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { id } = await params;
  if (!id?.trim()) {
    return Response.json({ error: "Missing response ID." }, { status: 400 });
  }

  const forbidden = await verifyResponseOwnership(authRes.auth, id);
  if (forbidden) return forbidden;

  if (!isMockMode() && !process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  const enc = new TextEncoder();
  const seenOpModels = new Set<string>();
  const body = new ReadableStream({
    async start(c) {
      const send = (d: unknown) => c.enqueue(enc.encode(JSON.stringify(d) + "\n"));
      const cancelResponse = async (respId: string) => {
        if (!isMockMode()) {
          await fal.agent.responses.cancel(respId).catch(() => {});
        }
      };
      try {
        if (isMockMode()) {
          for await (const snap of mockAnswerStream(id, { kind: "approval", decision: "approve" })) {
            const policyErr = await inspectSnapshotOperations(snap, seenOpModels, cancelResponse);
            if (policyErr) {
              send({ error: { message: policyErr } });
              break;
            }
            send(snap);
          }
        } else {
          const current = await fal.agent.responses.retrieve(id);
          const currentSnap = toSnapshot(current);
          const initialErr = await inspectSnapshotOperations(
            currentSnap,
            seenOpModels,
            cancelResponse
          );
          if (initialErr) {
            send({ error: { message: initialErr } });
          } else {
            send(currentSnap);
            if (current.fal.phase !== "finished" && current.fal.phase !== "waiting_for_input") {
              const stream = fal.agent.responses.stream(id);
              for await (const r of stream) {
                const snap = toSnapshot(r);
                const policyErr = await inspectSnapshotOperations(
                  snap,
                  seenOpModels,
                  cancelResponse
                );
                if (policyErr) {
                  send({ error: { message: policyErr } });
                  break;
                }
                send(snap);
              }
            }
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

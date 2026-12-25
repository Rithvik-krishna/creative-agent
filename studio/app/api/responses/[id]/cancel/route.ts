import { fal } from "@/lib/fal";
import { toSnapshot } from "@/lib/snapshot";
import { formatAgentError } from "@/lib/errors";
import { isMockMode, mockCancelledSnapshot } from "@/lib/mock";
import { checkPasscode } from "@/lib/guard";
import { requireAuth, verifyResponseOwnership } from "@/lib/supabase";

export async function POST(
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

  if (isMockMode()) {
    return Response.json(mockCancelledSnapshot(id));
  }

  if (!process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  try {
    const res = await fal.agent.responses.cancel(id);
    return Response.json(toSnapshot(res));
  } catch (e) {
    console.error(e);
    return Response.json({ error: formatAgentError(e) }, { status: 500 });
  }
}

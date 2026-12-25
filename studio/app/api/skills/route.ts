import { fal } from "@/lib/fal";
import { formatAgentError } from "@/lib/errors";
import { checkPasscode, checkRequestGuard } from "@/lib/guard";
import { createMockSkill, isMockMode, listMockSkills } from "@/lib/mock";
import { requireAuth } from "@/lib/supabase";

export async function GET(req: Request) {
  const blocked = checkPasscode(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { searchParams } = new URL(req.url);
  const conversationId = searchParams.get("conversationId")?.trim() || undefined;

  if (isMockMode()) {
    return Response.json({ skills: listMockSkills(), isMock: true });
  }

  if (!process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  try {
    const skills = await fal.agent.skills.list(
      conversationId ? { conversationId } : undefined
    );
    return Response.json({ skills, isMock: false });
  } catch (e) {
    console.error(e);
    return Response.json({ error: formatAgentError(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const blocked = checkRequestGuard(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { name, description, body } = await req.json();
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 80 ||
    typeof description !== "string" ||
    !description.trim() ||
    description.trim().length > 400 ||
    typeof body !== "string" ||
    !body.trim() ||
    body.trim().length > 8000
  ) {
    return Response.json(
      { error: "Provide a valid skill name, description, and instructions." },
      { status: 400 }
    );
  }

  const input = {
    name: name.trim(),
    description: description.trim(),
    body: body.trim(),
  };

  if (isMockMode()) {
    return Response.json(createMockSkill(input));
  }

  if (!process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  try {
    const result = await fal.agent.skills.create(input);
    return Response.json(result);
  } catch (e) {
    console.error(e);
    return Response.json({ error: formatAgentError(e) }, { status: 500 });
  }
}

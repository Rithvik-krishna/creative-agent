import type { Turn } from "@/components/ThreadTurn";
import { checkPasscode } from "@/lib/guard";
import { requireAuth } from "@/lib/supabase";

export async function GET(req: Request) {
  const blocked = checkPasscode(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { data, error } = await authRes.auth.supabase
    .from("conversations")
    .select("id, title, turns, updated_at")
    .eq("user_id", authRes.auth.user.id)
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error(error);
    return Response.json({ error: "Failed to load conversations." }, { status: 500 });
  }

  const conversations = (data ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    turns: Array.isArray(row.turns) ? (row.turns as Turn[]) : [],
    updatedAt: new Date(row.updated_at as string).getTime(),
  }));

  return Response.json({ conversations });
}

export async function POST(req: Request) {
  const blocked = checkPasscode(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { id, title, turns } = await req.json();
  if (
    typeof id !== "string" ||
    !id.trim() ||
    typeof title !== "string" ||
    !Array.isArray(turns)
  ) {
    return Response.json({ error: "Invalid conversation payload." }, { status: 400 });
  }

  const { error } = await authRes.auth.supabase.from("conversations").upsert(
    {
      id,
      user_id: authRes.auth.user.id,
      title: title.slice(0, 120) || "New chat",
      turns,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error(error);
    return Response.json({ error: "Failed to save conversation." }, { status: 500 });
  }

  return Response.json({ ok: true });
}

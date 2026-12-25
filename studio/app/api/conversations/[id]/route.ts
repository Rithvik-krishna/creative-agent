import { checkPasscode } from "@/lib/guard";
import { requireAuth } from "@/lib/supabase";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = checkPasscode(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  const { id } = await params;
  if (!id?.trim()) {
    return Response.json({ error: "Missing conversation ID." }, { status: 400 });
  }

  const { error } = await authRes.auth.supabase
    .from("conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", authRes.auth.user.id);

  if (error) {
    console.error(error);
    return Response.json({ error: "Failed to delete conversation." }, { status: 500 });
  }

  return Response.json({ ok: true });
}

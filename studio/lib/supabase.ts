import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function createAnonClient(accessToken?: string): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(accessToken
      ? { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
      : {}),
  });
}

function createServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type AuthContext = {
  user: User;
  supabase: SupabaseClient;
};

export async function requireAuth(
  req: Request
): Promise<{ ok: true; auth: AuthContext } | { ok: false; response: Response }> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: Response.json(
        {
          error:
            "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in studio/.env.local.",
        },
        { status: 500 }
      ),
    };
  }

  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    return {
      ok: false,
      response: Response.json({ error: "Sign in required." }, { status: 401 }),
    };
  }

  const supabase = createAnonClient(token);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return {
      ok: false,
      response: Response.json({ error: "Invalid or expired session. Please sign in again." }, { status: 401 }),
    };
  }

  return { ok: true, auth: { user: data.user, supabase } };
}

export async function verifyResponseOwnership(
  auth: AuthContext,
  responseId: string
): Promise<Response | null> {
  const admin = createServiceClient();
  const { data, error } = await admin
    .from("response_owners")
    .select("user_id")
    .eq("response_id", responseId)
    .maybeSingle();

  if (error) {
    console.error("Ownership check failed:", error);
    return Response.json({ error: "Failed to verify response ownership." }, { status: 500 });
  }

  if (!data || data.user_id !== auth.user.id) {
    return Response.json(
      { error: "You do not have access to this response." },
      { status: 403 }
    );
  }

  return null;
}

export async function verifyConversationOwnership(
  auth: AuthContext,
  falConversationId: string
): Promise<Response | null> {
  const admin = createServiceClient();
  const { data, error } = await admin
    .from("response_owners")
    .select("user_id")
    .eq("conversation_id", falConversationId)
    .eq("user_id", auth.user.id)
    .limit(1);

  if (error) {
    console.error("Conversation ownership check failed:", error);
    return Response.json({ error: "Failed to verify conversation ownership." }, { status: 500 });
  }

  if (!data || data.length === 0) {
    return Response.json(
      { error: "You do not have access to this conversation." },
      { status: 403 }
    );
  }

  return null;
}

export async function registerResponseOwnership(
  auth: AuthContext,
  responseId: string,
  falConversationId: string
): Promise<void> {
  const admin = createServiceClient();
  const { error } = await admin.from("response_owners").upsert(
    {
      response_id: responseId,
      user_id: auth.user.id,
      conversation_id: falConversationId,
    },
    { onConflict: "response_id" }
  );

  if (error) {
    console.error("Failed to register response ownership:", error);
  }
}

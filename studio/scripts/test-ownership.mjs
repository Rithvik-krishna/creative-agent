/**
 * Ownership isolation test:
 * Signs in User A and User B (creating them via service role if needed),
 * starts a chat as User A to obtain User A's responseId,
 * writes User A's responseId into User B's own `conversations` data via POST /api/conversations,
 * and asserts that retrieve, answer, and cancel all return 403 for User B.
 *
 * Usage:
 *   cd studio
 *   node --env-file=.env.local scripts/test-ownership.mjs
 */

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PASSCODE = process.env.APP_PASSCODE || "";

assert.ok(SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL is required");
assert.ok(ANON_KEY, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required");
assert.ok(SERVICE_KEY, "SUPABASE_SERVICE_ROLE_KEY is required");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function getOrCreateUserToken(email, password) {
  const { data: users } = await admin.auth.admin.listUsers();
  const existing = users?.users?.find((u) => u.email === email);
  if (!existing) {
    const { error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.ifError(error);
  }
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  assert.ok(data.session?.access_token, `Failed to sign in ${email}`);
  return data.session.access_token;
}

function headers(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    ...(PASSCODE ? { "x-app-passcode": PASSCODE } : {}),
    ...extra,
  };
}

async function run() {
  const tokenA = await getOrCreateUserToken("owner-test-a@example.com", "TestPass123!");
  const tokenB = await getOrCreateUserToken("owner-test-b@example.com", "TestPass123!");

  // 1. User A starts a turn and gets responseIdA.
  const chatRes = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: headers(tokenA, { "Content-Type": "application/json" }),
    body: JSON.stringify({ message: "A product photo of a blue mug" }),
  });
  assert.equal(chatRes.status, 200, "User A /api/chat should succeed");

  const ndjson = await chatRes.text();
  const snapshots = ndjson
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((obj) => obj.id);
  assert.ok(snapshots.length > 0, "Expected at least one snapshot for User A");
  const responseIdA = snapshots[0].id;
  const convIdA = snapshots[0].conversationId;

  // 2. User B writes User A's responseId into User B's own conversations data.
  const convIdB = crypto.randomUUID();
  const saveB = await fetch(`${BASE_URL}/api/conversations`, {
    method: "POST",
    headers: headers(tokenB, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      id: convIdB,
      title: "Spoofed conversation",
      turns: [
        {
          id: crypto.randomUUID(),
          prompt: "spoof",
          snapshot: snapshots[0],
        },
      ],
    }),
  });
  assert.equal(saveB.status, 200, "User B can save their own conversation row");

  // 3. User B tries retrieve, answer, cancel on responseIdA -> all MUST return 403.
  const retrieveRes = await fetch(
    `${BASE_URL}/api/responses/${encodeURIComponent(responseIdA)}`,
    { headers: headers(tokenB) }
  );
  assert.equal(retrieveRes.status, 403, "retrieve must return 403 for User B");

  const answerRes = await fetch(`${BASE_URL}/api/answer`, {
    method: "POST",
    headers: headers(tokenB, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      responseId: responseIdA,
      inputRequestId: "req_spoof",
      idempotencyKey: crypto.randomUUID(),
      answer: { kind: "approval", decision: "approve" },
    }),
  });
  assert.equal(answerRes.status, 403, "answer must return 403 for User B");

  const cancelRes = await fetch(
    `${BASE_URL}/api/responses/${encodeURIComponent(responseIdA)}/cancel`,
    {
      method: "POST",
      headers: headers(tokenB),
    }
  );
  assert.equal(cancelRes.status, 403, "cancel must return 403 for User B");

  // 4. User B tries continuing User A's fal conversationId -> must return 403.
  if (convIdA) {
    const continueRes = await fetch(`${BASE_URL}/api/chat`, {
      method: "POST",
      headers: headers(tokenB, { "Content-Type": "application/json" }),
      body: JSON.stringify({ message: "hi", conversationId: convIdA }),
    });
    assert.equal(continueRes.status, 403, "continuing User A conversationId must return 403");
  }

  console.log("PASS: User B received 403 on retrieve, answer, cancel, and conversationId continuation.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

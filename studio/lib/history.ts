import type { Turn } from "@/components/ThreadTurn";
import type { Snapshot } from "@/lib/snapshot";

export type StoredConversation = {
  id: string;
  title: string;
  updatedAt: number;
  turns: Turn[];
};

const STORAGE_KEY = "creative-agent:conversations:v1";

export function loadConversations(): StoredConversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveConversations(convs: StoredConversation[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(convs));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function deriveTitle(turns: Turn[]): string {
  const firstPrompt = turns[0]?.prompt?.trim();
  if (!firstPrompt) return "New chat";
  return firstPrompt.length > 44 ? `${firstPrompt.slice(0, 44)}…` : firstPrompt;
}

export function isUnfinishedSnapshot(snap?: Snapshot): boolean {
  if (!snap) return false;
  return snap.phase === "queued" || snap.phase === "running" || snap.phase === "cancelling";
}

const SPEND_LIMIT_KEY = "creative-agent:spend-limit:v1";
export const DEFAULT_SPEND_LIMIT_USD = 5;

export function loadSpendLimit(): number {
  if (typeof window === "undefined") return DEFAULT_SPEND_LIMIT_USD;
  try {
    const raw = window.localStorage.getItem(SPEND_LIMIT_KEY);
    if (!raw) return DEFAULT_SPEND_LIMIT_USD;
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : DEFAULT_SPEND_LIMIT_USD;
  } catch {
    return DEFAULT_SPEND_LIMIT_USD;
  }
}

export function saveSpendLimit(limitUsd: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SPEND_LIMIT_KEY, String(limitUsd));
  } catch {
    // Ignore storage errors.
  }
}

export function getSnapshotCost(snap?: Snapshot): number | null {
  if (!snap || snap.isMock) return null;
  const cost = snap.usage?.cost;
  if (!cost) return null;
  const val = cost.settled ?? cost.reserved ?? cost.estimated;
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

export function getTotalSpend(convs: StoredConversation[]): {
  total: number;
  hasRealCost: boolean;
} {
  let total = 0;
  let hasRealCost = false;
  for (const conv of convs) {
    for (const turn of conv.turns) {
      const c = getSnapshotCost(turn.snapshot);
      if (c !== null) {
        total += c;
        hasRealCost = true;
      }
    }
  }
  return { total, hasRealCost };
}

const PASSCODE_KEY = "creative-agent:passcode:v1";

export function loadPasscode(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(PASSCODE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePasscode(code: string): void {
  if (typeof window === "undefined") return;
  try {
    if (code) window.localStorage.setItem(PASSCODE_KEY, code);
    else window.localStorage.removeItem(PASSCODE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export const MAX_SAVED_PROMPTS = 6;

function savedPromptsKey(userId: string): string {
  return `creative-agent:saved-prompts:v1:${userId}`;
}

export function loadSavedPrompts(userId?: string | null): string[] {
  if (typeof window === "undefined" || !userId) return [];
  try {
    const raw = window.localStorage.getItem(savedPromptsKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      .slice(0, MAX_SAVED_PROMPTS);
  } catch {
    return [];
  }
}

export function saveSavedPrompts(userId: string, prompts: string[]): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      savedPromptsKey(userId),
      JSON.stringify(prompts.slice(0, MAX_SAVED_PROMPTS))
    );
  } catch {
    // Ignore storage errors.
  }
}

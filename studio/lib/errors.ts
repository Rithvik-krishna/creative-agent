import { AgentRequestError } from "@fal-ai/client";

export function formatAgentError(err: unknown): string {
  if (process.env.MOCK_AGENT !== "1" && !process.env.FAL_KEY?.trim()) {
    return "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server.";
  }

  if (err instanceof AgentRequestError) {
    if (err.status === 401 || err.status === 403) {
      const msg = (err.message || "").toLowerCase();
      if (msg.includes("video") || msg.includes("not allowed") || msg.includes("permission")) {
        return "This version makes images only — that model isn't enabled on this key.";
      }
      const detail = err.message ? ` (${err.message})` : "";
      return `fal authentication failed (${err.status})${detail}. Check that FAL_KEY in studio/.env.local is valid.`;
    }
    if (err.status === 402) {
      return "fal returned 402 (Payment Required). Check your account credits or billing.";
    }
    if (err.status === 404) {
      return "Response or conversation not found on fal (404).";
    }
    if (err.status === 429) {
      return "Rate limited by fal (429). Please wait a moment and retry.";
    }
    if (err.status && err.status >= 500) {
      return `fal service error (${err.status}). Please retry in a moment.`;
    }
    return err.message || `Agent request failed (${err.status ?? "unknown error"}).`;
  }

  if (err instanceof Error && err.message) {
    if (err.message.toLowerCase().includes("fetch failed")) {
      return "Network error reaching fal. Check your connection and retry.";
    }
    return err.message;
  }

  return "The agent request failed. Please try again.";
}

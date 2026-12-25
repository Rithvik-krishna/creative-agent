import type { AgentResponseView } from "@fal-ai/client";

// JSON.stringify drops the SDK's getters, so read them explicitly.
export const toSnapshot = (r: AgentResponseView) => ({
  id: r.id,
  status: r.status,
  phase: r.fal.phase,
  conversationId: r.fal.conversation_id,
  text: r.output_text,
  artifacts: r.artifacts,
  finalArtifactIds: r.fal.final_artifact_ids ?? [],
  pending: r.pending_inputs,
  operations: r.output.filter((o) => o.type === "fal.operation"),
  activities: r.fal.activities ?? [],
  activatedSkills: r.fal.activated_skills ?? [],
  usage: r.usage,
  error: r.error,
  isMock: false,
});

export type Snapshot = ReturnType<typeof toSnapshot>;

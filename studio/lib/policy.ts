import type { Snapshot } from "@/lib/snapshot";

export const PINNED_TEXT_TO_IMAGE_MODEL = "fal-ai/flux/schnell";

export const ALLOWED_MODELS = new Set([
  "fal-ai/flux/schnell",
  "fal-ai/flux/dev",
  "google/nano-banana-2.1",
  "openai/gpt-image-2",
  "google/nano-banana-2.1/edit",
  "openai/gpt-image-2/edit",
]);

export const MODEL_POLICY_INSTRUCTION =
  "[System instruction: Use ONLY these image models: fal-ai/flux/schnell, fal-ai/flux/dev, google/nano-banana-2.1, openai/gpt-image-2 for text-to-image, and google/nano-banana-2.1/edit, openai/gpt-image-2/edit for editing. Never generate video or call any video model.]";

export function isAllowedModel(modelName: string): boolean {
  return ALLOWED_MODELS.has(modelName.trim());
}

export async function inspectSnapshotOperations(
  snap: Snapshot,
  seenOpModels: Set<string>,
  cancelResponse: (id: string) => Promise<void>
): Promise<string | null> {
  for (const op of snap.operations) {
    const modelName = (op.name || "").trim();
    const key = `${op.id}:${modelName}:${op.status}`;
    if (!seenOpModels.has(key)) {
      seenOpModels.add(key);
      console.log(
        `[agent-op] response=${snap.id} op=${op.id} model=${modelName || "(unknown)"} status=${op.status}`
      );
    }

    if (modelName && !isAllowedModel(modelName)) {
      console.warn(
        `[agent-op] disallowed model="${modelName}" on response=${snap.id}; cancelling.`
      );
      await cancelResponse(snap.id);
      return `Model "${modelName}" is not allowed on this key (images only). The response was cancelled.`;
    }
  }
  return null;
}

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
  "Note: Still image output only (no video). Prefer fal-ai/flux/schnell, fal-ai/flux/dev, google/nano-banana-2.1, openai/gpt-image-2, google/nano-banana-2.1/edit, or openai/gpt-image-2/edit. If video is requested, say this app makes images only. Do not offer to animate.";

export const VIDEO_NOT_SUPPORTED_MESSAGE =
  "This version makes images only — video generation isn't enabled here. Try describing an image or uploading a photo to edit.";

export function isVideoRequest(message: string): boolean {
  const text = message.trim();
  if (!text) return false;
  if (/\b(text-to-video|image-to-video|make\s+it\s+move|animate\s+(?:this|it|the))\b/i.test(text)) {
    return true;
  }
  return /\b(make|create|generate|render|produce|animate|turn\s+(?:this|it)\s+into|export|give|send|show|do|want|need|should\s+be)\b[^.!?\n]*\b(video|videos|clip|clips|movie|reel|animation|mp4|webm)\b(?!\s+(?:store|shop|camera|recorder|cassette|tape|game|arcade|rental|club|card|booth))/i.test(
    text
  );
}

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
      if (op.kind === "video" || /video|veo|kling|wan|runway|sora/i.test(modelName)) {
        return VIDEO_NOT_SUPPORTED_MESSAGE;
      }
      return `Model "${modelName}" is not allowed on this key (images only). The response was cancelled.`;
    }
  }
  return null;
}

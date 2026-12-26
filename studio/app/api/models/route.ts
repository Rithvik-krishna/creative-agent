import type { AgentModel } from "@fal-ai/client";
import { fal } from "@/lib/fal";
import { checkPasscode } from "@/lib/guard";
import { isMockMode } from "@/lib/mock";
import { requireAuth } from "@/lib/supabase";

const ALLOWED_TEXT_TO_IMAGE_MODELS: AgentModel[] = [
  {
    id: "fal-ai/flux/schnell",
    modelId: "fal-ai/flux/schnell",
    title: "FLUX.1 [schnell]",
    category: "text-to-image",
    shortDescription: "Fast 4-step image generation",
    thumbnailUrl: null,
    isFavorited: true,
  },
  {
    id: "fal-ai/flux/dev",
    modelId: "fal-ai/flux/dev",
    title: "FLUX.1 [dev]",
    category: "text-to-image",
    shortDescription: "High-quality image generation",
    thumbnailUrl: null,
    isFavorited: false,
  },
  {
    id: "google/nano-banana-2.1",
    modelId: "google/nano-banana-2.1",
    title: "Nano Banana 2.1",
    category: "text-to-image",
    shortDescription: "Google image generation",
    thumbnailUrl: null,
    isFavorited: false,
  },
  {
    id: "openai/gpt-image-2",
    modelId: "openai/gpt-image-2",
    title: "GPT Image 2",
    category: "text-to-image",
    shortDescription: "OpenAI image generation",
    thumbnailUrl: null,
    isFavorited: false,
  },
];

const ALLOWED_IDS = new Set(ALLOWED_TEXT_TO_IMAGE_MODELS.map((m) => m.modelId));

export async function GET(req: Request) {
  const blocked = checkPasscode(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  if (isMockMode()) {
    return Response.json({
      image: ALLOWED_TEXT_TO_IMAGE_MODELS,
      video: [],
      isMock: true,
    });
  }

  if (!process.env.FAL_KEY?.trim()) {
    return Response.json(
      { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
      { status: 500 }
    );
  }

  try {
    const imageRes = await fal.agent.models.list({
      categories: ["text-to-image"],
      limit: 50,
    });
    const byId = new Map(
      imageRes.items
        .filter((m) => ALLOWED_IDS.has(m.modelId))
        .map((m) => [m.modelId, m])
    );
    const merged = ALLOWED_TEXT_TO_IMAGE_MODELS.map((fallback) => byId.get(fallback.modelId) ?? fallback);

    return Response.json({
      image: merged,
      video: [],
      isMock: false,
    });
  } catch {
    return Response.json({
      image: ALLOWED_TEXT_TO_IMAGE_MODELS,
      video: [],
      isMock: false,
    });
  }
}

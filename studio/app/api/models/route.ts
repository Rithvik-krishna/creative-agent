import { fal } from "@/lib/fal";
import { formatAgentError } from "@/lib/errors";
import { checkPasscode } from "@/lib/guard";
import { isMockMode, MOCK_IMAGE_MODELS, MOCK_VIDEO_MODELS } from "@/lib/mock";
import { requireAuth } from "@/lib/supabase";

export async function GET(req: Request) {
  const blocked = checkPasscode(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  if (isMockMode()) {
    return Response.json({
      image: MOCK_IMAGE_MODELS,
      video: MOCK_VIDEO_MODELS,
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
    const [imageRes, videoRes] = await Promise.all([
      fal.agent.models.list({ categories: ["text-to-image"], limit: 50 }),
      fal.agent.models.list({ categories: ["text-to-video", "image-to-video"], limit: 50 }),
    ]);

    return Response.json({
      image: imageRes.items,
      video: videoRes.items,
      isMock: false,
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: formatAgentError(e) }, { status: 500 });
  }
}

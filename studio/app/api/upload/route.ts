import { fal } from "@/lib/fal";
import { formatAgentError } from "@/lib/errors";
import { isMockMode } from "@/lib/mock";
import { checkRequestGuard } from "@/lib/guard";
import { requireAuth } from "@/lib/supabase";

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(req: Request) {
  const blocked = checkRequestGuard(req);
  if (blocked) return blocked;

  const authRes = await requireAuth(req);
  if (!authRes.ok) return authRes.response;

  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return Response.json({ error: "No file provided." }, { status: 400 });
    }

    if (!IMAGE_TYPES.has(file.type)) {
      return Response.json(
        { error: "Unsupported file type. Upload PNG, JPEG, WebP, or GIF images." },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return Response.json(
        { error: "Image must be 10 MB or smaller." },
        { status: 400 }
      );
    }

    if (isMockMode()) {
      const buf = Buffer.from(await file.arrayBuffer());
      const url = `data:${file.type};base64,${buf.toString("base64")}`;
      return Response.json({
        url,
        name: file.name,
        mimeType: file.type,
        size: file.size,
        kind: "image",
      });
    }

    if (!process.env.FAL_KEY?.trim()) {
      return Response.json(
        { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
        { status: 500 }
      );
    }

    const url = await fal.storage.upload(file);
    return Response.json({
      url,
      name: file.name,
      mimeType: file.type,
      size: file.size,
      kind: "image",
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: formatAgentError(e) }, { status: 500 });
  }
}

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
const VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB (check host body-size limits in production)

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

    const isImage = IMAGE_TYPES.has(file.type);
    const isVideo = VIDEO_TYPES.has(file.type);

    if (!isImage && !isVideo) {
      return Response.json(
        { error: "Unsupported file type. Upload PNG, JPEG, WebP, GIF images or MP4, WebM videos." },
        { status: 400 }
      );
    }

    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      return Response.json(
        { error: `${isVideo ? "Video" : "Image"} must be ${maxMb} MB or smaller.` },
        { status: 400 }
      );
    }

    const kind = isVideo ? "video" : "image";

    if (isMockMode()) {
      const buf = Buffer.from(await file.arrayBuffer());
      const url = `data:${file.type};base64,${buf.toString("base64")}`;
      return Response.json({ url, name: file.name, mimeType: file.type, size: file.size, kind });
    }

    if (!process.env.FAL_KEY?.trim()) {
      return Response.json(
        { error: "FAL_KEY is missing on the server. Add it to studio/.env.local and restart the dev server." },
        { status: 500 }
      );
    }

    const url = await fal.storage.upload(file);
    return Response.json({ url, name: file.name, mimeType: file.type, size: file.size, kind });
  } catch (e) {
    console.error(e);
    return Response.json({ error: formatAgentError(e) }, { status: 500 });
  }
}

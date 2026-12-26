"use client";

import { useEffect, useRef, useState } from "react";
import type { AgentAnswer } from "@fal-ai/client";
import type { Snapshot } from "@/lib/snapshot";
import { PendingInputCard } from "@/components/PendingInputCard";

export type Attachment = {
  id: string;
  url: string;
  name: string;
  source: "upload" | "url";
  kind?: "image" | "video";
  mimeType?: string;
};

export type ModelSelection = {
  image?: string;
  video?: string;
};

export type PendingSubmission = {
  responseId: string;
  inputRequestId: string;
  answer: AgentAnswer;
  idempotencyKey: string;
};

export type Turn = {
  id: string;
  prompt: string;
  startedAt?: number;
  attachments?: Attachment[];
  models?: ModelSelection;
  skills?: string[];
  snapshot?: Snapshot;
  error?: string;
  pendingSubmission?: PendingSubmission;
};

function statusLabel(snap?: Snapshot, hasError?: boolean): string {
  if (!snap) return hasError ? "Failed" : "Starting…";
  if (snap.phase === "waiting_for_input") return "Needs your input";
  if (snap.phase === "queued") return "Queued";
  if (snap.phase === "running") return "Generating…";
  if (snap.phase === "cancelling") return "Cancelling…";
  switch (snap.status) {
    case "completed":
      return ""; // Hide "Done"
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    case "incomplete":
      return "Incomplete";
    default:
      return "";
  }
}

function isActive(snap?: Snapshot): boolean {
  if (!snap) return true;
  return snap.phase === "queued" || snap.phase === "running" || snap.phase === "cancelling";
}

const MODEL_LABELS: Record<string, string> = {
  "fal-ai/flux/schnell": "FLUX.1 [schnell]",
  "fal-ai/flux/dev": "FLUX.1 [dev]",
  "google/nano-banana-2.1": "Nano Banana 2.1",
  "google/nano-banana-2.1/edit": "Nano Banana 2.1 Edit",
  "openai/gpt-image-2": "GPT Image 2",
  "openai/gpt-image-2/edit": "GPT Image 2 Edit",
};

function formatOperationName(name: string, kind: string): string {
  const key = name.trim();
  if (MODEL_LABELS[key]) return MODEL_LABELS[key];
  const cleaned = key.replace(/^fal-ai\//, "").replace(/^google\//, "").replace(/^openai\//, "").replace(/\//g, " ");
  if (!cleaned) return kind || "Generation";
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
}

function getDownloadFilename(url: string, label: string, mime?: string): string {
  const cleanLabel = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "retake-image";
  const extFromMime = mime?.split("/")[1]?.split(";")[0]?.replace("jpeg", "jpg");
  const extFromUrl = url.split("?")[0].match(/\.([a-z0-9]{2,5})$/i)?.[1];
  const ext = extFromMime || extFromUrl || "png";
  return `${cleanLabel}.${ext}`;
}

async function downloadImageFile(url: string, filename: string) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Download failed");
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch {
    window.open(url, "_blank", "noreferrer");
  }
}

function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  alt,
  onPreviewImage,
}: {
  beforeUrl: string;
  afterUrl: string;
  alt: string;
  onPreviewImage: (url: string) => void;
}) {
  const [pos, setPos] = useState(50);
  const [beforeRatio, setBeforeRatio] = useState<number | null>(null);
  const [afterRatio, setAfterRatio] = useState<number | null>(null);

  const sameAspect =
    beforeRatio === null ||
    afterRatio === null ||
    Math.abs(beforeRatio - afterRatio) <= 0.05;

  if (!sameAspect) {
    return (
      <div className="ba-side-by-side">
        <div className="ba-side-item">
          <span className="ba-label ba-label-before">Before</span>
          <img
            src={beforeUrl}
            alt="Original"
            className="ba-side-img"
            onClick={() => onPreviewImage(beforeUrl)}
          />
        </div>
        <div className="ba-side-item">
          <span className="ba-label ba-label-after">After</span>
          <img
            src={afterUrl}
            alt={alt}
            className="ba-side-img"
            onClick={() => onPreviewImage(afterUrl)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="ba-container">
      <img
        className="ba-img-after"
        src={afterUrl}
        alt={alt}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalHeight > 0) setAfterRatio(img.naturalWidth / img.naturalHeight);
        }}
        onClick={() => onPreviewImage(afterUrl)}
      />
      <img
        className="ba-img-before"
        src={beforeUrl}
        alt="Original"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalHeight > 0) setBeforeRatio(img.naturalWidth / img.naturalHeight);
        }}
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
      />
      <div className="ba-divider" style={{ left: `${pos}%` }}>
        <div className="ba-handle" aria-hidden="true">
          ↔
        </div>
      </div>
      <span className="ba-label ba-label-before">Before</span>
      <span className="ba-label ba-label-after">After</span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        className="ba-range"
        aria-label="Before and after comparison slider"
      />
    </div>
  );
}

function computeElapsedSeconds(startedAt?: number): number | null {
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt)) return null;
  return Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
}

function GeneratingPanel({
  active,
  isEdit,
  startedAt,
  cancelling,
  onCancel,
  onTryAgain,
}: {
  active: boolean;
  isEdit: boolean;
  startedAt?: number;
  cancelling?: boolean;
  onCancel: () => void;
  onTryAgain: () => void;
}) {
  const [elapsed, setElapsed] = useState<number | null>(() => computeElapsedSeconds(startedAt));

  useEffect(() => {
    setElapsed(computeElapsedSeconds(startedAt));
    if (!active || typeof startedAt !== "number") return;
    const id = setInterval(() => {
      setElapsed(computeElapsedSeconds(startedAt));
    }, 1000);
    return () => clearInterval(id);
  }, [active, startedAt]);

  return (
    <div className="generating-wrap">
      <div className="generating-panel" aria-live="polite">
        <svg
          className="generating-logo"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 32 32"
          aria-hidden="true"
        >
          <rect
            x="4"
            y="4"
            width="18"
            height="18"
            rx="3"
            fill="none"
            stroke="#1F4BFF"
            strokeWidth="3"
          />
          <rect
            className="generating-logo-fill"
            x="11"
            y="11"
            width="18"
            height="18"
            rx="3"
            fill="#1F4BFF"
          />
        </svg>
        <div className="generating-title">
          {isEdit ? "Retaking your image" : "Making your image"}
        </div>
        {elapsed !== null && <div className="generating-elapsed">{elapsed}s</div>}
        {elapsed !== null && elapsed >= 180 ? (
          <div className="generating-slow">This is taking unusually long.</div>
        ) : elapsed !== null && elapsed >= 45 ? (
          <div className="generating-slow">
            Still working. Larger images can take longer.
          </div>
        ) : null}
        <div className="generating-sweep-track" aria-hidden="true">
          <div className="generating-sweep-bar" />
        </div>
      </div>
      <div className="generating-actions">
        <button
          type="button"
          className="btn-cancel-text"
          onClick={onCancel}
          disabled={cancelling}
        >
          {cancelling ? "Cancelling…" : "Cancel"}
        </button>
        {elapsed !== null && elapsed >= 180 && (
          <button
            type="button"
            className="btn-cancel-text"
            onClick={onTryAgain}
            disabled={cancelling}
          >
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

function CollapsibleText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const canCollapse = text.length > 140 || text.includes("\n");

  return (
    <div className="assistant-text-wrap">
      <div className={`assistant-text${!expanded && canCollapse ? " assistant-text-clamped" : ""}`}>
        {text}
      </div>
      {canCollapse && (
        <button
          type="button"
          className="btn-show-more"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

function CopyLinkButton({ url }: { url: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");

  async function handleCopy() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(url);
      setStatus("copied");
      setTimeout(() => setStatus("idle"), 2000);
    } catch {
      setStatus("error");
    }
  }

  const label = status === "copied" ? "Link copied" : "Copy link";

  return (
    <span className="copy-link-wrap">
      <button
        type="button"
        className={`btn-icon-action${status === "copied" ? " is-copied" : ""}`}
        aria-label={label}
        title={label}
        onClick={() => void handleCopy()}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
        <span className="action-tooltip" role={status === "copied" ? "status" : undefined}>
          {label}
        </span>
      </button>
      {status === "error" && (
        <span className="copy-link-error" role="alert">
          Couldn&apos;t copy link.
        </span>
      )}
    </span>
  );
}

interface EditChip {
  label: string;
  prompt: string;
}

function hasTextInImagePrompt(prompt: string): boolean {
  return (
    /\b(title|text|lettering|typography|headline|reading)\b/i.test(prompt) ||
    /["'“”‘’][^"'“”‘’]{2,}["'“”‘’]/.test(prompt)
  );
}

function getEditChips(prompt: string, firstPrompt?: string): EditChip[] {
  const ctx = prompt.toLowerCase();
  const chips: EditChip[] = [];

  if (
    /\b(posters?|flyers?|covers?|banners?|logos?|social\s+posts?|instagram\s+posts?)\b/.test(ctx)
  ) {
    chips.push({ label: "Change palette", prompt: "Restyle the colour palette to " });
    if (hasTextInImagePrompt(firstPrompt || prompt)) {
      chips.push({ label: "Bolder type", prompt: "Make the typography bolder with stronger contrast." });
    } else {
      chips.push({ label: "Warmer light", prompt: "Add warmer golden-hour lighting to this image." });
    }
    chips.push({
      label: "More breathing room",
      prompt: "Give the layout cleaner spacing and more breathing room.",
    });
  } else if (/\b(smoothie|coffee|food|drink|dish|cake|meal|pasta|latte|tea|cocktail|burger|pizza)\b/.test(ctx)) {
    chips.push(
      { label: "Moody cafe light", prompt: "Shift to warm, moody cafe lighting with rich shadows." },
      { label: "Clean marble", prompt: "Place it on a bright white marble tabletop with soft daylight." },
      { label: "Overhead angle", prompt: "Reframe as a crisp overhead flat-lay photograph." }
    );
  } else if (/\b(bottle|mug|product|packaging|bag|camera|espresso|watch|shoe|sneaker|headphones|perfume|jar|can)\b/.test(ctx)) {
    chips.push(
      { label: "Dark slate", prompt: "Change the surface and backdrop to dark matte slate." },
      { label: "White studio", prompt: "Place the product on a clean minimalist white studio backdrop." },
      { label: "Warmer light", prompt: "Add warmer golden-hour lighting and soft natural shadows." }
    );
  } else if (/\b(portrait|person|woman|man|girl|boy|cyclist|model|face|headshot|fashion)\b/.test(ctx)) {
    chips.push(
      { label: "Soft bokeh", prompt: "Blur the background with shallow depth of field while keeping the subject sharp." },
      { label: "Studio key light", prompt: "Relight the portrait with soft studio key lighting." },
      { label: "Change outfit", prompt: "Change the outfit to " }
    );
  } else if (/\b(interior|room|corner|armchair|sofa|kitchen|bedroom|living|studio|house|garden)\b/.test(ctx)) {
    chips.push(
      { label: "Golden hour sun", prompt: "Fill the space with warm late-afternoon golden-hour sunlight." },
      { label: "Evening lamp light", prompt: "Turn this into a cosy evening scene with warm lamp light." },
      { label: "Add plants", prompt: "Add lush indoor plants and natural textures." }
    );
  } else if (/\b(watercolour|watercolor|illustration|sketch|painting|anime|cartoon|oil paint|drawing)\b/.test(ctx)) {
    chips.push(
      { label: "Photorealistic", prompt: "Turn this into a realistic photograph while keeping the composition." },
      { label: "Ink & wash", prompt: "Restyle as a crisp ink line drawing with soft watercolour washes." },
      { label: "Richer texture", prompt: "Add finer texture and richer detail while keeping the same style." }
    );
  } else {
    chips.push(
      { label: "Change background", prompt: "Change the background to " },
      { label: "Warmer light", prompt: "Add warmer golden-hour lighting to this image." },
      { label: "Watercolour", prompt: "Turn this image into a soft watercolour illustration." }
    );
  }

  if (/\b(square|1:1|instagram)\b/.test(ctx)) {
    chips.push({ label: "Make it 4:3", prompt: "Reframe this image in a 4:3 aspect ratio." });
  } else if (/\b4:3\b/.test(ctx)) {
    chips.push({ label: "Make it 1:1", prompt: "Reframe this image in a 1:1 square aspect ratio." });
  } else {
    chips.push({ label: "Make it 4:3", prompt: "Reframe this image in a 4:3 aspect ratio." });
  }

  if (!chips.some((c) => c.label === "Change background")) {
    chips.push({ label: "Change background", prompt: "Change the background to " });
  } else {
    chips.push({ label: "Cooler tones", prompt: "Shift the colour grading to crisp cooler tones." });
  }

  return chips.slice(0, 5);
}

export function ThreadTurn({
  turn,
  firstPrompt,
  isLatestResult,
  busy,
  cancelling,
  isPromptSaved,
  onRetry,
  onCancel,
  onAnswer,
  onPreviewImage,
  onEditImage,
  onTryAgain,
  onTryAgainRunning,
  onSavePrompt,
}: {
  turn: Turn;
  firstPrompt?: string;
  isLatestResult?: boolean;
  busy: boolean;
  cancelling?: boolean;
  isPromptSaved: boolean;
  onRetry: (turn: Turn) => void;
  onCancel: (responseId: string, turnId: string) => void;
  onAnswer: (turnId: string, responseId: string, inputRequestId: string, answer: AgentAnswer) => void;
  onPreviewImage: (url: string) => void;
  onEditImage: (url: string, label: string, presetPrompt?: string) => void;
  onTryAgain: (prompt: string) => void;
  onTryAgainRunning: (turn: Turn) => void;
  onSavePrompt: (prompt: string) => void;
}) {
  const snap = turn.snapshot;
  const active = isActive(snap) && !turn.error;
  const errorMessage = turn.error ?? snap?.error?.message;
  const runningActivity = active
    ? snap?.activities.findLast((a) => a.status === "running")
    : undefined;
  const stateText = statusLabel(snap, Boolean(errorMessage));
  const sourceImageUrl = turn.attachments?.find(
    (a) => a.kind !== "video" && !a.mimeType?.startsWith("video/")
  )?.url;

  const imageFiles =
    snap?.artifacts.flatMap((artifact) =>
      (artifact.files ?? [])
        .map((file, idx) => ({ artifact, file, idx }))
        .filter(
          ({ file, artifact }) =>
            (file.mime_type || "").startsWith("image") || artifact.media_type === "image"
        )
    ) ?? [];

  const modelNames = snap?.operations
    .map((op) => formatOperationName(op.name, op.kind))
    .filter(Boolean)
    .join(", ");

  const metaParts = [modelNames, stateText, runningActivity?.label].filter(Boolean);

  const resultRef = useRef<HTMLDivElement>(null);
  const prevImageCountRef = useRef<number>(imageFiles.length);
  const mountedWithImagesRef = useRef<boolean>(
    snap?.phase === "finished" && imageFiles.length > 0
  );

  useEffect(() => {
    if (mountedWithImagesRef.current) {
      mountedWithImagesRef.current = false;
      prevImageCountRef.current = imageFiles.length;
      return;
    }
    if (
      snap?.phase === "finished" &&
      imageFiles.length > 0 &&
      prevImageCountRef.current === 0
    ) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    prevImageCountRef.current = imageFiles.length;
  }, [snap?.phase, imageFiles.length]);

  return (
    <article className="turn">
      {turn.attachments && turn.attachments.length > 0 && (
        <div className="user-attachments">
          {turn.attachments.map((att) => (
            <img
              key={att.id}
              src={att.url}
              alt={att.name}
              className="user-att-thumb"
              onClick={() => onPreviewImage(att.url)}
            />
          ))}
        </div>
      )}

      <div className="turn-prompt-row">
        <h2 className="turn-prompt">{turn.prompt}</h2>
        <button
          type="button"
          className={`btn-save-prompt${isPromptSaved ? " is-saved" : ""}`}
          aria-label={isPromptSaved ? "Prompt saved" : "Save prompt"}
          title={isPromptSaved ? "Prompt saved" : "Save prompt"}
          onClick={() => onSavePrompt(turn.prompt)}
          disabled={isPromptSaved}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill={isPromptSaved ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
          </svg>
          <span className="action-tooltip">
            {isPromptSaved ? "Prompt saved" : "Save prompt"}
          </span>
        </button>
      </div>

      {snap?.text && <CollapsibleText text={snap.text} />}

      {active && imageFiles.length === 0 && (
        <GeneratingPanel
          active={active}
          isEdit={Boolean(sourceImageUrl)}
          startedAt={turn.startedAt}
          cancelling={cancelling}
          onCancel={() => onCancel(snap?.id ?? "", turn.id)}
          onTryAgain={() => onTryAgainRunning(turn)}
        />
      )}

      {imageFiles.length > 0 && (
        <div ref={resultRef} className="media-stack">
          {imageFiles.map(({ artifact, file, idx }, itemIndex) => {
            const key = `${artifact.id}-${idx}-${file.url}`;
            const label = `Image ${idx + 1}`;
            const isLatestItem = Boolean(isLatestResult) && itemIndex === imageFiles.length - 1;
            return (
              <div
                key={key}
                className={`media-item${isLatestItem ? " media-item-latest" : ""}`}
              >
                <div className="media-frame">
                  {sourceImageUrl ? (
                    <BeforeAfterSlider
                      beforeUrl={sourceImageUrl}
                      afterUrl={file.url}
                      alt={label}
                      onPreviewImage={onPreviewImage}
                    />
                  ) : (
                    <img
                      className="media-thumb"
                      src={file.url}
                      alt={label}
                      onClick={() => onPreviewImage(file.url)}
                    />
                  )}
                  <div className="media-row-1">
                    <div className="turn-meta-line">
                      {active && <span className="dot dot-pulse" />}
                      {metaParts.length > 0 && <span>{metaParts.join(" · ")}</span>}
                    </div>
                    <div className="media-actions">
                      <button
                        type="button"
                        className="btn-icon-action"
                        aria-label="Download"
                        title="Download"
                        onClick={() =>
                          void downloadImageFile(
                            file.url,
                            getDownloadFilename(file.url, label, file.mime_type)
                          )
                        }
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                        <span className="action-tooltip">Download</span>
                      </button>
                      <CopyLinkButton url={file.url} />
                      <button
                        type="button"
                        className="btn-edit-primary"
                        onClick={() => onEditImage(file.url, label)}
                      >
                        Edit this
                      </button>
                    </div>
                  </div>
                </div>
                {snap?.phase === "finished" && (
                  <div className="media-try-row">
                    <span className="media-try-label">Try:</span>
                    {getEditChips(sourceImageUrl ? firstPrompt || turn.prompt : turn.prompt, firstPrompt).map(
                      (chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          className="btn-try-link"
                          onClick={() => onEditImage(file.url, label, chip.prompt)}
                        >
                          {chip.label}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {snap?.status === "cancelled" && !active && (
        <div className="cancelled-row">
          <span>
            {imageFiles.length === 0
              ? "Cancelled. No image was made."
              : "Cancelled."}
          </span>
          <button
            type="button"
            className="btn-media-action"
            onClick={() => onTryAgain(turn.prompt)}
          >
            Try again
          </button>
        </div>
      )}

      {imageFiles.length === 0 && !active && snap?.status !== "cancelled" && metaParts.length > 0 && (
        <div className="turn-meta-line">
          <span>{metaParts.join(" · ")}</span>
        </div>
      )}

      {snap && snap.phase === "waiting_for_input" && snap.pending.length > 0 && (
        <div className="pending-list">
          {snap.pending.map((p) => (
            <PendingInputCard
              key={p.id}
              request={p}
              busy={busy}
              onSubmit={(inputRequestId, answer) => onAnswer(turn.id, snap.id, inputRequestId, answer)}
            />
          ))}
        </div>
      )}

      {errorMessage && (
        <div className="error-box" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="btn-retry"
            onClick={() => onRetry(turn)}
            disabled={busy}
          >
            Retry
          </button>
        </div>
      )}
    </article>
  );
}

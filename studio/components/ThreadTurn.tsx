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

  return (
    <span className="copy-link-wrap">
      <button type="button" className="btn-media-action" onClick={() => void handleCopy()}>
        {status === "copied" ? "Link copied" : "Copy link"}
      </button>
      {status === "error" && (
        <span className="copy-link-error" role="alert">
          Couldn&apos;t copy link.
        </span>
      )}
    </span>
  );
}

const EDIT_CHIPS = [
  { label: "Change background", prompt: "Change the background to " },
  { label: "Warmer light", prompt: "Add warmer golden-hour lighting to this image." },
  { label: "Make it 4:3", prompt: "Reframe this image in a 4:3 aspect ratio." },
];

export function ThreadTurn({
  turn,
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
          className="btn-save-prompt"
          onClick={() => onSavePrompt(turn.prompt)}
          disabled={isPromptSaved}
        >
          {isPromptSaved ? "Saved ✓" : "Save prompt"}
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
          {imageFiles.map(({ artifact, file, idx }) => {
            const key = `${artifact.id}-${idx}-${file.url}`;
            const label = `Image ${idx + 1}`;
            return (
              <div key={key} className="media-item">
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
                {metaParts.length > 0 && (
                  <div className="turn-meta-line">
                    {active && <span className="dot dot-pulse" />}
                    <span>{metaParts.join(" · ")}</span>
                  </div>
                )}
                <div className="media-actions">
                  <button
                    type="button"
                    className="btn-media-action"
                    onClick={() => onEditImage(file.url, label)}
                  >
                    Edit this
                  </button>
                  <button
                    type="button"
                    className="btn-media-action"
                    onClick={() =>
                      void downloadImageFile(
                        file.url,
                        getDownloadFilename(file.url, label, file.mime_type)
                      )
                    }
                  >
                    Download
                  </button>
                  <CopyLinkButton url={file.url} />
                </div>
                {snap?.phase === "finished" && (
                  <div className="edit-chips-row">
                    {EDIT_CHIPS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        className="edit-chip"
                        onClick={() => onEditImage(file.url, label, chip.prompt)}
                      >
                        {chip.label}
                      </button>
                    ))}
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

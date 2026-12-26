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
          <span className="ba-label ba-label-before">After</span>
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

function GeneratingPlaceholder({ active }: { active: boolean }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!active) return;
    setElapsed(0);
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [active]);

  return (
    <div className="generating-placeholder" aria-live="polite">
      <span className="dot dot-pulse" />
      <span>Generating… {elapsed}s</span>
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

export function ThreadTurn({
  turn,
  busy,
  cancelling,
  onRetry,
  onCancel,
  onAnswer,
  onPreviewImage,
  onEditImage,
}: {
  turn: Turn;
  busy: boolean;
  cancelling?: boolean;
  onRetry: (turn: Turn) => void;
  onCancel: (responseId: string) => void;
  onAnswer: (turnId: string, responseId: string, inputRequestId: string, answer: AgentAnswer) => void;
  onPreviewImage: (url: string) => void;
  onEditImage: (url: string, label: string) => void;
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

      <h2 className="turn-prompt">{turn.prompt}</h2>

      {snap?.text && <CollapsibleText text={snap.text} />}

      {active && snap && snap.operations.some((op) => op.status === "in_progress" && op.progress?.total) && (
        <div className="ops-list">
          {snap.operations
            .filter((op) => op.status === "in_progress" && op.progress?.total)
            .map((op) => {
              const pct = Math.min(
                100,
                Math.round(((op.progress?.completed ?? 0) / (op.progress?.total ?? 1)) * 100)
              );
              return (
                <div key={op.id} className="op-inline">
                  <div className="op-inline-row">
                    <span>{formatOperationName(op.name, op.kind)}</span>
                    <span>{op.progress?.message || `${pct}%`}</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {active && imageFiles.length === 0 && <GeneratingPlaceholder active={active} />}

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
                </div>
              </div>
            );
          })}
        </div>
      )}

      {imageFiles.length === 0 && (metaParts.length > 0 || active) && (
        <div className="turn-meta-line">
          {active && <span className="dot dot-pulse" />}
          <span>{metaParts.join(" · ") || "Starting…"}</span>
          {active && snap?.id && (
            <button
              type="button"
              className="btn-cancel-inline"
              onClick={() => onCancel(snap.id)}
              disabled={cancelling}
            >
              {cancelling ? "Cancelling…" : "Cancel"}
            </button>
          )}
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

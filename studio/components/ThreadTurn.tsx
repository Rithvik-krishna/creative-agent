"use client";

import { useState } from "react";
import type { AgentAnswer } from "@fal-ai/client";
import type { Snapshot } from "@/lib/snapshot";
import { getSnapshotCost } from "@/lib/history";
import { PendingInputCard } from "@/components/PendingInputCard";

export type Attachment = {
  id: string;
  url: string;
  name: string;
  source: "upload" | "url";
  kind?: "image" | "video";
  mimeType?: string;
};

export type PendingSubmission = {
  responseId: string;
  inputRequestId: string;
  answer: AgentAnswer;
  idempotencyKey: string;
};

export type ModelSelection = {
  image?: string;
  video?: string;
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

function statusClass(snap?: Snapshot, hasError?: boolean): string {
  if (!snap) return hasError ? "pill pill-failed" : "pill pill-running";
  if (snap.phase === "waiting_for_input") return "pill pill-waiting";
  if (snap.status === "failed" || snap.status === "cancelled" || snap.status === "incomplete" || hasError) {
    return "pill pill-failed";
  }
  if (snap.status === "completed") return "pill pill-completed";
  return "pill pill-running";
}

function statusLabel(snap?: Snapshot, hasError?: boolean): string {
  if (!snap) return hasError ? "Failed" : "Starting…";
  if (snap.phase === "waiting_for_input") return "Needs your input";
  if (snap.phase === "queued") return "Queued";
  if (snap.phase === "running") return "Generating…";
  if (snap.phase === "cancelling") return "Cancelling…";
  switch (snap.status) {
    case "completed":
      return "Done";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    case "incomplete":
      return "Incomplete";
    default:
      return "Done";
  }
}

function formatOperationName(name: string, kind: string): string {
  const cleaned = name.replace(/^fal-ai\//, "").replace(/\//g, " · ");
  if (!cleaned) return kind || "Generation";
  return cleaned;
}

function formatOperationStatus(status: string): string {
  switch (status) {
    case "queued":
      return "Queued";
    case "in_progress":
      return "Running";
    case "completed":
      return "Done";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

function isActive(snap?: Snapshot): boolean {
  if (!snap) return true;
  return snap.phase === "queued" || snap.phase === "running" || snap.phase === "cancelling";
}

function isAudioFile(mime: string, url: string, mediaType?: string): boolean {
  return (
    mediaType === "audio" ||
    mime.startsWith("audio") ||
    /\.(mp3|wav|ogg|flac|m4a)(\?.*)?$/i.test(url)
  );
}

function is3dFile(mime: string, url: string, mediaType?: string): boolean {
  return (
    mediaType === "3d" ||
    mime.startsWith("model/") ||
    mime.includes("gltf") ||
    mime.includes("glb") ||
    /\.(glb|gltf|obj|fbx|usdz|stl)(\?.*)?$/i.test(url)
  );
}

function get3dFormatLabel(mime: string, url: string, role?: string): string {
  const match = (role || url).match(/\.(glb|gltf|obj|fbx|usdz|stl)(?:\?|$)/i);
  if (match) return match[1].toUpperCase();
  if (mime.includes("gltf-binary") || mime.includes("glb")) return "GLB";
  if (mime.includes("gltf")) return "GLTF";
  return "3D";
}

function formatArtifactLabel(
  role: string | undefined,
  mediaType: string | undefined,
  idx: number,
  isFinal: boolean
): string {
  const match = role?.match(/^images\.(\d+)$/i);
  if (match) return `Image ${Number(match[1]) + 1}`;
  if (isFinal) return "Final";
  if ((!role || role === "primary") && mediaType === "image") {
    return `Image ${idx + 1}`;
  }
  return role || mediaType || "output";
}

function AudioPlayerCard({ url }: { url: string }) {
  const [audioFailed, setAudioFailed] = useState(false);
  return (
    <div className="media-audio-wrap">
      {audioFailed ? (
        <div className="audio-fallback">
          Audio preview unavailable in this browser — use Download below.
        </div>
      ) : (
        <audio
          className="media-audio"
          src={url}
          controls
          preload="metadata"
          onError={() => setAudioFailed(true)}
        />
      )}
    </div>
  );
}

function ImageResultCard({
  url,
  label,
  sourceImageUrl,
  onPreviewImage,
  onEditImage,
}: {
  url: string;
  label: string;
  sourceImageUrl?: string;
  onPreviewImage: (url: string) => void;
  onEditImage: (url: string, label: string) => void;
}) {
  const [showBefore, setShowBefore] = useState(false);
  const activeUrl = showBefore && sourceImageUrl ? sourceImageUrl : url;

  return (
    <div className="media-card">
      <div className="media-img-wrap">
        <img
          className="media-thumb"
          src={activeUrl}
          alt={label}
          onClick={() => onPreviewImage(activeUrl)}
        />
        {sourceImageUrl && (
          <button
            type="button"
            className="before-after-pill"
            onClick={() => setShowBefore((v) => !v)}
            title="Toggle between original and edited image"
          >
            {showBefore ? "Before" : "After"} · Switch
          </button>
        )}
      </div>
      <div className="media-footer">
        <span>{label}</span>
        <div className="media-footer-actions">
          <button
            type="button"
            className="btn-edit-img"
            onClick={() => onEditImage(url, label)}
          >
            Edit this
          </button>
          <a
            className="media-link"
            href={url}
            target="_blank"
            rel="noreferrer"
            download
          >
            Download
          </a>
        </div>
      </div>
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
  const costVal = getSnapshotCost(snap);

  return (
    <article className="turn">
      <div className="user-bubble">
        {turn.attachments && turn.attachments.length > 0 && (
          <div className="user-attachments">
            {turn.attachments.map((att) =>
              att.kind === "video" || att.mimeType?.startsWith("video/") ? (
                <video
                  key={att.id}
                  src={att.url}
                  controls
                  playsInline
                  className="user-att-video"
                />
              ) : (
                <img
                  key={att.id}
                  src={att.url}
                  alt={att.name}
                  className="user-att-thumb"
                  onClick={() => onPreviewImage(att.url)}
                />
              )
            )}
          </div>
        )}
        <div>{turn.prompt}</div>
      </div>

      <div className="assistant-card">
        <div className="status-row">
          <span className={statusClass(snap, Boolean(errorMessage))}>
            <span className={`dot${active ? " dot-pulse" : ""}`} />
            {statusLabel(snap, Boolean(errorMessage))}
          </span>
          {runningActivity && <span>{runningActivity.label}</span>}
          {snap?.phase === "finished" && costVal !== null && (
            <span className="cost-badge">
              ${costVal < 0.01 && costVal > 0 ? costVal.toFixed(4) : costVal.toFixed(2)}
            </span>
          )}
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

        {snap && snap.activatedSkills && snap.activatedSkills.length > 0 && (
          <div className="turn-skills">
            {snap.activatedSkills.map((skill) => (
              <span key={skill} className="skill-pill-active">
                Skill: {skill}
              </span>
            ))}
          </div>
        )}

        {snap?.text && <div className="assistant-text">{snap.text}</div>}

        {snap && snap.operations.length > 0 && (
          <div className="ops-list">
            {snap.operations.map((op) => {
              const pct =
                op.progress && op.progress.total && op.progress.total > 0
                  ? Math.min(100, Math.round((op.progress.completed / op.progress.total) * 100))
                  : undefined;
              return (
                <div key={op.id} className="op-card">
                  <div className="op-header">
                    <span className="op-name">{formatOperationName(op.name, op.kind)}</span>
                    <span className="pill">{formatOperationStatus(op.status)}</span>
                  </div>
                  {op.progress?.message && <div className="op-msg">{op.progress.message}</div>}
                  {pct !== undefined && op.status === "in_progress" && (
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                  {op.error && <div className="op-msg" style={{ color: "#fca5a5" }}>{op.error.message}</div>}
                </div>
              );
            })}
          </div>
        )}

        {snap && snap.artifacts.length > 0 && (
          <div className="media-grid">
            {snap.artifacts.flatMap((artifact) => {
              const isFinal = snap.finalArtifactIds.includes(artifact.id);
              const sourceImageUrl = turn.attachments?.find(
                (a) => a.kind !== "video" && !a.mimeType?.startsWith("video/")
              )?.url;
              return (artifact.files ?? []).map((file, idx) => {
                const key = `${artifact.id}-${idx}-${file.url}`;
                const mime = file.mime_type || "";
                const label = formatArtifactLabel(file.role, artifact.media_type, idx, isFinal);
                if (mime.startsWith("image") || artifact.media_type === "image") {
                  return (
                    <ImageResultCard
                      key={key}
                      url={file.url}
                      label={label}
                      sourceImageUrl={sourceImageUrl}
                      onPreviewImage={onPreviewImage}
                      onEditImage={onEditImage}
                    />
                  );
                }
                return (
                  <div key={key} className="media-card">
                    {mime.startsWith("video") ? (
                      <video className="media-video" src={file.url} controls playsInline />
                    ) : isAudioFile(mime, file.url, artifact.media_type) ? (
                      <AudioPlayerCard url={file.url} />
                    ) : is3dFile(mime, file.url, artifact.media_type) ? (
                      <div className="media-3d-card">
                        <span className="media-3d-badge">
                          {get3dFormatLabel(mime, file.url, file.role)}
                        </span>
                        <div className="media-3d-title">3D Model Asset</div>
                        <div className="media-3d-sub">
                          {file.role || mime || "Ready to download"}
                        </div>
                        <a
                          className="btn-download-3d"
                          href={file.url}
                          target="_blank"
                          rel="noreferrer"
                          download
                        >
                          Download 3D file
                        </a>
                      </div>
                    ) : (
                      <div className="media-audio-wrap">
                        <span>{mime || artifact.kind}</span>
                      </div>
                    )}
                    <div className="media-footer">
                      <span>{label}</span>
                      <a
                        className="media-link"
                        href={file.url}
                        target="_blank"
                        rel="noreferrer"
                        download
                      >
                        Download
                      </a>
                    </div>
                  </div>
                );
              });
            })}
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
      </div>
    </article>
  );
}

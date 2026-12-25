"use client";

import type { AgentAnswer } from "@fal-ai/client";
import type { Snapshot } from "@/lib/snapshot";
import { getSnapshotCost } from "@/lib/history";
import { PendingInputCard } from "@/components/PendingInputCard";

export type Attachment = {
  id: string;
  url: string;
  name: string;
  source: "upload" | "url";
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

export function ThreadTurn({
  turn,
  busy,
  cancelling,
  onRetry,
  onCancel,
  onAnswer,
  onPreviewImage,
}: {
  turn: Turn;
  busy: boolean;
  cancelling?: boolean;
  onRetry: (turn: Turn) => void;
  onCancel: (responseId: string) => void;
  onAnswer: (turnId: string, responseId: string, inputRequestId: string, answer: AgentAnswer) => void;
  onPreviewImage: (url: string) => void;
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
        <div>{turn.prompt}</div>
      </div>

      <div className="assistant-card">
        <div className="status-row">
          <span className={statusClass(snap, Boolean(errorMessage))}>
            <span className={`dot${active ? " dot-pulse" : ""}`} />
            {statusLabel(snap, Boolean(errorMessage))}
          </span>
          {runningActivity && <span>{runningActivity.label}</span>}
          {snap?.phase === "finished" && (
            <span className="cost-badge">
              {costVal !== null
                ? `$${costVal < 0.01 && costVal > 0 ? costVal.toFixed(4) : costVal.toFixed(2)}`
                : "cost unavailable"}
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
              return (artifact.files ?? []).map((file, idx) => {
                const key = `${artifact.id}-${idx}-${file.url}`;
                const mime = file.mime_type || "";
                return (
                  <div key={key} className="media-card">
                    {mime.startsWith("image") ? (
                      <img
                        className="media-thumb"
                        src={file.url}
                        alt={file.role || "Generated image"}
                        onClick={() => onPreviewImage(file.url)}
                      />
                    ) : mime.startsWith("video") ? (
                      <video className="media-video" src={file.url} controls playsInline />
                    ) : mime.startsWith("audio") ? (
                      <div className="media-audio-wrap">
                        <audio className="media-audio" src={file.url} controls />
                      </div>
                    ) : (
                      <div className="media-audio-wrap">
                        <span>{mime || artifact.kind}</span>
                      </div>
                    )}
                    <div className="media-footer">
                      <span>{isFinal ? "Final" : file.role || artifact.media_type || "output"}</span>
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

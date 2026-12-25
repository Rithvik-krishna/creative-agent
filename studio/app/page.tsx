"use client";

import type { AgentAnswer } from "@fal-ai/client";
import { useEffect, useRef, useState } from "react";
import {
  ThreadTurn,
  type Attachment,
  type PendingSubmission,
  type Turn,
} from "@/components/ThreadTurn";
import {
  DEFAULT_SPEND_LIMIT_USD,
  deriveTitle,
  getTotalSpend,
  isUnfinishedSnapshot,
  loadConversations,
  loadPasscode,
  loadSpendLimit,
  saveConversations,
  savePasscode,
  saveSpendLimit,
  type StoredConversation,
} from "@/lib/history";
import type { Snapshot } from "@/lib/snapshot";

const EXAMPLE_PROMPTS = [
  "A product photo of a matte blue ceramic mug on warm oak",
  "Editorial portrait of a cyclist at golden hour, 35mm film grain",
  "Minimalist isometric 3D icon of a glass Terrarium with soft studio light",
  "5-second smooth camera orbit around a vintage espresso machine, warm studio light",
];

export default function Page() {
  const [hydrated, setHydrated] = useState(false);
  const [conversations, setConversations] = useState<StoredConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>(() => crypto.randomUUID());
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [failedFiles, setFailedFiles] = useState<File[]>([]);
  const [showUrlBox, setShowUrlBox] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [spendLimit, setSpendLimit] = useState<number>(DEFAULT_SPEND_LIMIT_USD);
  const [editingLimit, setEditingLimit] = useState(false);
  const [limitDraft, setLimitDraft] = useState(String(DEFAULT_SPEND_LIMIT_USD));
  const [spendError, setSpendError] = useState<string | null>(null);
  const [passcode, setPasscode] = useState("");
  const [editingPasscode, setEditingPasscode] = useState(false);
  const [passcodeDraft, setPasscodeDraft] = useState("");

  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const lastSnap = [...turns].reverse().find((t) => t.snapshot)?.snapshot;
  const falConversationId = lastSnap?.conversationId;
  const waitingForInput = lastSnap?.phase === "waiting_for_input";
  const { total: totalSpend, hasRealCost } = getTotalSpend(conversations);
  const limitReached = hasRealCost && totalSpend >= spendLimit;

  function authHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      ...(extra ?? {}),
      ...(passcode ? { "x-app-passcode": passcode } : {}),
    };
  }

  function updateTurn(turnId: string, patch: Partial<Turn>) {
    setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, ...patch } : t)));
  }

  async function readNdjsonStream(res: Response, turnId: string, clearPendingOnSnapshot = false) {
    if (!res.ok || !res.body) {
      if (res.status === 401) setEditingPasscode(true);
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || `Request failed (${res.status}).`);
    }

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    const handleLine = (line: string) => {
      if (!line.trim()) return;
      const data = JSON.parse(line) as Snapshot & { error?: { message: string } };
      if (data.id) {
        updateTurn(turnId, {
          snapshot: data, // full snapshot: replace, never append
          ...(clearPendingOnSnapshot ? { pendingSubmission: undefined } : {}),
        });
      } else if (data.error) {
        updateTurn(turnId, { error: data.error.message });
      }
    };

    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buf + value).split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) handleLine(line);
    }
    if (buf.trim()) handleLine(buf);
  }

  async function resumeTurn(turnId: string, responseId: string) {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setBusy(true);
    updateTurn(turnId, { error: undefined });
    try {
      const res = await fetch(`/api/responses/${encodeURIComponent(responseId)}`, {
        headers: authHeaders(),
        signal: controller.signal,
      });
      await readNdjsonStream(res, turnId);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        updateTurn(turnId, { error: (e as Error).message || "Failed to resume response." });
      }
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      setBusy(false);
    }
  }

  // Load saved conversations on mount and resume any unfinished response.
  useEffect(() => {
    const limit = loadSpendLimit();
    setSpendLimit(limit);
    setLimitDraft(String(limit));
    const savedPasscode = loadPasscode();
    setPasscode(savedPasscode);
    setPasscodeDraft(savedPasscode);
    const stored = loadConversations().sort((a, b) => b.updatedAt - a.updatedAt);
    setConversations(stored);
    if (stored.length > 0) {
      const latest = stored[0];
      setActiveConvId(latest.id);
      setTurns(latest.turns);
      const unfinished = [...latest.turns]
        .reverse()
        .find((t) => isUnfinishedSnapshot(t.snapshot));
      if (unfinished?.snapshot?.id) {
        void resumeTurn(unfinished.id, unfinished.snapshot.id);
      }
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist active conversation to localStorage whenever turns update (including response ID arrival).
  useEffect(() => {
    if (!hydrated || turns.length === 0) return;
    setConversations((prev) => {
      const existing = prev.find((c) => c.id === activeConvId);
      const updated: StoredConversation = {
        id: activeConvId,
        title: deriveTitle(turns),
        updatedAt: Date.now(),
        turns,
      };
      const next = existing
        ? prev.map((c) => (c.id === activeConvId ? updated : c))
        : [updated, ...prev];
      const sorted = [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      saveConversations(sorted);
      return sorted;
    });
  }, [turns, activeConvId, hydrated]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns]);

  async function runTurn(
    turnId: string,
    prompt: string,
    turnAttachments?: Attachment[],
    convId?: string
  ) {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setBusy(true);
    updateTurn(turnId, { error: undefined, pendingSubmission: undefined });
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        signal: controller.signal,
        body: JSON.stringify({
          message: prompt,
          conversationId: convId,
          ...(turnAttachments && turnAttachments.length > 0
            ? { attachments: turnAttachments.map((a) => ({ url: a.url })) }
            : {}),
        }),
      });
      await readNdjsonStream(res, turnId);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        updateTurn(turnId, { error: (e as Error).message || "Request failed." });
      }
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      setBusy(false);
    }
  }

  async function submitAnswer(turnId: string, submission: PendingSubmission) {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setBusy(true);
    updateTurn(turnId, { error: undefined, pendingSubmission: submission });
    try {
      const res = await fetch("/api/answer", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        signal: controller.signal,
        body: JSON.stringify(submission),
      });
      await readNdjsonStream(res, turnId, true);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        updateTurn(turnId, { error: (e as Error).message || "Answer request failed." });
      }
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      setBusy(false);
    }
  }

  async function handleCancel(responseId: string) {
    if (cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/responses/${encodeURIComponent(responseId)}/cancel`, {
        method: "POST",
        headers: authHeaders(),
      });
      if (res.status === 401) setEditingPasscode(true);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Cancel failed (${res.status}).`);
      }
      streamAbortRef.current?.abort();
      if (data?.id) {
        setTurns((prev) =>
          prev.map((t) => (t.snapshot?.id === responseId ? { ...t, snapshot: data } : t))
        );
      }
    } catch (e) {
      setTurns((prev) =>
        prev.map((t) =>
          t.snapshot?.id === responseId
            ? { ...t, error: (e as Error).message || "Failed to cancel task." }
            : t
        )
      );
    } finally {
      setCancelling(false);
    }
  }

  async function uploadFiles(files: File[]) {
    if (files.length === 0) return;
    if (attachments.length + files.length > 6) {
      setUploadError("You can attach up to 6 images per message.");
      return;
    }

    setUploading(true);
    setUploadError(null);
    setFailedFiles([]);

    const failed: File[] = [];
    let lastErr: string | null = null;

    for (const file of files) {
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/upload", {
          method: "POST",
          headers: authHeaders(),
          body: form,
        });
        if (res.status === 401) setEditingPasscode(true);
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.url) {
          throw new Error(data?.error || `Upload failed (${res.status}).`);
        }
        setAttachments((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            url: data.url,
            name: data.name || file.name,
            source: "upload",
          },
        ]);
      } catch (e) {
        failed.push(file);
        lastErr = (e as Error).message || "Upload failed.";
      }
    }

    if (failed.length > 0) {
      setFailedFiles(failed);
      setUploadError(lastErr);
    }
    setUploading(false);
  }

  function handleAddUrl(e: React.FormEvent) {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    if (!raw.startsWith("https://") && !raw.startsWith("http://")) {
      setUploadError("Enter a valid http:// or https:// image URL.");
      return;
    }
    if (attachments.length >= 6) {
      setUploadError("You can attach up to 6 images per message.");
      return;
    }
    setUploadError(null);
    setAttachments((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        url: raw,
        name: raw.split("/").pop()?.split("?")[0] || "image-url",
        source: "url",
      },
    ]);
    setUrlInput("");
    setShowUrlBox(false);
  }

  function handleSend() {
    const prompt = input.trim();
    if (!prompt || busy || uploading || waitingForInput) return;
    if (limitReached) {
      setSpendError(
        `Spend limit of $${spendLimit.toFixed(2)} reached ($${totalSpend.toFixed(2)} used). Raise the limit in the header or clear old chats to continue.`
      );
      return;
    }
    setSpendError(null);
    const turnId = crypto.randomUUID();
    const turnAttachments = attachments.length > 0 ? [...attachments] : undefined;
    setInput("");
    setAttachments([]);
    setShowUrlBox(false);
    setUrlInput("");
    setUploadError(null);
    setTurns((prev) => [...prev, { id: turnId, prompt, attachments: turnAttachments }]);
    void runTurn(turnId, prompt, turnAttachments, falConversationId);
  }

  function handleAnswer(
    turnId: string,
    responseId: string,
    inputRequestId: string,
    answer: AgentAnswer
  ) {
    if (busy) return;
    const submission: PendingSubmission = {
      responseId,
      inputRequestId,
      answer,
      idempotencyKey: crypto.randomUUID(),
    };
    void submitAnswer(turnId, submission);
  }

  function handleRetry(turn: Turn) {
    if (busy) return;
    if (turn.pendingSubmission) {
      // Reuse the exact same idempotencyKey and body on retry.
      void submitAnswer(turn.id, turn.pendingSubmission);
      return;
    }
    if (turn.snapshot?.id && isUnfinishedSnapshot(turn.snapshot)) {
      void resumeTurn(turn.id, turn.snapshot.id);
      return;
    }
    const idx = turns.findIndex((t) => t.id === turn.id);
    const prevConvId = turns
      .slice(0, idx)
      .reverse()
      .find((t) => t.snapshot)?.snapshot?.conversationId;
    void runTurn(turn.id, turn.prompt, turn.attachments, prevConvId);
  }

  function handleSaveLimit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(limitDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSpendLimit(parsed);
    saveSpendLimit(parsed);
    setSpendError(null);
    setEditingLimit(false);
  }

  function handleSavePasscode(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = passcodeDraft.trim();
    setPasscode(trimmed);
    savePasscode(trimmed);
    setEditingPasscode(false);
  }

  function handleNewChat() {
    if (busy) return;
    setActiveConvId(crypto.randomUUID());
    setTurns([]);
    setInput("");
    setAttachments([]);
    setShowUrlBox(false);
    setUrlInput("");
    setUploadError(null);
    setFailedFiles([]);
    setSidebarOpen(false);
  }

  function handleSelectConversation(conv: StoredConversation) {
    if (busy) return;
    setActiveConvId(conv.id);
    setTurns(conv.turns);
    setInput("");
    setAttachments([]);
    setShowUrlBox(false);
    setUrlInput("");
    setUploadError(null);
    setSidebarOpen(false);
    const unfinished = [...conv.turns]
      .reverse()
      .find((t) => isUnfinishedSnapshot(t.snapshot));
    if (unfinished?.snapshot?.id) {
      void resumeTurn(unfinished.id, unfinished.snapshot.id);
    }
  }

  function handleDeleteConversation(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    if (busy && id === activeConvId) return;
    const next = conversations.filter((c) => c.id !== id);
    setConversations(next);
    saveConversations(next);
    if (id === activeConvId) {
      if (next.length > 0) {
        setActiveConvId(next[0].id);
        setTurns(next[0].turns);
      } else {
        setActiveConvId(crypto.randomUUID());
        setTurns([]);
      }
    }
  }

  return (
    <div className="app-layout">
      <aside className={`history-sidebar${sidebarOpen ? " open" : ""}`}>
        <div className="sidebar-top">
          <button type="button" className="btn-new-chat" onClick={handleNewChat} disabled={busy}>
            + New chat
          </button>
        </div>
        <div className="history-list">
          {conversations.length === 0 ? (
            <div className="history-empty">No saved conversations yet</div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                role="button"
                tabIndex={0}
                className={`history-item${conv.id === activeConvId ? " active" : ""}`}
                onClick={() => handleSelectConversation(conv)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") handleSelectConversation(conv);
                }}
              >
                <span className="history-item-title">{conv.title}</span>
                <button
                  type="button"
                  className="history-item-del"
                  aria-label={`Delete ${conv.title}`}
                  onClick={(e) => handleDeleteConversation(e, conv.id)}
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      <div className="studio-shell">
        <header className="studio-header">
          <div className="header-left">
            <button
              type="button"
              className="btn-ghost btn-menu"
              onClick={() => setSidebarOpen((v) => !v)}
            >
              History
            </button>
            <div>
              <h1 className="studio-title">Creative Agent Studio</h1>
              <div className="studio-subtitle">AI creative workspace</div>
            </div>
          </div>
          <div className="header-right">
            {editingPasscode ? (
              <form className="spend-form" onSubmit={handleSavePasscode}>
                <input
                  type="password"
                  className="passcode-input"
                  value={passcodeDraft}
                  onChange={(e) => setPasscodeDraft(e.target.value)}
                  placeholder="Passcode"
                  autoFocus
                />
                <button type="submit" className="btn-ghost">Save</button>
                <button type="button" className="btn-ghost" onClick={() => setEditingPasscode(false)}>×</button>
              </form>
            ) : (
              <button
                type="button"
                className="spend-pill"
                onClick={() => {
                  setPasscodeDraft(passcode);
                  setEditingPasscode(true);
                }}
                title="Set APP_PASSCODE if enabled on the server"
              >
                {passcode ? "Passcode ✓" : "Passcode"}
              </button>
            )}
            {editingLimit ? (
              <form className="spend-form" onSubmit={handleSaveLimit}>
                <span>$</span>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  className="spend-input"
                  value={limitDraft}
                  onChange={(e) => setLimitDraft(e.target.value)}
                />
                <button type="submit" className="btn-ghost">Save</button>
                <button type="button" className="btn-ghost" onClick={() => setEditingLimit(false)}>×</button>
              </form>
            ) : (
              <button
                type="button"
                className={`spend-pill${limitReached ? " spend-pill-over" : ""}`}
                onClick={() => {
                  setLimitDraft(String(spendLimit));
                  setEditingLimit(true);
                }}
                title="Click to adjust browser spend limit"
              >
                Spend: {hasRealCost ? `$${totalSpend.toFixed(2)}` : "cost unavailable"} / ${spendLimit.toFixed(2)}
              </button>
            )}
            <button type="button" className="btn-ghost" onClick={handleNewChat} disabled={busy || turns.length === 0}>
              New chat
            </button>
          </div>
        </header>

        <main className="thread-scroll">
          {turns.length === 0 ? (
            <div className="empty-state">
              <h2>What would you like to create?</h2>
              <p>Describe an image, video, or creative workflow. You can also upload reference images or paste an image URL.</p>
              <div className="examples-wrap">
                {EXAMPLE_PROMPTS.map((example) => (
                  <button
                    key={example}
                    type="button"
                    className="example-chip"
                    onClick={() => setInput(example)}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <ThreadTurn
                key={turn.id}
                turn={turn}
                busy={busy}
                cancelling={cancelling}
                onRetry={handleRetry}
                onCancel={handleCancel}
                onAnswer={handleAnswer}
                onPreviewImage={setPreviewUrl}
              />
            ))
          )}
          <div ref={endRef} />
        </main>

        <footer className="composer-wrap">
          {spendError && (
            <div className="error-box" style={{ marginBottom: 10 }} role="alert">
              <span>{spendError}</span>
              <button
                type="button"
                className="btn-retry"
                onClick={() => {
                  const next = Number((spendLimit + 5).toFixed(2));
                  setSpendLimit(next);
                  saveSpendLimit(next);
                  setSpendError(null);
                }}
              >
                +$5 limit
              </button>
            </div>
          )}
          {uploadError && (
            <div className="error-box" style={{ marginBottom: 10 }} role="alert">
              <span>{uploadError}</span>
              {failedFiles.length > 0 && (
                <button
                  type="button"
                  className="btn-retry"
                  onClick={() => void uploadFiles(failedFiles)}
                  disabled={uploading}
                >
                  Retry upload
                </button>
              )}
            </div>
          )}

          {attachments.length > 0 && (
            <div className="composer-attachments">
              {attachments.map((att) => (
                <div key={att.id} className="att-chip">
                  <img
                    src={att.url}
                    alt={att.name}
                    className="att-chip-thumb"
                    onClick={() => setPreviewUrl(att.url)}
                  />
                  <span className="att-chip-name">{att.name}</span>
                  <button
                    type="button"
                    className="att-chip-remove"
                    aria-label={`Remove ${att.name}`}
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    disabled={busy}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {showUrlBox && !busy && !waitingForInput && (
            <form className="url-attach-form" onSubmit={handleAddUrl}>
              <input
                type="url"
                className="question-text-input"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com/reference.png"
                autoFocus
              />
              <button type="submit" className="btn-ghost" disabled={!urlInput.trim()}>
                Attach
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setShowUrlBox(false);
                  setUrlInput("");
                }}
              >
                Cancel
              </button>
            </form>
          )}

          <div className="composer-box">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              hidden
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = "";
                void uploadFiles(list);
              }}
            />
            <textarea
              className="composer-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                waitingForInput
                  ? "Answer the pending prompt above first…"
                  : "A product photo of a matte blue ceramic mug on warm oak…"
              }
              rows={2}
              disabled={busy || waitingForInput}
            />
            <div className="composer-toolbar">
              <div className="composer-actions">
                <button
                  type="button"
                  className="btn-attach"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy || uploading || waitingForInput || attachments.length >= 6}
                  title="Upload image (PNG, JPEG, WebP, GIF, max 10 MB)"
                >
                  {uploading ? "Uploading…" : "+ Image"}
                </button>
                <button
                  type="button"
                  className="btn-attach"
                  onClick={() => setShowUrlBox((v) => !v)}
                  disabled={busy || uploading || waitingForInput || attachments.length >= 6}
                  title="Attach image by URL"
                >
                  URL
                </button>
              </div>
              <button
                type="button"
                className="btn-send"
                onClick={handleSend}
                disabled={busy || uploading || !input.trim() || waitingForInput}
              >
                {busy ? "Working…" : "Send"}
              </button>
            </div>
          </div>
        </footer>

        {previewUrl && (
          <div className="lightbox" onClick={() => setPreviewUrl(null)}>
            <img src={previewUrl} alt="Preview" />
          </div>
        )}
      </div>
    </div>
  );
}

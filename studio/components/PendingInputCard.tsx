"use client";

import { useEffect, useRef, useState } from "react";
import type { AgentAnswer, AgentInputRequest, AgentQuestion } from "@fal-ai/client";

type QuestionDraft = {
  selectedOptionIds: string[];
  text: string;
};

function isQuestionAnswered(q: AgentQuestion, draft?: QuestionDraft): boolean {
  if (!draft) return false;
  if (draft.selectedOptionIds.length > 0) return true;
  if (q.allow_text && draft.text.trim().length > 0) return true;
  return false;
}

export function PendingInputCard({
  request,
  busy,
  onSubmit,
}: {
  request: AgentInputRequest;
  busy: boolean;
  onSubmit: (inputRequestId: string, answer: AgentAnswer) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, QuestionDraft>>({});
  const approvalRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const el = formRef.current ?? approvalRef.current;
    el?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [request.id]);

  if (request.status !== "pending") return null;

  if (request.kind === "approval") {
    return (
      <div ref={approvalRef} className="input-request-card">
        <div className="input-request-prompt">{request.prompt}</div>
        <div className="approval-actions">
          {request.accepted_answers.map((decision) => (
            <button
              key={decision}
              type="button"
              className={decision === "approve" ? "btn-approve" : "btn-reject"}
              disabled={busy}
              onClick={() => onSubmit(request.id, { kind: "approval", decision })}
            >
              {decision === "approve" ? "Approve" : "Reject"}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const allAnswered = request.questions.every((q) => isQuestionAnswered(q, drafts[q.id]));

  function toggleOption(q: AgentQuestion, optionId: string) {
    setDrafts((prev) => {
      const current = prev[q.id] ?? { selectedOptionIds: [], text: "" };
      let nextIds: string[];
      if (q.multiple) {
        nextIds = current.selectedOptionIds.includes(optionId)
          ? current.selectedOptionIds.filter((id) => id !== optionId)
          : [...current.selectedOptionIds, optionId];
      } else {
        nextIds = [optionId];
      }
      return { ...prev, [q.id]: { ...current, selectedOptionIds: nextIds } };
    });
  }

  function setQuestionText(qId: string, text: string) {
    setDrafts((prev) => {
      const current = prev[qId] ?? { selectedOptionIds: [], text: "" };
      return { ...prev, [qId]: { ...current, text } };
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (request.kind !== "clarification" || !allAnswered || busy) return;
    const answers = request.questions.map((q) => {
      const d = drafts[q.id] ?? { selectedOptionIds: [], text: "" };
      const trimmed = d.text.trim();
      return {
        question_id: q.id,
        selected_option_ids: d.selectedOptionIds,
        ...(q.allow_text && trimmed ? { text: trimmed } : {}),
      };
    });
    onSubmit(request.id, { kind: "answers", answers });
  }

  return (
    <form ref={formRef} className="input-request-card" onSubmit={handleSubmit}>
      <div className="input-request-prompt">{request.prompt}</div>

      <div className="questions-list">
        {request.questions.map((q) => {
          const draft = drafts[q.id] ?? { selectedOptionIds: [], text: "" };
          return (
            <fieldset key={q.id} className="question-block" disabled={busy}>
              <legend className="question-text">{q.text}</legend>
              {q.options.length > 0 && (
                <div className="options-list">
                  {q.options.map((opt) => {
                    const checked = draft.selectedOptionIds.includes(opt.id);
                    return (
                      <label key={opt.id} className={`option-item${checked ? " option-selected" : ""}`}>
                        <input
                          type={q.multiple ? "checkbox" : "radio"}
                          name={`q-${request.id}-${q.id}`}
                          checked={checked}
                          onChange={() => toggleOption(q, opt.id)}
                        />
                        <span className="option-body">
                          <span className="option-label">{opt.label}</span>
                          {opt.description && <span className="option-desc">{opt.description}</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
              {q.allow_text && (
                <input
                  type="text"
                  className="question-text-input"
                  value={draft.text}
                  onChange={(e) => setQuestionText(q.id, e.target.value)}
                  placeholder="Or type your own answer…"
                />
              )}
            </fieldset>
          );
        })}
      </div>

      <div className="question-footer">
        <button type="submit" className="btn-send" disabled={!allAnswered || busy}>
          {busy ? "Submitting…" : "Submit answer"}
        </button>
      </div>
    </form>
  );
}

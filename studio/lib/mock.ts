import type { AgentAnswer, AgentInputRequest } from "@fal-ai/client";
import type { Snapshot } from "@/lib/snapshot";

export const isMockMode = () => process.env.MOCK_AGENT === "1";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const MOCK_IMAGE_DATA_URL =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 768 768">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2b2623"/>
          <stop offset="100%" stop-color="#5c4028"/>
        </linearGradient>
        <linearGradient id="mug" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#3b6ea5"/>
          <stop offset="100%" stop-color="#1e3a5f"/>
        </linearGradient>
      </defs>
      <rect width="768" height="768" fill="url(#bg)"/>
      <rect x="0" y="520" width="768" height="248" fill="#8b5e34"/>
      <ellipse cx="384" cy="545" rx="145" ry="28" fill="#4a3119" opacity="0.55"/>
      <path d="M500 320 C565 320 565 450 500 450" fill="none" stroke="#29527a" stroke-width="26" stroke-linecap="round"/>
      <rect x="264" y="275" width="240" height="260" rx="28" fill="url(#mug)"/>
      <ellipse cx="384" cy="275" rx="120" ry="22" fill="#4b82bd"/>
      <ellipse cx="384" cy="275" rx="102" ry="15" fill="#2a1d17"/>
      <text x="384" y="690" text-anchor="middle" fill="#f3e8d8" font-family="system-ui,sans-serif" font-size="22">Mock Generated Image</text>
    </svg>`
  );

function baseSnapshot(
  id: string,
  conversationId: string,
  overrides: Partial<Snapshot>
): Snapshot {
  return {
    id,
    status: "in_progress",
    phase: "running",
    conversationId,
    text: "",
    artifacts: [],
    finalArtifactIds: [],
    pending: [],
    operations: [],
    activities: [],
    usage: null,
    error: null,
    isMock: true,
    ...overrides,
  };
}

export async function* mockChatStream(
  message: string,
  existingConversationId?: string
): AsyncGenerator<Snapshot> {
  const id = `mock_resp_${crypto.randomUUID().slice(0, 8)}`;
  const conversationId = existingConversationId || `mock_conv_${crypto.randomUUID().slice(0, 8)}`;

  yield baseSnapshot(id, conversationId, {
    status: "queued",
    phase: "queued",
  });
  await sleep(300);

  if (message.toLowerCase().includes("fail")) {
    yield baseSnapshot(id, conversationId, {
      status: "in_progress",
      phase: "running",
      activities: [
        {
          id: "act_fail_1",
          turn_id: "turn_1",
          kind: "reasoning",
          label: "Analyzing request",
          status: "running",
          started_at: Date.now(),
          content: "Preparing execution...",
        },
      ],
    });
    await sleep(350);

    yield baseSnapshot(id, conversationId, {
      status: "failed",
      phase: "finished",
      error: {
        code: "mock_failure",
        message: "Mock failure: prompt contained 'fail'. Click Retry to test recovery.",
      },
    });
    return;
  }

  yield baseSnapshot(id, conversationId, {
    status: "in_progress",
    phase: "running",
    activities: [
      {
        id: "act_1",
        turn_id: "turn_1",
        kind: "reasoning",
        label: "Checking creative brief",
        status: "running",
        started_at: Date.now(),
        content: "Evaluating ambiguity and lighting options...",
      },
    ],
  });
  await sleep(400);

  if (message.toLowerCase().includes("approve")) {
    const approvalReq: AgentInputRequest = {
      id: `req_approve_${crypto.randomUUID().slice(0, 6)}`,
      type: "fal.input_request",
      status: "pending",
      kind: "approval",
      prompt: "Approve running high-resolution generation (estimated $0.04)?",
      target: { item_id: "op_mock_1", revision: 1 },
      accepted_answers: ["approve", "reject"],
    };

    yield baseSnapshot(id, conversationId, {
      status: "in_progress",
      phase: "waiting_for_input",
      text: "Ready to generate. Please approve the plan below.",
      pending: [approvalReq],
    });
    return;
  }

  const clarificationReq: AgentInputRequest = {
    id: `req_clarify_${crypto.randomUUID().slice(0, 6)}`,
    type: "fal.input_request",
    status: "pending",
    kind: "clarification",
    prompt: "A couple of quick choices before I generate:",
    questions: [
      {
        id: "q_lighting",
        text: "Which lighting style would you like?",
        multiple: false,
        allow_text: true,
        options: [
          { id: "opt_warm", label: "Warm window light", description: "Soft morning shadows" },
          { id: "opt_studio", label: "Studio softbox", description: "Clean commercial lighting" },
        ],
      },
      {
        id: "q_details",
        text: "Include any extra props? (select all that apply)",
        multiple: true,
        allow_text: false,
        options: [
          { id: "opt_steam", label: "Rising steam" },
          { id: "opt_beans", label: "Scattered coffee beans" },
        ],
      },
    ],
  };

  yield baseSnapshot(id, conversationId, {
    status: "in_progress",
    phase: "waiting_for_input",
    text: "I can make that! Tell me your preferred look:",
    pending: [clarificationReq],
  });
}

export async function* mockAnswerStream(
  responseId: string,
  answer: AgentAnswer
): AsyncGenerator<Snapshot> {
  const conversationId = `mock_conv_${responseId.slice(-8)}`;

  if (answer.kind === "approval" && answer.decision === "reject") {
    yield baseSnapshot(responseId, conversationId, {
      status: "completed",
      phase: "finished",
      text: "Got it — I cancelled that generation step. Let me know how you'd like to adjust it.",
    });
    return;
  }

  yield baseSnapshot(responseId, conversationId, {
    status: "in_progress",
    phase: "running",
    text: "Generating your image…",
    operations: [
      {
        id: "op_mock_gen",
        type: "fal.operation",
        kind: "image",
        name: "fal-ai/flux/dev",
        status: "in_progress",
        artifact_ids: [],
        error: null,
        progress: { completed: 1, total: 2, message: "Denoising step 1/2" },
      },
    ],
  });
  await sleep(450);

  yield baseSnapshot(responseId, conversationId, {
    status: "in_progress",
    phase: "running",
    text: "Finalizing image…",
    operations: [
      {
        id: "op_mock_gen",
        type: "fal.operation",
        kind: "image",
        name: "fal-ai/flux/dev",
        status: "in_progress",
        artifact_ids: [],
        error: null,
        progress: { completed: 2, total: 2, message: "Upscaling output" },
      },
    ],
  });
  await sleep(350);

  yield baseSnapshot(responseId, conversationId, {
    status: "completed",
    phase: "finished",
    text: "Here is your generated image.",
    operations: [
      {
        id: "op_mock_gen",
        type: "fal.operation",
        kind: "image",
        name: "fal-ai/flux/dev",
        status: "completed",
        artifact_ids: ["art_mock_1"],
        error: null,
      },
    ],
    artifacts: [
      {
        id: "art_mock_1",
        type: "fal.artifact",
        kind: "media",
        media_type: "image",
        revision: 1,
        produced_by: "op_mock_gen",
        files: [
          {
            role: "primary",
            url: MOCK_IMAGE_DATA_URL,
            mime_type: "image/svg+xml",
          },
        ],
      },
    ],
    finalArtifactIds: ["art_mock_1"],
  });
}

export function mockCancelledSnapshot(responseId: string): Snapshot {
  return baseSnapshot(responseId, `mock_conv_${responseId.slice(-8)}`, {
    status: "cancelled",
    phase: "finished",
    text: "Generation cancelled.",
  });
}

import type {
  AgentAnswer,
  AgentInputRequest,
  AgentInstalledSkill,
  AgentModel,
  AgentSkill,
  AgentSkillContent,
} from "@fal-ai/client";
import type { Snapshot } from "@/lib/snapshot";

export const isMockMode = () => process.env.MOCK_AGENT === "1";

const MOCK_SKILLS: AgentSkill[] = [
  {
    id: "skill-product-studio",
    name: "product-studio",
    description: "Clean e-commerce product photography with softbox lighting and neutral surfaces.",
    body: "Always frame the product centered at 3/4 angle, use soft diffused key light, and avoid cluttered backgrounds.",
    references: {},
    assets: {},
    origin: "fal",
    disabled: false,
    shadowed: false,
    attribution: null,
    sourceRepo: null,
    sourceCommitSha: null,
    sourcePath: null,
    installedAt: null,
    updatedAt: null,
  },
  {
    id: "skill-cinematic-35mm",
    name: "cinematic-35mm",
    description: "35mm anamorphic film look with warm highlights and subtle grain.",
    body: "Use 35mm lens framing, shallow depth of field, natural skin tones, and subtle film halation.",
    references: {},
    assets: {},
    origin: "user",
    disabled: false,
    shadowed: false,
    attribution: null,
    sourceRepo: null,
    sourceCommitSha: null,
    sourcePath: null,
    installedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

export function listMockSkills(): AgentSkill[] {
  return MOCK_SKILLS;
}

export function createMockSkill(input: AgentSkillContent): {
  skill: AgentInstalledSkill;
  presetClash: boolean;
} {
  const now = new Date().toISOString();
  const skill: AgentInstalledSkill = {
    id: `skill-${crypto.randomUUID().slice(0, 8)}`,
    name: input.name,
    description: input.description,
    body: input.body,
    references: input.references ?? {},
    assets: {},
    metadata: {},
    allowedTools: null,
    sourceRepo: null,
    sourceCommitSha: null,
    sourcePath: null,
    installedAt: now,
    updatedAt: now,
  };
  MOCK_SKILLS.unshift({
    ...skill,
    origin: "user",
    disabled: false,
    shadowed: false,
    attribution: null,
  });
  return { skill, presetClash: false };
}

export const MOCK_IMAGE_MODELS: AgentModel[] = [
  {
    id: "mock-flux-dev",
    modelId: "fal-ai/flux/dev",
    title: "FLUX.1 [dev]",
    category: "text-to-image",
    shortDescription: "High-quality general image generation",
    thumbnailUrl: null,
    isFavorited: true,
  },
  {
    id: "mock-flux-schnell",
    modelId: "fal-ai/flux/schnell",
    title: "FLUX.1 [schnell]",
    category: "text-to-image",
    shortDescription: "Fast 4-step image generation",
    thumbnailUrl: null,
    isFavorited: false,
  },
  {
    id: "mock-recraft-v3",
    modelId: "fal-ai/recraft-v3",
    title: "Recraft V3",
    category: "text-to-image",
    shortDescription: "Design, typography, and illustration",
    thumbnailUrl: null,
    isFavorited: false,
  },
];

export const MOCK_VIDEO_MODELS: AgentModel[] = [
  {
    id: "mock-kling-v2",
    modelId: "fal-ai/kling-video/v2/master/text-to-video",
    title: "Kling 2.0 Master",
    category: "text-to-video",
    shortDescription: "Cinematic text-to-video generation",
    thumbnailUrl: null,
    isFavorited: true,
  },
  {
    id: "mock-veo2",
    modelId: "fal-ai/veo2",
    title: "Veo 2",
    category: "text-to-video",
    shortDescription: "Realistic motion and physics",
    thumbnailUrl: null,
    isFavorited: false,
  },
  {
    id: "mock-wan-i2v",
    modelId: "fal-ai/wan-i2v",
    title: "Wan 2.1 I2V",
    category: "image-to-video",
    shortDescription: "Animate reference images into video",
    thumbnailUrl: null,
    isFavorited: false,
  },
];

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

function createMockWavDataUrl(): string {
  // 0.6s gentle 440Hz sine tone encoded as a valid PCM WAV.
  const sampleRate = 8000;
  const numSamples = 4800;
  const dataSize = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.25;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  const base64 = Buffer.from(buf).toString("base64");
  return `data:audio/wav;base64,${base64}`;
}

const MOCK_3D_DATA_URL =
  "data:model/gltf-binary;base64," +
  Buffer.from(
    JSON.stringify({ asset: { version: "2.0", generator: "creative-agent-mock" } })
  ).toString("base64");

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
    activatedSkills: [],
    usage: null,
    error: null,
    isMock: true,
    ...overrides,
  };
}

export async function* mockChatStream(
  message: string,
  existingConversationId?: string,
  skills?: string[]
): AsyncGenerator<Snapshot> {
  const lower = message.toLowerCase();
  const prefix =
    /\b(audio|music|sound|synth|lo-fi|song|voice|sfx)\b/.test(lower)
      ? "mock_resp_audio_"
      : /\b(3d|glb|gltf|mesh|obj)\b/.test(lower)
        ? "mock_resp_3d_"
        : "mock_resp_";
  const id = `${prefix}${crypto.randomUUID().slice(0, 8)}`;
  const conversationId = existingConversationId || `mock_conv_${crypto.randomUUID().slice(0, 8)}`;
  const activatedSkills = skills ?? [];

  yield baseSnapshot(id, conversationId, {
    status: "queued",
    phase: "queued",
    activatedSkills,
  });
  await sleep(300);

  if (message.toLowerCase().includes("fail")) {
    yield baseSnapshot(id, conversationId, {
      status: "in_progress",
      phase: "running",
      activatedSkills,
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
      activatedSkills,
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
    activatedSkills,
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
      activatedSkills,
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
    activatedSkills,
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

  const isAudio = responseId.startsWith("mock_resp_audio_");
  const is3d = responseId.startsWith("mock_resp_3d_");

  yield baseSnapshot(responseId, conversationId, {
    status: "completed",
    phase: "finished",
    text: isAudio
      ? "Here is your generated audio track."
      : is3d
        ? "Here is your generated 3D model."
        : "Here is your generated image.",
    operations: [
      {
        id: "op_mock_gen",
        type: "fal.operation",
        kind: isAudio ? "audio" : is3d ? "3d" : "image",
        name: isAudio
          ? "fal-ai/stable-audio"
          : is3d
            ? "fal-ai/trellis"
            : "fal-ai/flux/dev",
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
        media_type: isAudio ? "audio" : is3d ? "3d" : "image",
        revision: 1,
        produced_by: "op_mock_gen",
        files: [
          isAudio
            ? {
                role: "primary",
                url: createMockWavDataUrl(),
                mime_type: "audio/wav",
              }
            : is3d
              ? {
                  role: "model.glb",
                  url: MOCK_3D_DATA_URL,
                  mime_type: "model/gltf-binary",
                }
              : {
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

"use client";

import type { AgentAnswer, AgentModel, AgentSkill } from "@fal-ai/client";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import {
  getSupabaseBrowserClient,
  isSupabaseClientConfigured,
} from "@/lib/supabase-browser";
import {
  ThreadTurn,
  type Attachment,
  type ModelSelection,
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
  loadSavedPrompts,
  loadSpendLimit,
  MAX_SAVED_PROMPTS,
  saveConversations,
  savePasscode,
  saveSavedPrompts,
  saveSpendLimit,
  type StoredConversation,
} from "@/lib/history";
import type { Snapshot } from "@/lib/snapshot";

const EXAMPLES = [
  {
    label: "Matte blue mug",
    prompt: "A product photo of a matte blue ceramic mug on warm oak",
    image: "/examples/example-1.png",
  },
  {
    label: "Golden hour cyclist",
    prompt: "Editorial portrait of a cyclist at golden hour, 35mm film grain",
    image: "/examples/example-2.png",
  },
  {
    label: "Vintage espresso",
    prompt: "Studio product shot of a vintage espresso machine on warm marble, soft rim light",
    image: "/examples/example-3.png",
  },
  {
    label: "Camera flat-lay",
    prompt: "Minimalist flat-lay of analog camera gear on dark slate, overhead softbox",
    image: "/examples/example-4.png",
  },
];

type TryPrompt = {
  label: string;
  prompt: string;
  needsPhoto: boolean;
};

const TEXT_TRY_PROMPTS: TryPrompt[] = [
  {
    label: "Poster",
    prompt:
      "A minimalist poster for a weekend coffee pop-up, bold type reading 'Slow Sundays', cream and cobalt blue",
    needsPhoto: false,
  },
  {
    label: "Social post",
    prompt:
      "A square Instagram post of a mango smoothie on a bright yellow backdrop, hard summer light",
    needsPhoto: false,
  },
  {
    label: "Interior",
    prompt:
      "A cosy reading corner with a green armchair, afternoon sun and lots of plants",
    needsPhoto: false,
  },
  {
    label: "Packaging",
    prompt:
      "A kraft paper coffee bag mockup with a simple blue label, studio product lighting",
    needsPhoto: false,
  },
  {
    label: "Book cover",
    prompt:
      "Minimalist hardcover book cover with geometric Bauhaus shapes in ochre, ink black, and cream",
    needsPhoto: false,
  },
  {
    label: "Ceramics",
    prompt:
      "Overhead shot of handmade speckled stoneware bowls stacked on raw linen, soft daylight",
    needsPhoto: false,
  },
  {
    label: "Architecture",
    prompt:
      "Brutalist concrete courtyard with a single olive tree and sharp afternoon shadows",
    needsPhoto: false,
  },
  {
    label: "Menu card",
    prompt:
      "Clean bistro brunch menu card on textured ivory paper with a brass clip on dark wood",
    needsPhoto: false,
  },
  {
    label: "Botanical",
    prompt:
      "Macro studio photograph of water droplets on a monstera leaf, soft diffused backlight",
    needsPhoto: false,
  },
  {
    label: "Vinyl sleeve",
    prompt:
      "Jazz vinyl record sleeve mockup resting against a walnut speaker, warm lamp light",
    needsPhoto: false,
  },
  {
    label: "Street shot",
    prompt:
      "Rainy Tokyo alleyway at dusk with warm paper lanterns reflecting on wet cobblestones, 35mm",
    needsPhoto: false,
  },
  {
    label: "Skincare",
    prompt:
      "Frosted amber glass dropper bottle on travertine stone with crisp morning shadows",
    needsPhoto: false,
  },
];

const PHOTO_TRY_PROMPTS: TryPrompt[] = [
  {
    label: "Edit my photo",
    prompt:
      "Replace the background with a clean studio backdrop and keep the subject unchanged",
    needsPhoto: true,
  },
  {
    label: "Restyle my photo",
    prompt: "Turn this photo into a soft watercolour illustration",
    needsPhoto: true,
  },
  {
    label: "Warm film look",
    prompt:
      "Give this photo warm Kodak Portra 400 film tones and subtle grain, keeping the scene intact",
    needsPhoto: true,
  },
  {
    label: "Remove clutter",
    prompt:
      "Clean up background distractions and keep the main subject sharp and untouched",
    needsPhoto: true,
  },
  {
    label: "Studio light",
    prompt:
      "Relight the subject with soft directional studio key light on a neutral charcoal background",
    needsPhoto: true,
  },
  {
    label: "Monochrome",
    prompt:
      "Convert this photo to high-contrast black and white editorial photography",
    needsPhoto: true,
  },
];

const DEFAULT_TRY_PROMPTS: TryPrompt[] = [
  ...TEXT_TRY_PROMPTS.slice(0, 4),
  ...PHOTO_TRY_PROMPTS.slice(0, 2),
];

function sampleItems<T extends { prompt: string }>(
  pool: T[],
  count: number,
  excludePrompts: Set<string>
): T[] {
  const fresh = pool.filter((item) => !excludePrompts.has(item.prompt));
  const source = fresh.length >= count ? fresh : pool;
  const copy = [...source];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function pickTryPrompts(prev?: TryPrompt[]): TryPrompt[] {
  const exclude = new Set((prev ?? []).map((p) => p.prompt));
  return [
    ...sampleItems(TEXT_TRY_PROMPTS, 4, exclude),
    ...sampleItems(PHOTO_TRY_PROMPTS, 2, exclude),
  ];
}

function getLatestConversationImage(conv: StoredConversation): string | null {
  for (let i = conv.turns.length - 1; i >= 0; i--) {
    const turn = conv.turns[i];
    const artifacts = turn.snapshot?.artifacts ?? [];
    for (let a = artifacts.length - 1; a >= 0; a--) {
      const files = artifacts[a].files ?? [];
      for (let f = files.length - 1; f >= 0; f--) {
        const file = files[f];
        if ((file.mime_type || "").startsWith("image") || artifacts[a].media_type === "image") {
          return file.url;
        }
      }
    }
    const att = turn.attachments?.find(
      (x) => x.kind !== "video" && !x.mimeType?.startsWith("video/")
    );
    if (att) return att.url;
  }
  return null;
}

function RetakeLogo() {
  return (
    <svg
      className="brand-logo"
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
      <rect x="11" y="11" width="18" height="18" rx="3" fill="#1F4BFF" />
    </svg>
  );
}

function ThemeToggle({
  theme,
  onToggle,
}: {
  theme: "dark" | "light";
  onToggle: () => void;
}) {
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      className="btn-theme-toggle"
      onClick={onToggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <svg
        className={`theme-icon ${isDark ? "theme-icon-visible" : "theme-icon-hidden"}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
      <svg
        className={`theme-icon ${!isDark ? "theme-icon-visible" : "theme-icon-hidden"}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    </button>
  );
}

function getUrlChatId(): string | null {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get("chat")?.trim();
  return id || null;
}

function setUrlChatId(id: string | null, replace = false) {
  if (typeof window === "undefined") return;
  const target = id ? `/?chat=${encodeURIComponent(id)}` : "/";
  const current = window.location.pathname + window.location.search;
  if (current === target) return;
  if (replace) window.history.replaceState(null, "", target);
  else window.history.pushState(null, "", target);
}

function AuthShowcaseSlider() {
  const [pos, setPos] = useState(50);

  return (
    <div className="auth-slider">
      <img
        className="auth-slider-img"
        src="/examples/after.png"
        alt="Edited example with dark slate background"
      />
      <img
        className="auth-slider-img auth-slider-before"
        src="/examples/before.png"
        alt="Original example"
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
      <div className="auth-slider-caption">
        Changed with one sentence: dark slate background
      </div>
    </div>
  );
}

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
  const [imageModels, setImageModels] = useState<AgentModel[]>([]);
  const [videoModels, setVideoModels] = useState<AgentModel[]>([]);
  const [selectedImageModel, setSelectedImageModel] = useState("");
  const [selectedVideoModel, setSelectedVideoModel] = useState("");
  const [skills, setSkills] = useState<AgentSkill[]>([]);
  const [queuedSkills, setQueuedSkills] = useState<string[]>([]);
  const [showSkillsPanel, setShowSkillsPanel] = useState(false);
  const [showCreateSkill, setShowCreateSkill] = useState(false);
  const [skillName, setSkillName] = useState("");
  const [skillDesc, setSkillDesc] = useState("");
  const [skillBody, setSkillBody] = useState("");
  const [skillSaving, setSkillSaving] = useState(false);
  const [skillError, setSkillError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [restoringChat, setRestoringChat] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [requiresPhoto, setRequiresPhoto] = useState(false);
  const [savedPrompts, setSavedPrompts] = useState<string[]>([]);
  const [tryPrompts, setTryPrompts] = useState<TryPrompt[]>(DEFAULT_TRY_PROMPTS);

  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const syncedUserRef = useRef<string | null>(null);
  const activeUpdatedAtRef = useRef<number>(Date.now());
  const conversationsRef = useRef<StoredConversation[]>([]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const lastSnap = [...turns].reverse().find((t) => t.snapshot)?.snapshot;
  const falConversationId =
    [...turns].reverse().find((t) => t.snapshot?.conversationId)?.snapshot?.conversationId ||
    undefined;
  const waitingForInput = lastSnap?.phase === "waiting_for_input";
  const missingRequiredPhoto = requiresPhoto && attachments.length === 0;
  const activeConversationSkills = lastSnap?.activatedSkills ?? [];
  const allActiveSkills = Array.from(new Set([...activeConversationSkills, ...queuedSkills]));
  const { total: totalSpend, hasRealCost } = getTotalSpend(conversations);
  const limitReached = hasRealCost && totalSpend >= spendLimit;

  function authHeaders(
    extra?: Record<string, string>,
    codeOverride?: string,
    tokenOverride?: string
  ): Record<string, string> {
    const activeCode = codeOverride ?? passcode;
    const token = tokenOverride ?? accessTokenRef.current ?? session?.access_token;
    return {
      ...(extra ?? {}),
      ...(activeCode ? { "x-app-passcode": activeCode } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  async function loadModels(codeOverride?: string, tokenOverride?: string) {
    try {
      const res = await fetch("/api/models", {
        headers: authHeaders(undefined, codeOverride, tokenOverride),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.image)) setImageModels(data.image);
      if (Array.isArray(data.video)) setVideoModels(data.video);
    } catch {
      // Keep Auto option if model catalog fetch fails.
    }
  }

  async function loadSkills(codeOverride?: string, convId?: string, tokenOverride?: string) {
    try {
      const qs = convId ? `?conversationId=${encodeURIComponent(convId)}` : "";
      const res = await fetch(`/api/skills${qs}`, {
        headers: authHeaders(undefined, codeOverride, tokenOverride),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.skills)) setSkills(data.skills);
    } catch {
      // Ignore skill list fetch failure.
    }
  }

  async function syncRemoteConversations(token: string, codeOverride?: string) {
    if (getUrlChatId()) {
      setRestoringChat(true);
    }
    try {
      const res = await fetch("/api/conversations", {
        headers: authHeaders(undefined, codeOverride, token),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data.conversations)) return;
      const remote = (data.conversations as StoredConversation[]).sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
      setConversations(remote);
      saveConversations(remote);
      const urlChatId = getUrlChatId();
      if (urlChatId) {
        const match = remote.find((c) => c.id === urlChatId);
        if (match) {
          activeUpdatedAtRef.current = match.updatedAt;
          setActiveConvId(match.id);
          setTurns(match.turns);
          const unfinished = [...match.turns]
            .reverse()
            .find((t) => isUnfinishedSnapshot(t.snapshot));
          if (unfinished?.snapshot?.id) {
            void resumeTurn(unfinished.id, unfinished.snapshot.id, token);
          }
          return;
        }
        // Unknown ?chat= id opens a new chat and cleans the URL.
        setUrlChatId(null, true);
      }
      activeUpdatedAtRef.current = Date.now();
      setActiveConvId(crypto.randomUUID());
      setTurns([]);
    } catch {
      // Keep local cache if remote sync fails.
    } finally {
      setRestoringChat(false);
    }
  }

  function updateTurn(turnId: string, patch: Partial<Turn>) {
    setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, ...patch } : t)));
  }

  async function readNdjsonStream(
    res: Response,
    turnId: string,
    clearPendingOnSnapshot = false
  ): Promise<{ lastSnap?: Snapshot; hadError: boolean }> {
    if (!res.ok || !res.body) {
      if (res.status === 401) setEditingPasscode(true);
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || `Request failed (${res.status}).`);
    }

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    let lastSnap: Snapshot | undefined;
    let hadError = false;
    const handleLine = (line: string) => {
      if (!line.trim()) return;
      const data = JSON.parse(line) as Snapshot & { error?: { message: string } };
      if (data.id) {
        lastSnap = data;
        updateTurn(turnId, {
          snapshot: data, // full snapshot: replace, never append
          ...(clearPendingOnSnapshot ? { pendingSubmission: undefined } : {}),
        });
      } else if (data.error) {
        hadError = true;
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
    return { lastSnap, hadError };
  }

  async function resumeTurn(
    turnId: string,
    responseId: string,
    tokenOverride?: string,
    attempt = 0
  ) {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setBusy(true);
    updateTurn(turnId, { error: undefined });
    let shouldReconnect = false;
    try {
      const res = await fetch(`/api/responses/${encodeURIComponent(responseId)}`, {
        headers: authHeaders(undefined, undefined, tokenOverride),
        signal: controller.signal,
      });
      const { lastSnap: streamSnap, hadError } = await readNdjsonStream(res, turnId);
      if (
        !hadError &&
        !controller.signal.aborted &&
        streamSnap?.id &&
        isUnfinishedSnapshot(streamSnap) &&
        attempt < 5
      ) {
        shouldReconnect = true;
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        updateTurn(turnId, { error: (e as Error).message || "Failed to resume response." });
      }
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      if (!shouldReconnect) setBusy(false);
    }
    if (shouldReconnect) {
      await resumeTurn(turnId, responseId, tokenOverride, attempt + 1);
    }
  }

  // Load local preferences, watch Supabase auth session, and sync remote conversations.
  useEffect(() => {
    const savedTheme =
      typeof window !== "undefined" &&
      window.localStorage.getItem("creative-agent:theme:v1") === "light"
        ? "light"
        : "dark";
    setTheme(savedTheme);
    document.documentElement.setAttribute("data-theme", savedTheme);
    setTryPrompts(pickTryPrompts());

    const limit = loadSpendLimit();
    setSpendLimit(limit);
    setLimitDraft(String(limit));
    const savedPasscode = loadPasscode();
    setPasscode(savedPasscode);
    setPasscodeDraft(savedPasscode);

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setAuthReady(true);
      setHydrated(true);
      return;
    }

    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const current = data.session;
      accessTokenRef.current = current?.access_token ?? null;
      setSession(current);
      setAuthReady(true);
      setHydrated(true);
      if (current?.access_token) {
        syncedUserRef.current = current.user.id;
        setSavedPrompts(loadSavedPrompts(current.user.id));
        const urlChatId = getUrlChatId();
        if (urlChatId) {
          const cached = loadConversations();
          const cachedMatch = cached.find((c) => c.id === urlChatId);
          if (cachedMatch) {
            setConversations(cached);
            activeUpdatedAtRef.current = cachedMatch.updatedAt;
            setActiveConvId(cachedMatch.id);
            setTurns(cachedMatch.turns);
          } else {
            setRestoringChat(true);
          }
        }
        void loadModels(savedPasscode, current.access_token);
        void loadSkills(savedPasscode, undefined, current.access_token);
        void syncRemoteConversations(current.access_token, savedPasscode);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      accessTokenRef.current = nextSession?.access_token ?? null;
      setSession(nextSession);
      if (nextSession?.access_token) {
        if (
          event === "INITIAL_SESSION" ||
          event === "TOKEN_REFRESHED" ||
          syncedUserRef.current === nextSession.user.id
        ) {
          return;
        }
        syncedUserRef.current = nextSession.user.id;
        setSavedPrompts(loadSavedPrompts(nextSession.user.id));
        void loadModels(savedPasscode, nextSession.access_token);
        void loadSkills(savedPasscode, undefined, nextSession.access_token);
        void syncRemoteConversations(nextSession.access_token, savedPasscode);
      } else {
        syncedUserRef.current = null;
        setSavedPrompts([]);
        setConversations([]);
        setTurns([]);
        setActiveConvId(crypto.randomUUID());
        setUrlChatId(null, true);
      }
    });

    const onPopState = () => {
      const chatId = getUrlChatId();
      if (!chatId) {
        activeUpdatedAtRef.current = Date.now();
        setActiveConvId(crypto.randomUUID());
        setTurns([]);
        return;
      }
      const match = conversationsRef.current.find((c) => c.id === chatId);
      if (match) {
        activeUpdatedAtRef.current = match.updatedAt;
        setActiveConvId(match.id);
        setTurns(match.turns);
        const unfinished = [...match.turns]
          .reverse()
          .find((t) => isUnfinishedSnapshot(t.snapshot));
        if (unfinished?.snapshot?.id) {
          void resumeTurn(unfinished.id, unfinished.snapshot.id);
        }
      } else {
        activeUpdatedAtRef.current = Date.now();
        setActiveConvId(crypto.randomUUID());
        setTurns([]);
        setUrlChatId(null, true);
      }
    };
    window.addEventListener("popstate", onPopState);

    return () => {
      cancelled = true;
      window.removeEventListener("popstate", onPopState);
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist active conversation to localStorage and Supabase whenever turns update.
  useEffect(() => {
    if (!hydrated || turns.length === 0) return;
    const title = deriveTitle(turns);
    const updatedAt = activeUpdatedAtRef.current;
    setConversations((prev) => {
      const existing = prev.find((c) => c.id === activeConvId);
      const updated: StoredConversation = {
        id: activeConvId,
        title,
        updatedAt,
        turns,
      };
      const next = existing
        ? prev.map((c) => (c.id === activeConvId ? updated : c))
        : [updated, ...prev];
      const sorted = [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      saveConversations(sorted);
      return sorted;
    });

    if (session?.access_token) {
      const timer = setTimeout(() => {
        void fetch("/api/conversations", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ id: activeConvId, title, turns, updatedAt }),
        });
      }, 300);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns, activeConvId, hydrated, session?.access_token]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length]);

  async function runTurn(
    turnId: string,
    prompt: string,
    turnAttachments?: Attachment[],
    convId?: string,
    models?: ModelSelection,
    turnSkills?: string[]
  ) {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setBusy(true);
    updateTurn(turnId, { error: undefined, pendingSubmission: undefined });
    let reconnectId: string | undefined;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        signal: controller.signal,
        body: JSON.stringify({
          message: prompt,
          conversationId: convId?.trim() ? convId.trim() : undefined,
          clientConversationId: activeConvId,
          ...(turnAttachments && turnAttachments.length > 0
            ? {
                attachments: turnAttachments.map((a) => ({
                  url: a.url,
                  ...(a.mimeType ? { mimeType: a.mimeType } : {}),
                  ...(a.kind ? { kind: a.kind } : {}),
                })),
              }
            : {}),
          ...(models && (models.image || models.video) ? { models } : {}),
          ...(turnSkills && turnSkills.length > 0 ? { skills: turnSkills } : {}),
        }),
      });
      const { lastSnap: streamSnap, hadError } = await readNdjsonStream(res, turnId);
      if (
        !hadError &&
        !controller.signal.aborted &&
        streamSnap?.id &&
        isUnfinishedSnapshot(streamSnap)
      ) {
        reconnectId = streamSnap.id;
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        updateTurn(turnId, { error: (e as Error).message || "Request failed." });
      }
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      if (!reconnectId) setBusy(false);
    }
    if (reconnectId) {
      await resumeTurn(turnId, reconnectId);
    }
  }

  async function submitAnswer(turnId: string, submission: PendingSubmission) {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setBusy(true);
    updateTurn(turnId, { error: undefined, pendingSubmission: submission });
    let reconnectId: string | undefined;
    try {
      const res = await fetch("/api/answer", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        signal: controller.signal,
        body: JSON.stringify(submission),
      });
      const { lastSnap: streamSnap, hadError } = await readNdjsonStream(res, turnId, true);
      if (
        !hadError &&
        !controller.signal.aborted &&
        streamSnap?.id &&
        isUnfinishedSnapshot(streamSnap)
      ) {
        reconnectId = streamSnap.id;
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        updateTurn(turnId, { error: (e as Error).message || "Answer request failed." });
      }
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      if (!reconnectId) setBusy(false);
    }
    if (reconnectId) {
      await resumeTurn(turnId, reconnectId);
    }
  }

  async function handleCancel(responseId: string, turnId: string) {
    if (cancelling) return;
    if (!responseId) {
      streamAbortRef.current?.abort();
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                snapshot: {
                  id: `local_cancelled_${t.id}`,
                  status: "cancelled",
                  phase: "finished",
                  conversationId: "",
                  text: "",
                  artifacts: [],
                  finalArtifactIds: [],
                  pending: [],
                  operations: [],
                  activities: [],
                  activatedSkills: [],
                  usage: null,
                  error: null,
                  isMock: false,
                },
              }
            : t
        )
      );
      setBusy(false);
      return;
    }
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
            kind: data.kind === "video" || file.type.startsWith("video/") ? "video" : "image",
            mimeType: data.mimeType || file.type,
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
    if (!prompt || busy || uploading || waitingForInput || missingRequiredPhoto) return;
    if (limitReached) {
      setSpendError(
        `Spend limit of $${spendLimit.toFixed(2)} reached ($${totalSpend.toFixed(2)} used). Raise the limit in the header or clear old chats to continue.`
      );
      return;
    }
    setSpendError(null);
    activeUpdatedAtRef.current = Date.now();
    if (turns.length === 0) {
      setUrlChatId(activeConvId);
    }
    const turnId = crypto.randomUUID();
    const turnAttachments = attachments.length > 0 ? [...attachments] : undefined;
    const turnModels: ModelSelection | undefined =
      selectedImageModel || selectedVideoModel
        ? {
            ...(selectedImageModel ? { image: selectedImageModel } : {}),
            ...(selectedVideoModel ? { video: selectedVideoModel } : {}),
          }
        : undefined;
    const turnSkills = allActiveSkills.length > 0 ? [...allActiveSkills] : undefined;
    setInput("");
    setAttachments([]);
    setRequiresPhoto(false);
    setShowUrlBox(false);
    setUrlInput("");
    setShowSkillsPanel(false);
    setQueuedSkills([]);
    setUploadError(null);
    const startedAt = Date.now();
    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        prompt,
        startedAt,
        attachments: turnAttachments,
        models: turnModels,
        skills: turnSkills,
      },
    ]);
    void runTurn(turnId, prompt, turnAttachments, falConversationId, turnModels, turnSkills);
  }

  function handleAnswer(
    turnId: string,
    responseId: string,
    inputRequestId: string,
    answer: AgentAnswer
  ) {
    if (busy) return;
    activeUpdatedAtRef.current = Date.now();
    updateTurn(turnId, { startedAt: Date.now() });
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
    updateTurn(turn.id, { startedAt: Date.now() });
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
    const prevConvId =
      turns
        .slice(0, idx)
        .reverse()
        .find((t) => t.snapshot?.conversationId)?.snapshot?.conversationId || undefined;
    void runTurn(turn.id, turn.prompt, turn.attachments, prevConvId, turn.models, turn.skills);
  }

  async function handleTryAgainRunning(turn: Turn) {
    await handleCancel(turn.snapshot?.id ?? "", turn.id);
    const startedAt = Date.now();
    const newTurnId = crypto.randomUUID();
    activeUpdatedAtRef.current = startedAt;
    const idx = turns.findIndex((t) => t.id === turn.id);
    const prevConvId =
      turns
        .slice(0, idx)
        .reverse()
        .find((t) => t.snapshot?.conversationId)?.snapshot?.conversationId || undefined;
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turn.id
          ? {
              id: newTurnId,
              prompt: turn.prompt,
              startedAt,
              attachments: turn.attachments,
              models: turn.models,
              skills: turn.skills,
            }
          : t
      )
    );
    void runTurn(newTurnId, turn.prompt, turn.attachments, prevConvId, turn.models, turn.skills);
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
    void loadModels(trimmed);
    void loadSkills(trimmed, falConversationId);
  }

  function toggleQueuedSkill(name: string) {
    if (activeConversationSkills.includes(name)) return;
    setQueuedSkills((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  }

  function handleRunSkill(skill: AgentSkill) {
    if (busy || waitingForInput) return;
    if (!activeConversationSkills.includes(skill.name) && !queuedSkills.includes(skill.name)) {
      setQueuedSkills((prev) => [...prev, skill.name]);
    }
    if (!input.trim()) {
      setInput(`Use the ${skill.name} skill: ${skill.description}`);
    }
    setShowSkillsPanel(false);
  }

  async function handleCreateSkill(e: React.FormEvent) {
    e.preventDefault();
    if (skillSaving) return;
    setSkillSaving(true);
    setSkillError(null);
    try {
      const res = await fetch("/api/skills", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          name: skillName.trim(),
          description: skillDesc.trim(),
          body: skillBody.trim(),
        }),
      });
      if (res.status === 401) setEditingPasscode(true);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.skill) {
        throw new Error(data?.error || `Failed to create skill (${res.status}).`);
      }
      setSkillName("");
      setSkillDesc("");
      setSkillBody("");
      setShowCreateSkill(false);
      await loadSkills(undefined, falConversationId);
      setQueuedSkills((prev) =>
        prev.includes(data.skill.name) ? prev : [...prev, data.skill.name]
      );
    } catch (err) {
      setSkillError((err as Error).message || "Failed to create skill.");
    } finally {
      setSkillSaving(false);
    }
  }

  function handleNewChat() {
    if (busy) return;
    activeUpdatedAtRef.current = Date.now();
    setActiveConvId(crypto.randomUUID());
    setTurns([]);
    setUrlChatId(null);
    setTryPrompts((prev) => pickTryPrompts(prev));
    setInput("");
    setAttachments([]);
    setRequiresPhoto(false);
    setQueuedSkills([]);
    setShowSkillsPanel(false);
    setShowUrlBox(false);
    setUrlInput("");
    setUploadError(null);
    setFailedFiles([]);
    setSidebarOpen(false);
  }

  function handleSelectConversation(conv: StoredConversation) {
    if (busy) return;
    activeUpdatedAtRef.current = conv.updatedAt;
    setActiveConvId(conv.id);
    setTurns(conv.turns);
    setUrlChatId(conv.id);
    setInput("");
    setAttachments([]);
    setQueuedSkills([]);
    setShowSkillsPanel(false);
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
    if (session?.access_token) {
      void fetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
    }
    if (id === activeConvId) {
      activeUpdatedAtRef.current = Date.now();
      setActiveConvId(crypto.randomUUID());
      setTurns([]);
      setUrlChatId(null, true);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmail.trim(),
        password: authPassword,
      });
      if (error) throw error;
    } catch (err) {
      setAuthError((err as Error).message || "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("creative-agent:theme:v1", next);
    } catch {
      // Ignore storage errors.
    }
  }

  async function handleSignOut() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  function handleEditImage(url: string, label: string, presetPrompt?: string) {
    if (busy || waitingForInput) return;
    setAttachments((prev) => {
      if (prev.some((a) => a.url === url)) return prev;
      if (prev.length >= 6) return prev;
      return [
        ...prev,
        {
          id: crypto.randomUUID(),
          url,
          name: label || "image",
          source: "url",
          kind: "image",
          mimeType: "image/png",
        },
      ];
    });
    if (presetPrompt !== undefined) {
      setInput(presetPrompt);
    }
    setUploadError(null);
    setTimeout(() => {
      composerRef.current?.focus();
    }, 0);
  }

  function handleTryAgain(prompt: string) {
    if (busy || waitingForInput) return;
    setInput(prompt);
    setTimeout(() => {
      composerRef.current?.focus();
    }, 0);
  }

  function handleSavePrompt(prompt: string) {
    const userId = session?.user?.id;
    const trimmed = prompt.trim();
    if (!userId || !trimmed) return;
    setSavedPrompts((prev) => {
      if (prev.includes(trimmed)) return prev;
      const next = [trimmed, ...prev].slice(0, MAX_SAVED_PROMPTS);
      saveSavedPrompts(userId, next);
      return next;
    });
  }

  function handleDeleteSavedPrompt(prompt: string) {
    const userId = session?.user?.id;
    if (!userId) return;
    setSavedPrompts((prev) => {
      const next = prev.filter((p) => p !== prompt);
      saveSavedPrompts(userId, next);
      return next;
    });
  }

  if (!authReady) {
    return (
      <div className="auth-shell">
        <div className="auth-card">Loading…</div>
      </div>
    );
  }

  if (!isSupabaseClientConfigured()) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="brand-lockup">
            <RetakeLogo />
            <h1>Retake</h1>
          </div>
          <p className="auth-sub">
            Supabase auth is required in V2. Add{" "}
            <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
            <code>studio/.env.local</code>, run{" "}
            <code>studio/supabase/schema.sql</code> in your Supabase SQL Editor,
            and restart the server.
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="auth-shell">
        <div className="auth-top-right">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </div>
        <div className="auth-left">
          <AuthShowcaseSlider />
        </div>
        <div className="auth-right">
          <form className="auth-form" onSubmit={handleAuthSubmit}>
            <div className="auth-brand-row">
              <RetakeLogo />
              <h1 className="auth-brand-lg">Retake</h1>
            </div>
            <p className="auth-tagline">
              Describe an image, or upload a photo and say what to change.
            </p>
            {authError && (
              <div className="error-box" role="alert">
                <span>{authError}</span>
              </div>
            )}
            {authNotice && <div className="auth-notice">{authNotice}</div>}
            <input
              type="email"
              className="question-text-input"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="Email address"
              required
            />
            <input
              type="password"
              className="question-text-input"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="Password"
              minLength={6}
              required
            />
            <button type="submit" className="btn-send" disabled={authBusy}>
              {authBusy ? "Working…" : "Sign in"}
            </button>

            <ul className="auth-highlights">
              <li>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="M21 15l-5-5L5 21" />
                </svg>
                <span>Create images from a description</span>
              </li>
              <li>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
                <span>Edit your own photos</span>
              </li>
              <li>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <span>Pick up any chat where you left it</span>
              </li>
            </ul>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-layout">
      <aside className={`history-sidebar${sidebarOpen ? " open" : ""}`}>
        <div className="sidebar-top">
          <button type="button" className="btn-new-chat" onClick={handleNewChat} disabled={busy}>
            <span className="new-chat-plus">+</span> New chat
          </button>
        </div>
        <div className="history-list">
          {conversations.length === 0 ? (
            <div className="history-empty">No saved conversations yet</div>
          ) : (
            conversations.map((conv) => {
              const thumb = getLatestConversationImage(conv);
              return (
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
                  {thumb ? (
                    <img src={thumb} alt="" className="history-thumb" />
                  ) : (
                    <span className="history-thumb-fallback" aria-hidden="true">
                      <RetakeLogo />
                    </span>
                  )}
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
              );
            })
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
            <div className="brand-lockup">
              <RetakeLogo />
              <h1 className="studio-title">Retake</h1>
            </div>
          </div>
          <div className="header-right">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button
              type="button"
              className="btn-ghost"
              onClick={handleSignOut}
              title={session.user.email || "Sign out"}
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="thread-scroll">
          <div className="thread-inner">
            {turns.length === 0 ? (
              restoringChat ? (
                <div className="empty-state">
                  <p className="auth-sub">Loading chat…</p>
                </div>
              ) : (
              <div className="empty-state">
                <h2 className="empty-heading">What are we making?</h2>
                <div className="empty-examples-grid">
                  {EXAMPLES.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      className="example-card"
                      onClick={() => {
                        setRequiresPhoto(false);
                        setInput(ex.prompt);
                        composerRef.current?.focus();
                      }}
                    >
                      <img src={ex.image} alt={ex.label} className="example-thumb" />
                      <span className="example-label">{ex.label}</span>
                    </button>
                  ))}
                </div>

                <div className="try-section">
                  <div className="try-heading">Or try one of these</div>
                  <div className="try-grid">
                    {tryPrompts.map((item) => (
                      <button
                        key={`${item.label}-${item.prompt}`}
                        type="button"
                        className="try-row"
                        onClick={() => {
                          setInput(item.prompt);
                          setRequiresPhoto(item.needsPhoto);
                          setTimeout(() => {
                            composerRef.current?.focus();
                          }, 0);
                          if (item.needsPhoto && attachments.length === 0) {
                            fileInputRef.current?.click();
                          }
                        }}
                      >
                        <span className="try-arrow" aria-hidden="true">→</span>
                        <span className="try-text">
                          <span className="try-label">{item.label}:</span>{" "}
                          <span className="try-prompt">{item.prompt}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {savedPrompts.length > 0 && (
                  <div className="try-section">
                    <div className="try-heading">Your saved prompts</div>
                    <div className="saved-prompts-list">
                      {savedPrompts.map((prompt) => (
                        <div key={prompt} className="saved-prompt-item">
                          <button
                            type="button"
                            className="saved-prompt-btn"
                            onClick={() => {
                              setRequiresPhoto(false);
                              setInput(prompt);
                              composerRef.current?.focus();
                            }}
                          >
                            <span className="try-arrow" aria-hidden="true">→</span>
                            <span className="saved-prompt-text">{prompt}</span>
                          </button>
                          <button
                            type="button"
                            className="saved-prompt-del"
                            aria-label={`Delete saved prompt: ${prompt}`}
                            onClick={() => handleDeleteSavedPrompt(prompt)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              )
            ) : (
              (() => {
                const latestResultTurnId = [...turns]
                  .reverse()
                  .find(
                    (t) =>
                      t.snapshot?.phase === "finished" &&
                      t.snapshot.artifacts.some((a) =>
                        a.files?.some((f) => f.mime_type.startsWith("image/"))
                      )
                  )?.id;
                return turns.map((turn) => (
                  <ThreadTurn
                    key={turn.id}
                    turn={turn}
                    firstPrompt={turns[0]?.prompt}
                    isLatestResult={turn.id === latestResultTurnId}
                    busy={busy}
                    cancelling={cancelling}
                    isPromptSaved={savedPrompts.includes(turn.prompt.trim())}
                    onRetry={handleRetry}
                    onCancel={handleCancel}
                    onAnswer={handleAnswer}
                    onPreviewImage={setPreviewUrl}
                    onEditImage={handleEditImage}
                    onTryAgain={handleTryAgain}
                    onTryAgainRunning={(t) => void handleTryAgainRunning(t)}
                    onSavePrompt={handleSavePrompt}
                  />
                ));
              })()
            )}
            <div ref={endRef} />
          </div>
        </main>

        <footer className="composer-wrap">
          <div className="composer-inner">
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
                  {att.kind === "video" || att.mimeType?.startsWith("video/") ? (
                    <span className="att-chip-video-badge">MP4/WebM</span>
                  ) : (
                    <img
                      src={att.url}
                      alt={att.name}
                      className="att-chip-thumb"
                      onClick={() => setPreviewUrl(att.url)}
                    />
                  )}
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

          {allActiveSkills.length > 0 && (
            <div className="active-skills-bar">
              <span className="active-skills-label">Active skills:</span>
              {allActiveSkills.map((name) => {
                const persisted = activeConversationSkills.includes(name);
                return (
                  <span key={name} className="skill-pill-active">
                    {name}
                    {!persisted && (
                      <button
                        type="button"
                        className="att-chip-remove"
                        onClick={() => toggleQueuedSkill(name)}
                        aria-label={`Remove ${name}`}
                      >
                        ×
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          )}

          {showSkillsPanel && !busy && !waitingForInput && (
            <div className="skills-panel">
              <div className="skills-panel-header">
                <strong>Saved skills</strong>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setShowCreateSkill((v) => !v)}
                  >
                    {showCreateSkill ? "Back to list" : "+ New skill"}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setShowSkillsPanel(false)}
                  >
                    Close
                  </button>
                </div>
              </div>

              {skillError && (
                <div className="error-box" role="alert">
                  <span>{skillError}</span>
                </div>
              )}

              {showCreateSkill ? (
                <form className="skill-create-form" onSubmit={handleCreateSkill}>
                  <input
                    type="text"
                    className="question-text-input"
                    value={skillName}
                    onChange={(e) => setSkillName(e.target.value)}
                    placeholder="Skill name (e.g. studio-mug)"
                    required
                  />
                  <input
                    type="text"
                    className="question-text-input"
                    value={skillDesc}
                    onChange={(e) => setSkillDesc(e.target.value)}
                    placeholder="Short description"
                    required
                  />
                  <textarea
                    className="question-text-input"
                    value={skillBody}
                    onChange={(e) => setSkillBody(e.target.value)}
                    placeholder="Skill instructions / prompt recipe…"
                    rows={3}
                    required
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button type="submit" className="btn-send" disabled={skillSaving}>
                      {skillSaving ? "Saving…" : "Save skill"}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="skills-list">
                  {skills.length === 0 ? (
                    <div className="history-empty">No saved skills yet.</div>
                  ) : (
                    skills.map((skill) => {
                      const persisted = activeConversationSkills.includes(skill.name);
                      const queued = queuedSkills.includes(skill.name);
                      return (
                        <div key={skill.id} className="skill-row">
                          <div className="skill-row-info">
                            <div className="skill-row-title">
                              <span>{skill.name}</span>
                              <span className="pill">{skill.origin}</span>
                            </div>
                            <div className="skill-row-desc">{skill.description}</div>
                          </div>
                          <div className="skill-row-actions">
                            <button
                              type="button"
                              className="btn-ghost"
                              disabled={persisted}
                              onClick={() => toggleQueuedSkill(skill.name)}
                            >
                              {persisted ? "Active" : queued ? "Queued ✓" : "Activate"}
                            </button>
                            <button
                              type="button"
                              className="btn-attach"
                              onClick={() => handleRunSkill(skill)}
                            >
                              Run
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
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
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm"
              hidden
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = "";
                void uploadFiles(list);
              }}
            />
            <textarea
              ref={composerRef}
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
                  : attachments.length > 0
                    ? "What should change?"
                    : "Describe an image…"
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
                <label className="model-picker">
                  <span>Image</span>
                  <select
                    className="model-select"
                    value={selectedImageModel}
                    onChange={(e) => setSelectedImageModel(e.target.value)}
                    disabled={busy || waitingForInput}
                    aria-label="Image model"
                  >
                    <option value="">Auto</option>
                    {imageModels.map((m) => (
                      <option key={m.modelId} value={m.modelId}>
                        {m.title || m.modelId}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="composer-send-wrap">
                {missingRequiredPhoto && (
                  <span className="photo-hint">Add a photo first</span>
                )}
                <button
                  type="button"
                  className="btn-send"
                  onClick={handleSend}
                  disabled={
                    busy ||
                    uploading ||
                    !input.trim() ||
                    waitingForInput ||
                    missingRequiredPhoto
                  }
                >
                  {busy ? "Working…" : "Send"}
                </button>
              </div>
            </div>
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

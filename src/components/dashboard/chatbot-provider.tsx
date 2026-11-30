"use client";

import { usePathname } from "next/navigation";
import { Compass } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { Category } from "@/lib/types";
import { ChatbotPanel, type ChatEntry } from "./chatbot-panel";
import type { CardOpportunity } from "./opportunity-card";

const FREE_DAILY_INSIGHT_LIMIT = 5;

type SaveStatus = "saved" | "applied" | null;

type OpenOpportunityOptions = {
  autoAnalyze?: boolean;
  initialPrompt?: string;
  status?: SaveStatus;
  onStatusChange?: (next: SaveStatus) => void;
};

type ChatbotContextValue = {
  isOpen: boolean;
  activeOpportunity: CardOpportunity | null;
  plan: "free" | "pro";
  insightsUsed: number;
  insightsLimit: number;
  recordInsightUsed: () => void;
  openGeneralChat: () => void;
  openWithOpportunity: (opp: CardOpportunity, options?: OpenOpportunityOptions) => void;
  closeChat: () => void;
  clearOpportunity: () => void;
};

const ChatbotContext = createContext<ChatbotContextValue | null>(null);

const AUTO_FIT_PROMPT =
  "Give me a concise fit check for this opportunity based on my profile and its details, and ask one relevant follow-up question.";

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useChatbot() {
  const ctx = useContext(ChatbotContext);
  if (!ctx) throw new Error("useChatbot must be used within ChatbotProvider");
  return ctx;
}

export function ChatbotProvider({
  firstName,
  plan = "free",
  initialInsightsUsed = 0,
  allowedCategories,
  children,
}: {
  firstName: string;
  plan?: "free" | "pro";
  initialInsightsUsed?: number;
  allowedCategories?: Category[];
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const reduced = useReducedMotion();
  const onProfile = usePathname()?.startsWith("/dashboard/profile") ?? false;
  const [rawActiveOpportunity, setActiveOpportunity] = useState<CardOpportunity | null>(null);
  const activeOpportunity =
    rawActiveOpportunity && allowedCategories && !allowedCategories.includes(rawActiveOpportunity.category)
      ? null
      : rawActiveOpportunity;
  const [insightsUsed, setInsightsUsed] = useState(initialInsightsUsed);
  const [threads, setThreads] = useState<Record<string, ChatEntry[]>>({});
  const [loadingByKey, setLoadingByKey] = useState<Record<string, boolean>>({});
  const [streamingByKey, setStreamingByKey] = useState<Record<string, string | null>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  const threadsRef = useRef<Record<string, ChatEntry[]>>({});
  const loadedKeysRef = useRef<Set<string>>(new Set());
  const inflightLoadRef = useRef<Map<string, Promise<ChatEntry[]>>>(new Map());
  const abortRef = useRef<Record<string, AbortController>>({});

  const recordInsightUsed = useCallback(() => {
    setInsightsUsed((n) => n + 1);
  }, []);

  const updateThread = useCallback((key: string, updater: (prev: ChatEntry[]) => ChatEntry[]) => {
    setThreads((prev) => {
      const nextList = updater(prev[key] ?? []);
      const next = { ...prev, [key]: nextList };
      threadsRef.current = next;
      return next;
    });
  }, []);

  /** Fetches saved messages from Supabase once per thread key and hydrates React state. */
  const loadThreadHistory = useCallback(
    async (key: string, oppId: string | null): Promise<ChatEntry[]> => {
      if (loadedKeysRef.current.has(key)) {
        return threadsRef.current[key] ?? [];
      }
      const existingPromise = inflightLoadRef.current.get(key);
      if (existingPromise) return existingPromise;

      const promise = (async () => {
        try {
          const url = oppId ? `/api/chat?opportunityId=${encodeURIComponent(oppId)}` : "/api/chat";
          const res = await fetch(url, { method: "GET" });
          if (!res.ok) return threadsRef.current[key] ?? [];
          const json = (await res.json().catch(() => ({}))) as { messages?: ChatEntry[] };
          const saved = Array.isArray(json.messages) ? json.messages : [];
          loadedKeysRef.current.add(key);

          if ((threadsRef.current[key] ?? []).length === 0 && saved.length > 0) {
            updateThread(key, () => saved);
            return saved;
          }
          return threadsRef.current[key] ?? saved;
        } catch {
          return threadsRef.current[key] ?? [];
        } finally {
          inflightLoadRef.current.delete(key);
        }
      })();

      inflightLoadRef.current.set(key, promise);
      return promise;
    },
    [updateThread],
  );

  const runStreamingRequest = useCallback(
    async (key: string, opp: CardOpportunity | null, history: ChatEntry[], hidden = false) => {
      abortRef.current[key]?.abort();
      const controller = new AbortController();
      abortRef.current[key] = controller;

      setLoadingByKey((prev) => ({ ...prev, [key]: true }));
      setStreamingByKey((prev) => ({ ...prev, [key]: null }));
      setErrors((prev) => ({ ...prev, [key]: null }));

      const assistantId = makeId();
      let insertedAssistant = false;
      let pendingBuffer = "";
      let streamFinished = false;
      let rafId = 0;

      const appendToAssistant = (delta: string) => {
        if (!delta) return;
        if (!insertedAssistant) {
          insertedAssistant = true;
          setStreamingByKey((prev) => ({ ...prev, [key]: assistantId }));
          updateThread(key, (prev) => [...prev, { id: assistantId, role: "assistant", content: delta }]);
        } else {
          updateThread(key, (prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)),
          );
        }
      };

      const drainFrame = () => {
        if (controller.signal.aborted) return;
        if (pendingBuffer.length > 0) {
          const step = pendingBuffer.length > 160 ? 18 : pendingBuffer.length > 60 ? 8 : 3;
          let cut = Math.min(step, pendingBuffer.length);
          if (cut < pendingBuffer.length) {
            const nextSpace = pendingBuffer.indexOf(" ", cut);
            if (nextSpace !== -1 && nextSpace - cut <= 6) cut = nextSpace + 1;
          }
          const slice = pendingBuffer.slice(0, cut);
          pendingBuffer = pendingBuffer.slice(cut);
          appendToAssistant(slice);
        }

        if (!streamFinished || pendingBuffer.length > 0) {
          rafId = requestAnimationFrame(drainFrame);
        } else {
          setStreamingByKey((prev) => ({ ...prev, [key]: null }));
          setLoadingByKey((prev) => ({ ...prev, [key]: false }));
        }
      };

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            opportunityId: opp?.id ?? null,
            score: typeof opp?.score === "number" ? opp.score : undefined,
            reasons: opp?.reasons?.length ? opp.reasons : undefined,
            hidden: hidden || undefined,
            messages: history.map((m) => ({ role: m.role, content: m.content })),
          }),
        });

        if (controller.signal.aborted) return;

        if (!res.ok || !res.body) {
          const json = await res.json().catch(() => ({}));
          setErrors((prev) => ({ ...prev, [key]: json.error ?? "Could not reach Wayfind Assistant. Please try again." }));
          setLoadingByKey((prev) => ({ ...prev, [key]: false }));
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        rafId = requestAnimationFrame(drainFrame);

        while (true) {
          const { value, done } = await reader.read();
          if (controller.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }
          if (done) {
            const tail = decoder.decode();
            if (tail) pendingBuffer += tail;
            streamFinished = true;
            break;
          }
          const chunk = decoder.decode(value, { stream: true });
          if (chunk) pendingBuffer += chunk;
        }

        if (!controller.signal.aborted && !insertedAssistant && !pendingBuffer) {
          setErrors((prev) => ({ ...prev, [key]: "Empty response from Wayfind Assistant. Please retry." }));
          setLoadingByKey((prev) => ({ ...prev, [key]: false }));
        }
      } catch (err) {
        cancelAnimationFrame(rafId);
        if (controller.signal.aborted) return;
        console.error("chat stream failed", err);
        setErrors((prev) => ({ ...prev, [key]: "Network error. Please check your connection and retry." }));
        setStreamingByKey((prev) => ({ ...prev, [key]: null }));
        setLoadingByKey((prev) => ({ ...prev, [key]: false }));
      }
    },
    [updateThread],
  );

  const openGeneralChat = useCallback(() => {
    setIsOpen(true);
    const key = activeOpportunity?.id ?? "general";
    if (!loadedKeysRef.current.has(key)) {
      void loadThreadHistory(key, activeOpportunity?.id ?? null);
    }
  }, [activeOpportunity, loadThreadHistory]);

  const openWithOpportunity = useCallback(
    (opp: CardOpportunity, options?: OpenOpportunityOptions) => {
      setActiveOpportunity(opp);
      setIsOpen(true);

      const key = opp.id;
      const alreadyLoaded = loadedKeysRef.current.has(key);
      const localExisting = threadsRef.current[key] ?? [];

      const customPrompt = options?.initialPrompt?.trim();

      if (alreadyLoaded) {
        if (customPrompt) {
          const userMsg: ChatEntry = { id: makeId(), role: "user", content: customPrompt };
          const nextHistory = [...localExisting, userMsg];
          updateThread(key, () => nextHistory);
          void runStreamingRequest(key, opp, nextHistory, false);
        } else if (localExisting.length === 0 && options?.autoAnalyze !== false) {
          const seed: ChatEntry = { id: makeId(), role: "user", content: AUTO_FIT_PROMPT, hidden: true };
          const nextHistory = [seed];
          updateThread(key, () => nextHistory);
          void runStreamingRequest(key, opp, nextHistory, true);
        }
        return;
      }

      setLoadingByKey((prev) => ({ ...prev, [key]: true }));
      void loadThreadHistory(key, opp.id).then((saved) => {
        if (customPrompt) {
          const userMsg: ChatEntry = { id: makeId(), role: "user", content: customPrompt };
          const nextHistory = [...saved, userMsg];
          updateThread(key, () => nextHistory);
          void runStreamingRequest(key, opp, nextHistory, false);
          return;
        }
        if (saved.length > 0) {
          setLoadingByKey((prev) => ({ ...prev, [key]: false }));
          return;
        }
        if (options?.autoAnalyze !== false) {
          const seed: ChatEntry = { id: makeId(), role: "user", content: AUTO_FIT_PROMPT, hidden: true };
          const nextHistory = [seed];
          updateThread(key, () => nextHistory);
          void runStreamingRequest(key, opp, nextHistory, true);
        } else {
          setLoadingByKey((prev) => ({ ...prev, [key]: false }));
        }
      });
    },
    [loadThreadHistory, runStreamingRequest, updateThread],
  );

  const closeChat = useCallback(() => {
    setIsOpen(false);
  }, []);

  const clearOpportunity = useCallback(() => {
    setActiveOpportunity(null);
    if (!loadedKeysRef.current.has("general")) {
      void loadThreadHistory("general", null);
    }
  }, [loadThreadHistory]);

  const currentKey = activeOpportunity?.id ?? "general";
  const currentMessages = threads[currentKey] ?? [];
  const isLoading = !!loadingByKey[currentKey];
  const currentStreamingId = streamingByKey[currentKey] ?? null;
  const currentError = errors[currentKey] ?? null;

  const handleSend = useCallback(
    (text: string) => {
      const key = activeOpportunity?.id ?? "general";
      loadedKeysRef.current.add(key);
      const userEntry: ChatEntry = { id: makeId(), role: "user", content: text };
      const nextHistory = [...(threadsRef.current[key] ?? []), userEntry];
      updateThread(key, () => nextHistory);
      void runStreamingRequest(key, activeOpportunity, nextHistory, false);
    },
    [activeOpportunity, runStreamingRequest, updateThread],
  );

  const handleStop = useCallback(() => {
    const key = activeOpportunity?.id ?? "general";
    abortRef.current[key]?.abort();
    setStreamingByKey((prev) => ({ ...prev, [key]: null }));
    setLoadingByKey((prev) => ({ ...prev, [key]: false }));
  }, [activeOpportunity]);

  const handleRetry = useCallback(() => {
    const key = activeOpportunity?.id ?? "general";
    const history = threadsRef.current[key] ?? [];
    if (!history.length) return;
    const lastUserIdx = history.findLastIndex((m) => m.role === "user");
    const retryHistory = lastUserIdx >= 0 ? history.slice(0, lastUserIdx + 1) : history;
    const isHidden = Boolean(retryHistory[retryHistory.length - 1]?.hidden);
    updateThread(key, () => retryHistory);
    void runStreamingRequest(key, activeOpportunity, retryHistory, isHidden);
  }, [activeOpportunity, runStreamingRequest, updateThread]);

  const handleReset = useCallback(() => {
    const key = activeOpportunity?.id ?? "general";
    const oppId = activeOpportunity?.id ?? null;
    abortRef.current[key]?.abort();
    setStreamingByKey((prev) => ({ ...prev, [key]: null }));
    setLoadingByKey((prev) => ({ ...prev, [key]: false }));
    setErrors((prev) => ({ ...prev, [key]: null }));
    loadedKeysRef.current.add(key);
    updateThread(key, () => []);
    const url = oppId ? `/api/chat?opportunityId=${encodeURIComponent(oppId)}` : "/api/chat";
    void fetch(url, { method: "DELETE" }).catch(() => {});
  }, [activeOpportunity, updateThread]);

  return (
    <ChatbotContext.Provider
      value={{
        isOpen,
        activeOpportunity,
        plan,
        insightsUsed,
        insightsLimit: FREE_DAILY_INSIGHT_LIMIT,
        recordInsightUsed,
        openGeneralChat,
        openWithOpportunity,
        closeChat,
        clearOpportunity,
      }}
    >
      {children}

      {/* Floating trigger on large screens (header button covers mobile/tablet). Hidden on profile page. */}
      <AnimatePresence>
        {!isOpen && !onProfile && (
          <motion.button
            type="button"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={reduced ? { duration: 0.08 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={openGeneralChat}
            aria-label="Open Wayfind Assistant"
            aria-expanded={isOpen}
            className="group fixed bottom-5 right-5 z-40 hidden items-center gap-2 rounded-full bg-fg py-2.5 pl-3 pr-4 text-[13px] font-medium text-bg shadow-[0_14px_32px_-10px_rgba(0,0,0,0.35)] transition-[opacity,transform] hover:opacity-95 active:scale-[0.98] lg:inline-flex"
          >
            <span className="relative grid size-6 place-items-center rounded-full bg-accent text-accent-fg">
              <Compass size={14} weight="fill" aria-hidden="true" />
              {activeOpportunity && (
                <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-warn ring-2 ring-fg" />
              )}
            </span>
            <span>Wayfind Assistant</span>
          </motion.button>
        )}
      </AnimatePresence>

      <ChatbotPanel
        open={isOpen}
        onClose={closeChat}
        firstName={firstName}
        plan={plan}
        insightsUsed={insightsUsed}
        insightsLimit={FREE_DAILY_INSIGHT_LIMIT}
        opportunity={activeOpportunity}
        onClearOpportunity={clearOpportunity}
        messages={currentMessages}
        loading={isLoading}
        streamingId={currentStreamingId}
        error={currentError}
        onSend={handleSend}
        onStop={handleStop}
        onRetry={handleRetry}
        onReset={handleReset}
      />
    </ChatbotContext.Provider>
  );
}

/** Compact header button in the top-right bar for one-click access to Wayfind Assistant. */
export function ChatbotHeaderButton() {
  const { isOpen, openGeneralChat, activeOpportunity } = useChatbot();
  return (
    <button
      type="button"
      onClick={openGeneralChat}
      aria-label="Open Wayfind Assistant"
      aria-expanded={isOpen}
      className="relative inline-flex h-10 items-center gap-1.5 rounded-xl bg-bg-subtle/80 px-2.5 text-[13px] font-semibold text-fg ring-1 ring-border/80 transition-all hover:bg-surface hover:ring-accent/30 active:scale-95 sm:px-3"
    >
      <Compass size={16} weight="duotone" className="text-accent-ink" aria-hidden="true" />
      <span className="hidden sm:inline">Assistant</span>
      {activeOpportunity && <span className="size-1.5 rounded-full bg-accent ring-2 ring-accent/20 animate-pulse" aria-hidden="true" />}
    </button>
  );
}

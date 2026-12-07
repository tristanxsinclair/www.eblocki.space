import type { UIMessage } from "ai";

export interface CoachMove {
  title: string;
  requiredProof: string;
  mode: string;
  sourceMessageId?: string;
}

export interface CoachMessageMetadata {
  createdAt: string;
  source?: "ai" | "local" | "system";
  proposedMove?: CoachMove;
  notice?: string;
}

export type CoachMessage = UIMessage<CoachMessageMetadata>;

export interface CoachThread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: CoachMessage[];
}

export interface CoachHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

const STORE_PREFIX = "eblocki:coach-threads:v1:";
const MAX_THREADS = 40;
const MAX_MESSAGES_PER_THREAD = 120;

function storageKey(userId: string): string {
  return `${STORE_PREFIX}${userId}`;
}

function browserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function makeLocalId(prefix: string): string {
  const uuid = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${uuid}`;
}

export function messageText(message: CoachMessage): string {
  return message.parts
    .filter((part): part is Extract<CoachMessage["parts"][number], { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("");
}

export function createTextMessage(
  role: "user" | "assistant",
  text: string,
  metadata?: Partial<CoachMessageMetadata>,
): CoachMessage {
  return {
    id: makeLocalId("msg"),
    role,
    parts: [{ type: "text", text }],
    metadata: {
      createdAt: new Date().toISOString(),
      ...metadata,
    },
  };
}

function normaliseMessage(raw: unknown): CoachMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<CoachMessage>;
  if ((value.role !== "user" && value.role !== "assistant") || !Array.isArray(value.parts)) return null;
  const text = value.parts
    .filter((part) => part && part.type === "text" && typeof part.text === "string")
    .map((part) => part.type === "text" ? part.text : "")
    .join("");
  if (!text && value.parts.length === 0) return null;
  const metadata = value.metadata && typeof value.metadata === "object" ? value.metadata : undefined;
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeLocalId("msg"),
    role: value.role,
    parts: [{ type: "text", text }],
    metadata: {
      ...metadata,
      createdAt: typeof metadata?.createdAt === "string" ? metadata.createdAt : new Date().toISOString(),
    },
  };
}

function normaliseThread(raw: unknown): CoachThread | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<CoachThread>;
  if (typeof value.id !== "string" || !value.id || !Array.isArray(value.messages)) return null;
  const messages = value.messages
    .map(normaliseMessage)
    .filter((message): message is CoachMessage => Boolean(message))
    .slice(-MAX_MESSAGES_PER_THREAD);
  const createdAt = typeof value.createdAt === "string" ? value.createdAt : new Date().toISOString();
  return {
    id: value.id,
    title: typeof value.title === "string" && value.title.trim() ? value.title.trim().slice(0, 80) : "New accountability thread",
    createdAt,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : createdAt,
    messages,
  };
}

export function readCoachThreads(userId: string): CoachThread[] {
  const storage = browserStorage();
  if (!storage || !userId) return [];
  try {
    const raw = storage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normaliseThread)
      .filter((thread): thread is CoachThread => Boolean(thread))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_THREADS);
  } catch {
    return [];
  }
}

export function writeCoachThreads(userId: string, threads: CoachThread[]): void {
  const storage = browserStorage();
  if (!storage || !userId) return;
  try {
    storage.setItem(storageKey(userId), JSON.stringify(threads.slice(0, MAX_THREADS)));
  } catch {
    // Storage can be unavailable or full. The in-memory thread remains usable.
  }
}

export function deriveThreadTitle(messages: CoachMessage[]): string {
  const firstUser = messages.find((message) => message.role === "user");
  const text = firstUser ? messageText(firstUser).replace(/\s+/g, " ").trim() : "";
  if (!text) return "New accountability thread";
  return text.length > 52 ? `${text.slice(0, 49)}...` : text;
}

function sortThreads(threads: CoachThread[]): CoachThread[] {
  return [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createCoachThread(
  userId: string,
  options: { title?: string; messages?: CoachMessage[]; now?: string } = {},
): { thread: CoachThread; threads: CoachThread[] } {
  const now = options.now ?? new Date().toISOString();
  const thread: CoachThread = {
    id: makeLocalId("thread"),
    title: options.title?.trim() || deriveThreadTitle(options.messages ?? []),
    createdAt: now,
    updatedAt: now,
    messages: (options.messages ?? []).slice(-MAX_MESSAGES_PER_THREAD),
  };
  const threads = sortThreads([thread, ...readCoachThreads(userId)]).slice(0, MAX_THREADS);
  writeCoachThreads(userId, threads);
  return { thread, threads };
}

/** Idempotent first-thread bootstrap. Safe to call from a useState initializer. */
export function ensureDefaultCoachThread(userId: string): { thread: CoachThread; threads: CoachThread[] } {
  const existing = readCoachThreads(userId);
  if (existing[0]) return { thread: existing[0], threads: existing };
  return createCoachThread(userId);
}

export function saveCoachThread(userId: string, nextThread: CoachThread): CoachThread[] {
  const now = new Date().toISOString();
  const thread: CoachThread = {
    ...nextThread,
    title: nextThread.messages.some((message) => message.role === "user")
      ? deriveThreadTitle(nextThread.messages)
      : nextThread.title,
    updatedAt: now,
    messages: nextThread.messages.slice(-MAX_MESSAGES_PER_THREAD),
  };
  const threads = sortThreads([
    thread,
    ...readCoachThreads(userId).filter((candidate) => candidate.id !== thread.id),
  ]);
  writeCoachThreads(userId, threads);
  return threads;
}

export function deleteCoachThread(userId: string, threadId: string): CoachThread[] {
  const threads = readCoachThreads(userId).filter((thread) => thread.id !== threadId);
  writeCoachThreads(userId, threads);
  return threads;
}

export function coachHistory(messages: CoachMessage[], limit = 16): CoachHistoryMessage[] {
  return messages.slice(-limit).map((message) => ({
    role: message.role === "assistant" ? "assistant" as const : "user" as const,
    content: messageText(message).slice(0, 5000),
  })).filter((message) => message.content.trim());
}

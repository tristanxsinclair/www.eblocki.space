import { makeLocalId } from "./coach-thread-store";
import { localDayKey } from "./local-day";

export type DailyCapacity = "normal" | "low";

export interface SingleMove {
  title: string;
  requiredProof: string;
  mode: string;
  lockedAt: string;
  sourceMessageId?: string;
}

export interface ParkingItem {
  id: string;
  text: string;
  createdAt: string;
  status: "parked" | "promoted";
}

export interface AvoidancePattern {
  key: string;
  title: string;
  count: number;
  lastAt: string;
  kinds: Array<"deferred" | "rescheduled" | "parked">;
}

export interface ProofWrapRecord {
  reviewedAt: string;
  sharedAt?: string;
}

export interface DailyHabitState {
  capacityByDay: Record<string, DailyCapacity>;
  singleMoves: Record<string, SingleMove>;
  parkingLot: ParkingItem[];
  avoidance: Record<string, AvoidancePattern>;
  wraps: Record<string, ProofWrapRecord>;
}

const STORE_PREFIX = "eblocki:daily-habits:v1:";
const EMPTY_STATE: DailyHabitState = {
  capacityByDay: {},
  singleMoves: {},
  parkingLot: [],
  avoidance: {},
  wraps: {},
};

function keyFor(userId: string): string {
  return `${STORE_PREFIX}${userId}`;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function objectOrEmpty<T>(value: unknown): Record<string, T> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, T>
    : {};
}

export function readDailyHabits(userId: string): DailyHabitState {
  const store = storage();
  if (!store || !userId) return { ...EMPTY_STATE };
  try {
    const parsed = JSON.parse(store.getItem(keyFor(userId)) ?? "null") as Partial<DailyHabitState> | null;
    if (!parsed || typeof parsed !== "object") return { ...EMPTY_STATE };
    return {
      capacityByDay: objectOrEmpty<DailyCapacity>(parsed.capacityByDay),
      singleMoves: objectOrEmpty<SingleMove>(parsed.singleMoves),
      parkingLot: Array.isArray(parsed.parkingLot) ? parsed.parkingLot.filter((item) => item && typeof item.text === "string").slice(0, 100) : [],
      avoidance: objectOrEmpty<AvoidancePattern>(parsed.avoidance),
      wraps: objectOrEmpty<ProofWrapRecord>(parsed.wraps),
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export function writeDailyHabits(userId: string, state: DailyHabitState): void {
  const store = storage();
  if (!store || !userId) return;
  try {
    store.setItem(keyFor(userId), JSON.stringify(state));
  } catch {
    // The caller retains its in-memory state when browser storage is unavailable.
  }
}

export function updateDailyHabits(
  userId: string,
  updater: (state: DailyHabitState) => DailyHabitState,
): DailyHabitState {
  const next = updater(readDailyHabits(userId));
  writeDailyHabits(userId, next);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("eblocki:habits-changed"));
  return next;
}

export function setDailyCapacity(userId: string, day: string, capacity: DailyCapacity): DailyHabitState {
  return updateDailyHabits(userId, (state) => ({
    ...state,
    capacityByDay: { ...state.capacityByDay, [day]: capacity },
  }));
}

export function lockSingleMove(userId: string, day: string, move: SingleMove): DailyHabitState {
  return updateDailyHabits(userId, (state) => ({
    ...state,
    singleMoves: { ...state.singleMoves, [day]: move },
  }));
}

export function createManualSingleMove(title: string, lockedAt = new Date().toISOString()): SingleMove | null {
  const clean = title.trim().replace(/\s+/g, " ").slice(0, 240);
  if (!clean) return null;
  return {
    title: clean,
    requiredProof: `One visible artifact from: ${clean}`,
    mode: "manual",
    lockedAt,
  };
}

export function addParkingItem(userId: string, text: string, now = new Date().toISOString()): DailyHabitState {
  const clean = text.trim().slice(0, 500);
  if (!clean) return readDailyHabits(userId);
  return updateDailyHabits(userId, (state) => ({
    ...state,
    parkingLot: [
      { id: makeLocalId("park"), text: clean, createdAt: now, status: "parked" as const },
      ...state.parkingLot.filter((item) => item.status === "parked"),
    ].slice(0, 100),
  }));
}

export function removeParkingItem(userId: string, itemId: string): DailyHabitState {
  return updateDailyHabits(userId, (state) => ({
    ...state,
    parkingLot: state.parkingLot.filter((item) => item.id !== itemId),
  }));
}

export function normaliseTaskKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 160);
}

export function recordAvoidance(
  userId: string,
  title: string,
  kind: AvoidancePattern["kinds"][number],
  now = new Date().toISOString(),
): { state: DailyHabitState; pattern: AvoidancePattern | null } {
  const clean = title.trim().slice(0, 240);
  const key = normaliseTaskKey(clean);
  if (!key) return { state: readDailyHabits(userId), pattern: null };
  let result: AvoidancePattern | null = null;
  const state = updateDailyHabits(userId, (current) => {
    const previous = current.avoidance[key];
    result = {
      key,
      title: clean,
      count: (previous?.count ?? 0) + 1,
      lastAt: now,
      kinds: previous?.kinds.includes(kind) ? previous.kinds : [...(previous?.kinds ?? []), kind],
    };
    return { ...current, avoidance: { ...current.avoidance, [key]: result! } };
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("eblocki:avoidance", { detail: result }));
  }
  return { state, pattern: result };
}

export function deferSingleMove(userId: string, day: string): { state: DailyHabitState; pattern: AvoidancePattern | null } {
  const current = readDailyHabits(userId);
  const move = current.singleMoves[day];
  if (!move) return { state: current, pattern: null };
  const withParking = addParkingItem(userId, move.title);
  const result = recordAvoidance(userId, move.title, "deferred");
  return { state: { ...result.state, parkingLot: withParking.parkingLot }, pattern: result.pattern };
}

export function avoidancePatterns(state: DailyHabitState): AvoidancePattern[] {
  return Object.values(state.avoidance)
    .filter((pattern) => pattern && Number.isFinite(pattern.count))
    .sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt))
    .slice(0, 5);
}

export function avoidanceCallout(pattern: AvoidancePattern): string {
  return `You've pushed “${pattern.title}” ${pattern.count} times. Let's cut it down to a 10-minute version right now. One rough visible artifact is enough to reopen the loop.`;
}

export function minimumViableProof(move: SingleMove | null | undefined, capacity: DailyCapacity): string {
  if (capacity === "low") {
    return "Ten minutes. One rough but visible artifact from the attempt. Submit the output itself; a checkbox does not count.";
  }
  return move?.requiredProof || "One visible artifact with enough detail to verify the action happened.";
}

export function markProofWrapReviewed(userId: string, day = localDayKey()): DailyHabitState {
  return updateDailyHabits(userId, (state) => ({
    ...state,
    wraps: { ...state.wraps, [day]: { ...state.wraps[day], reviewedAt: new Date().toISOString() } },
  }));
}

export function markProofWrapShared(userId: string, day = localDayKey()): DailyHabitState {
  return updateDailyHabits(userId, (state) => ({
    ...state,
    wraps: { ...state.wraps, [day]: { reviewedAt: state.wraps[day]?.reviewedAt ?? new Date().toISOString(), sharedAt: new Date().toISOString() } },
  }));
}

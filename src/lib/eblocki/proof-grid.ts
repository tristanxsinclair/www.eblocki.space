import { isPassingProof, isVerifiedProof, type MomentumSnapshot, type ProofSample } from "./momentum";
import { localDayKey, shiftDayKey } from "./local-day";

export interface VerifiedProofEntry {
  id: string;
  title: string;
  domain: string;
  artifactType: string;
  content: string;
  createdAt: string;
  verdictScore: number;
  evidenceStrength: string;
  coachNote: string;
  nextUpgrade: string;
}

export interface ProofGridDay {
  day: string;
  entries: VerifiedProofEntry[];
  passing: boolean;
  bestScore: number | null;
}

const PROOF_PREFIX = "eblocki:verified-proof:v1:";
const MOMENTUM_PREFIX = "eblocki:momentum:v1:";
const MAX_ENTRIES = 200;

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isVerifiedArtifactRow(row: Partial<VerifiedProofEntry> & { quality_score?: number | null; evidence_strength?: string | null }): boolean {
  return isVerifiedProof({
    created_at: row.createdAt ?? "",
    quality_score: row.verdictScore ?? row.quality_score ?? null,
    evidence_strength: row.evidenceStrength ?? row.evidence_strength ?? null,
  });
}

export function readVerifiedProofs(userId: string): VerifiedProofEntry[] {
  const store = storage();
  if (!store || !userId) return [];
  try {
    const parsed: unknown = JSON.parse(store.getItem(`${PROOF_PREFIX}${userId}`) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is VerifiedProofEntry => {
      if (!entry || typeof entry !== "object") return false;
      const row = entry as Partial<VerifiedProofEntry>;
      return typeof row.id === "string" && typeof row.createdAt === "string" && isVerifiedArtifactRow(row);
    }).slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function cacheVerifiedProofs(userId: string, entries: VerifiedProofEntry[]): VerifiedProofEntry[] {
  const verified = entries.filter(isVerifiedArtifactRow);
  const merged = new Map<string, VerifiedProofEntry>();
  for (const entry of [...verified, ...readVerifiedProofs(userId)]) merged.set(entry.id, entry);
  const next = [...merged.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_ENTRIES);
  const store = storage();
  if (store && userId) {
    try {
      store.setItem(`${PROOF_PREFIX}${userId}`, JSON.stringify(next));
    } catch {
      // Keep the verified subset in memory when the browser quota is reached.
    }
  }
  return next;
}

export function cacheMomentumSnapshot(userId: string, snapshot: MomentumSnapshot): void {
  const store = storage();
  if (!store || !userId) return;
  try {
    store.setItem(`${MOMENTUM_PREFIX}${userId}`, JSON.stringify(snapshot));
  } catch {
    // Non-critical cache; remote state remains authoritative when available.
  }
}

export function readMomentumSnapshot(userId: string): MomentumSnapshot | null {
  const store = storage();
  if (!store || !userId) return null;
  try {
    const parsed = JSON.parse(store.getItem(`${MOMENTUM_PREFIX}${userId}`) ?? "null") as MomentumSnapshot | null;
    return parsed && typeof parsed.momentum_score === "number" && typeof parsed.streak_days === "number" ? parsed : null;
  } catch {
    return null;
  }
}

export function buildProofGridDays(
  entries: VerifiedProofEntry[],
  dayCount = 35,
  now = new Date(),
  timeZone?: string,
): ProofGridDay[] {
  const count = Math.max(1, Math.min(dayCount, 120));
  const today = localDayKey(now, timeZone);
  return Array.from({ length: count }, (_, index) => {
    const day = shiftDayKey(today, index - count + 1);
    const dayEntries = entries
      .filter((entry) => localDayKey(entry.createdAt, timeZone) === day)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      day,
      entries: dayEntries,
      passing: dayEntries.some((entry) => isPassingProof({
        created_at: entry.createdAt,
        quality_score: entry.verdictScore,
        evidence_strength: entry.evidenceStrength,
      })),
      bestScore: dayEntries.length ? Math.max(...dayEntries.map((entry) => entry.verdictScore)) : null,
    };
  });
}

export function entryToProofSample(entry: VerifiedProofEntry): ProofSample {
  return {
    created_at: entry.createdAt,
    quality_score: entry.verdictScore,
    evidence_strength: entry.evidenceStrength,
    domain: entry.domain,
    content: entry.content,
  };
}

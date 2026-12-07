/**
 * Behavioural momentum engine.
 *
 * Pure logic — no React, no Supabase. Inputs are plain shapes so this is
 * trivially testable and reusable from edge functions later.
 *
 * Philosophy:
 *   - Reward resistance overcome, not activity.
 *   - Streaks compound. Freezes are earned, not given.
 *   - State is a snapshot, not a verdict — recovery is always one proof away.
 */

export type MomentumStateName =
  | "cold"
  | "warming"
  | "momentum"
  | "at_risk"
  | "recovery"
  | "elite";

import { effectiveQuality as modeEffectiveQuality } from "./mode-scoring";
import { localDayKey, shiftDayKey } from "./local-day";

export interface ProofSample {
  created_at: string;
  quality_score: number | null;
  evidence_strength: string | null;
  domain?: string | null;
  /** Optional raw content — used by mode-specific scoring rules. */
  content?: string | null;
}

export function isVerifiedProof(proof: ProofSample): boolean {
  return typeof proof.quality_score === "number"
    && Number.isFinite(proof.quality_score)
    && ["weak", "moderate", "strong", "elite"].includes((proof.evidence_strength ?? "").toLowerCase());
}

/** Only an assessed artifact at moderate strength or above protects the streak. */
export function isPassingProof(proof: ProofSample): boolean {
  return isVerifiedProof(proof)
    && (proof.quality_score ?? 0) >= 4
    && (proof.evidence_strength ?? "").toLowerCase() !== "weak";
}

export interface MomentumSnapshot {
  state: MomentumStateName;
  momentum_score: number; // 0..100
  streak_days: number;
  longest_streak: number;
  freeze_tokens: number;
  proofs_today: number;
  resistance_overcome: number;
  identity_signal: string;
  last_proof_at: string | null;
  avg_quality: number;
  /** Hours since the last proof, or Infinity. Useful for at-risk copy. */
  hours_since_proof: number;
}

const DAY_MS = 86_400_000;

/** Group proofs into unique calendar dates in the user's configured timezone. */
function uniqueDays(proofs: ProofSample[], timeZone?: string): Set<string> {
  const s = new Set<string>();
  for (const p of proofs) {
    if (!isPassingProof(p)) continue;
    const key = localDayKey(p.created_at, timeZone);
    if (key) s.add(key);
  }
  return s;
}

/**
 * Streak counts consecutive days ending today (or yesterday — today still
 * counts if today is missing but yesterday hit). Freeze tokens patch single
 * missed days inside the trailing window.
 */
export function computeStreak(
  proofs: ProofSample[],
  freezeTokensAvailable: number,
  now: Date = new Date(),
  timeZone?: string,
): { streak: number; tokensConsumed: number } {
  const days = uniqueDays(proofs, timeZone);
  let streak = 0;
  let tokensLeft = freezeTokensAvailable;
  let tokensConsumed = 0;

  const today = localDayKey(now, timeZone);
  const yesterday = shiftDayKey(today, -1);
  if (!today || !yesterday) return { streak: 0, tokensConsumed: 0 };

  // Anchor: if today is empty, allow starting from yesterday without penalty.
  let cursor = days.has(today) ? today : yesterday;
  if (!days.has(today) && !days.has(yesterday)) {
    return { streak: 0, tokensConsumed: 0 };
  }

  for (let i = 0; i < 365; i++) {
    if (days.has(cursor)) {
      streak += 1;
    } else if (tokensLeft > 0) {
      tokensLeft -= 1;
      tokensConsumed += 1;
      streak += 1;
    } else {
      break;
    }
    cursor = shiftDayKey(cursor, -1);
    if (!cursor) break;
  }

  return { streak, tokensConsumed };
}

/**
 * Momentum score 0..100. Weighted blend of:
 *  - velocity     (0..30) qualified proofs in last 7 days (quality >= 4 only,
 *                          so shallow spam can't inflate the score)
 *  - depth        (0..30) avg quality of scored proofs, weighted heavier than
 *                          volume — the system rewards what is hard, not what
 *                          is frequent
 *  - resistance   (0..20) elite/strong evidence carries multiplicative weight
 *  - recency      (0..10) penalises gaps > 24h, hard zero past 48h
 *  - consistency  (0..10) unique active days in last 7 (streak preservation)
 *
 *  Anti-inflation rules:
 *   - Unscored or low-quality (<4) artifacts add 1 each to velocity, capped
 *     at 8 — they cannot dominate the score
 *   - Depth requires at least one scored proof, otherwise 0
 *   - Quality penalty: avg quality < 3 multiplies velocity by 0.5
 */
export function computeMomentumScore(
  proofs: ProofSample[],
  now: Date = new Date(),
  /**
   * Optional active mode key. When supplied, each proof's quality is
   * re-scored through mode-specific rules (e.g. IRAC bonus for LAW_MAX)
   * before aggregation. See mode-scoring.ts.
   */
  activeMode?: string | null,
  timeZone?: string,
): { score: number; avgQuality: number; resistanceOvercome: number } {
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const week = proofs.filter((p) => new Date(p.created_at).getTime() >= weekAgo);
  const verifiedWeek = week.filter(isVerifiedProof);

  // Quality-aware velocity: only proofs scored >= 4 count fully. Unscored or
  // low-quality work counts at a residual rate so the curve still moves a
  // little for "I did something" but never dominates.
  // Mode-aware effective quality is computed lazily — falls back to raw.
  const effQuality = (p: ProofSample): number => {
    if (!activeMode) return p.quality_score ?? 0;
    return modeEffectiveQuality(p, activeMode);
  };
  const qualified = verifiedWeek.filter((p) => effQuality(p) >= 4);
  const residual = verifiedWeek.length - qualified.length;
  const velocityRaw = qualified.length * 5 + Math.min(residual, 8) * 1;
  let velocity = Math.min(velocityRaw, 30);

  const scored = verifiedWeek.filter((p) => typeof p.quality_score === "number");
  const avgQuality = scored.length
    ? scored.reduce((s, p) => s + effQuality(p), 0) / scored.length
    : 0;

  // Halve velocity contribution if average work is poor — prevents the
  // "I logged 7 garbage proofs" inflation path.
  if (scored.length > 0 && avgQuality < 3) velocity = Math.round(velocity * 0.5);

  const depth = Math.min(avgQuality * 3, 30);

  const resistanceOvercome =
    verifiedWeek.filter((p) => p.evidence_strength === "elite").length * 3 +
    verifiedWeek.filter((p) => p.evidence_strength === "strong").length * 2;
  const resistance = Math.min(resistanceOvercome * 2, 20);

  const lastVerified = proofs.find(isVerifiedProof);
  const lastTs = lastVerified ? new Date(lastVerified.created_at).getTime() : 0;
  const hoursSince = lastTs ? (now.getTime() - lastTs) / 3_600_000 : Infinity;
  const recency =
    hoursSince <= 12 ? 10 : hoursSince <= 24 ? 6 : hoursSince <= 48 ? 2 : 0;

  const activeDays = uniqueDays(verifiedWeek, timeZone).size;
  const consistency = Math.min(activeDays * 1.5, 10);

  const score = Math.max(
    0,
    Math.min(100, Math.round(velocity + depth + resistance + recency + consistency)),
  );
  return { score, avgQuality: Math.round(avgQuality * 10) / 10, resistanceOvercome };
}

/** Classify the user's current behavioural state from score + streak + recency. */
export function classifyState(input: {
  score: number;
  streak: number;
  hoursSinceProof: number;
  proofsToday: number;
}): MomentumStateName {
  const { score, streak, hoursSinceProof, proofsToday } = input;
  if (score >= 80 && streak >= 7) return "elite";
  if (score >= 60 && proofsToday >= 1) return "momentum";
  if (streak >= 2 && proofsToday === 0 && hoursSinceProof >= 20) return "at_risk";
  if (streak === 0 && score < 25) return "cold";
  if (streak === 0 && score >= 25) return "recovery";
  return "warming";
}

/**
 * Freeze tokens: earn one per 5-day streak milestone, cap at 3.
 * Never auto-grant on day 0.
 */
export function computeFreezeTokens(
  longestStreak: number,
  alreadyEarned: number,
  alreadyUsed: number,
): { tokens: number; earnedTotal: number } {
  const earnedTotal = Math.max(alreadyEarned, Math.floor(longestStreak / 5));
  const tokens = Math.max(0, Math.min(3, earnedTotal - alreadyUsed));
  return { tokens, earnedTotal };
}

/**
 * Identity-reinforcement copy. Replaces generic "great job" with proof of
 * who the user is becoming, drawn from their actual behavioural data.
 */
export function identitySignal(s: {
  state: MomentumStateName;
  streak: number;
  proofsToday: number;
  resistanceOvercome: number;
  avgQuality: number;
  strongestDomain?: string | null;
}): string {
  const { state, streak, proofsToday, resistanceOvercome, avgQuality, strongestDomain } = s;

  if (state === "elite") {
    return `${streak}-day streak. Evidence of an operator who executes under pressure.`;
  }
  if (state === "momentum") {
    if (resistanceOvercome >= 3)
      return `${resistanceOvercome} high-resistance artifacts this week. Avoidance is losing.`;
    if (strongestDomain)
      return `Compounding in ${strongestDomain.toUpperCase()}. Identity claim being earned.`;
    return `${proofsToday} proof${proofsToday === 1 ? "" : "s"} today. Pattern reinforced.`;
  }
  if (state === "at_risk") {
    return `${streak}-day streak at risk. One artifact preserves the pattern.`;
  }
  if (state === "recovery") {
    return `Recovery is one proof. Today decides who you are becoming.`;
  }
  if (state === "warming") {
    return avgQuality >= 7
      ? `Quality is high (${avgQuality}/10). Now demand frequency.`
      : `Momentum building. Stack one more proof.`;
  }
  return `The court has no recent record. Submit one artifact to begin.`;
}

/**
 * Variable reward — Duolingo-style intermittent bonus. Deterministic per
 * proof artifact id so refresh doesn't reroll, but feels random across the
 * day. Higher resistance = higher bonus probability.
 */
export function rollVariableReward(opts: {
  seed: string;
  resistanceLevel: number; // 1..5
}): { bonus: number; rare: boolean; label: string | null } {
  let h = 2166136261;
  for (let i = 0; i < opts.seed.length; i++) {
    h ^= opts.seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const r = ((h >>> 0) % 1000) / 1000;
  const threshold = 0.55 - opts.resistanceLevel * 0.05; // resistance 5 → 0.30
  if (r > threshold) return { bonus: 0, rare: false, label: null };
  if (r < 0.05) return { bonus: 50, rare: true, label: "DEEP-WORK JACKPOT" };
  if (r < 0.2) return { bonus: 25, rare: false, label: "MOMENTUM MULTIPLIER" };
  return { bonus: 10, rare: false, label: "STREAK BONUS" };
}

/**
 * Build a momentum snapshot from raw inputs. Pure — caller persists.
 */
export function buildSnapshot(input: {
  proofs: ProofSample[];
  prior: {
    longestStreak: number;
    freezeTokensEarnedTotal: number;
    freezeTokensUsedTotal: number;
  };
  strongestDomain?: string | null;
  /** Active mode_id — drives mode-specific scoring multipliers. */
  activeMode?: string | null;
  now?: Date;
  timeZone?: string;
}): MomentumSnapshot {
  const now = input.now ?? new Date();
  const { score, avgQuality, resistanceOvercome } = computeMomentumScore(
    input.proofs,
    now,
    input.activeMode,
    input.timeZone,
  );

  const { tokens: tokensBefore } = computeFreezeTokens(
    input.prior.longestStreak,
    input.prior.freezeTokensEarnedTotal,
    input.prior.freezeTokensUsedTotal,
  );
  const { streak } = computeStreak(input.proofs, tokensBefore, now, input.timeZone);
  const longest = Math.max(input.prior.longestStreak, streak);
  const { tokens, earnedTotal } = computeFreezeTokens(
    longest,
    input.prior.freezeTokensEarnedTotal,
    input.prior.freezeTokensUsedTotal,
  );
  void earnedTotal;

  const todayKey = localDayKey(now, input.timeZone);
  const proofsToday = input.proofs.filter(
    (p) => isPassingProof(p) && localDayKey(p.created_at, input.timeZone) === todayKey,
  ).length;

  const lastVerified = input.proofs.find(isVerifiedProof);
  const lastTs = lastVerified?.created_at ?? null;
  const hoursSince = lastTs
    ? (now.getTime() - new Date(lastTs).getTime()) / 3_600_000
    : Infinity;

  const state = classifyState({
    score,
    streak,
    hoursSinceProof: hoursSince,
    proofsToday,
  });

  return {
    state,
    momentum_score: score,
    streak_days: streak,
    longest_streak: longest,
    freeze_tokens: tokens,
    proofs_today: proofsToday,
    resistance_overcome: resistanceOvercome,
    avg_quality: avgQuality,
    last_proof_at: lastTs,
    hours_since_proof: hoursSince,
    identity_signal: identitySignal({
      state,
      streak,
      proofsToday,
      resistanceOvercome,
      avgQuality,
      strongestDomain: input.strongestDomain ?? null,
    }),
  };
}

export const STATE_COPY: Record<MomentumStateName, { label: string; tone: string }> = {
  cold: { label: "Cold start", tone: "No recent proof. One artifact ignites the loop." },
  warming: { label: "Warming up", tone: "Pattern forming. Stack consistency." },
  momentum: { label: "Momentum", tone: "Compounding active. Protect the streak." },
  at_risk: { label: "Streak at risk", tone: "One proof preserves the pattern." },
  recovery: { label: "Recovery", tone: "Reset window. Today decides." },
  elite: { label: "Elite execution", tone: "Sustained high-resistance output." },
};

/**
 * Strategic next-best-action copy. Not motivational fluff — a direct
 * behavioural instruction derived from the snapshot. Used by the dashboard
 * coach line.
 */
export function nextBestAction(snap: MomentumSnapshot): string {
  if (snap.state === "at_risk") {
    return "Streak risk detected. Complete one proof artifact before the day ends.";
  }
  if (snap.state === "cold") {
    return "Cold start. Submit one small artifact to break inertia — quality over volume.";
  }
  if (snap.state === "recovery") {
    return "Recovery day. Reduce scope, preserve identity. One real proof is enough.";
  }
  if (snap.state === "warming") {
    return snap.avg_quality >= 6
      ? "Quality is there. Add a second proof today to convert into momentum."
      : "Pattern forming. Stack one more proof and raise the depth.";
  }
  if (snap.state === "momentum") {
    if (snap.avg_quality < 6)
      return "Momentum is stable. Increase depth, not volume — one elite-grade artifact today.";
    return "Strong day. Convert momentum into one deeper, high-resistance task.";
  }
  if (snap.state === "elite") {
    return "Elite execution. Defend the pattern — one high-resistance artifact protects the streak.";
  }
  return "Submit one artifact to advance the pattern.";
}

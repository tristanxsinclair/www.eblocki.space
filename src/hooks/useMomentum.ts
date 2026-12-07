import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { buildSnapshot, type MomentumSnapshot, type ProofSample } from "@/lib/eblocki/momentum";
import { localDayKey, resolvedTimeZone } from "@/lib/eblocki/local-day";
import { cacheMomentumSnapshot, cacheVerifiedProofs, entryToProofSample, readMomentumSnapshot, readVerifiedProofs } from "@/lib/eblocki/proof-grid";

/**
 * useMomentum
 *
 * Reads recent proof artifacts + any prior momentum row, derives the live
 * snapshot client-side, and upserts today's snapshot back to Supabase so
 * downstream consumers (coach, analytics, push) can read it without
 * recomputing.
 */
export function useMomentum() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<MomentumSnapshot | null>(() => user ? readMomentumSnapshot(user.id) : null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const now = new Date();
      const [
        { data: proofRows },
        { data: priorRows },
        { data: activeModes },
        { data: profile },
      ] = await Promise.all([
        supabase
          .from("proof_artifacts")
          .select("id, title, artifact_type, created_at, quality_score, evidence_strength, domain, content, feedback, next_upgrade")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(200),
        supabase
          .from("momentum_state")
          .select("longest_streak, freeze_tokens_earned_total, freeze_tokens_used_total")
          .eq("user_id", user.id)
          .order("state_date", { ascending: false })
          .limit(1),
        supabase
          .from("user_modes")
          .select("mode_id, is_default")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .order("is_default", { ascending: false })
          .limit(1),
        supabase
          .from("user_onboarding_profiles")
          .select("timezone")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      const timeZone = profile?.timezone || resolvedTimeZone();
      const todayISO = localDayKey(now, timeZone);
      const activeMode = activeModes?.[0]?.mode_id ?? null;

      const proofs: ProofSample[] = (proofRows ?? []) as ProofSample[];
      const prior = priorRows?.[0] ?? {
        longest_streak: 0,
        freeze_tokens_earned_total: 0,
        freeze_tokens_used_total: 0,
      };

      // Strongest domain — simple count.
      const counts = new Map<string, number>();
      for (const p of proofs) {
        if (!p.domain) continue;
        counts.set(p.domain, (counts.get(p.domain) ?? 0) + 1);
      }
      const strongest = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

      const snap = buildSnapshot({
        proofs,
        prior: {
          longestStreak: prior.longest_streak,
          freezeTokensEarnedTotal: prior.freeze_tokens_earned_total,
          freezeTokensUsedTotal: prior.freeze_tokens_used_total,
        },
        strongestDomain: strongest,
        activeMode,
        now,
        timeZone,
      });

      setSnapshot(snap);
      cacheMomentumSnapshot(user.id, snap);
      cacheVerifiedProofs(user.id, (proofRows ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        domain: row.domain ?? "general",
        artifactType: row.artifact_type ?? "artifact",
        content: row.content ?? "",
        createdAt: row.created_at,
        verdictScore: row.quality_score ?? 0,
        evidenceStrength: row.evidence_strength ?? "",
        coachNote: row.feedback ?? "Verified artifact filed.",
        nextUpgrade: row.next_upgrade ?? "",
      })));

      // Best-effort persist — never blocks UI.
      void supabase.from("momentum_state").upsert(
        {
          user_id: user.id,
          state_date: todayISO,
          momentum_score: snap.momentum_score,
          streak_days: snap.streak_days,
          longest_streak: snap.longest_streak,
          freeze_tokens: snap.freeze_tokens,
          freeze_tokens_earned_total: Math.max(
            prior.freeze_tokens_earned_total,
            Math.floor(snap.longest_streak / 5),
          ),
          freeze_tokens_used_total: prior.freeze_tokens_used_total,
          state: snap.state,
          identity_signal: snap.identity_signal,
          last_proof_at: snap.last_proof_at,
          proofs_today: snap.proofs_today,
          resistance_overcome: snap.resistance_overcome,
          avg_quality: snap.avg_quality,
        },
        { onConflict: "user_id,state_date" },
      );
    } catch {
      const cachedSnapshot = readMomentumSnapshot(user.id);
      if (cachedSnapshot) {
        setSnapshot(cachedSnapshot);
      } else {
        const cachedProofs = readVerifiedProofs(user.id).map(entryToProofSample);
        if (cachedProofs.length) {
          setSnapshot(buildSnapshot({
            proofs: cachedProofs,
            prior: { longestStreak: 0, freezeTokensEarnedTotal: 0, freezeTokensUsedTotal: 0 },
            timeZone: resolvedTimeZone(),
          }));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { snapshot, loading, refresh };
}

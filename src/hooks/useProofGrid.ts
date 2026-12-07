import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { cacheVerifiedProofs, readVerifiedProofs, type VerifiedProofEntry } from "@/lib/eblocki/proof-grid";

export function useProofGrid() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const [entries, setEntries] = useState<VerifiedProofEntry[]>(() => readVerifiedProofs(userId));
  const [loading, setLoading] = useState(Boolean(userId));
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setEntries(readVerifiedProofs(userId));
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("proof_artifacts")
        .select("id,title,domain,artifact_type,content,evidence_strength,quality_score,feedback,next_upgrade,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const verified: VerifiedProofEntry[] = (data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        domain: row.domain,
        artifactType: row.artifact_type ?? "artifact",
        content: row.content ?? "",
        createdAt: row.created_at,
        verdictScore: row.quality_score ?? 0,
        evidenceStrength: row.evidence_strength ?? "",
        coachNote: row.feedback ?? "Verified artifact filed.",
        nextUpgrade: row.next_upgrade ?? "",
      }));
      setEntries(cacheVerifiedProofs(userId, verified));
      setOffline(false);
    } catch {
      setEntries(readVerifiedProofs(userId));
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onVerified = (event: Event) => {
      const entry = (event as CustomEvent<VerifiedProofEntry>).detail;
      if (!entry || !userId) return;
      setEntries(cacheVerifiedProofs(userId, [entry]));
      setOffline(false);
    };
    window.addEventListener("eblocki:proof-verified", onVerified);
    return () => window.removeEventListener("eblocki:proof-verified", onVerified);
  }, [userId]);

  return { entries, loading, offline, refresh };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { deriveEvidenceTwin } from "./evidence-twin";

/** Caller supplies a session-scoped client and auth.getUser identity, never request-body identity. */
export async function loadEvidenceTwin(client: SupabaseClient<Database>, userId: string, now = new Date().toISOString()) {
  const since = new Date(Date.parse(now) - 90 * 86400000).toISOString();
  const [proofs, commitments, verdicts, interactions, modes] = await Promise.all([
    // SELECT * preserves compatibility with pre-assessment schema; missing metadata stays unknown.
    client.from("proof_artifacts").select("*").eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: false }).limit(500),
    client.from("proof_commitments").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(500),
    client.from("court_verdicts").select("user_id,proof_id,verdict,created_at").eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: false }).limit(500),
    client.from("coach_interactions").select("id,user_id,created_at,mode,proof_required").eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: false }).limit(500),
    client.from("user_modes").select("user_id,mode_id").eq("user_id", userId).eq("is_active", true).limit(100),
  ]);
  if ([proofs, commitments, verdicts, interactions, modes].some(r => r.error)) throw new Error("Evidence history is unavailable.");
  return deriveEvidenceTwin({ userId, now, proofs: proofs.data ?? [], commitments: commitments.data ?? [],
    verdicts: verdicts.data ?? [], interactions: interactions.data ?? [],
    activeDomains: (modes.data ?? []).filter(m => m.user_id === userId).map(m => m.mode_id),
    truncated: [proofs, commitments, verdicts, interactions].some(r => r.data?.length === 500) || modes.data?.length === 100 });
}

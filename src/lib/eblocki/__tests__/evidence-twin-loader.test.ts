import { describe, expect, it } from "vitest";
import { loadEvidenceTwin } from "../evidence-twin-loader";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
function client(fail = false) {
  const scopes: string[][] = [];
  const db = { from(table: string) {
    const scope = [table]; scopes.push(scope);
    const q = { select: () => q, eq: (key: string, value: string) => { scope.push(`${key}:${value}`); return q; }, gte: () => q,
      order: () => q, limit: async () => ({ data: [], error: fail ? { code: "network" } : null }) };
    return q;
  } } as unknown as SupabaseClient<Database>;
  return { db, scopes };
}
describe("Twin authenticated read boundary", () => {
  it("scopes every input query to the supplied authenticated identity", async () => { const { db, scopes } = client(); await loadEvidenceTwin(db, "user-a"); expect(scopes).toHaveLength(5); expect(scopes.every(s => s.includes("user_id:user-a"))).toBe(true); });
  it("does not turn read failures into a zero-history conclusion", async () => { await expect(loadEvidenceTwin(client(true).db, "user-a")).rejects.toThrow("unavailable"); });
});

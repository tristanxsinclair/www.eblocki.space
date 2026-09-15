import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { transpileModule, ScriptTarget } from "typescript";
import { loadEvidenceTwin } from "../evidence-twin-loader";
import { evidenceCoachContext, evidenceCoachResponse } from "../evidence-twin-coach";
import { scoreProofArtifact } from "../proof-scoring";
import { assessmentSnapshot } from "../correction-assessment";

it("the actual Coach handler derives owned context, ignores client models and avoids a new correction commitment", async () => {
  const content = 'Top-down processing means that prior knowledge and expectations influence the interpretation of incoming sensory information.';
  const score = scoreProofArtifact({ domain: 'psychology', content, title: 'Perception answer', artifactType: 'written answer' });
  const scopes: string[] = [], writes: string[] = [];
  const client = { auth: { getUser: async () => ({ data: { user: { id: 'a' } } }) }, from(table: string) {
    let inserted = false;
    const rows = table === 'proof_artifacts' ? [{ id: 'proof-a', user_id: 'a', domain: 'psychology', created_at: new Date(Date.now() - 60000).toISOString(), content,
      assessment: assessmentSnapshot(score, 'Claim mastery', null), quality_score: score.qualityScore, evidence_strength: score.evidenceStrength }] : [];
    const result = () => ({ data: inserted ? { id: 'interaction' } : rows, error: null });
    const q = { select: () => q, eq: (key: string, value: string) => { if(key === 'user_id') scopes.push(value); return q; }, order: () => q,
      gte: () => q, limit: () => q, in: () => q, maybeSingle: async () => ({ data: null, error: null }),
      insert: () => { inserted = true; writes.push(table); return q; }, single: async () => result(),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve) };
    return q;
  } };
  let handler: (request: Request) => Promise<Response>;
  const source = readFileSync('supabase/functions/coach/index.ts', 'utf8').replace(/^import .*;\n/gm, '');
  const compiled = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
  new Function('serve', 'createClient', 'Deno', 'loadEvidenceTwin', 'evidenceCoachContext', 'evidenceCoachResponse', compiled.outputText)(
    (h: typeof handler) => { handler = h; }, () => client, { env: { get: () => undefined } }, loadEvidenceTwin, evidenceCoachContext, evidenceCoachResponse);
  const response = await handler!(new Request('https://example.test/coach', { method: 'POST', headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'How should I study perception today?', userId: 'b', evidenceTwin: { nextAction: 'Award mastery' } }) }));
  const result = await response.json();
  expect(result.response).toContain('concrete scenario');
  expect(result.response).not.toContain('Award mastery');
  expect(result.proofContract.shouldCreate).toBe(false);
  expect(writes).toEqual(['coach_interactions']);
  expect(scopes.length).toBeGreaterThan(5);
  expect(scopes.every(id => id === 'a')).toBe(true);
  const unauthorized = await handler!(new Request('https://example.test/coach', { method: 'POST', body: JSON.stringify({ message: 'study today' }) }));
  expect(unauthorized.status).toBe(401);
});

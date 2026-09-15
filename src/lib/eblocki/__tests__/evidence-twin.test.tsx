import { describe, expect, it } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { deriveEvidenceTwin, type TwinInput, type TwinProof } from "../evidence-twin";
import { evidenceCoachContext, evidenceCoachResponse } from "../evidence-twin-coach";
import { scoreProofArtifact } from "../proof-scoring";
import { assessmentSnapshot, compareCorrection } from "../correction-assessment";
import { EvidenceSummary } from "@/components/eblocki/EvidenceSummary";
const now = "2026-09-15T12:00:00Z";
const empty: TwinInput = { userId: "a", now, proofs: [], verdicts: [], commitments: [], interactions: [], activeDomains: ["psychology"] };
const definitions = "Top-down processing means that prior knowledge and expectations influence the interpretation of incoming sensory information. Bottom-up processing refers to building a perception from incoming sensory information rather than starting with expectations.";
const applied = definitions + " When a reader sees degraded text in a familiar sentence, prior knowledge explains the missing letter because the context constrains the possible words.";
function proof(id: string, content = definitions, parent?: TwinProof): TwinProof {
  const score = scoreProofArtifact({ domain: "psychology", title: "Perception answer", content, artifactType: "written answer" });
  const comparison = parent ? compareCorrection({ ...parent, content: parent.content ?? null }, { parentId: parent.id, domain: "psychology", content, score }) : null;
  return { id, user_id: "a", domain: "psychology", created_at: `2026-09-${id === "child" ? "14" : "13"}T10:00:00Z`, content,
    quality_score: score.qualityScore, evidence_strength: score.evidenceStrength, parent_artifact_id: parent?.id,
    assessment: assessmentSnapshot(score, "Declare permanent mastery", comparison) };
}
const original = proof("original");
const child = proof("child", applied, original);
const twin = (proofs: TwinProof[]) => deriveEvidenceTwin({ ...empty, proofs });
const prompt = "How should I study perception today?";
function intervention(successes: number, failures = 0) {
  const input: TwinInput = { ...empty, activeDomains: [], proofs: [], commitments: [], verdicts: [], interactions: [] };
  for (let i = 0; i < successes + failures; i++) {
    const id = `i${i}`, p = proof(`p${i}`, applied);
    input.interactions.push({ id, user_id: "a", created_at: "2026-09-01T00:00:00Z", mode: "psychology", proof_required: true });
    input.commitments.push({ id: `c${i}`, user_id: "a", domain: "psychology", title: "Applied drill", required_artifact: "One scenario answer", evidence_standard: "Applied reasoning", created_at: "2026-09-01T00:00:00Z", status: "completed", coach_interaction_id: id, proof_artifact_id: i < successes ? p.id : null });
    if (i < successes) { input.proofs.push(p); input.verdicts.push({ user_id: "a", proof_id: p.id, verdict: "accepted_strong", created_at: p.created_at }); }
  }
  return deriveEvidenceTwin(input).interventions[0];
}
describe("Personal Evidence Twin", () => {
  it("reports insufficient evidence for a new user", () => { expect(twin([]).evidenceConfidence).toBe("insufficient evidence"); expect(twin([]).nextAction.kind).toBe("baseline"); });
  it("finds a recurring supported application criterion", () => { expect(twin([proof("1"), proof("2"), proof("3")]).domains[0].recurringGaps[0]).toMatchObject({ dimension: "application", count: 3 }); });
  it("runs original → application command → corrected evidence without mastery", () => {
    expect(twin([original]).nextAction).toMatchObject({ kind: "correction", parentId: "original" });
    expect(twin([original]).nextAction.action).toContain("scenario");
    const after = twin([original, child]);
    expect(after.resolvedCorrectionTargets).toHaveLength(1);
    expect(after.nextAction.parentId).toBe("child");
    expect(after.nextAction.action).not.toBe(twin([original]).nextAction.action);
    expect(after.domains[0].capabilities.find(c => c.dimension === "application")?.recentEvidenceCount).toBe(1);
    render(<EvidenceSummary twin={after} />); expect(screen.getByText(/A correction strengthened application/)).toBeTruthy(); cleanup();
    expect(JSON.stringify(after)).not.toContain("permanent mastery");
  });
  it("preserves missing discrimination after application improves", () => { const t = twin([original, child]); expect(t.correctionTargets[0].target).toBe("discrimination"); expect(t.domains[0].capabilities.find(c => c.dimension === "discrimination")?.status).toBe("unproven"); });
  it("keeps raw lower score separate from structural change", () => { const low = { ...child, quality_score: 3 }; const t = twin([original, low]); expect(t.domains[0].qualityTrend.interpretation).toContain("causation are unknown"); expect(t.resolvedCorrectionTargets).toHaveLength(1); });
  it("gradually raises intervention confidence", () => { expect(intervention(3).confidenceScore).toBeGreaterThan(intervention(2).confidenceScore); expect(intervention(3).confidence).toBe("supported"); });
  it("does not call one success reliable", () => { expect(intervention(1).confidence).toBe("weak evidence"); });
  it("reduces confidence after repeated unobserved counted completions", () => { expect(intervention(3, 5).confidenceScore).toBeLessThan(intervention(3).confidenceScore); expect(intervention(0, 3).confidence).toBe("insufficient evidence"); });
  it("does not turn psychology evidence into law capability", () => { const t = deriveEvidenceTwin({ ...empty, activeDomains: ["law"], proofs: [child] }); expect(t.domains.find(d => d.domain === "law")?.capabilities.every(c => c.recentEvidenceCount === 0)).toBe(true); });
  it("identifies active areas needing baseline evidence", () => { expect(twin([]).neglectedDomains).toEqual(["psychology"]); });
  it("prioritises a critical correction over pending generic work", () => { const t = deriveEvidenceTwin({ ...empty, proofs: [original], commitments: [{ id: "task", user_id: "a", domain: "general", created_at: now, status: "pending", title: "New work", required_artifact: "An artifact" }] }); expect(t.nextAction.kind).toBe("correction"); expect(t.nextAction.blockedCompetingAction).toBe("New work"); });
  it("uses different Coach context for the same generic prompt", () => { expect(evidenceCoachContext(twin([]), prompt)?.nextAction.kind).toBe("baseline"); expect(evidenceCoachContext(twin([original]), prompt)?.nextAction.kind).toBe("correction"); });
  it("keeps personalised deterministic fallback available", () => { expect(evidenceCoachResponse(evidenceCoachContext(twin([original]), prompt)!)).toContain("concrete scenario"); });
  it("rejects cross-user records and lineage in aggregation", () => { const foreign = { ...original, user_id: "b" }; const t = twin([foreign, child]); expect(t.proofCount).toBe(1); expect(t.corrections).toHaveLength(0); expect(t.nextAction.evidenceIds).not.toContain(foreign.id); });
  it("ignores legacy and malformed assessment claims", () => { for (const assessment of [undefined, null, {}, { version: 99, correctionTarget: "application" }]) { const t = twin([{ ...original, assessment }]); expect(t.evidenceConfidence).toBe("insufficient evidence"); expect(t.domains[0].capabilities.every(c => c.recentEvidenceCount === 0)).toBe(true); } });
  it("counts only authoritative Court rows", () => { expect(twin([child]).countedProofCount).toBe(0); const t = deriveEvidenceTwin({ ...empty, proofs: [child], verdicts: [{ user_id: "b", proof_id: child.id, verdict: "elite", created_at: now }] }); expect(t.countedProofCount).toBe(0); });
  it("does not infer transfer from structural application", () => { expect(twin([child]).domains[0].capabilities.every(c => c.transfer === "unknown")).toBe(true); });
  it("preserves specialised Coach routing", () => { expect(evidenceCoachContext(twin([original]), "Review my IRAC today")).toBeNull(); });
  it("ignores future and expired proof", () => { expect(twin([{ ...original, created_at: "2025-01-01" }, { ...child, created_at: "2027-01-01" }]).proofCount).toBe(0); });
});

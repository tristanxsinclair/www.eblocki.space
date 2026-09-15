/**
 * Eblocki Intervention Effectiveness Memory
 *
 * Deterministic. No AI. Aggregates calibration history to identify which
 * intervention archetypes most reliably produced proof + risk reduction.
 */

import type { TemporalCalibrationResult } from "./temporal-calibration";

export interface InterventionRecord {
  artifactRequired: string;        // e.g. "accepted_strong"
  domain: string | null;
  followed: boolean;
  proofImproved: boolean;
  trajectoryImproved: boolean;
  accuracyScore: number;
  evaluatedAt: string;
}

export interface InterventionMemoryResult {
  totalEvaluations: number;
  bestWorkingIntervention: string | null;
  weakestIntervention: string | null;
  interventionReliabilityScore: number; // 0..100
  nextRecommendedIntervention: string | null;
  reason: string;
  byArchetype: {
    archetype: string;
    runs: number;
    successRate: number;
    avgAccuracy: number;
  }[];
}

export function summariseInterventionMemory(
  records: InterventionRecord[],
): InterventionMemoryResult {
  if (!records.length) {
    return {
      totalEvaluations: 0,
      bestWorkingIntervention: null,
      weakestIntervention: null,
      interventionReliabilityScore: 0,
      nextRecommendedIntervention: null,
      reason: "No calibration history yet. Reliability score will rise after the next reality check.",
      byArchetype: [],
    };
  }

  const groups = new Map<string, InterventionRecord[]>();
  for (const r of records) {
    const key = `${r.domain ?? "unknown"}: ${r.artifactRequired || "unspecified"}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }

  const byArchetype = Array.from(groups.entries()).map(([, rs]) => {
    const successes = rs.filter((r) => r.followed && r.proofImproved).length;
    return {
      archetype: rs[0].artifactRequired || "unspecified",
      domain: rs[0].domain,
      runs: rs.length,
      successRate: Math.round((successes / rs.length) * 100) / 100,
      avgAccuracy: Math.round(rs.reduce((s, r) => s + r.accuracyScore, 0) / rs.length),
    };
  });

  const sorted = [...byArchetype].sort(
    (a, b) => b.successRate - a.successRate || b.avgAccuracy - a.avgAccuracy,
  );

  const best = sorted.find(group => group.runs >= 3 && group.successRate >= 0.6) ?? null;
  const worst = sorted[sorted.length - 1] ?? null;

  const reliability = Math.round(
    (records.filter((r) => r.followed && r.proofImproved).length / (records.length + 2)) * 100,
  );

  return {
    totalEvaluations: records.length,
    bestWorkingIntervention: best?.archetype ?? null,
    weakestIntervention: worst && worst !== best ? worst.archetype : null,
    interventionReliabilityScore: reliability,
    nextRecommendedIntervention: best?.archetype ?? null,
    reason: best
      ? `"${best.archetype}" followed-through in ${Math.round(best.successRate * 100)}% of attempts (avg accuracy ${best.avgAccuracy}/100).`
      : "Insufficient repeated follow-through to recommend an intervention.",
    byArchetype,
  };
}

/** Convenience: build a record from a calibration result + snapshot fields. */
export function recordFromCalibration(
  artifactRequired: string,
  domain: string | null,
  cal: TemporalCalibrationResult,
): InterventionRecord {
  return {
    artifactRequired,
    domain,
    followed: cal.forecastFollowed,
    proofImproved: cal.proofImproved,
    trajectoryImproved: cal.trajectoryImproved,
    accuracyScore: cal.accuracyScore,
    evaluatedAt: cal.evaluatedAt,
  };
}
/** Linkage is observational. Unlinked weak submissions cannot be attributed safely. */
export function summariseLinkedInterventions(input: {
  interactions: import("./evidence-twin").TwinInteraction[];
  commitments: import("./evidence-twin").TwinCommitment[];
  proofs: import("./evidence-twin").TwinProof[];
  counted: Set<string>;
  corrections: { parentId: string; artifactId: string; status?: string }[];
  now: string;
}) {
  const groups = new Map<string, { domain: string; requiredArtifact: string; recommendations: Set<string>; commitments: string[]; evidenceIds: string[]; scores: number[]; hours: number[]; corrections: number; resolved: number; matured: number }>();
  for (const interaction of input.interactions.filter(i => i.proof_required)) {
    const linked = input.commitments.filter(c => c.coach_interaction_id === interaction.id);
    // No artifact wording exists for an uncommitted recommendation. Keep it unknown.
    for (const c of linked) {
      const key = JSON.stringify([c.domain.toLowerCase(), c.required_artifact, c.evidence_standard]);
      const g = groups.get(key) ?? { domain: c.domain.toLowerCase(), requiredArtifact: c.required_artifact || "One worked artifact", recommendations: new Set<string>(), commitments: [], evidenceIds: [], scores: [], hours: [], corrections: 0, resolved: 0, matured: 0 };
      g.recommendations.add(interaction.id); g.commitments.push(c.id);
      const proof = input.proofs.find(p => p.id === c.proof_artifact_id && p.user_id === c.user_id && Date.parse(p.created_at) >= Date.parse(c.created_at));
      const elapsed = Date.parse(input.now) - Date.parse(c.created_at);
      if (proof && input.counted.has(proof.id) && !g.evidenceIds.includes(proof.id)) {
        g.evidenceIds.push(proof.id);
        if (proof.quality_score != null) g.scores.push(proof.quality_score);
        g.hours.push((Date.parse(proof.created_at) - Date.parse(c.created_at)) / 3600000);
        const corrections = input.corrections.filter(x => x.parentId === proof.id);
        g.corrections += corrections.length; g.resolved += corrections.filter(x => x.status === "resolved").length;
      }
      if (proof || elapsed >= 7 * 86400000) g.matured++;
      groups.set(key, g);
    }
  }
  return [...groups.values()].map(g => {
    const successes = g.evidenceIds.length;
    // Shrink small samples; failures reduce confidence after a seven-day observation period.
    const confidenceScore = (successes / (Math.max(g.matured, successes) + 2)) * Math.min(1, successes / 3);
    const confidence: import("./evidence-twin").EvidenceConfidence = successes >= 3 && confidenceScore >= 0.6 ? "supported" : successes ? "weak evidence" : "insufficient evidence";
    return { domain: g.domain, requiredArtifact: g.requiredArtifact, recommendations: g.recommendations.size,
      commitments: g.commitments.length, submittedProofs: successes, requestedStandardMet: "unknown", corrections: g.corrections, resolvedTargets: g.resolved,
      unobservedCountedCompletions: Math.max(0, g.matured - successes),
      averageSubmittedQuality: g.scores.length ? g.scores.reduce((a, b) => a + b, 0) / g.scores.length : null,
      averageHoursToProof: g.hours.length ? g.hours.reduce((a, b) => a + b, 0) / g.hours.length : null,
      confidence, confidenceScore, evidenceIds: g.evidenceIds,
      conclusion: successes ? `${successes} linked counted ${successes === 1 ? "artifact" : "artifacts"}. ${confidence === "supported" ? "Supported follow-through in this window; causation is unverified." : "Promising approach — limited evidence."}` : "No linked counted completion observed. Other work may be unlinked; effectiveness is unknown." };
  }).sort((a, b) => b.confidenceScore - a.confidenceScore || a.domain.localeCompare(b.domain) || a.requiredArtifact.localeCompare(b.requiredArtifact));
}

export type InterventionEffectiveness = ReturnType<typeof summariseLinkedInterventions>[number];

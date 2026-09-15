import { z } from "zod";
import { selectDomainStandard } from "./domain-standards";
import { academicEvidence, ACADEMIC_DIMENSIONS } from "./academic-evidence";
import { canonicalCorrectionDomain, readAssessment } from "./correction-assessment";
import { summariseLinkedInterventions } from "./intervention-memory";

export type EvidenceConfidence = "insufficient evidence" | "weak evidence" | "supported";
export interface TwinProof {
  id: string; user_id: string; domain: string; created_at: string;
  quality_score: number | null; evidence_strength: string | null;
  content?: string | null; assessment?: unknown; parent_artifact_id?: string | null;
}
export interface TwinCommitment {
  id: string; user_id: string; domain: string; created_at: string; status: string;
  title: string; required_artifact: string | null; due_date?: string | null;
  evidence_standard?: string | null; coach_interaction_id?: string | null; proof_artifact_id?: string | null;
}
export interface TwinVerdict { user_id: string; proof_id: string; verdict: string; created_at: string }
export interface TwinInteraction { id: string; user_id: string; created_at: string; mode: string; proof_required: boolean }
export interface TwinInput {
  userId: string; now: string; proofs: TwinProof[]; commitments: TwinCommitment[];
  verdicts: TwinVerdict[]; interactions: TwinInteraction[]; activeDomains: string[]; truncated?: boolean;
}
export interface EvidenceAction {
  kind: "correction" | "commitment" | "gap" | "baseline" | "intervention" | "continue";
  action: string; requiredArtifact: string; domain: string; reason: string;
  confidence: EvidenceConfidence; evidenceIds: string[]; successCondition: string;
  parentId?: string; commitmentId?: string; blockedCompetingAction?: string;
}
const actionSchema = z.object({
  kind: z.enum(["correction", "commitment", "gap", "baseline", "intervention", "continue"]),
  action: z.string(), requiredArtifact: z.string(), domain: z.string(), reason: z.string(),
  confidence: z.enum(["insufficient evidence", "weak evidence", "supported"]),
  evidenceIds: z.array(z.string()), successCondition: z.string(),
  parentId: z.string().optional(), commitmentId: z.string().optional(), blockedCompetingAction: z.string().optional(),
});
export function readEvidenceAction(value: unknown): EvidenceAction | null {
  const result = actionSchema.safeParse(value);
  return result.success ? result.data as EvidenceAction : null;
}
const confidence = (n: number): EvidenceConfidence => n >= 3 ? "supported" : n ? "weak evidence" : "insufficient evidence";
const countedVerdicts = new Set(["accepted_strong", "elite"]);

export function deriveEvidenceTwin(input: TwinInput) {
  const end = Date.parse(input.now), start = end - 90 * 86400000;
  const inWindow = (date: string) => Date.parse(date) >= start && Date.parse(date) <= end;
  const owned = <T extends { user_id: string }>(rows: T[]) => rows.filter(r => r.user_id === input.userId);
  const proofs = owned(input.proofs).filter(p => inWindow(p.created_at))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  const byId = new Map(proofs.map(p => [p.id, p]));
  const verdicts = owned(input.verdicts).filter(v => byId.has(v.proof_id) && inWindow(v.created_at));
  const counted = new Set(verdicts.filter(v => countedVerdicts.has(v.verdict)).map(v => v.proof_id));
  const commitments = owned(input.commitments);
  const pending = commitments.filter(c => c.status === "pending").sort((a, b) =>
    (a.due_date || "9999").localeCompare(b.due_date || "9999") || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const interactions = owned(input.interactions).filter(i => inWindow(i.created_at));
  const assessments = proofs.flatMap(p => { const a = readAssessment(p.assessment); return a ? [{ p, a }] : []; });
  const corrections = assessments.flatMap(({ p, a }) => {
    const parent = p.parent_artifact_id ? byId.get(p.parent_artifact_id) : null;
    const original = readAssessment(parent?.assessment);
    return parent && original && a.comparison?.parentId === parent.id
      && canonicalCorrectionDomain(parent.domain) === canonicalCorrectionDomain(p.domain)
      && original.standardKey === a.standardKey
      ? [{ artifactId: p.id, parentId: parent.id, domain: canonicalCorrectionDomain(p.domain), target: original.correctionTarget,
          date: p.created_at, ...a.comparison }] : [];
  });
  // A child supersedes its parent as a correction candidate only with a comparable assessment.
  const superseded = new Set(corrections.filter(c => c.status !== "incomparable").map(c => c.parentId));
  const targets = assessments.filter(({ p, a }) => a.correctionTarget && !superseded.has(p.id));
  const domains = [...new Set([...input.activeDomains, ...proofs.map(p => p.domain), ...pending.map(c => c.domain)]
    .map(canonicalCorrectionDomain))].sort().map(domain => {
    const rows = proofs.filter(p => canonicalCorrectionDomain(p.domain) === domain);
    const assessed = assessments.filter(({ p }) => canonicalCorrectionDomain(p.domain) === domain);
    const supportedDimensions = selectDomainStandard({ domain }).key === "academic_applied_standard" ? ACADEMIC_DIMENSIONS : [];
    const capabilities = supportedDimensions.map(dimension => {
      const support = assessed.filter(({ p, a }) => a.standardKey === "academic_applied_standard"
        && p.content && academicEvidence(p.content)[dimension]).map(({ p }) => p);
      const strong = support.filter(p => counted.has(p.id));
      const history = corrections.filter(c => c.domain === domain && c.target === dimension);
      return { dimension, status: strong.length >= 3 ? "repeated strong evidence" : strong.length === 1 ? "one strong artifact" : strong.length ? "two strong artifacts" : history.some(c => c.status === "resolved") ? "corrected improvement" : support.length ? "observed structure" : "unproven",
        supportingArtifactIds: support.map(p => p.id), recentEvidenceCount: support.length,
        strongestObservedStandard: strong.some(p => verdicts.some(v => v.proof_id === p.id && v.verdict === "elite")) ? "elite" : strong.length ? "strong" : support.length ? "structural only" : "unknown",
        latestEvidenceDate: support[0]?.created_at ?? null, correctionHistory: history,
        confidence: confidence(support.length), remainingEvidenceGap: "Independent marking, repeat evidence and transfer to a new situation remain unverified.", transfer: "unknown" };
    });
    const gaps = ACADEMIC_DIMENSIONS.flatMap(dimension => {
      const missing = assessed.filter(({ a }) => a.standardKey === "academic_applied_standard" && a.correctionTarget === dimension);
      return missing.length >= 3 ? [{ dimension, evidenceIds: missing.map(({ p }) => p.id), count: missing.length }] : [];
    });
    const scores = rows.filter(p => p.quality_score != null);
    return { domain, proofCount: rows.length, countedProofCount: rows.filter(p => counted.has(p.id)).length,
      strongEvidenceCount: rows.filter(p => verdicts.some(v => v.proof_id === p.id && v.verdict === "accepted_strong")).length,
      eliteEvidenceCount: rows.filter(p => verdicts.some(v => v.proof_id === p.id && v.verdict === "elite")).length,
      qualityTrend: { rawDelta: scores.length >= 2 ? scores[0].quality_score! - scores[scores.length - 1].quality_score! : null,
        interpretation: "Observed score difference only; difficulty and learning causation are unknown.", evidenceIds: scores.map(p => p.id) },
      capabilities, recurringGaps: gaps, proofFrequency: { activeDays: new Set(rows.map(p => p.created_at.slice(0, 10))).size, windowDays: 90 },
      confidence: confidence(assessed.length) };
  });
  const interventions = summariseLinkedInterventions({ interactions, commitments, proofs, counted, corrections, now: input.now });
  if (input.truncated) for (const intervention of interventions) {
    if (intervention.confidence === "supported") intervention.confidence = "weak evidence";
  }
  const neglectedDomains = domains.filter(d => !d.proofCount && [...input.activeDomains, ...pending.map(c => c.domain)].map(canonicalCorrectionDomain).includes(d.domain)).map(d => d.domain);
  const correction = targets.find(({ a }) => a.correctionTarget === "application" || a.correctionTarget === "explanation");
  const target = correction ?? targets[0];
  const task = pending[0];
  const candidate = correction ?? (!task ? target : undefined);
  let nextAction: EvidenceAction;
  if (candidate) {
    const { p, a } = candidate;
    nextAction = { kind: "correction", action: a.systemRecommendation, requiredArtifact: a.systemRecommendation,
      domain: canonicalCorrectionDomain(p.domain), reason: a.gap, confidence: "weak evidence", evidenceIds: [p.id], parentId: p.id,
      successCondition: "Submit a distinct corrected artifact addressing the recorded target; compare it with the original.", blockedCompetingAction: task?.title };
  } else if (task) nextAction = { kind: "commitment", action: task.title, requiredArtifact: task.required_artifact || "One worked artifact",
    domain: canonicalCorrectionDomain(task.domain), reason: "This is your earliest active commitment.", confidence: "supported", evidenceIds: [task.id], commitmentId: task.id,
    successCondition: task.evidence_standard || "Submit counted evidence against this commitment's standard." };
  else {
    const best = interventions.find(i => i.confidence === "supported");
    const domain = neglectedDomains[0] ?? domains[0]?.domain ?? "general";
    nextAction = best && !neglectedDomains.length
      ? { kind: "intervention", domain: best.domain, action: best.requiredArtifact, requiredArtifact: best.requiredArtifact,
          reason: best.conclusion, confidence: best.confidence, evidenceIds: best.evidenceIds, successCondition: "Submit a new artifact against the requested standard." }
      : { kind: proofs.length && !neglectedDomains.length ? "continue" : "baseline", domain,
          action: `Produce one concrete artifact in ${domain.replace(/[_-]+/g, " ")}.`, requiredArtifact: "One worked answer with an example and the reasoning behind it.",
          reason: proofs.length ? "A fresh example would test whether the evidence repeats." : "Not enough evidence exists yet to identify a personal gap.",
          confidence: "insufficient evidence", evidenceIds: [], successCondition: "Submit one concrete artifact for its first recorded judgment." };
  }
  return { version: 1, evidenceWindow: { start: new Date(start).toISOString(), end: input.now, truncated: !!input.truncated },
    proofCount: proofs.length, countedProofCount: counted.size, domains, recentCourtResults: verdicts,
    correctionTargets: targets.map(({ p, a }) => ({ artifactId: p.id, target: a.correctionTarget, gap: a.gap })),
    resolvedCorrectionTargets: corrections.filter(c => c.status === "resolved"),
    unresolvedCorrectionTargets: corrections.filter(c => c.status !== "resolved"), corrections, neglectedDomains,
    pendingCommitments: pending.map(c => c.id), coachOriginatedCommitments: commitments.filter(c => c.coach_interaction_id && interactions.some(i => i.id === c.coach_interaction_id)).map(c => c.id),
    unlinkedRecommendations: interactions.filter(i => i.proof_required && !commitments.some(c => c.coach_interaction_id === i.id)).length,
    interventions, bestSupportedIntervention: interventions.find(i => i.confidence === "supported") ?? null,
    weakOrUnknownInterventions: interventions.filter(i => i.confidence !== "supported"), forecastConfidence: "unknown",
    evidenceConfidence: input.truncated && assessments.length ? "weak evidence" as EvidenceConfidence : confidence(assessments.length), nextAction,
    whatWouldChangeConclusion: "New judged artifacts, comparable corrections and linked follow-through can change this summary. Score changes do not establish mastery or causation." };
}
export type EvidenceTwin = ReturnType<typeof deriveEvidenceTwin>;
export function compactEvidenceTwin(twin: EvidenceTwin) {
  return { evidenceWindow: twin.evidenceWindow, proofCount: twin.proofCount, confidence: twin.evidenceConfidence,
    capabilities: twin.domains.flatMap(d => d.capabilities.filter(c => c.recentEvidenceCount).map(c => ({ domain: d.domain, dimension: c.dimension, status: c.status, count: c.recentEvidenceCount }))).slice(0, 4),
    correctionTrajectory: twin.corrections.slice(0, 3).map(c => ({ status: c.status, change: c.change, scoreDelta: c.scoreDelta })),
    interventionEvidence: twin.interventions.slice(0, 3).map(i => ({ conclusion: i.conclusion, confidence: i.confidence })),
    nextAction: twin.nextAction, uncertainty: twin.whatWouldChangeConclusion };
}
export function evidenceActionHref(action: EvidenceAction) {
  if (action.parentId) return `/proof?corrects=${encodeURIComponent(action.parentId)}`;
  if (action.commitmentId) return `/proof?contract=${encodeURIComponent(action.commitmentId)}`;
  const mode = ({ psychology: "PSYCH_HD", law: "LAW_MAX", general: "GENERAL_EXECUTION" } as Record<string, string>)[action.domain] ?? action.domain;
  return `/proof?mode=${encodeURIComponent(mode)}`;
}

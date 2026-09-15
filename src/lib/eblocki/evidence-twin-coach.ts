import { selectDomainStandard } from "./domain-standards";
import { compactEvidenceTwin, type EvidenceTwin } from "./evidence-twin";

/** Personalise study/next-work requests only; preserve specialist routing and reviews. */
export function evidenceCoachContext(twin: EvidenceTwin, message: string) {
  if (!/\b(study|practi[cs]e|revise|learn|today|next|work on)\b/i.test(message)
    || /\b(review|irac|source.bank|authority|product|router|bug)\b/i.test(message)) return null;
  const requested = /\b(psychology|perception|psych)\b/i.test(message) ? "psychology"
    : /\b(law|legal)\b/i.test(message) ? "law" : null;
  const context = compactEvidenceTwin(twin);
  if (requested && context.nextAction.domain !== requested) {
    // Cross-domain history is never used to invent a weakness in the requested subject.
    context.nextAction = { kind: "baseline", domain: requested, action: `Produce one worked answer in ${requested}.`,
      requiredArtifact: "One worked answer with an example and the reasoning behind it.",
      reason: "No selected evidence-backed action is available for this subject.", confidence: "insufficient evidence", evidenceIds: [],
      successCondition: "Submit a concrete artifact against this subject's standard." };
    context.capabilities = context.capabilities.filter(c => c.domain === requested);
    context.correctionTrajectory = [];
  }
  return { ...context, proofStandardKey: selectDomainStandard({ domain: context.nextAction.domain }).key };
}
export function evidenceCoachResponse(context: NonNullable<ReturnType<typeof evidenceCoachContext>>) {
  const a = context.nextAction;
  return `CALLOUT // ${a.reason}\nQUEST // ${a.action}\nARTIFACT // ${a.requiredArtifact}\nSTANDARD // ${a.successCondition}\nNEXT // Submit the artifact. Evidence confidence: ${a.confidence}.`;
}

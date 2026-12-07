import { buildCoachResponse } from "./coach-engine";
import { avoidanceCallout, minimumViableProof, type AvoidancePattern, type DailyCapacity, type SingleMove } from "./daily-habits";
import type { CoachMove } from "./coach-thread-store";

export interface LocalCoachContext {
  capacity: DailyCapacity;
  singleMove?: SingleMove | null;
  avoidance?: AvoidancePattern[];
  activeMode?: string | null;
}

export interface LocalCoachReply {
  text: string;
  proposedMove: CoachMove;
}

export function buildLocalCoachReply(input: string, context: LocalCoachContext): LocalCoachReply {
  const result = buildCoachResponse({ input, preferredMode: "auto" });
  const repeated = context.avoidance?.find((pattern) => pattern.count >= 2);
  const lowCapacity = context.capacity === "low";
  const move: CoachMove = {
    title: lowCapacity
      ? `10-minute version: ${context.singleMove?.title ?? result.recommendedProofArtifact.title}`
      : context.singleMove?.title ?? result.recommendedProofArtifact.title,
    requiredProof: minimumViableProof(context.singleMove ?? {
      title: result.recommendedProofArtifact.title,
      requiredProof: result.recommendedProofArtifact.requiredArtifact,
      mode: result.responseMode,
      lockedAt: new Date().toISOString(),
    }, context.capacity),
    mode: context.activeMode ?? result.responseMode,
  };
  const sections: string[] = [];
  if (repeated && /avoid|stall|procrastinat|pushed|defer/i.test(input)) sections.push(avoidanceCallout(repeated));
  sections.push(lowCapacity
    ? `Low Capacity Day is active. We are protecting continuity, not lowering the evidence rule. ${result.answer}`
    : result.answer);
  sections.push(`Next move: ${move.title}\nProof required: ${move.requiredProof}`);
  return { text: sections.join("\n\n"), proposedMove: move };
}

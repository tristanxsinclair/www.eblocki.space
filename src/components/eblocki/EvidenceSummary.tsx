import { humaniseModeId } from "@/lib/eblocki/display-labels";
import type { EvidenceTwin } from "@/lib/eblocki/evidence-twin";

export function EvidenceSummary({ twin }: { twin: EvidenceTwin }) {
  const strengthening = twin.domains.flatMap(d => d.capabilities.filter(c => c.recentEvidenceCount)
    .map(c => `${humaniseModeId(d.domain)}: ${c.dimension} visible in ${c.recentEvidenceCount} ${c.recentEvidenceCount === 1 ? "artifact" : "artifacts"}`));
  const correction = twin.resolvedCorrectionTargets[0];
  return <section className="student-section min-w-0 break-words" aria-labelledby="evidence-summary">
    <div className="student-section-heading"><h2 id="evidence-summary">What your work shows</h2></div>
    <dl className="mt-4 space-y-4 text-sm leading-6">
      <div><dt className="font-medium">Recent evidence</dt><dd className="text-muted-foreground">{strengthening[0] ?? (twin.proofCount ? "Work is recorded; capability evidence is not assessed yet." : "Not enough evidence exists yet.")}</dd></div>
      <div><dt className="font-medium">Needs proof</dt><dd className="text-muted-foreground">{twin.nextAction.kind === "correction" ? twin.nextAction.reason : twin.nextAction.requiredArtifact}</dd></div>
      {correction && <div><dt className="font-medium">Recent improvement</dt><dd className="text-muted-foreground">A correction strengthened {correction.target} evidence. Repeat evidence and independent marking remain unverified.</dd></div>}
      {twin.interventions[0] && <div><dt className="font-medium">Working approach</dt><dd className="text-muted-foreground">{twin.interventions[0].conclusion}</dd></div>}
      <div><dt className="font-medium">Confidence</dt><dd className="text-muted-foreground">{twin.evidenceConfidence} — based on {twin.proofCount} recent {twin.proofCount === 1 ? "artifact" : "artifacts"} in the last 90 days.{twin.evidenceWindow.truncated && " This summary covers a limited sample."}</dd></div>
    </dl>
  </section>;
}

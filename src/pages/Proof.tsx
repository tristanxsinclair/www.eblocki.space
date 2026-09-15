import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/eblocki/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { EvidenceStrengthBadge } from "@/components/eblocki/Badges";
import { ProofStandardPreviewPanel } from "@/components/eblocki/ProofStandardPreviewPanel";
import { CorrectionComparison } from "@/components/eblocki/CorrectionComparison";
import { assessmentSnapshot, compareCorrection, correctionAssessmentContext, readAssessment, type CorrectionParent, type CorrectionComparison as Comparison } from "@/lib/eblocki/correction-assessment";
import { extractNextUpgrade as userNextStep } from "@/lib/eblocki/next-upgrade-extract";
import { scoreProofArtifact, type EvidenceStrength } from "@/lib/eblocki/proof-scoring";
import { classifyStudyActivity } from "@/lib/eblocki/fake-study-detector";
import { StudyVerdictHint } from "@/components/eblocki/StudyVerdictHint";
import { humaniseModeId, isStudyDomain } from "@/lib/eblocki/display-labels";
import { buildProofStandardPreview, type ProofStandardPreview } from "@/lib/eblocki/proof-standard-preview";
import { getDomainStandard } from "@/lib/eblocki/domain-standards";
import { MODE_DOMAINS, type UserMode } from "@/lib/eblocki/modes";
import { computeTemporal } from "@/lib/eblocki/temporal-engine";
import { buildTemporalSnapshotPayload, stripSensitiveTemporalSnapshotFields } from "@/lib/eblocki/temporal-snapshot";
import { logEvent } from "@/lib/eblocki/analytics";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileText,
  Gavel,
  Paperclip,
  Radar,
  Scale,
  ScanLine,
  UploadCloud,
  X,
  Zap,
} from "lucide-react";
import { Seo } from "@/components/Seo";
import { summariseArtifactContent } from "@/lib/eblocki/mobile-disclosure";
import { extractNextUpgrade } from "@/lib/eblocki/next-upgrade-extract";
import { MobileCollapse } from "@/components/eblocki/MobileCollapse";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  buildImprovementLoopPresentation,
  plainEvidenceStrength,
  type ImprovementLoopPresentation,
} from "@/lib/eblocki/user-facing-copy";
import {
  FIRST_PROOF_COPY,
  FIRST_PROOF_DEFAULTS,
  FIRST_PROOF_EXAMPLES,
  FIRST_PROOF_STANDARD_PREVIEW,
  isFirstProofMode,
  isUglyStartMode,
  UGLY_START_COPY,
} from "@/lib/eblocki/first-proof";
import { parseTemporalProofParams } from "@/lib/eblocki/temporal-proof-link";
import { verdictIdentityImpact } from "@/lib/eblocki/verdict-identity-impact";
import { MotionVerdictCard } from "@/components/eblocki/motion";
import { isSafeRecordId } from "@/lib/eblocki/proof-linking";

const ARTIFACT_TYPES = [
  "product system review",
  "source-bank entries",
  "IRAC paragraph",
  "implementation proof",
  "academic proof plan",
  "written answer",
  "reflection",
  "script",
  "training log",
  "decision memo",
  "summary",
  "post / publication",
  "other",
];

interface Verdict {
  comparison: Comparison | null;
  recommendedArtifact: string | null;
  title: string;
  modeId: string;
  artifactType: string;
  linkedContractId: string | null;
  qualityScore: number;
  evidenceStrength: "weak" | "moderate" | "strong" | "elite";
  feedback: string;
  nextUpgrade: string;
  why: string;
  missingStandard: string;
  eliteVersion: string;
  artifactId: string;
  contractClosed: boolean;
  taskSyncPending: boolean;
  selectedStandard: string;
  requiredEvidence: string[];
  contractAlignment: string;
  identityEscalationAllowed: boolean;
  identityEscalationReason: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
}

type ProofCommitmentRow = Tables<"proof_commitments">;
type ProofArtifactRow = Tables<"proof_artifacts">;
type DailyObjectiveRow = Tables<"daily_objectives">;

interface OcrExtractResponse {
  error?: string;
  text?: string;
  textPreview?: string;
  truncated?: boolean;
}

const ACCEPTED_TYPES = "application/pdf,image/png,image/jpeg,image/webp,image/gif,text/plain,text/markdown,text/csv";
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB
const ACCEPTED_MIME_LIST = ACCEPTED_TYPES.split(",");
function trustedRecordHint(value: string | null): string | null {
  return isSafeRecordId(value) ? value : null;
}

type AttachStatus = "idle" | "validating" | "reading" | "extracting" | "ready" | "failed";

interface AttachmentState {
  file: File | null;
  status: AttachStatus;
  progress: number; // 0-100
  message: string;
  error: string | null;
  extractedSource: "none" | "text-file" | "ocr";
  ocrTruncated: boolean;
}

const INITIAL_ATTACH: AttachmentState = {
  file: null,
  status: "idle",
  progress: 0,
  message: "",
  error: null,
  extractedSource: "none",
  ocrTruncated: false,
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error || new Error("Read failed"));
    fr.onload = () => resolve(String(fr.result));
    fr.readAsDataURL(file);
  });
}

function buildVerdictExtras(
  preview: ProofStandardPreview,
  score: { qualityScore: number; evidenceStrength: string; feedback: string; nextUpgrade: string }
) {
  const why = `Scored ${score.qualityScore}/10 (${score.evidenceStrength}). ${score.feedback}`;
  const missingStandard = score.evidenceStrength === "elite"
    ? `None - meets ${preview.standardLabel}.`
    : preview.missingStandard;
  return { why, missingStandard, eliteVersion: preview.eliteVersion };
}

function isStudyDomainSignal(...values: Array<string | null | undefined>): boolean {
  const text = values.filter(Boolean).join(" ").toLowerCase();
  if (!text.trim()) return false;
  return /\b(study|learn|learning|law|legal|psych|psychology|academic|blaw|laws|exam|irac|source-bank|source bank|essay|tutorial|lecture|assignment)\b/.test(text);
}

function displayProofDomain(value: string | null | undefined): string {
  return humaniseModeId(value) || "General";
}

function displayProofArtifactType(value: string | null | undefined): string {
  return humaniseModeId(value ?? "artifact") || "Artifact";
}

function displayProofDate(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : "Date not recorded";
}

function formatProofMeta(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(" - ");
}

function displayProofContractLabel(contract: ProofCommitmentRow): string {
  return formatProofMeta([
    contract.mode ? humaniseModeId(contract.mode) : displayProofDomain(contract.domain),
    contract.title,
  ]);
}

function VerdictFeedback({ artifactId }: { artifactId: string }) {
  const { user } = useAuth();
  const [choice, setChoice] = useState<"yes" | "kind_of" | "no" | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const submit = async (value: "yes" | "kind_of" | "no") => {
    if (!user || submitting) return;
    setChoice(value);
    setSubmitting(true);
    try {
      const { error } = await supabase.from("interest_signals").insert({
        user_id: user.id,
        signal_type: "verdict_feedback",
        source: "proof_verdict",
        note: [`vote=${value}`, `artifact=${artifactId}`, note.trim() ? `note=${note.trim().slice(0, 500)}` : null]
          .filter(Boolean)
          .join(" | "),
      });
      if (error) {
        toast.error("Could not save feedback. Your verdict is still recorded.");
      } else {
        setSubmitted(true);
        void logEvent("recommendation_outcome_logged", { outcome: `verdict_feedback_${value}` });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div id="feedback" className="mt-4 rounded-sm border border-primary/30 bg-primary/5 p-3 text-xs text-muted-foreground">
        Feedback recorded. Thanks — this helps Eblocki improve future proof verdicts.
      </div>
    );
  }

  return (
    <div id="feedback" className="mt-4 rounded-sm border border-border bg-background/40 p-3">
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Was this judgment useful?</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant={choice === "yes" ? "default" : "outline"} disabled={submitting} onClick={() => submit("yes")}>Yes</Button>
        <Button size="sm" variant={choice === "kind_of" ? "default" : "outline"} disabled={submitting} onClick={() => submit("kind_of")}>Kind of</Button>
        <Button size="sm" variant={choice === "no" ? "default" : "outline"} disabled={submitting} onClick={() => submit("no")}>No</Button>
      </div>
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 500))}
        rows={2}
        placeholder="Optional: what was confusing or wrong?"
        className="mt-2 text-xs"
      />
    </div>
  );
}

export default function Proof() {
  const twinQueryClient = useQueryClient();
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const correctionParentId = trustedRecordHint(params.get("corrects"));
  const firstProofMode = isFirstProofMode(params);
  const uglyStartMode = isUglyStartMode(params);
  const temporalBrief = useMemo(() => parseTemporalProofParams(params), [params]);
  const taskSource = params.get("source") === "task" || params.get("source") === "quest";
  const objectiveIdHint = trustedRecordHint(params.get("objective"));
  const [firstProofSubmitted, setFirstProofSubmitted] = useState(false);
  const [correctionAttempt, setCorrectionAttempt] = useState(Boolean(correctionParentId));

  const [pending, setPending] = useState<ProofCommitmentRow[]>([]);
  const [completed, setCompleted] = useState<ProofArtifactRow[]>([]);
  const [missed, setMissed] = useState<ProofCommitmentRow[]>([]);
  const [linkedObjective, setLinkedObjective] = useState<DailyObjectiveRow | null>(null);
  const [userModes, setUserModes] = useState<UserMode[]>([]);

  const [selectedModeId, setSelectedModeId] = useState<string>("");
  const [correctionOverride, setCorrectionOverride] = useState<{ parentId: string; domain: string } | null>(null);
  const explicitCorrectionDomain = correctionOverride?.parentId === correctionParentId ? correctionOverride.domain : null;
  const chooseStudyArea = (value: string) => {
    setSelectedModeId(value);
    if (correctionParentId) setCorrectionOverride(value ? { parentId: correctionParentId, domain: value } : null);
  };
  const [linkedContractId, setLinkedContractId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [firstProofDomain, setFirstProofDomain] = useState<string>(FIRST_PROOF_DEFAULTS.domain);
  const [artifactType, setArtifactType] = useState<string>(FIRST_PROOF_DEFAULTS.artifactType);
  const [content, setContent] = useState("");
  const [reflection, setReflection] = useState("");
  const [nextUpgrade, setNextUpgrade] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [filterDomain, setFilterDomain] = useState("all");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentText, setAttachmentText] = useState<string>("");
  const [originalExtractedText, setOriginalExtractedText] = useState<string>("");
  const [extractedEdited, setExtractedEdited] = useState(false);
  const [attachState, setAttachState] = useState<AttachmentState>(INITIAL_ATTACH);
  const [isDragOver, setIsDragOver] = useState(false);
  const [pressureFlag, setPressureFlag] = useState(false);
  const [transferFlag, setTransferFlag] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const activeModes = useMemo(
    () => userModes.filter((m) => m.is_active !== false),
    [userModes]
  );

  useEffect(() => {
    if (!firstProofMode) return;
    void logEvent("activation_first_proof_entered", {
      route: "/proof",
      source: "activation",
    });
    void logEvent("proof_capture_opened", {
      route: "/proof",
      source: "first_proof",
    });
  }, [firstProofMode]);

  const reload = useCallback(async () => {
    if (!user) return;
    const objectiveRequest = objectiveIdHint
      ? supabase
          .from("daily_objectives")
          .select("*")
          .eq("id", objectiveIdHint)
          .eq("user_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null });
    const [{ data: pc }, { data: pa }, { data: modes }, { data: objective }] = await Promise.all([
      supabase.from("proof_commitments").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("proof_artifacts").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("user_modes").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      objectiveRequest,
    ]);
    setPending((pc ?? []).filter((p) => p.status === "pending"));
    setMissed((pc ?? []).filter((p) => p.status === "missed"));
    setCompleted(pa ?? []);
    setUserModes((modes ?? []) as unknown as UserMode[]);
    setLinkedObjective((objective as DailyObjectiveRow | null) ?? null);
  }, [objectiveIdHint, user]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!verdict) return;
    void logEvent(firstProofMode ? "activation_verdict_shown" : "proof_verdict_viewed", {
      route: "/proof",
      source: firstProofMode ? "first_proof" : "proof",
      verdictStrength: verdict.evidenceStrength,
    });
  }, [verdict, firstProofMode]);

  useEffect(() => {
    if (!verdict || submitting) return;
    resultRef.current?.focus();
  }, [verdict, submitting]);

  // URL IDs are hints only. Contract selection resolves against the user's
  // fetched pending rows; objective ownership is checked explicitly in reload.
  useEffect(() => {
    const m = params.get("mode");
    if (m) setSelectedModeId(m.toUpperCase());
    const c = trustedRecordHint(params.get("contract"));
    if (c) setLinkedContractId(c);
  }, [params]);

  useEffect(() => {
    if (!linkedObjective) return;
    if (!title) setTitle(linkedObjective.title);
    if (!selectedModeId && linkedObjective.mode_id) setSelectedModeId(linkedObjective.mode_id);
    if (linkedObjective.proof_commitment_id) {
      setLinkedContractId(linkedObjective.proof_commitment_id);
    }
  }, [linkedObjective, selectedModeId, title]);

  // Honour ?source=temporal&domain=... — only preselect the domain when it
  // safely matches an active user mode AND the user has not already chosen
  // one. Never overwrite user-entered text fields.
  const temporalDomainMatch = useMemo(() => {
    if (!temporalBrief.isTemporal || !temporalBrief.domain) return null;
    const target = temporalBrief.domain.trim().toLowerCase();
    if (!target) return null;
    return (
      activeModes.find((m) => (m.mode_id ?? "").toLowerCase() === target) ??
      activeModes.find((m) => (m.mode_id ?? "").toLowerCase().startsWith(target)) ??
      null
    );
  }, [temporalBrief, activeModes]);

  useEffect(() => {
    if (!temporalBrief.isTemporal) return;
    if (selectedModeId) return;
    if (temporalDomainMatch) setSelectedModeId(temporalDomainMatch.mode_id);
  }, [temporalBrief.isTemporal, temporalDomainMatch, selectedModeId]);

  const selectedMode = useMemo(
    () => activeModes.find((m) => m.mode_id === selectedModeId) ?? null,
    [activeModes, selectedModeId]
  );

  const linkedContract = useMemo(
    () => pending.find((p) => p.id === linkedContractId) ?? null,
    [pending, linkedContractId]
  );

  // When linking a contract, prefill mode/title/artifact type if empty
  useEffect(() => {
    if (!linkedContract) return;
    if (!title) setTitle(linkedContract.title || "");
    if (!selectedModeId && linkedContract.mode) setSelectedModeId(linkedContract.mode);
    if (linkedContract.required_artifact && !artifactType) {
      setArtifactType(linkedContract.required_artifact.length > 80 ? "other" : linkedContract.required_artifact);
    }
  }, [artifactType, linkedContract, selectedModeId, title]);

  const proofPreview = useMemo(() => buildProofStandardPreview({
    domain: selectedMode?.mode_id ?? linkedContract?.domain ?? selectedModeId,
    artifactType,
    proofAction: linkedContract?.required_artifact ?? linkedContract?.title ?? artifactType,
    proofContract: linkedContract,
    signalText: [title, content, reflection].filter(Boolean).join("\n"),
  }), [artifactType, linkedContract, selectedMode?.mode_id, selectedModeId, title, content, reflection]);

  const hasStandardSelection = Boolean(artifactType || linkedContract || selectedModeId);

  // Fake Study Detector v1 — deterministic classification of described study activity.
  // Live (pre-submit) signal: updates as the student types.
  const liveStudyClassification = useMemo(
    () => classifyStudyActivity({ content, title, artifactType }),
    [content, title, artifactType],
  );
  const shouldShowLiveStudyHint = useMemo(
    () => isStudyDomainSignal(
      selectedMode?.mode_id,
      selectedMode?.display_name,
      linkedContract?.domain,
      linkedContract?.mode,
      linkedContract?.title,
      linkedContract?.required_artifact,
      artifactType,
      title,
    ),
    [artifactType, linkedContract, selectedMode, title],
  );
  // Frozen (post-submit) classification of the artifact that produced the verdict.
  const [submittedStudyClassification, setSubmittedStudyClassification] = useState<
    ReturnType<typeof classifyStudyActivity> | null
  >(null);

  const resetForm = () => {
    setCorrectionOverride(null);
    setTitle("");
    setContent("");
    setReflection("");
    setNextUpgrade("");
    setLinkedContractId("");
    setArtifactType("");
    setAttachment(null);
    setAttachmentText("");
    setOriginalExtractedText("");
    setExtractedEdited(false);
    setAttachState(INITIAL_ATTACH);
    setPressureFlag(false);
    setTransferFlag(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const submit = async () => {
    if (!user) return;
    if (params.has("corrects") && !correctionParentId) {
      toast.error("This correction link is invalid. Reopen the original proof.");
      return;
    }
    const effectiveArtifactType = artifactType.trim()
      ? artifactType
      : firstProofMode
        ? FIRST_PROOF_DEFAULTS.artifactType
        : "";
    if (!effectiveArtifactType.trim()) return toast.error("Choose a proof type first.");
    if (!content.trim()) return toast.error("Add the artifact content first.");
    if (!title.trim()) return toast.error("Give the proof a title.");

    // Prevent duplicate completion
    if (linkedContract && linkedContract.proof_artifact_id) {
      return toast.error("This contract is already closed by another artifact.");
    }

    setSubmitting(true);
    setVerdict(null);
    setSubmittedStudyClassification(null);
    if (firstProofMode) {
      void logEvent("activation_artifact_submission_started", {
        route: "/proof",
        source: correctionAttempt ? "correction" : "first_proof",
      });
    }
    try {
      let parent: CorrectionParent | null = null;
      if (correctionParentId) {
        const { data, error: parentError } = await supabase.from("proof_artifacts")
          .select("id,domain,title,artifact_type,content,quality_score,evidence_strength,assessment")
          .eq("id", correctionParentId).eq("user_id", user.id).maybeSingle();
        if (parentError || !data) throw new Error("The original proof could not be verified. Reopen it before submitting a correction.");
        parent = data;
      }
      const correctionContext = parent ? correctionAssessmentContext(parent, explicitCorrectionDomain) : null;
      const modeId =
        selectedMode?.mode_id ??
        (Object.prototype.hasOwnProperty.call(MODE_DOMAINS, selectedModeId) ? selectedModeId : null) ??
        linkedContract?.mode ??
        Object.entries(MODE_DOMAINS).find(([, domain]) => domain === linkedContract?.domain)?.[0] ??
        (firstProofMode ? FIRST_PROOF_DEFAULTS.modeId : "GENERAL_EXECUTION");
      const domainValue = correctionContext?.domain ?? (
        selectedMode?.mode_id ??
        linkedContract?.domain ??
        (firstProofMode ? firstProofDomain : modeId)
      ).toLowerCase();
      const submissionPreview = buildProofStandardPreview({
        domain: domainValue,
        artifactType: effectiveArtifactType,
        proofAction: linkedContract?.required_artifact ?? linkedContract?.title ?? effectiveArtifactType,
        proofContract: linkedContract,
        signalText: [title, content, reflection].filter(Boolean).join("\n"),
      });

      // Combine attachment-extracted text (e.g. .txt/.md/.csv) into scoring context
      const scoringContent = attachmentText
        ? `${content}\n\n--- Attached file (${attachment?.name}) ---\n${attachmentText}`
        : content;

      const score = scoreProofArtifact({
        domain: domainValue,
        selectedStandard: correctionContext?.selectedStandard,
        title,
        artifactType: effectiveArtifactType,
        content: scoringContent,
        reflection,
        nextUpgrade,
      });

      const comparison = parent && correctionParentId
        ? compareCorrection(parent, { parentId: correctionParentId, domain: domainValue, content: scoringContent, score })
        : null;
      const assessment = assessmentSnapshot(score, nextUpgrade.trim() || (/next\s+upgrade\s*:/i.test(content) ? userNextStep({ content }) : ""), comparison);
      const composedFeedback = [
        score.feedback,
        reflection.trim() && `Reflection: ${reflection.trim()}`,
        attachment && `Attachment: ${attachment.name} (${attachment.type || "file"})`,
      ]
        .filter(Boolean)
        .join(" ");

      // Upload attachment first (if any) so the artifact row can store the path
      let attachmentPath: string | null = null;
      let attachmentUrl: string | null = null;
      if (attachment) {
        if (attachment.size > MAX_ATTACHMENT_BYTES) {
          throw new Error("Attachment exceeds 10MB limit.");
        }
        const safeName = attachment.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${user.id}/${Date.now()}_${safeName}`;
        const { error: upErr } = await supabase.storage
          .from("proof-attachments")
          .upload(path, attachment, { contentType: attachment.type || undefined, upsert: false });
        if (upErr) throw upErr;
        attachmentPath = path;
        const { data: signed } = await supabase.storage
          .from("proof-attachments")
          .createSignedUrl(path, 60 * 60 * 24 * 7);
        attachmentUrl = signed?.signedUrl ?? null;
      }

      const { data: artifact, error } = await supabase
        .from("proof_artifacts")
        .insert({
          user_id: user.id,
          domain: domainValue,
          title: title.trim(),
          artifact_type: effectiveArtifactType,
          content: scoringContent,
          parent_artifact_id: correctionParentId,
          assessment,
          quality_score: score.qualityScore,
          evidence_strength: score.evidenceStrength,
          feedback: composedFeedback,
          next_upgrade: score.nextUpgrade,
          attachment_path: attachmentPath,
          attachment_url: attachmentUrl,
          attachment_type: attachment?.type ?? null,
          attachment_name: attachment?.name ?? null,
          attachment_size: attachment?.size ?? null,
          pressure_flag: pressureFlag,
          transfer_flag: transferFlag,
        })
        .select()
        .single();
      if (error) throw error;

      // Temporal snapshot is advisory. Proof filing has already succeeded;
      // snapshot failure must never make the UI claim proof submission failed.
      try {
        const [{ data: priorArts }, { data: priorVerds }, { data: priorLed }, { data: priorModes }] = await Promise.all([
          supabase.from("proof_artifacts")
            .select("id,domain,quality_score,evidence_strength,transfer_flag,pressure_flag,proof_tier,created_at")
            .eq("user_id", user.id).order("created_at", { ascending: false }).limit(200),
          supabase.from("court_verdicts")
            .select("verdict,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
          supabase.from("identity_ledger")
            .select("kind,domain,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
          supabase.from("user_modes").select("mode_id").eq("user_id", user.id).eq("is_active", true),
        ]);
        const temporal = computeTemporal({
          artifacts: priorArts ?? [],
          verdicts: priorVerds ?? [],
          ledger: priorLed ?? [],
          activeDomains: (priorModes ?? []).map((mode) => mode.mode_id),
        });
        const snapshot = stripSensitiveTemporalSnapshotFields(buildTemporalSnapshotPayload(temporal));
        if (snapshot) {
          const { error: snapshotError } = await supabase
            .from("proof_artifacts")
            .update({ temporal_snapshot: snapshot })
            .eq("id", artifact!.id);
          if (!snapshotError) {
            void logEvent("temporal_snapshot_created", {
              modelVersion: snapshot.modelVersion,
              confidenceLevel: snapshot.confidenceLevel,
              riskKind: snapshot.mainRisk,
              recommendedPath: snapshot.recommendedPath,
            });
          }
        }
      } catch {
        // Snapshot creation is intentionally non-blocking and contains no raw proof text.
      }

      let contractClosed = false;
      let taskSyncPending = false;
      if (score.closureEligible && linkedContract && !linkedContract.proof_artifact_id) {
        const { data: settledContract, error: upErr } = await supabase
          .from("proof_commitments")
          .update({
            status: "completed",
            proof_artifact_id: artifact!.id,
            completed_at: new Date().toISOString(),
            completion_reflection: reflection.trim() || null,
          })
          .eq("id", linkedContract.id)
          .eq("user_id", user.id)
          .is("proof_artifact_id", null)
          .in("status", ["pending", "active"])
          .select("id").maybeSingle();
        if (!upErr && settledContract) contractClosed = true;
        else taskSyncPending = true;
      }

      if (score.closureEligible && linkedObjective && !correctionParentId) {
        const completedAt = new Date().toISOString();
        const { data: syncedObjective, error: objectiveError } = await supabase
          .from("daily_objectives")
          .update({
            status: "completed",
            proof_artifact_id: artifact!.id,
            completed_at: completedAt,
          })
          .eq("id", linkedObjective.id)
          .eq("user_id", user.id)
          .in("status", ["pending", "active"])
          .select("id")
          .maybeSingle();
        if (objectiveError || !syncedObjective) taskSyncPending = true;
      }

      const extras = buildVerdictExtras(submissionPreview, score);

      const verdictNextUpgrade = score.nextUpgrade;

      setVerdict({
        comparison,
        recommendedArtifact: score.recommendedArtifact,
        title: title.trim(),
        modeId,
        artifactType: effectiveArtifactType,
        linkedContractId: linkedContract?.id ?? null,
        qualityScore: score.qualityScore,
        evidenceStrength: score.evidenceStrength,
        feedback: score.feedback,
        nextUpgrade: verdictNextUpgrade,
        why: extras.why,
        missingStandard: score.gap,
        eliteVersion: getDomainStandard(score.standardKey).eliteVersion,
        artifactId: artifact!.id,
        contractClosed,
        taskSyncPending,
        selectedStandard: score.standardLabel,
        requiredEvidence: getDomainStandard(score.standardKey).requiredEvidence,
        contractAlignment: submissionPreview.alignmentMessage,
        identityEscalationAllowed: submissionPreview.identityEscalationAllowed,
        identityEscalationReason: submissionPreview.identityRule,
        attachmentUrl,
        attachmentName: attachment?.name ?? null,
      });

      // Freeze the Fake Study Detector classification for this submission so the
      // post-submit hint reflects the artifact the user actually shipped, not
      // whatever they type next.
      setSubmittedStudyClassification(
        isStudyDomainSignal(
          selectedMode?.mode_id,
          selectedMode?.display_name,
          linkedContract?.domain,
          linkedContract?.mode,
          linkedContract?.title,
          linkedContract?.required_artifact,
          effectiveArtifactType,
          title,
        )
          ? classifyStudyActivity({ content, title, artifactType: effectiveArtifactType })
          : null,
      );

      if (taskSyncPending) {
        toast.warning("Action logged // task sync pending", {
          description: "Your evidence is safe. Eblocki will retry the task link from Today.",
        });
      } else {
        toast.success(taskSource ? "Action filed. Review the verdict below." : "Proof submitted. Review the result below.");
      }
      void logEvent("proof_action_filed", {
        route: "/proof",
        source: taskSource ? "task" : "proof",
        evidenceStrength: score.evidenceStrength,
        syncState: taskSyncPending ? "pending" : "complete",
      });
      if (firstProofMode) {
        setFirstProofSubmitted(true);
        void logEvent("proof_capture_completed", { route: "/proof", source: "first_proof" });
        void logEvent("activation_first_proof_submitted", {
          route: "/proof",
          verdictStrength: score.evidenceStrength,
        });
        void logEvent("activation_artifact_submitted", {
          route: "/proof",
          source: correctionAttempt ? "correction" : "first_proof",
          verdictStrength: score.evidenceStrength,
        });
        if (correctionAttempt) {
          void logEvent("activation_second_attempt_submitted", {
            route: "/proof",
            source: "correction",
            verdictStrength: score.evidenceStrength,
          });
          setCorrectionAttempt(false);
        }
      }
      if (comparison && comparison.status !== "incomparable") void logEvent(comparison.status === "resolved" ? "correction_target_resolved" : "correction_target_unresolved", { correction_status: comparison.status });
      if (comparison) void logEvent("correction_attempt_submitted", {
        parent_artifact_id: comparison.parentId, parent_score: comparison.originalScore,
        corrected_score: comparison.newScore, score_delta: comparison.scoreDelta,
        correction_status: comparison.status, domain: domainValue, standard_key: score.standardKey,
      });
      setCorrectionAttempt(false);
      setParams(previous => { const next = new URLSearchParams(previous); next.delete("corrects"); return next; }, { replace: true });
      void twinQueryClient.invalidateQueries({ queryKey: ["evidence-twin", user.id] });
      void twinQueryClient.invalidateQueries({ queryKey: ["student-overview", user.id] });
      resetForm();
      reload();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to submit proof.";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const clearAttachment = () => {
    setAttachment(null);
    setAttachmentText("");
    setOriginalExtractedText("");
    setExtractedEdited(false);
    setAttachState(INITIAL_ATTACH);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const validateFile = (file: File): string | null => {
    if (file.size === 0) return "File is empty.";
    if (file.size > MAX_ATTACHMENT_BYTES) {
      return `File is ${(file.size / 1024 / 1024).toFixed(1)} MB - limit is 10 MB.`;
    }
    const isTextByName = /\.(md|txt|csv)$/i.test(file.name);
    const mime = file.type || (isTextByName ? "text/plain" : "");
    const matches = ACCEPTED_MIME_LIST.includes(mime) || isTextByName;
    if (!matches) return `Unsupported file type${file.type ? ` (${file.type})` : ""}. Allowed: PDF, image, or text.`;
    return null;
  };

  const handleAttachmentChange = async (file: File | null) => {
    setAttachmentText("");
    setOriginalExtractedText("");
    setExtractedEdited(false);
    if (!file) {
      clearAttachment();
      return;
    }

    setAttachState({ ...INITIAL_ATTACH, file, status: "validating", progress: 5, message: "Validating..." });

    const err = validateFile(file);
    if (err) {
      setAttachment(null);
      setAttachState({ ...INITIAL_ATTACH, file: null, status: "failed", error: err, message: err });
      toast.error(err);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setAttachment(file);

    const isText = file.type.startsWith("text/") || /\.(md|txt|csv)$/i.test(file.name);
    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf";

    try {
      if (isText) {
        setAttachState((s) => ({ ...s, status: "reading", progress: 40, message: "Reading text file..." }));
        const text = await file.text();
        const clipped = text.slice(0, 20000);
        setAttachmentText(clipped);
        setOriginalExtractedText(clipped);
        setExtractedEdited(false);
        setAttachState({
          file, status: "ready", progress: 100,
          message: `Text captured - ${clipped.length.toLocaleString()} characters added to this proof.`,
          error: null, extractedSource: "text-file", ocrTruncated: text.length > 20000,
        });
        return;
      }

      if (isImage || isPdf) {
        setAttachState((s) => ({ ...s, status: "reading", progress: 25, message: "Reading file..." }));
        const dataUrl = await readFileAsDataUrl(file);

        setAttachState((s) => ({
          ...s, status: "extracting", progress: 60,
          message: isPdf ? "Reading text from PDF..." : "Reading text from image...",
        }));

        const { data, error } = await supabase.functions.invoke<OcrExtractResponse>("ocr-extract", {
          body: { dataUrl, mimeType: file.type, fileName: file.name },
        });
        if (error) throw new Error(error.message || "OCR call failed.");
        if (data?.error) throw new Error(data.error);

        const extracted = data?.textPreview ?? data?.text ?? "";
        const truncated = Boolean(data?.truncated);
        setAttachmentText(extracted);
        setOriginalExtractedText(extracted);
        setExtractedEdited(false);

        if (!extracted.trim()) {
          setAttachState({
            file, status: "ready", progress: 100,
            message: "No readable text detected. File will still be attached as evidence.",
            error: null, extractedSource: "ocr", ocrTruncated: false,
          });
        } else {
          setAttachState({
            file, status: "ready", progress: 100,
            message: `Readable text captured - ${extracted.length.toLocaleString()} characters${truncated ? " (truncated)" : ""} added to this proof.`,
            error: null, extractedSource: "ocr", ocrTruncated: truncated,
          });
        }
        return;
      }

      // Fallback (shouldn't hit due to validate)
      setAttachState({
        file, status: "ready", progress: 100,
        message: "Attached. No text extraction available for this format.",
        error: null, extractedSource: "none", ocrTruncated: false,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to process attachment.";
      setAttachState({
        file, status: "failed", progress: 100, message: msg, error: msg,
        extractedSource: "none", ocrTruncated: false,
      });
      toast.error(msg);
    }
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleAttachmentChange(file);
  };

  const attachmentBusy = attachState.status === "validating" || attachState.status === "reading" || attachState.status === "extracting";

  const filterByDomain = <T extends { domain: string; mode?: string }>(items: T[]) =>
    filterDomain === "all"
      ? items
      : items.filter(
          (i) =>
            i.domain === filterDomain ||
            i.mode === filterDomain ||
            i.mode?.toLowerCase() === filterDomain ||
            i.domain === filterDomain.toLowerCase()
        );

  const filteredPending = filterByDomain(pending);
  const filteredCompleted = filterByDomain(completed);
  const filteredMissed = filterByDomain(missed);

  const strengthCount = (k: string) =>
    filteredCompleted.filter((c) => c.evidence_strength === k).length;

  const verdictPresentation = useMemo(() => verdict
    ? buildImprovementLoopPresentation({
        status: submitting ? "loading" : "ready",
        strength: verdict.evidenceStrength,
        score: verdict.qualityScore,
        feedback: verdict.feedback,
        nextUpgrade: verdict.nextUpgrade,
        missingStandard: verdict.missingStandard,
        recommendedArtifact: verdict.recommendedArtifact,
        selectedStandard: verdict.selectedStandard,
        requiredEvidence: verdict.requiredEvidence,
        artifactType: verdict.artifactType,
        modeId: verdict.modeId,
        contractId: verdict.linkedContractId,
        firstProofMode,
        contractClosed: verdict.contractClosed,
      })
    : null,
    [firstProofMode, submitting, verdict],
  );

  return (
    <AppShell>
      <Seo
        title="Log your work | Eblocki"
        description={taskSource
          ? "File a real action, attach evidence, and receive an authoritative verdict."
          : "Submit proof artifacts, score evidence strength, and close pending Proof Contracts."}
        path="/proof"
      />
      <div className="operator-page page-enter">
        {firstProofMode ? (
          <header className="min-w-0 border-b border-border/80 pb-5">
            <span className="operator-label-signal">
              Your first entry
            </span>
            <h1 className="operator-heading-1 mt-2 break-words">
              {FIRST_PROOF_COPY.title}
            </h1>
            <p className="mt-2 text-sm md:text-base text-muted-foreground break-words">
              {FIRST_PROOF_COPY.subtitle}
            </p>
          </header>
        ) : (
          <header className="min-w-0 border-b border-border/80 pb-5">
            <span className="operator-label">
              Your progress
            </span>
            <h1 className="operator-heading-1 mt-2 break-words">
              Log your work
            </h1>
            <p className="mt-1 text-sm text-muted-foreground break-words">
              Add what you worked on and the evidence to go with it.
            </p>
          </header>
        )}

        {firstProofSubmitted && firstProofMode && (
          <Card className="panel p-4 border-primary/50 bg-primary/5 max-w-full overflow-hidden">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold break-words">
                  {FIRST_PROOF_COPY.successTitle}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground break-words">
                  Your first artifact is filed. The verdict is below, and Today will update with your next step.
                </p>
                <div className="mt-3">
                  <Link to="/dashboard">
                    <Button
                      size="sm"
                      className="w-full sm:w-auto"
                      onClick={() => {
                        void logEvent("activation_verdict_cta_clicked", {
                          route: "/proof",
                          source: "first_proof",
                          ctaName: "see_my_next_step",
                          destination: "/dashboard",
                        });
                      }}
                    >
                      {FIRST_PROOF_COPY.successCta}
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </Card>
        )}

        {temporalBrief.isTemporal && !firstProofMode && (
          <MobileCollapse eyebrow="Forecast" label="Forecast-linked proof" trackId="proof_temporal_brief">
            <Card
              className="panel p-4 border-primary/40 bg-primary/5 max-w-full overflow-hidden min-w-0"
              data-testid="temporal-proof-brief"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Radar className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-primary">
                    Forecast-linked proof
                  </div>
                  <dl className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                        Domain
                      </dt>
                      <dd className="break-words text-foreground">
                        {temporalBrief.domain ?? "—"}
                        {temporalBrief.domain && !temporalDomainMatch && (
                          <span className="ml-1 text-[10px] text-muted-foreground">
                            (guidance only — no matching active mode)
                          </span>
                        )}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                        Expected level
                      </dt>
                      <dd className="break-words text-foreground">
                        {temporalBrief.level.replace(/_/g, " ")}
                      </dd>
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                        Proof required
                      </dt>
                      <dd className="break-words text-foreground">
                        {temporalBrief.proof ?? "—"}
                      </dd>
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                        Reason
                      </dt>
                      <dd className="break-words text-foreground">
                        {temporalBrief.reason ? temporalBrief.reason.replace(/_/g, " ") : "—"}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                        Timebox
                      </dt>
                      <dd className="break-words text-foreground">{temporalBrief.timebox}</dd>
                    </div>
                  </dl>
                  <p className="text-[11px] text-muted-foreground break-words">
                    Submit one measurable artifact below. This brief is guidance — it never overwrites what you type.
                  </p>
                </div>
              </div>
            </Card>
          </MobileCollapse>
        )}

        {firstProofMode ? (
          <Card className="panel p-4 border-primary/30 max-w-full overflow-hidden">
            <span className="font-mono text-[10px] uppercase tracking-widest text-primary">
              {FIRST_PROOF_COPY.helperHeader}
            </span>
            <p className="text-sm text-foreground mt-1 break-words">
              {FIRST_PROOF_STANDARD_PREVIEW.whatCounts}
            </p>
            <div className="mt-3">
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                What makes it stronger?
              </div>
              <p className="text-sm text-muted-foreground mt-1 break-words">
                {FIRST_PROOF_STANDARD_PREVIEW.whatMakesItStronger}
              </p>
            </div>
            <div className="mt-3">
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                What should I paste?
              </div>
              <p className="text-sm text-muted-foreground mt-1 break-words">
                {FIRST_PROOF_STANDARD_PREVIEW.whatShouldIPaste}
              </p>
              <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                {FIRST_PROOF_EXAMPLES.map((ex) => (
                  <li key={ex.domain} className="break-words">• {ex.example}</li>
                ))}
              </ul>
            </div>
            <div className="mt-3 rounded-sm border border-primary/20 bg-background/40 p-3">
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                What happens after I submit?
              </div>
              <p className="mt-1 text-sm text-muted-foreground break-words">
                You get a proof verdict right away. Then Today updates with your next step.
              </p>
            </div>
          </Card>
        ) : (
          <Card className="panel p-4 border-primary/30 max-w-full overflow-hidden">
            <span className="font-mono text-[10px] uppercase tracking-widest text-primary">
              What counts as proof?
            </span>
            <p className="text-sm text-muted-foreground mt-1 break-words">
              One measurable artifact from today. No artifact, no claim. Examples:
            </p>
            <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
              <li>• one paragraph written</li>
              <li>• one shipped change</li>
              <li>• one closed loop</li>
            </ul>
          </Card>
        )}

        {uglyStartMode && !verdict && (
          <Card className="panel p-4 border-primary/40 bg-primary/5 max-w-full overflow-hidden">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <div className="min-w-0">
                <span className="font-mono text-[10px] uppercase tracking-widest text-primary">
                  Ugly Start
                </span>
                <h2 className="mt-1 text-base font-semibold break-words">
                  {UGLY_START_COPY.title}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground break-words">
                  {UGLY_START_COPY.subtitle}
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <MiniPrompt label="Timebox" value="2 minutes" />
                  <MiniPrompt label="Counts now" value="One rough sentence or one visible artifact." />
                  <MiniPrompt label="Judgment" value="Quality is not judged until the artifact exists." />
                </div>
                <p className="mt-3 text-xs text-muted-foreground break-words">
                  {UGLY_START_COPY.support}
                </p>
              </div>
            </div>
          </Card>
        )}

        {/* Strength tally */}
        {!firstProofMode && (
          <details className="border-b border-border pb-3">
            <summary className="cursor-pointer py-2 text-sm text-muted-foreground">Recent work filters</summary>
            <Card className="panel p-4 max-w-full overflow-hidden">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
                  {(["weak", "moderate", "strong", "elite"] as const).map((s) => (
                    <div key={s} className="rounded-sm border border-border p-2 text-center min-w-0">
                      <div className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">{plainEvidenceStrength(s)}</div>
                      <div className={"mt-1 text-lg font-semibold font-mono " + (s === "elite" ? "text-primary" : "")}>{strengthCount(s)}</div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="proof-domain-filter" className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Filter</Label>
                  <select
                    id="proof-domain-filter"
                    value={filterDomain}
                    onChange={(e) => setFilterDomain(e.target.value)}
                    className="operator-control max-w-full"
                  >
                    <option value="all">all modes</option>
                    {activeModes.map((mode) => (
                      <option key={mode.mode_id} value={mode.mode_id.toLowerCase()}>{mode.display_name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </Card>
          </details>
        )}

        {/* Submission form */}
        <Card className="panel p-4 md:p-5 max-w-full overflow-hidden">
          <div className="flex items-center gap-2">
            <Gavel className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold m-0">
              {firstProofMode ? "Your first entry" : "Work entry"}
            </h2>
          </div>

          <div className="mt-4 grid gap-3">
            {!firstProofMode && !isMobile && (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="proof-mode-select">Study area</Label>
                  {activeModes.length === 0 ? (
                    <div className="mt-2 text-xs text-muted-foreground">
                      No areas set up yet. <Link to="/modes" className="text-primary hover:underline">Set up areas</Link> so proof routes correctly.
                    </div>
                  ) : (
                    <select
                      id="proof-mode-select"
                      value={selectedModeId}
                      onChange={(e) => chooseStudyArea(e.target.value)}
                      className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="">- pick an area -</option>
                      {activeModes.map((mode) => (
                        <option key={mode.mode_id} value={mode.mode_id}>{mode.display_name}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <Label htmlFor="proof-contract-link">Link a planned task (optional)</Label>
                  <select
                    id="proof-contract-link"
                    value={linkedContractId}
                    onChange={(e) => setLinkedContractId(e.target.value)}
                    className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">- none -</option>
                    {pending.map((p) => (
                      <option key={p.id} value={p.id}>
                        {displayProofContractLabel(p)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {!firstProofMode && linkedContract && (
              <div className="rounded-sm border border-primary/30 bg-primary/5 p-3 text-xs">
                <div className="font-mono uppercase tracking-widest text-primary">Linked contract</div>
                <div className="mt-1 text-foreground">{linkedContract.title}</div>
                {linkedContract.required_artifact && (
                  <div className="mt-0.5 text-muted-foreground">
                    {taskSource ? "Evidence required" : "Required"}: {linkedContract.required_artifact}
                  </div>
                )}
                {linkedContract.evidence_standard && (
                  <div className="mt-0.5 text-muted-foreground">Standard: {linkedContract.evidence_standard}</div>
                )}
                {linkedContract.proof_artifact_id && (
                  <div className="mt-1 text-destructive">Already closed - submitting will create a new artifact but won't reopen.</div>
                )}
              </div>
            )}

            {firstProofMode ? (
              <div className="grid gap-3">
                <div>
                  <Label htmlFor="proof-title">What did you produce?</Label>
                  <Input
                    id="proof-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Short name for this piece of work"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="proof-first-domain">Study area</Label>
                    <select
                      id="proof-first-domain"
                      value={firstProofDomain}
                      onChange={(e) => {
                        setFirstProofDomain(e.target.value);
                        if (correctionParentId) setCorrectionOverride({ parentId: correctionParentId, domain: e.target.value });
                      }}
                      className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value={FIRST_PROOF_DEFAULTS.domain}>General</option>
                      {activeModes.map((mode) => (
                        <option key={mode.mode_id} value={mode.mode_id.toLowerCase()}>
                          {mode.display_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="proof-artifact-type-first">Work type</Label>
                    <select
                      id="proof-artifact-type-first"
                      value={artifactType}
                      onChange={(e) => setArtifactType(e.target.value)}
                      className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      {ARTIFACT_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-3">
                <div>
                  <Label htmlFor="proof-title">What did you produce?</Label>
                  <Input
                    id="proof-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Short name for this piece of work"
                    className="min-h-[44px]"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {isMobile && (
                    <div>
                      <Label htmlFor="proof-mode-select-mobile">Study area</Label>
                      {activeModes.length === 0 ? (
                        <div className="mt-2 text-xs text-muted-foreground break-words">
                          No areas set up yet. <Link to="/modes" className="text-primary hover:underline">Set up areas</Link>
                        </div>
                      ) : (
                        <select
                          id="proof-mode-select-mobile"
                          value={selectedModeId}
                          onChange={(e) => chooseStudyArea(e.target.value)}
                          className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                        >
                          <option value="">- pick an area -</option>
                          {activeModes.map((mode) => (
                            <option key={mode.mode_id} value={mode.mode_id}>{mode.display_name}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                  <div className={isMobile ? "" : "sm:col-span-2"}>
                    <Label htmlFor="proof-artifact-type">Work type</Label>
                    <select
                      id="proof-artifact-type"
                      value={artifactType}
                      onChange={(e) => setArtifactType(e.target.value)}
                      className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="">choose proof type</option>
                      {ARTIFACT_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {!firstProofMode && (
              hasStandardSelection ? (
                <details className="border-y border-border py-2">
                  <summary className="cursor-pointer py-2 text-sm text-muted-foreground">Evidence requirements</summary>
                  <ProofStandardPreviewPanel preview={proofPreview} />
                </details>
              ) : (
                <div className="rounded-sm border border-border bg-background/40 p-3 text-sm text-muted-foreground">
                  No proof standard selected yet. Choose a proof type to see how Eblocki will score it.
                </div>
              )
            )}

            {!firstProofMode && shouldShowLiveStudyHint && content.trim().length >= 12 && (
              <StudyVerdictHint
                classification={liveStudyClassification}
                label="Fake study detector"
              />
            )}

            {correctionParentId && <div className="rounded-sm border border-primary/30 p-3 text-sm break-words">
              <p className="font-medium">Correction target</p>
              <p className="mt-1 text-muted-foreground">{explicitCorrectionDomain
                ? `Study area explicitly changed to ${displayProofDomain(explicitCorrectionDomain)}. A different domain or standard makes this comparison unavailable.`
                : "This attempt inherits the original proof’s study area and assessment standard, even if that area is no longer active."}</p>
              <p className="mt-1 text-muted-foreground">{readAssessment(completed.find(item => item.id === correctionParentId)?.assessment)?.systemRecommendation ?? "The original system target is unavailable. Comparison will remain unknown unless it can be verified."}</p>
            </div>}
            <div>
              <Label htmlFor="proof-content">
                {firstProofMode ? "Paste your work" : "Your work"}
              </Label>
              <Textarea
                id="proof-content"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={5}
                placeholder={firstProofMode
                  ? "Paste the actual paragraph, answer, or notes you wrote."
                  : "Paste the artifact or summarise the completed output."}
              />
            </div>

            <button
              type="button"
              onClick={() => setDetailOpen((open) => !open)}
              aria-expanded={detailOpen}
              className="operator-interactive operator-hit flex w-full items-center justify-between gap-3 border border-border bg-card/40 px-3 py-2 text-left hover:border-primary/40"
            >
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Optional</div>
                <div className="text-sm text-foreground">
                  {firstProofMode
                    ? "Optional details — mode, proof type, reflection, attachment"
                    : "Optional details — reflection, next upgrade, proof tags, attachment"}
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-muted-foreground transition-transform shrink-0 ${detailOpen ? "rotate-180" : ""}`}
              />
            </button>
            <div className={`${detailOpen || reflection || nextUpgrade || pressureFlag || transferFlag || attachment || linkedContractId ? "grid" : "hidden"} gap-3`}>
              {isMobile && !firstProofMode && (
                <div>
                  <Label htmlFor="proof-contract-link-mobile">Link a pending contract (optional)</Label>
                  <select
                    id="proof-contract-link-mobile"
                    value={linkedContractId}
                    onChange={(e) => setLinkedContractId(e.target.value)}
                    className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">- none -</option>
                    {pending.map((p) => (
                      <option key={p.id} value={p.id}>
                        {displayProofContractLabel(p)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {firstProofMode && activeModes.length > 0 && (
                <div>
                  <Label htmlFor="proof-mode-select">Domain (optional)</Label>
                  <select
                    id="proof-mode-select"
                    value={selectedModeId}
                    onChange={(e) => chooseStudyArea(e.target.value)}
                    className="mt-2 w-full min-h-[44px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">- default -</option>
                    {activeModes.map((mode) => (
                      <option key={mode.mode_id} value={mode.mode_id}>{mode.display_name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <Label htmlFor="proof-reflection">Reflection</Label>
                <Textarea
                  id="proof-reflection"
                  value={reflection}
                  onChange={(e) => setReflection(e.target.value)}
                  rows={3}
                  placeholder="What did this prove? What weakness did it reveal?"
                />
              </div>

              <div>
                <Label htmlFor="proof-next-upgrade">Next upgrade</Label>
                <Input
                  id="proof-next-upgrade"
                  value={nextUpgrade}
                  onChange={(e) => setNextUpgrade(e.target.value)}
                  placeholder="What is the next correction?"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPressureFlag((v) => !v)}
                  aria-pressed={pressureFlag}
                  className={
                    "rounded-md border p-3 text-left transition-colors " +
                    (pressureFlag
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/40")
                  }
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">
                      Pressure tag
                    </span>
                    <span className={"font-mono text-[10px] " + (pressureFlag ? "text-primary" : "text-muted-foreground")}>
                      {pressureFlag ? "ON" : "OFF"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground leading-snug">
                    Shipped under real pressure - deadline, exam, live, fatigue, avoidance overcome.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setTransferFlag((v) => !v)}
                  aria-pressed={transferFlag}
                  className={
                    "rounded-md border p-3 text-left transition-colors " +
                    (transferFlag
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/40")
                  }
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">
                      Transfer tag
                    </span>
                    <span className={"font-mono text-[10px] " + (transferFlag ? "text-primary" : "text-muted-foreground")}>
                      {transferFlag ? "ON" : "OFF"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground leading-snug">
                    Skill transferred to the real world - match, mark, revenue, client outcome.
                  </p>
                </button>
              </div>

              <div>
                <Label htmlFor="proof-attachment" className="flex items-center gap-2">
                  <Paperclip className="h-3.5 w-3.5 text-primary" />
                  Attach supporting evidence (optional)
                </Label>
                <p className="mt-1 text-xs text-muted-foreground">
                  PDF, image, or text up to 10MB. Readable text from files is added to this proof before submission.
                </p>

                <input
                  ref={fileInputRef}
                  id="proof-attachment"
                  type="file"
                  accept={ACCEPTED_TYPES}
                  onChange={(e) => handleAttachmentChange(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />

                {!attachment && attachState.status !== "failed" && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                    onDragEnter={(e) => { e.preventDefault(); setIsDragOver(true); }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={onDrop}
                    className={
                      "mt-2 cursor-pointer rounded-sm border border-dashed p-5 text-center transition-colors " +
                      (isDragOver
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/50 hover:bg-muted/30")
                    }
                  >
                    <UploadCloud className="mx-auto h-6 w-6 text-primary" />
                    <div className="mt-2 text-sm font-medium">
                      {isDragOver ? "Drop to attach" : "Drop a file here or click to upload"}
                    </div>
                    <div className="mt-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      PDF / PNG / JPG / WEBP / TXT / MD / CSV - max 10MB
                    </div>
                  </div>
                )}

                {attachment && (
                  <div className="mt-2 rounded-sm border border-primary/30 bg-primary/5 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {attachState.status === "extracting" ? (
                          <ScanLine className="h-3.5 w-3.5 text-primary shrink-0 animate-pulse" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                        )}
                        <span className="truncate text-foreground">{attachment.name}</span>
                        <span className="text-muted-foreground shrink-0">
                          {(attachment.size / 1024).toFixed(1)} KB
                        </span>
                        {attachState.status === "ready" && attachState.extractedSource !== "none" && (
                          <span className="font-mono uppercase tracking-widest text-[9px] text-primary shrink-0">
                            Text captured
                          </span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={clearAttachment}
                        disabled={attachmentBusy}
                        className="h-7 px-2"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    {attachmentBusy && (
                      <div className="mt-2">
                        <Progress value={attachState.progress} className="h-1.5" />
                        <div className="mt-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                          {attachState.message}
                        </div>
                      </div>
                    )}

                    {attachState.status === "ready" && attachState.message && (
                      <div className="mt-2 text-muted-foreground">{attachState.message}</div>
                    )}
                  </div>
                )}

                {attachment && attachState.status === "ready" && attachState.extractedSource !== "none" && (
                  <div className="mt-2 rounded-sm border border-border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <ScanLine className="h-3.5 w-3.5 text-primary" />
                        <span className="font-mono uppercase tracking-widest text-[10px] text-muted-foreground">
                          Captured text - editable
                        </span>
                        {extractedEdited && (
                          <span className="font-mono uppercase tracking-widest text-[9px] text-primary">edited</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {extractedEdited && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => {
                              setAttachmentText(originalExtractedText);
                              setExtractedEdited(false);
                            }}
                          >
                            Reset
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => {
                            setAttachmentText("");
                            setExtractedEdited(originalExtractedText.length > 0);
                          }}
                        >
                          Clear
                        </Button>
                      </div>
                    </div>
                    <Textarea
                      value={attachmentText}
                      onChange={(e) => {
                        setAttachmentText(e.target.value);
                        setExtractedEdited(e.target.value !== originalExtractedText);
                      }}
                      placeholder="Captured text will appear here. Correct any mistakes before submission."
                      className="mt-2 min-h-[140px] max-h-[280px] font-mono text-xs leading-relaxed"
                    />
                    <div className="mt-1 flex justify-between font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      <span>{attachmentText.length.toLocaleString()} characters added to proof</span>
                      {attachState.ocrTruncated && <span className="text-primary">shortened at 20k</span>}
                    </div>
                  </div>
                )}

                {attachState.status === "failed" && (
                  <div className="mt-2 flex items-start justify-between gap-2 rounded-sm border border-destructive/40 bg-destructive/10 p-3 text-xs">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="h-3.5 w-3.5 text-destructive mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium text-destructive">Attachment rejected</div>
                        <div className="text-muted-foreground mt-0.5">{attachState.error}</div>
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={clearAttachment} className="h-7 px-2">
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {selectedMode && (
              <div className="rounded-sm border border-border p-3 text-xs text-muted-foreground">
                Scoring against <span className="text-foreground font-mono">{selectedMode.display_name}</span>.
                {selectedMode.elite_evidence_examples?.[0] && (
                  <div className="mt-1">Mode target: <span className="text-foreground">{selectedMode.elite_evidence_examples[0]}</span></div>
                )}
              </div>
            )}

            <Button
              onClick={submit}
              disabled={
                submitting ||
                attachmentBusy ||
                !content.trim() ||
                !title.trim() ||
                (!firstProofMode && !artifactType.trim())
              }
              className="w-full min-h-[44px] native-tap"
            >
              {submitting
                ? "Submitting…"
                : attachmentBusy
                  ? "Processing attachment…"
                  : firstProofMode
                    ? "Submit first proof"
                    : taskSource
                      ? "File Action"
                      : "Submit proof"}
            </Button>
          </div>
        </Card>

        {verdict?.taskSyncPending && (
          <Card className="panel border-primary/40 bg-primary/5 p-4">
            <div className="font-mono text-[10px] uppercase tracking-widest text-primary">
              Action logged // task sync pending
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              The artifact exists and remains authoritative. Task closure will be reconciled
              independently; do not submit a duplicate action.
            </p>
          </Card>
        )}

        {submitting && (
          <Card className="panel p-4 border-primary/30 bg-primary/5 max-w-full overflow-hidden">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <ScanLine className="h-4 w-4 text-primary animate-pulse" />
              <span role="status" aria-live="polite">Evaluating this proof...</span>
            </div>
          </Card>
        )}

        {verdict && verdictPresentation && (
          <MotionVerdictCard
            ref={resultRef}
            className="panel p-4 md:p-5 max-w-full overflow-hidden"
            id="feedback"
            tabIndex={-1}
            aria-labelledby="proof-result-heading"
          >
            <ProofVerdictSummaryCard
              verdict={verdict}
              presentation={verdictPresentation}
              firstProofMode={firstProofMode}
              settlementHref={taskSource ? "/profile" : null}
              onCorrectedAttempt={(presentation) => {
                setCorrectionOverride(null);
                setParams(previous => { const next = new URLSearchParams(previous); next.set("corrects", verdict.artifactId); next.set("mode", verdict.modeId); if (verdict.contractClosed) next.delete("contract"); next.delete("objective"); return next; });
                setVerdict(null);
                setSubmittedStudyClassification(null);
                setDetailOpen(true);
                setSelectedModeId(verdict.modeId);
                setArtifactType(verdict.artifactType);
                if (verdict.linkedContractId && !verdict.contractClosed) {
                  setLinkedContractId(verdict.linkedContractId);
                }
                setTitle(verdict.title ? `Corrected attempt: ${verdict.title}` : "");
                setNextUpgrade("");
                setCorrectionAttempt(true);
                void logEvent("activation_correction_started", {
                  route: "/proof",
                  source: firstProofMode ? "first_proof" : "proof",
                  destination: presentation.correctedAttemptHref,
                });
                void logEvent(firstProofMode ? "activation_verdict_cta_clicked" : "proof_verdict_cta_clicked", {
                  route: "/proof",
                  source: firstProofMode ? "first_proof" : "proof",
                  ctaName: "submit_corrected_attempt",
                  destination: presentation.correctedAttemptHref,
                });
                window.requestAnimationFrame(() => {
                  document.getElementById("proof-title")?.focus();
                });
              }}
              onNewProof={() => {
                setCorrectionOverride(null);
                setVerdict(null);
                setSubmittedStudyClassification(null);
                setDetailOpen(false);
                setCorrectionAttempt(false);
                setParams(previous => { const next = new URLSearchParams(previous); next.delete("corrects"); return next; }, { replace: true });
              }}
            />
            {verdict.attachmentUrl && (
              <div className="mt-3 rounded-sm border border-border p-2.5 text-xs flex items-center gap-2">
                <Paperclip className="h-3 w-3 text-primary" />
                <span className="text-muted-foreground">Attached evidence:</span>
                <a href={verdict.attachmentUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline truncate">
                  {verdict.attachmentName ?? "view file"}
                </a>
              </div>
            )}
            <ProofVerdictDetails
              verdict={verdict}
              presentation={verdictPresentation}
              firstProofMode={firstProofMode}
            />
            {!firstProofMode && <VerdictFeedback artifactId={verdict.artifactId} />}
            {submittedStudyClassification && !firstProofMode && isStudyDomain(
              selectedMode?.mode_id,
              selectedMode?.display_name,
              linkedContract?.domain,
              linkedContract?.mode,
              artifactType,
            ) && (
              <div className="mt-4">
                <StudyVerdictHint
                  classification={submittedStudyClassification}
                  label="Fake study detector"
                />
              </div>
            )}
          </MotionVerdictCard>
        )}

        {/* Pending contracts */}
        {!firstProofMode && (
          <MobileCollapse
            eyebrow="Pending"
            label={`Pending Proof Contracts (${filteredPending.length})`}
          >
            <Card className="panel p-4 max-w-full overflow-hidden">
              <div className="flex items-center gap-2 mb-3">
                <Gavel className="h-4 w-4 text-primary" />
                <h2 className="font-mono text-[10px] uppercase tracking-widest text-primary m-0">Pending Proof Contracts</h2>
              </div>
              {filteredPending.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pending contracts. Open the Coach to forge one.</p>
              ) : (
                <div className="space-y-2">
                  {filteredPending.map((p) => (
                    <Card key={p.id} className="panel p-4 flex items-start justify-between gap-3 flex-wrap max-w-full overflow-hidden">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[10px] text-muted-foreground break-words">
                          {formatProofMeta([
                            displayProofDomain(p.domain),
                            p.mode ? humaniseModeId(p.mode) : null,
                          ])}
                        </div>
                        <div className="text-sm font-medium break-words">{p.title}</div>
                        {p.required_artifact && <div className="text-xs text-muted-foreground mt-1 break-words">Required: {p.required_artifact}</div>}
                        {p.evidence_standard && <div className="text-xs text-muted-foreground mt-0.5 break-words">Standard: {p.evidence_standard}</div>}
                      </div>
                      <Button
                        size="sm"
                        onClick={() => {
                          setLinkedContractId(p.id);
                          setTitle(p.title);
                          if (p.mode) setSelectedModeId(p.mode);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        Submit proof
                      </Button>
                    </Card>
                  ))}
                </div>
              )}
            </Card>
          </MobileCollapse>
        )}

        {/* Completed artifacts */}
        {!firstProofMode && (
          <Card className="panel p-4 max-w-full overflow-hidden">
            <div className="flex items-center gap-2 mb-3">
              <Gavel className="h-4 w-4 text-primary" />
              <h2 className="font-mono text-[10px] uppercase tracking-widest text-primary m-0">Completed Proof Artifacts</h2>
            </div>
            {filteredCompleted.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No proof yet. Submit one measurable artifact to activate the command layer.
              </p>
            ) : (
              <CompletedArtifactsList items={filteredCompleted} />
            )}
          </Card>
        )}

        {/* Missed */}
        {!firstProofMode && (
          <MobileCollapse
            eyebrow="Missed"
            label={`Missed Proof Contracts (${filteredMissed.length})`}
          >
            <Card className="panel p-4 max-w-full overflow-hidden">
              <div className="flex items-center gap-2 mb-3">
                <Gavel className="h-4 w-4 text-primary" />
                <h2 className="font-mono text-[10px] uppercase tracking-widest text-primary m-0">Missed Proof Contracts</h2>
              </div>
              {filteredMissed.length === 0 ? (
                <p className="text-sm text-muted-foreground">No missed contracts.</p>
              ) : (
                filteredMissed.map((p) => (
                  <Card key={p.id} className="panel p-3 mb-2 max-w-full overflow-hidden"><div className="text-sm break-words">{p.title}</div></Card>
                ))
              )}
            </Card>
          </MobileCollapse>
        )}
      </div>
    </AppShell>
  );
}

function MiniPrompt({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-sm border border-primary/20 bg-background/40 p-3 min-w-0">
      <div className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm break-words">{value}</div>
    </div>
  );
}

function VerdictRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-sm border border-border p-3 min-w-0 max-w-full overflow-hidden">
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <p className="mt-1 text-sm break-words whitespace-pre-wrap">{value}</p>
    </div>
  );
}

function ProofVerdictSummaryCard({
  verdict,
  presentation,
  firstProofMode,
  settlementHref,
  onCorrectedAttempt,
  onNewProof,
}: {
  verdict: Verdict;
  presentation: ImprovementLoopPresentation;
  firstProofMode: boolean;
  settlementHref: string | null;
  onCorrectedAttempt: (presentation: ImprovementLoopPresentation) => void;
  onNewProof: () => void;
}) {
  return (
    <div className="rounded-sm border border-primary/35 bg-primary/5 p-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            <span className="font-mono text-[10px] uppercase tracking-widest text-primary">Verdict · inferred from your work</span>
          </div>
          <h2 id="proof-result-heading" className="mt-2 text-lg font-semibold leading-snug break-words">
            {presentation.verdict.headline}
          </h2>
          {presentation.verdict.summary && (
            <p className="mt-2 text-sm text-muted-foreground leading-6 break-words">
              {presentation.verdict.summary}
            </p>
          )}
        </div>
        <EvidenceStrengthBadge strength={verdict.evidenceStrength} score={verdict.qualityScore} />
      </div>
      <div className="mt-3 grid gap-3 text-sm md:grid-cols-3">
        <VerdictRow label="Classification" value={presentation.verdict.classification} />
        <VerdictRow label="Count status" value={presentation.details.countStatus} />
        <VerdictRow label="Today status" value={presentation.details.todayStatus} />
      </div>
      {verdict.comparison && <CorrectionComparison comparison={verdict.comparison} />}
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <section className="rounded-sm border border-border bg-background/50 p-4 min-w-0">
          <div className="font-mono text-[10px] uppercase tracking-widest text-primary">Most important gap · inferred</div>
          {presentation.gap ? (
            <>
              <h3 className="mt-2 text-base font-semibold leading-snug break-words">{presentation.gap.label}</h3>
              {presentation.gap.explanation && (
                <p className="mt-2 text-xs text-muted-foreground leading-5 break-words">{presentation.gap.explanation}</p>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground leading-5 break-words">
              Needs more evidence: a specific improvement gap was not identified for this artifact.
            </p>
          )}
        </section>
        <section className="rounded-sm border border-primary/30 bg-background/50 p-4 min-w-0">
          <div className="font-mono text-[10px] uppercase tracking-widest text-primary">Next correction · recommended</div>
          {presentation.correction ? (
            <>
              <p className="mt-2 text-base font-medium leading-6 break-words">{presentation.correction.action}</p>
              {presentation.correction.expectedArtifact && (
                <div className="mt-3 rounded-sm border border-border/80 bg-card/50 p-3">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    What to submit next
                  </div>
                  <p className="mt-1 text-sm text-foreground leading-5 break-words">
                    {presentation.correction.expectedArtifact}
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground leading-5 break-words">
              Needs more evidence: submit a more specific artifact to receive a targeted correction.
            </p>
          )}
        </section>
      </div>
      <div className="mt-4 flex flex-col sm:flex-row gap-2">
        {settlementHref && (
          <Link to={settlementHref} className="w-full sm:w-auto">
            <Button
              size="sm"
              className="w-full sm:w-auto min-h-[44px] native-tap"
              onClick={() => {
                void logEvent("proof_verdict_cta_clicked", {
                  route: "/proof",
                  source: "task",
                  ctaName: "open_profile_after_proof",
                  destination: settlementHref,
                });
              }}
            >
              <Zap className="mr-1.5 h-3.5 w-3.5" />
              Open profile
            </Button>
          </Link>
        )}
        {presentation.primaryAction === "corrected_attempt" ? (
          <div className="w-full sm:w-auto">
            <Button
              size="sm"
              className="w-full sm:w-auto min-h-[44px] native-tap"
              onClick={() => onCorrectedAttempt(presentation)}
            >
              <Gavel className="h-3.5 w-3.5 mr-1.5" />
              {presentation.primaryLabel}
            </Button>
          </div>
        ) : (
          <Link to="/dashboard" className="w-full sm:w-auto">
            <Button
              size="sm"
              className="w-full sm:w-auto min-h-[44px] native-tap"
              onClick={() => {
                void logEvent(firstProofMode ? "activation_verdict_cta_clicked" : "proof_verdict_cta_clicked", {
                  route: "/proof",
                  source: firstProofMode ? "first_proof" : "proof",
                  ctaName: "back_to_today",
                  destination: "/dashboard",
                });
              }}
            >
              {presentation.primaryLabel}
            </Button>
          </Link>
        )}
        <Button
          size="sm"
          variant="outline"
          className="w-full sm:w-auto min-h-[44px] native-tap"
          onClick={onNewProof}
        >
          Submit another proof
        </Button>
      </div>
    </div>
  );
}

function ProofVerdictDetails({
  verdict,
  presentation,
  firstProofMode,
}: {
  verdict: Verdict;
  presentation: ImprovementLoopPresentation;
  firstProofMode: boolean;
}) {
  const impact = verdictIdentityImpact(verdict.evidenceStrength);
  const toneClass =
    impact.tone === "warn"
      ? "border-warning/40 bg-warning/5 text-warning"
      : impact.tone === "good"
        ? "border-primary/40 bg-primary/5 text-primary"
        : impact.tone === "elite"
          ? "border-primary/60 bg-primary/10 text-primary"
          : "border-border bg-muted/30 text-foreground";

  return (
    <details className="group mt-4 rounded-sm border border-border bg-card/50 p-4 max-w-full overflow-hidden">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3">
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Verdict details</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 grid gap-3 text-sm">
        <VerdictRow label="Why it scored that way" value={verdict.why} />
        <VerdictRow label="Observed in the submission" value={verdict.feedback} />
        <VerdictRow
          label={firstProofMode ? "What was weak or missing" : "Missing standard"}
          value={verdict.evidenceStrength === "elite" ? "Nothing major - this meets the selected standard." : verdict.missingStandard}
        />
        <VerdictRow label="Required evidence" value={presentation.details.requiredEvidence.join(" / ") || "No required-evidence list was available."} />
        <VerdictRow label="Selected standard" value={presentation.details.standardLabel ?? "No selected standard was available."} />
        <VerdictRow label="Elite version" value={verdict.eliteVersion} />
        <VerdictRow label="Proof contract completed" value={verdict.contractClosed ? "Yes - linked Proof Contract marked completed." : "No - no linked contract was completed by this artifact."} />
        <VerdictRow label="Contract alignment" value={verdict.contractAlignment} />
        <div
          className={`rounded-sm border p-3 text-sm ${toneClass}`}
          data-testid="verdict-identity-impact"
        >
          <div className="font-medium">{impact.headline}</div>
          <div className="mt-1 text-xs opacity-90">{impact.subtext}</div>
          <div className="mt-2 text-xs opacity-90">
            {verdict.identityEscalationAllowed ? "Standard raised" : "Standard not raised"}: {verdict.identityEscalationReason}
          </div>
        </div>
      </div>
    </details>
  );
}

const COMPLETED_MOBILE_LIMIT = 3;

function CompletedArtifactsList({ items }: { items: ProofArtifactRow[] }) {
  const [showAll, setShowAll] = useState(false);
  const desktopVisible = items.length;
  return (
    <div className="space-y-3">
      {items.slice(0, desktopVisible).map((a, idx) => (
        <div
          key={a.id}
          className={idx >= COMPLETED_MOBILE_LIMIT && !showAll ? "hidden md:block" : "block"}
        >
          <CompletedArtifactCard artifact={a} />
        </div>
      ))}
      {items.length > COMPLETED_MOBILE_LIMIT && (
        <button
          type="button"
          onClick={() => setShowAll((open) => !open)}
          className="md:hidden font-mono text-[10px] uppercase tracking-widest text-primary hover:underline"
        >
          {showAll ? "Show fewer" : `Show all (${items.length - COMPLETED_MOBILE_LIMIT} more)`}
        </button>
      )}
    </div>
  );
}

function CompletedArtifactCard({ artifact }: { artifact: ProofArtifactRow }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const fullFeedback: string = artifact.feedback ?? "";
  const summary = summariseArtifactContent(fullFeedback);
  const isLong = fullFeedback.length > summary.length;
  return (
    <Card className="panel p-4 max-w-full overflow-hidden">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-mono text-[10px] text-muted-foreground break-words min-w-0">
          {formatProofMeta([
            displayProofDomain(artifact.domain),
            displayProofArtifactType(artifact.artifact_type),
            displayProofDate(artifact.created_at),
          ])}
        </div>
        {artifact.evidence_strength && (
          isMobile ? (
            <span className="text-xs font-medium text-primary shrink-0">
              {plainEvidenceStrength(artifact.evidence_strength)}
            </span>
          ) : (
            <EvidenceStrengthBadge strength={artifact.evidence_strength as EvidenceStrength} score={artifact.quality_score} />
          )
        )}
      </div>
      <div className="text-sm font-medium mt-1 break-words">{artifact.title}</div>
      {fullFeedback && (
        <p className="text-xs text-muted-foreground mt-2 whitespace-pre-wrap break-words">
          {open || !isLong ? fullFeedback : summary}
        </p>
      )}
      {readAssessment(artifact.assessment)?.comparison && <CorrectionComparison comparison={readAssessment(artifact.assessment)!.comparison!} />}
      {artifact.parent_artifact_id && !readAssessment(artifact.assessment)?.comparison && <p className="mt-2 text-xs">Correction linked to an earlier proof. Historical comparison is unavailable.</p>}
      {readAssessment(artifact.assessment)?.userProposedNextStep && <p className="mt-2 text-xs text-muted-foreground break-words">Your proposed next step: {readAssessment(artifact.assessment)!.userProposedNextStep}</p>}
      {artifact.next_upgrade && (
        <p className="text-xs text-primary mt-1 break-words">
          {readAssessment(artifact.assessment) ? "System correction" : "Recorded next step (provenance unknown)"}: {artifact.next_upgrade}
        </p>
      )}
      {artifact.attachment_url && (
        <a
          href={artifact.attachment_url}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1.5 text-xs text-primary hover:underline break-all"
        >
          <Paperclip className="h-3 w-3 shrink-0" />
          {artifact.attachment_name ?? "attached evidence"}
        </a>
      )}
      {isLong && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mt-2 font-mono text-[10px] uppercase tracking-widest text-primary hover:underline"
        >
          {open ? "Hide full artifact" : "Show full artifact"}
        </button>
      )}
    </Card>
  );
}

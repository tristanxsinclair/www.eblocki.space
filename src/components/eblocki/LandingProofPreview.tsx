import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Code2, FileText, Loader2, LockKeyhole, RotateCcw, Target, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const SAMPLES = [
  {
    id: "writing", label: "Writing & Thinking", icon: FileText,
    move: "Draft 250 words arguing against your own main thesis.",
    required: "Raw unedited draft + weakest sentence highlighted.",
    evidence: "250-word counterargument · raw draft attached · weakest sentence marked",
    verdict: "Strong proof // structural gap flagged for tomorrow.",
    next: "Rewrite the weakest sentence with one concrete counterexample.",
  },
  {
    id: "building", label: "Building & Code", icon: Code2,
    move: "Ship one working function with a passing edge-case test.",
    required: "Code diff or commit output + test result.",
    evidence: "parseInput.ts · commit diff attached · empty-input test: PASS",
    verdict: "Verified proof // error handling needs tightening.",
    next: "Add a failing-input test, then make the error path pass.",
  },
  {
    id: "skill", label: "Skill & Discipline", icon: Target,
    move: "Complete 20 minutes of deliberate practice on your hardest bottleneck.",
    required: "Session log, recording, or measurable output metric.",
    evidence: "20-minute session log · bottleneck: accuracy · 12/20 → 16/20 clean repetitions",
    verdict: "Verified proof // consistency streak intact.",
    next: "Repeat the same drill tomorrow and compare clean repetitions.",
  },
] as const;

type EvidenceChoice = "output" | "excuse";
type PreviewState = "unverified" | "checking" | "accepted" | "rejected";

/** Preset demonstration only: never calls AI, writes evidence, or awards progress. */
export function LandingProofPreview() {
  const [mode, setMode] = useState<string>("writing");
  const [evidence, setEvidence] = useState<EvidenceChoice>("output");
  const [state, setState] = useState<PreviewState>("unverified");
  const sample = SAMPLES.find((item) => item.id === mode) ?? SAMPLES[0];

  useEffect(() => {
    if (state !== "checking") return;
    const timer = window.setTimeout(() => setState(evidence === "output" ? "accepted" : "rejected"), 550);
    return () => window.clearTimeout(timer);
  }, [state, evidence]);

  function reset() { setState("unverified"); }

  return (
    <Tabs value={mode} onValueChange={(value) => { setMode(value); setEvidence("output"); reset(); }} className="min-w-0">
      <TabsList aria-label="Sample task mode" className="mb-3 grid h-auto w-full grid-cols-3 gap-1 bg-transparent p-0">
        {SAMPLES.map(({ id, label, icon: Icon }) => (
          <TabsTrigger key={id} value={id} className="min-h-12 whitespace-normal border border-border px-2 py-2 text-[11px] leading-4 motion-reduce:transition-none data-[state=active]:border-primary/50 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
            <Icon aria-hidden="true" className="mr-1.5 hidden h-3.5 w-3.5 shrink-0 xl:block" />{label}
          </TabsTrigger>
        ))}
      </TabsList>
      {SAMPLES.map((item) => (
        <TabsContent key={item.id} value={item.id} className="mt-0">
          <Card aria-label="Interactive proof sample" data-verdict-state={state} className="overflow-hidden border-primary/30 bg-card shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3 font-mono text-[10px] uppercase">
              <span className="text-primary">Your standard / {item.id === "writing" ? "01" : item.id === "building" ? "02" : "03"}</span>
              <span className="text-muted-foreground">Interactive sample</span>
            </div>
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase text-muted-foreground">
                  <span>Today's move</span><span>01 / execute</span>
                </div>
                <h2 className="mt-2 min-h-[4.5rem] text-xl font-semibold leading-6">{item.move}</h2>
              </div>
              <div className="border-l-2 border-primary pl-4">
                <p className="font-mono text-[10px] uppercase text-primary">Evidence required</p>
                <p className="mt-1 min-h-10 text-sm leading-5 text-foreground">{item.required}</p>
              </div>
              <div>
                <div role="radiogroup" aria-label="Sample evidence" className="flex gap-2">
                  <Button role="radio" aria-checked={evidence === "output"} variant={evidence === "output" ? "secondary" : "ghost"} className="flex-1 px-2 text-xs" onClick={() => { setEvidence("output"); reset(); }}>
                    <FileText aria-hidden="true" />Real output
                  </Button>
                  <Button role="radio" aria-checked={evidence === "excuse"} variant={evidence === "excuse" ? "secondary" : "ghost"} className="flex-1 px-2 text-xs" onClick={() => { setEvidence("excuse"); reset(); }}>
                    <XCircle aria-hidden="true" />Vague effort
                  </Button>
                </div>
                <div className="mt-2 flex min-h-[4.5rem] items-center border border-border bg-background px-3 py-2 font-mono text-xs leading-5 text-muted-foreground">
                  {evidence === "output" ? item.evidence : '“I read about it for an hour.”'}
                </div>
              </div>
              <div role="status" aria-live="polite" aria-atomic="true" className="min-h-[6.5rem] border-t border-border pt-4">
                {state === "unverified" && <><p className="font-mono text-[10px] text-muted-foreground">STATUS: UNVERIFIED</p><p className="mt-2 text-sm leading-5">Polishing is protecting you from a verdict.</p></>}
                {state === "checking" && <><p className="flex items-center gap-2 font-mono text-[10px] text-primary"><Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />CHECKING SAMPLE STANDARD</p><p className="mt-2 text-sm text-muted-foreground">Artifact. Output. Match to the standard.</p></>}
                {state === "accepted" && <div className="motion-entrance"><p className="flex items-center gap-2 font-mono text-[10px] text-primary"><CheckCircle2 aria-hidden="true" className="h-3 w-3" />VERDICT: EARNED</p><p className="mt-2 text-sm leading-5">{sample.verdict}</p><p className="mt-2 flex items-start gap-2 text-xs leading-5 text-muted-foreground"><ArrowRight aria-hidden="true" className="mt-1 h-3 w-3 shrink-0" />{sample.next}</p></div>}
                {state === "rejected" && <div className="motion-entrance"><p className="flex items-center gap-2 font-mono text-[10px] text-destructive"><XCircle aria-hidden="true" className="h-3 w-3" />VERDICT: REJECTED</p><p className="mt-2 text-sm leading-5">Time spent is not an artifact. No proof, no progress.</p><p className="mt-2 flex items-center gap-2 font-mono text-[10px] text-muted-foreground"><LockKeyhole aria-hidden="true" className="h-3 w-3" />NEXT MOVE LOCKED</p></div>}
              </div>
              <Button variant="outline" disabled={state === "checking"} onClick={() => setState("checking")} className="w-full border-primary/40 text-primary">
                {state === "accepted" || state === "rejected" ? <RotateCcw aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
                {state === "checking" ? "Checking sample…" : "Test a sample verdict"}
              </Button>
              <p className="text-center font-mono text-[9px] text-muted-foreground">Illustrative verdict · no AI call · no progress saved</p>
            </div>
          </Card>
        </TabsContent>
      ))}
    </Tabs>
  );
}
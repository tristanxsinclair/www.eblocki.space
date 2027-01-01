import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, CheckCheck, Clock3, Copy, Fingerprint, GitBranch, LockKeyhole, ShieldCheck } from "lucide-react";
import { Helmet } from "react-helmet-async";
import { Button } from "@/components/ui/button";
import { demoGate, GROUNDING_SECONDS, signDemoReceipt, type AgencyState } from "@/lib/eblocki/csgp-demo";

const FIT_CHECK = "mailto:tristan@eblocki.space";
const STATUS_LINE = "Status: local signing and an unsigned demo today. Hosted public verifier not yet live (after 1 Feb 2027). No production proxy is deployed.";
const STATES: AgencyState[] = ["CALM_GROUNDED", "RUSHED_REACTIVE", "FATIGUED_LOW_CAPACITY"];
const FAILURE_MODES = [
  { icon: GitBranch, title: "Persuasive Framing Distortion", body: "LLMs can sound certain about unverified guesses. CSGP partitions outputs into Verified Facts vs. Model Inferences before a human decides.", tag: "PARTITION THE EVIDENCE" },
  { icon: Clock3, title: "High-Velocity Rubber-Stamping", body: "Rapid approvals trigger a mandatory 20-second grounding pause and state check. Rushed or fatigued approvals route to the Parking Lot.", tag: "INTERRUPT THE IMPULSE" },
  { icon: Fingerprint, title: "Zero Audit Trail", body: "When a client or insurer asks who approved an AI action, standard logs show a click. CSGP is designed to emit a signed record of the human attestation.", tag: "RECORD THE JUDGMENT" },
];

function JsonPreview({ value }: { value: unknown }) {
  return <pre className="overflow-x-auto p-5 font-mono text-[11px] leading-[1.9] sm:p-6 sm:text-xs"><code>{JSON.stringify(value, null, 2).split("\n").map((line, index) => {
    const parts = line.match(/^(\s*)("[^"]+")(.*)$/);
    return <span key={index} className="block">{parts ? <>{parts[1]}<span className="text-muted-foreground">{parts[2]}</span><span className={line.includes("true") ? "text-primary" : "text-foreground"}>{parts[3]}</span></> : line}</span>;
  })}</code></pre>;
}

function ReceiptDemo() {
  const [state, setState] = useState<AgencyState | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [receipt, setReceipt] = useState<Awaited<ReturnType<typeof signDemoReceipt>> | null>(null);
  const [signing, setSigning] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const generation = useRef(0);
  const gate = demoGate(state, elapsed);
  const remaining = Math.max(0, GROUNDING_SECONDS - Math.floor(elapsed));

  useEffect(() => {
    if (startedAt === null) return;
    const update = () => setElapsed((performance.now() - startedAt) / 1000);
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [startedAt]);

  function reset() {
    generation.current += 1;
    setState(null); setStartedAt(null); setElapsed(0); setReceipt(null); setMessage(""); setCopied(false); setSigning(false);
  }

  async function sign() {
    if (gate !== "READY_TO_ATTEST" || signing || receipt) return;
    const version = generation.current;
    setSigning(true); setMessage("");
    try {
      const result = await signDemoReceipt(elapsed);
      if (version === generation.current) setReceipt(result);
    } catch {
      if (version === generation.current) setMessage("Your browser could not sign this demo. Try an up-to-date browser with Ed25519 support.");
    } finally {
      if (version === generation.current) setSigning(false);
    }
  }

  const preview = receipt ?? {
    protocol_version: "csgp-1.0", receipt_id: "rcpt_ed25519_00481", evaluation_id: "eval_99b7c4e1", demo_only: true,
    final_gate_status: gate,
    attestation: { self_reported_state: state ?? "AWAITING_STATE_CHECK", actual_pause_elapsed_sec: Math.floor(elapsed), decision: "AWAITING_ATTESTATION" },
    cryptographic_proof: { algorithm: "Ed25519", signed_payload_sha256: null, signature_verified: false },
  };

  async function copy() {
    try { await navigator.clipboard.writeText(JSON.stringify(preview, null, 2)); setCopied(true); setMessage(""); }
    catch { setMessage("Clipboard access is unavailable. Select and copy the JSON below instead."); }
  }

  return <div className="mt-8 grid overflow-hidden rounded-lg border border-border lg:grid-cols-2">
    <div className="min-w-0 border-b border-border lg:border-b-0 lg:border-r">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-card px-5 py-4"><span className="csgp-label">01 / Quarantine gate</span><LockKeyhole className="h-4 w-4 text-warning" /></div>
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2"><span className="csgp-tag border-warning/30 bg-warning/5 text-warning">{receipt ? "PERMITTED" : gate}</span><span className="font-mono text-[11px] text-muted-foreground">eval_99b7c4e1</span></div>
        <div className="mt-6 border-l-2 border-primary bg-primary/5 p-4"><span className="csgp-label text-primary">Verified fact / example input</span><p className="mt-2 text-sm leading-6">Target configuration modifies rate-limit rules on prod-gateway-01.</p><p className="mt-3 font-mono text-[10px] text-muted-foreground">sha256:8f43...27aa4 · illustrative hash</p></div>
        <div className="mt-3 border-l-2 border-warning bg-warning/5 p-4"><span className="csgp-label text-warning">Model inference</span><p className="mt-2 text-sm leading-6">Deployment unlikely to drop active WebSocket connections.</p><p className="mt-3 font-mono text-[10px] text-warning">78% confidence — unverified</p></div>
        <div className="mt-6 flex items-center justify-between gap-3 border-y border-border py-4"><div><p className="text-sm font-medium">Ground before you approve.</p><p className="mt-1 text-xs text-muted-foreground">A real pause. No skip button.</p></div><span className="font-mono text-2xl tabular-nums" aria-live="off">{String(remaining).padStart(2, "0")}<span className="ml-1 text-xs text-muted-foreground">sec</span></span></div>
        <Button variant="outline" className="mt-4 w-full" disabled={startedAt !== null} onClick={() => setStartedAt(performance.now())}>{startedAt === null ? "Start 20-second grounding demo" : remaining > 0 ? "Grounding pause in progress" : "Grounding pause complete"}<Clock3 className="h-4 w-4" /></Button>
        <fieldset className="mt-5" disabled={signing || !!receipt}><legend className="csgp-label mb-3">Check your current state</legend><div className="flex flex-wrap gap-2">{STATES.map(option => <button key={option} type="button" aria-pressed={state === option} onClick={() => { setState(option); setCopied(false); }} className={`min-h-11 rounded border px-3 py-2 font-mono text-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${state === option ? option === "CALM_GROUNDED" ? "border-primary bg-primary/10 text-primary" : "border-warning bg-warning/10 text-warning" : "border-border text-muted-foreground hover:text-foreground"}`}>{option}</button>)}</div></fieldset>
        <p className="mt-4 min-h-10 text-xs leading-5 text-muted-foreground" role="status">{receipt ? "Demo receipt signed and verified in this browser. No AI action was executed." : gate === "PARKED_IN_PARKING_LOT" ? "Approval parked. Return when grounded; elapsed time alone cannot unlock this gate." : remaining > 0 ? "Complete the pause and select CALM_GROUNDED to unlock attestation." : state === null ? "Select your state before attesting." : "Pause complete. Your calm-state attestation can now be signed."}</p>
        <div className="mt-3 flex gap-2"><Button className="flex-1" disabled={gate !== "READY_TO_ATTEST" || signing || !!receipt} onClick={() => void sign()}><ShieldCheck className="h-4 w-4" />{receipt ? "Receipt verified" : signing ? "Signing…" : "Sign & Emit Receipt"}</Button><Button variant="ghost" onClick={reset}>Reset</Button></div>
      </div>
    </div>
    <div className="min-w-0 bg-card/40"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-5 py-3"><span className="csgp-label">02 / Human-agency receipt</span><Button variant="ghost" size="sm" onClick={() => void copy()}>{copied ? <CheckCheck className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied JSON" : "Copy JSON"}</Button></div><JsonPreview value={preview} /><div className="border-t border-border px-5 py-4"><p className={`flex items-center gap-2 font-mono text-[10px] ${receipt ? "text-primary" : "text-muted-foreground"}`}><span className={`h-1.5 w-1.5 rounded-full ${receipt ? "bg-primary" : "bg-muted-foreground"}`} />{receipt ? "ED25519 SIGNATURE VERIFIED · DEMO KEY" : "UNSIGNED PREVIEW · NOT A PRODUCTION RECEIPT"}</p><p className="mt-3 text-xs leading-5 text-muted-foreground">This demo uses an ephemeral browser key. It attests to a self-reported state—not the truth of an inference or a verified identity. Nothing is sent to a server.</p>{message && <p className="mt-3 text-xs text-warning" role="alert">{message}</p>}</div></div>
  </div>;
}

export default function Landing() {
  return <div className="csgp-page min-h-screen bg-background font-sans text-foreground">
    <Helmet>
      <title>eblocki — Proof you can verify, not promises you must trust</title>
      <meta name="description" content="eblocki is a signed Proof Contract evidence engine. A task, its evidence, a human verdict, and an Ed25519-signed receipt a third party can check. Hosted public verifier not yet live." />
      <link rel="canonical" href="https://eblocki.space/" />
      <meta property="og:url" content="https://eblocki.space/" />
      <meta property="og:title" content="eblocki — Proof you can verify" />
      <meta property="og:description" content="Signed Proof Contract receipts: criteria fixed before work, evidence attached, human gate, signature anyone can check. Public verifier coming after 1 Feb 2027." />
      <meta name="twitter:title" content="eblocki — Proof you can verify" />
      <meta name="twitter:description" content="Signed Proof Contract receipts: criteria fixed before work, evidence attached, human gate, signature anyone can check. Public verifier coming after 1 Feb 2027." />
    </Helmet>
    <a href="#main" className="sr-only z-50 bg-background p-4 text-primary focus:not-sr-only focus:absolute">Skip to content</a>
    <header className="border-b border-border"><div className="csgp-container flex min-h-20 flex-wrap items-center justify-between gap-4 py-4"><a href="#" aria-label="eblocki home" className="flex items-center gap-3"><span className="text-2xl font-semibold tracking-[-0.07em]">eblocki<span className="text-primary">.</span></span><span className="csgp-tag text-muted-foreground">LOCAL RECEIPT DEMO</span></a><nav aria-label="Page navigation" className="flex flex-wrap items-center gap-5 text-xs"><a href="#failure-modes" className="hidden min-h-11 items-center text-muted-foreground hover:text-foreground md:inline-flex">Failure Modes</a><a href="#receipt-preview" className="hidden min-h-11 items-center text-muted-foreground hover:text-foreground md:inline-flex">Receipt Preview</a><a href="#founding-pilot" className="hidden min-h-11 items-center text-muted-foreground hover:text-foreground md:inline-flex">Founding Pilot</a><div className="flex flex-wrap items-center gap-3"><Button asChild variant="outline" size="sm"><a href={FIT_CHECK}>Email to check fit <ArrowRight /></a></Button><span className="text-muted-foreground">tristan@eblocki.space</span></div></nav></div></header>
    <main id="main" className="csgp-container">
      <section className="border-b border-border py-16 sm:py-24 lg:py-28">
        <p className="csgp-label flex items-center gap-2 text-primary"><span className="h-1.5 w-1.5 rounded-full bg-primary" />Cognitive governance middleware for AI workflows</p>
        <h1 className="mt-7 max-w-[950px] text-[clamp(2.5rem,5.4vw,4.6rem)] font-medium leading-[1.07] tracking-[-0.055em]">Stop AI Rubber-Stamping<br className="hidden sm:block" /> Before It Costs You a Client.</h1>
        <p className="mt-7 max-w-[720px] text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">A pre-execution circuit breaker and Ed25519 proof ledger for teams running autonomous AI agents. Separate verified facts from model inferences, interrupt rushed approvals, and generate tamper-evident human-oversight receipts.</p>
        <p className="mt-4 max-w-[720px] text-sm leading-6 text-muted-foreground">{STATUS_LINE}</p>
        <div className="mt-9 flex flex-col gap-3 sm:flex-row"><div className="flex flex-col justify-center gap-2"><Button asChild size="lg" className="px-5 text-sm"><a href={FIT_CHECK}>Email to check fit <ArrowRight /></a></Button><span className="text-sm text-muted-foreground">tristan@eblocki.space</span></div><Button asChild size="lg" variant="outline" className="px-5 text-sm"><a href="#receipt-preview">Inspect Sample Ed25519 Receipt <ArrowDown /></a></Button></div>
        <div className="mt-9 flex flex-wrap gap-x-6 gap-y-3 font-mono text-[10px] tracking-wide text-muted-foreground"><span>01 / PARTITION FACTS & INFERENCES</span><span>02 / PRESERVE HUMAN AGENCY</span><span>03 / SIGN THE ATTESTATION</span></div>
      </section>
      <section id="failure-modes" className="csgp-section"><p className="csgp-label text-muted-foreground">The failure surface</p><h2 className="csgp-heading mt-3">Three failure modes this is built to block</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Designed to put a deliberate human decision between an agent’s recommendation and execution.</p><div className="mt-8 grid gap-4 md:grid-cols-3">{FAILURE_MODES.map(({ icon: Icon, title, body, tag }, index) => <article key={title} className="flex flex-col rounded-md border border-border bg-card/40 p-6"><div className="flex items-center justify-between"><span className="font-mono text-xs text-muted-foreground">0{index + 1}</span><Icon className="h-5 w-5 text-muted-foreground" /></div><h3 className="mt-6 text-lg font-medium leading-6">{title}</h3><p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">{body}</p><p className="csgp-label mt-7 border-t border-border pt-4 text-primary">{tag}</p></article>)}</div></section>
      <section id="receipt-preview" className="csgp-section border-t border-border"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="csgp-label text-muted-foreground">Interactive protocol preview</p><h2 className="csgp-heading mt-3">The pause is the point.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">Try the quarantine gate. Inspect what changes when a human takes responsibility.</p></div><span className="csgp-tag text-muted-foreground">LOCAL DEMO / NO LIVE EXECUTION</span></div><ReceiptDemo /></section>
      <section id="founding-pilot" className="csgp-section border-t border-border"><div className="rounded-lg border border-primary/30 bg-card/40 p-6 sm:p-10 lg:p-12"><h2 className="csgp-heading">Founding pilot waitlist</h2><p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Founding pilot waitlist: one high-risk AI workflow, scope and success criteria agreed in writing first. Price and slots confirmed by email; nothing is reserved by this page.</p><div className="mt-6 flex flex-wrap items-center gap-3"><Button asChild><a href={FIT_CHECK}>Email to check fit <ArrowRight /></a></Button><span className="text-sm text-muted-foreground">tristan@eblocki.space</span></div></div></section>
      <section id="privacy" className="csgp-section border-t border-border"><h2 className="csgp-heading">Privacy</h2><p className="mt-4 text-sm leading-6 text-muted-foreground">For privacy questions, contact <a href={FIT_CHECK} className="underline">tristan@eblocki.space</a>.</p></section>
      <section id="terms" className="csgp-section border-t border-border"><h2 className="csgp-heading">Terms</h2><p className="mt-4 text-sm leading-6 text-muted-foreground">For terms questions, contact <a href={FIT_CHECK} className="underline">tristan@eblocki.space</a>.</p></section>
      <section id="status" className="csgp-section border-t border-border"><h2 className="csgp-heading">Status</h2><p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">{STATUS_LINE}</p></section>
    </main>
    <footer className="border-t border-border"><div className="csgp-container flex flex-col justify-between gap-4 py-7 text-[11px] leading-5 text-muted-foreground lg:flex-row"><p><span className="font-medium text-foreground">eblocki</span> — Signed Proof Contract evidence engine</p><nav aria-label="Footer navigation" className="flex gap-4"><a href="#privacy">Privacy</a><a href="#terms">Terms</a><a href="#status">Status</a></nav><p>Built in Perth, Western Australia <span className="px-1 text-border">|</span> Tristan Sinclair <span className="px-1 text-border">|</span> ABN 33 528 473 619</p></div></footer>
  </div>;
}

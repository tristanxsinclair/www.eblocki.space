import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, Bot, Check, FileCheck2, Gavel, ShieldCheck, Target, Trophy, X } from "lucide-react";
import { EblockiLogo } from "@/components/eblocki/EblockiLogo";
import { LandingProofPreview } from "@/components/eblocki/LandingProofPreview";
import { Seo } from "@/components/Seo";
import { Button } from "@/components/ui/button";
import { logEvent } from "@/lib/eblocki/analytics";

const PROOF_LOOP = [
  { icon: Target, label: "01", title: "Do one real thing", body: "Write, build, train, practise, create, or decide. Pick one move that produces something real." },
  { icon: FileCheck2, label: "02", title: "Show what you made", body: "Bring the draft, diff, recording, or result. A checked box is not evidence." },
  { icon: Gavel, label: "03", title: "Get an honest verdict", body: "Your evidence is judged against the standard. See what counted and what still needs work." },
  { icon: Trophy, label: "04", title: "Earn real progress", body: "Build a record of what you actually did. Nothing is awarded for good intentions." },
  { icon: Bot, label: "05", title: "Get your next move", body: "Your evidence shapes the next task. One concrete action, not another endless to-do list." },
] as const;

const REJECTED = ["Organized my workspace", "Watched 3 tutorials", "Planned my week", "Felt busy for 4 hours"];
const ACCEPTED = ["A messy first draft", "A pushed commit", "A timed practice log", "A shipped decision"];

export default function Landing() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Seo title="eblocki — Stop Fake Productivity. Turn Effort Into Proof." description="For any skill, habit, project, or goal. Do one real task, show the evidence, get an honest verdict and your next move. Free and open source." path="/" />
      <header className="operator-chrome sticky top-0 z-40 border-b safe-top safe-x">
        <div className="container flex min-h-16 items-center justify-between gap-3">
          <Link to="/" aria-label="Eblocki home" className="operator-interactive operator-hit inline-flex items-center"><EblockiLogo variant="compact" size="md" /></Link>
          <nav aria-label="Main navigation" className="flex items-center gap-2 sm:gap-5">
            <a href="#how-proof-works" className="operator-interactive hidden min-h-11 items-center px-2 text-xs text-muted-foreground md:inline-flex">What counts as proof</a>
            <a href="#open-source" className="operator-interactive hidden min-h-11 items-center gap-2 px-2 font-mono text-[10px] text-muted-foreground sm:inline-flex"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />MIT licensed</a>
            <Button asChild variant="ghost" className="px-3 text-xs"><Link to="/auth">Sign in <ArrowRight aria-hidden="true" /></Link></Button>
          </nav>
        </div>
      </header>
      <main>
        <section className="border-b border-border">
          <div className="container grid min-w-0 gap-10 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-8 md:py-10 xl:gap-16">
            <div className="min-w-0 max-w-xl">
              <p className="font-mono text-[10px] uppercase text-primary">Free // open source // no subscriptions</p>
              <h1 className="mt-5 font-display text-4xl font-semibold leading-[1.12] md:text-[40px] lg:text-5xl xl:text-[56px]">
                Stop fake productivity.<br /><span className="text-primary">Turn effort<br className="hidden xl:block" /> into proof.</span>
              </h1>
              <p className="mt-5 max-w-md text-base leading-7 text-muted-foreground">For anything you want to get better at. Do one real task, show what you made, and get an honest verdict — plus your next move.</p>
              <p className="mt-4 font-mono text-[11px] leading-6 text-muted-foreground">Writing. Code. Training. Study. Creative work. Business.<br /><span className="text-foreground">Different work. Same rule.</span></p>
              <div className="mt-7 flex flex-col gap-3 lg:items-start">
                <Button asChild size="lg" className="w-full lg:w-auto"><Link to="/auth" onClick={() => { void logEvent("activation_landing_primary_cta_clicked", { route: "/", destination: "/auth", ctaName: "start" }); }}>Start with one proof <ArrowRight aria-hidden="true" /></Link></Button>
                <Button asChild variant="ghost" className="w-full justify-center px-0 text-muted-foreground lg:w-auto lg:justify-start"><a href="#how-proof-works">See what counts <ArrowDown aria-hidden="true" /></a></Button>
              </div>
              <div className="mt-6 flex items-center gap-2 border-t border-border pt-5 font-mono text-[11px] text-muted-foreground"><ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" /><span>No proof, no progress. That is the whole rule.</span></div>
            </div>
            <LandingProofPreview />
          </div>
        </section>

        <section className="operator-section">
          <div className="container">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><p className="font-mono text-[10px] uppercase text-primary">The loop / real life → real evidence</p><h2 className="mt-3 text-3xl font-semibold">One move. One artifact. An honest verdict.</h2></div>
              <p className="max-w-sm text-sm leading-6 text-muted-foreground">Your first goal is not perfection. It is one honest piece of proof.</p>
            </div>
            <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
              {PROOF_LOOP.map(({ icon: Icon, label, title, body }) => <li key={label} className="border-t border-border pt-5"><div className="flex items-center justify-between"><span className="font-mono text-[11px] text-muted-foreground">{label}</span><Icon aria-hidden="true" className="h-4 w-4 text-primary" /></div><h3 className="mt-4 text-base font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p></li>)}
            </ol>
          </div>
        </section>

        <section id="how-proof-works" className="operator-section scroll-mt-20">
          <div className="container">
            <div className="max-w-2xl"><p className="font-mono text-[10px] uppercase text-primary">What counts as proof</p><h2 className="mt-3 text-3xl font-semibold">You cannot award yourself progress.</h2><p className="mt-4 text-sm leading-7 text-muted-foreground">Proof is something someone else can inspect. The artifact must match the standard — a log or a commit is not an automatic pass. Planning is useful. Hiding inside planning is not.</p></div>
            <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-12">
              <div className="border-t border-destructive/40 pt-5"><div className="flex items-center gap-2"><X aria-hidden="true" className="h-5 w-5 text-destructive" /><h3 className="font-mono text-xs uppercase">Rejected — Fake Progress</h3></div><ul className="mt-4 divide-y divide-border">{REJECTED.map((text) => <li key={text} className="flex items-center gap-3 py-4 text-sm text-muted-foreground"><X aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-destructive/70" />{text}</li>)}</ul><p className="mt-3 font-mono text-[10px] text-muted-foreground">ACTIVITY ≠ EVIDENCE</p></div>
              <div className="border-t border-primary/50 pt-5"><div className="flex items-center gap-2"><Check aria-hidden="true" className="h-5 w-5 text-primary" /><h3 className="font-mono text-xs uppercase">Accepted — Real Proof</h3></div><ul className="mt-4 divide-y divide-border">{ACCEPTED.map((text) => <li key={text} className="flex items-center gap-3 py-4 text-sm"><Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-primary" />{text}</li>)}</ul><p className="mt-3 font-mono text-[10px] text-primary">ARTIFACT FIRST. VERDICT SECOND.</p></div>
            </div>
          </div>
        </section>

        <section className="operator-section">
          <div className="container grid gap-10 md:grid-cols-2 md:gap-16">
            <div><p className="font-mono text-[10px] uppercase text-primary">Active track</p><h2 className="mt-3 text-2xl font-semibold">Your work. Your standard.</h2><p className="mt-4 text-sm leading-7 text-muted-foreground">Build your profile around your goals, skills, projects, and proof history. Your next move follows the work you actually do — not a label someone picked for you.</p></div>
            <div><p className="font-mono text-[10px] uppercase text-primary">Honest by design</p><h2 className="mt-3 text-2xl font-semibold">No connection? No invented verdict.</h2><p className="mt-4 text-sm leading-7 text-muted-foreground">AI evaluation needs a connection. When AI is unavailable, clear proof standards still guide your next action. Unjudged evidence stays unjudged — not dressed up as earned progress.</p></div>
          </div>
        </section>

        <section id="open-source" className="operator-section scroll-mt-20">
          <div className="container">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-4 border-b border-border pb-6 font-mono text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-2 text-primary"><ShieldCheck aria-hidden="true" className="h-4 w-4" />Free & open source</span><span>MIT licensed</span><span>No subscriptions</span><span>No ads</span></div>
            <div className="mt-10 flex flex-col justify-between gap-6 md:flex-row md:items-end"><div className="max-w-xl"><p className="font-mono text-[10px] uppercase text-primary">No artifact, no claim.</p><h2 className="mt-3 text-3xl font-semibold">Less performing. More producing.</h2><p className="mt-4 text-sm leading-6 text-muted-foreground">Start with what you want to do. Bring back something real.</p></div><Button asChild size="lg" className="w-full md:w-auto"><Link to="/auth">Start with one proof <ArrowRight aria-hidden="true" /></Link></Button></div>
          </div>
        </section>
      </main>
      <footer className="safe-bottom safe-x">
        <div className="container flex flex-col gap-5 py-8 sm:flex-row sm:items-center sm:justify-between"><div><EblockiLogo variant="compact" size="sm" /><p className="mt-3 font-mono text-[10px] text-muted-foreground">Free // MIT licensed // no ads</p></div><nav aria-label="Legal navigation" className="flex flex-wrap gap-x-5 text-xs text-muted-foreground"><Link to="/legal/privacy" className="operator-interactive inline-flex min-h-11 items-center">Privacy</Link><Link to="/legal/terms" className="operator-interactive inline-flex min-h-11 items-center">Terms</Link><Link to="/legal/ai-disclosure" className="operator-interactive inline-flex min-h-11 items-center">AI disclosure</Link></nav></div>
      </footer>
    </div>
  );
}

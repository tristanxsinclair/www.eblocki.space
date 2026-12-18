import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useDailyHabits } from "@/hooks/useDailyHabits";
import { AppShell } from "@/components/eblocki/AppShell";
import { Button } from "@/components/ui/button";
import { Seo } from "@/components/Seo";
import { ArrowRight, CheckCircle2, MessageSquare, Paperclip } from "lucide-react";
import { localDayKey } from "@/lib/eblocki/local-day";
import { isPassingProof } from "@/lib/eblocki/momentum";
import { minimumViableProof } from "@/lib/eblocki/daily-habits";
import { workspaceHref, workspaceSection, type WorkspaceSection } from "@/lib/eblocki/workspace-navigation";
import Proof, { CompletedArtifactCard } from "./Proof";
import CoachThreads from "./CoachThreads";

export default function Workspace() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const section = workspaceSection(params);
  const habits = useDailyHabits();
  const { data: artifacts = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["workspace-proof", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.from("proof_artifacts").select("*").eq("user_id", user!.id)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    const refresh = () => { void refetch(); };
    window.addEventListener("eblocki:proof-saved", refresh);
    return () => window.removeEventListener("eblocki:proof-saved", refresh);
  }, [refetch]);
  const passedToday = artifacts.some(a => localDayKey(new Date(a.created_at)) === localDayKey() && isPassingProof(a));
  const open = (next: WorkspaceSection) => setParams(previous => { const copy = new URLSearchParams(previous); copy.set("section", next); return copy; });
  return (
    <AppShell>
      <Seo title="Today | eblocki by YBK" description="One move. Real evidence. A clear next step." path="/dashboard" />
      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        <header className="space-y-2">
          <p className="text-xs text-muted-foreground">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          <h1 className="text-3xl font-semibold tracking-tight">Today</h1>
          <p className="text-sm text-muted-foreground">One move. Real evidence. A clear next step.</p>
        </header>
        <section aria-label="Today’s move" className="rounded-xl border border-border bg-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-primary">{passedToday ? 'Proof passed today' : 'Your next move'}</p>
            {passedToday && <CheckCircle2 className="h-4 w-4 text-primary" />}
          </div>
          <h2 className="text-lg font-medium">{habits.singleMove?.title ?? 'Make one thing you can show.'}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{minimumViableProof(habits.singleMove, habits.capacity)}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button onClick={() => open('proof')}><Paperclip className="mr-2 h-4 w-4" />Add proof</Button>
            <Button variant="outline" onClick={() => open('coach')}><MessageSquare className="mr-2 h-4 w-4" />Talk it through</Button>
          </div>
        </section>
        <section aria-label="Proof capture">
          <button onClick={() => open(section === 'proof' ? 'today' : 'proof')} aria-expanded={section === 'proof'} className="flex min-h-12 w-full items-center justify-between border-b border-border py-3 text-left font-medium">Add proof <ArrowRight className="h-4 w-4 text-muted-foreground" /></button>
          <div hidden={section !== 'proof'} className="pt-4"><Proof embedded /></div>
        </section>
        <section aria-label="Accountability Coach">
          <button onClick={() => open(section === 'coach' ? 'today' : 'coach')} aria-expanded={section === 'coach'} className="flex min-h-12 w-full items-center justify-between border-b border-border py-3 text-left font-medium">Coach <ArrowRight className="h-4 w-4 text-muted-foreground" /></button>
          <div hidden={section !== 'coach'} className="pt-4"><CoachThreads embedded active={section === 'coach'} /></div>
        </section>
        <section aria-label="Proof history" className="space-y-3">
          <div className="flex items-center justify-between gap-3"><h2 className="font-medium">Proof history</h2><Link to={workspaceHref('history', params.toString())} className="text-xs text-primary">Show recent proof</Link></div>
          {isLoading && <p className="text-sm text-muted-foreground">Loading your evidence…</p>}
          {isError && <div className="text-sm text-muted-foreground">Proof history could not load. <Button variant="link" onClick={() => void refetch()}>Try again</Button></div>}
          {!isLoading && !isError && !artifacts.length && <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Nothing to prove yet. Add a note, link, or screenshot of something you made.</p>}
          {artifacts.slice(0, section === 'history' ? 30 : 3).map(artifact => <CompletedArtifactCard key={artifact.id} artifact={artifact} />)}
          {section === 'history' && artifacts.length === 30 && <p className="text-xs text-muted-foreground">Showing your 30 most recent records.</p>}
        </section>
      </div>
    </AppShell>
  );
}

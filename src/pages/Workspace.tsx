import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useDailyHabits } from "@/hooks/useDailyHabits";
import { AppShell } from "@/components/eblocki/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Seo } from "@/components/Seo";
import { ArrowRight, Check, CheckCircle2, MessageSquare, Paperclip, Pencil } from "lucide-react";
import { localDayKey } from "@/lib/eblocki/local-day";
import { isPassingProof } from "@/lib/eblocki/momentum";
import { createManualSingleMove, minimumViableProof } from "@/lib/eblocki/daily-habits";
import { workspaceHref, workspaceSection, type WorkspaceSection } from "@/lib/eblocki/workspace-navigation";
import Proof, { CompletedArtifactCard } from "./Proof";
import CoachThreads from "./CoachThreads";

export default function Workspace() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const section = workspaceSection(params);
  const habits = useDailyHabits();
  const [moveDraft, setMoveDraft] = useState("");
  const [editingMove, setEditingMove] = useState(false);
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

  useEffect(() => {
    if (section === "today") {
      window.scrollTo({ top: 0 });
      return;
    }
    document.getElementById(`workspace-${section}`)?.scrollIntoView({ block: "start" });
  }, [section]);

  const passedToday = artifacts.some(a => localDayKey(new Date(a.created_at)) === localDayKey() && isPassingProof(a));
  const open = (next: WorkspaceSection) => setParams(previous => {
    const copy = new URLSearchParams(previous);
    copy.set("section", next);
    if (next === "proof" && habits.singleMove) copy.set("title", habits.singleMove.title);
    return copy;
  });
  const saveMove = (event: React.FormEvent) => {
    event.preventDefault();
    const move = createManualSingleMove(moveDraft);
    if (!move) return;
    habits.lockMove(move);
    setMoveDraft("");
    setEditingMove(false);
  };
  const editMove = () => {
    setMoveDraft(habits.singleMove?.title ?? "");
    setEditingMove(true);
  };
  const showMoveEditor = !habits.singleMove || editingMove;

  return (
    <AppShell>
      <Seo title="Today | eblocki by YBK" description="One move. Real evidence. A clear next step." path="/dashboard" />
      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        <header className="space-y-2">
          <p className="text-xs text-muted-foreground">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          <h1 className="text-3xl font-semibold tracking-tight">Today</h1>
          <p className="text-sm text-muted-foreground">Choose one task. Finish it. Add the proof.</p>
        </header>

        <section aria-label="Today’s move" className="space-y-4 rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-primary">{passedToday ? 'Proof passed today' : 'Your next move'}</p>
            {passedToday && <CheckCircle2 className="h-4 w-4 text-primary" />}
          </div>

          {showMoveEditor ? (
            <form onSubmit={saveMove} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="today-move">What will you finish today?</Label>
                <Input
                  id="today-move"
                  value={moveDraft}
                  onChange={(event) => setMoveDraft(event.target.value)}
                  placeholder="For example: draft the first page"
                  maxLength={240}
                  autoFocus={editingMove}
                  className="min-h-11"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={!moveDraft.trim()}><Check />Save today’s move</Button>
                {editingMove && <Button type="button" variant="ghost" onClick={() => setEditingMove(false)}>Cancel</Button>}
              </div>
              <p className="text-xs text-muted-foreground">Keep it specific enough to show when it is done.</p>
            </form>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 break-words text-lg font-medium">{habits.singleMove!.title}</h2>
                  <Button variant="ghost" size="icon-sm" onClick={editMove} aria-label="Change today’s move"><Pencil /></Button>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground"><span className="text-foreground">Proof:</span> {minimumViableProof(habits.singleMove, habits.capacity)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => open('proof')}><Paperclip />Add proof</Button>
                <Button variant="outline" onClick={() => open('coach')}><MessageSquare />Ask Coach</Button>
              </div>
            </>
          )}
        </section>

        <section id="workspace-proof" aria-label="Proof capture" className="scroll-mt-20">
          <button onClick={() => open(section === 'proof' ? 'today' : 'proof')} aria-expanded={section === 'proof'} aria-controls="workspace-proof-panel" className="flex min-h-12 w-full items-center justify-between border-b border-border py-3 text-left font-medium">
            Add proof <ArrowRight className={`h-4 w-4 text-muted-foreground transition-transform ${section === 'proof' ? 'rotate-90' : ''}`} />
          </button>
          <div id="workspace-proof-panel" hidden={section !== 'proof'} className="pt-4"><Proof embedded /></div>
        </section>

        <section id="workspace-coach" aria-label="Accountability Coach" className="scroll-mt-20">
          <button onClick={() => open(section === 'coach' ? 'today' : 'coach')} aria-expanded={section === 'coach'} aria-controls="workspace-coach-panel" className="flex min-h-12 w-full items-center justify-between border-b border-border py-3 text-left font-medium">
            Coach <ArrowRight className={`h-4 w-4 text-muted-foreground transition-transform ${section === 'coach' ? 'rotate-90' : ''}`} />
          </button>
          <div id="workspace-coach-panel" hidden={section !== 'coach'} className="pt-4"><CoachThreads embedded active={section === 'coach'} /></div>
        </section>

        <section id="workspace-history" aria-label="Proof history" className="space-y-3 scroll-mt-20">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-medium">Proof history</h2>
            <Link to={workspaceHref(section === 'history' ? 'today' : 'history', params.toString())} className="min-h-11 content-center text-xs text-primary">
              {section === 'history' ? 'Show less' : 'Show recent proof'}
            </Link>
          </div>
          {isLoading && <p className="text-sm text-muted-foreground">Loading your evidence…</p>}
          {isError && <div className="text-sm text-muted-foreground">Proof history could not load. <Button variant="link" onClick={() => void refetch()}>Try again</Button></div>}
          {!isLoading && !isError && !artifacts.length && (
            <div className="space-y-3 rounded-lg border border-dashed border-border p-5">
              <p className="text-sm text-muted-foreground">No proof yet. Add a note, link, or screenshot of something you finished.</p>
              <Button variant="outline" size="sm" onClick={() => open('proof')}>Add your first proof</Button>
            </div>
          )}
          {artifacts.slice(0, section === 'history' ? 30 : 3).map(artifact => <CompletedArtifactCard key={artifact.id} artifact={artifact} />)}
          {section === 'history' && artifacts.length === 30 && <p className="text-xs text-muted-foreground">Showing your 30 most recent records.</p>}
        </section>
      </div>
    </AppShell>
  );
}

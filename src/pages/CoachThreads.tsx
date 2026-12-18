import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useDailyHabits } from "@/hooks/useDailyHabits";
import { AppShell } from "@/components/eblocki/AppShell";
import { Seo } from "@/components/Seo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Loader2, Lock, MessageSquarePlus, Send, Trash2, WifiOff, BatteryLow } from "lucide-react";
import {
  coachHistory,
  createCoachThread,
  createTextMessage,
  deleteCoachThread,
  messageText,
  readCoachThreads,
  saveCoachThread,
  type CoachMessage,
  type CoachMove,
  type CoachThread,
} from "@/lib/eblocki/coach-thread-store";
import { buildLocalCoachReply } from "@/lib/eblocki/coach-local-fallback";
import { workspaceHref } from "@/lib/eblocki/workspace-navigation";
import { avoidanceCallout } from "@/lib/eblocki/daily-habits";

const QUICK_REPLIES = [
  { label: "Scope my next move", text: "Scope my next move into one concrete action with a clear proof artifact." },
  { label: "Explore avoidance", text: "I keep avoiding something. Help me find out what is actually blocking it." },
  { label: "Review my proof", text: "Review my latest proof. Is it strong enough, and what would upgrade it?" },
  { label: "Low Capacity Day", text: "Today is a low capacity day. Give me the minimum viable proof that keeps continuity." },
];

function timeLabel(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function CoachThreads({ embedded = false, active = true }: { embedded?: boolean; active?: boolean }) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const { threadId: routeThreadId } = useParams();
  const [params] = useSearchParams();
  const threadId = embedded ? params.get("thread") ?? undefined : routeThreadId;
  const navigate = useNavigate();
  const location = useLocation();
  const threadHref = useCallback((id?: string) => embedded ? workspaceHref("coach", location.search, id) : id ? `/coach/${id}` : "/coach", [embedded, location.search]);
  const habits = useDailyHabits();
  const [threads, setThreads] = useState<CoachThread[]>(() => (userId ? readCoachThreads(userId) : []));
  const [input, setInput] = useState(() => {
    const seed = (location.state as { coachSeed?: string } | null)?.coachSeed;
    return typeof seed === "string" ? seed : "";
  });
  const sendingRef = useRef(false);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => { if (userId) setThreads(readCoachThreads(userId)); }, [userId]);

  // Resolve the active thread; create one if none exist or the id is unknown.
  useEffect(() => {
    if (!userId || !active) return;
    const current = readCoachThreads(userId);
    if (threadId && current.some((t) => t.id === threadId)) return;
    const target = current[0] ?? createCoachThread(userId).thread;
    setThreads(readCoachThreads(userId));
    navigate(threadHref(target.id), { replace: true, state: location.state });
  }, [threadId, userId, navigate, location.state, threadHref, active]);

  const thread = useMemo(() => threads.find((t) => t.id === threadId) ?? null, [threads, threadId]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [thread?.messages.length, sending]);

  const persist = useCallback((next: CoachThread) => {
    if (!userId) return;
    setThreads(saveCoachThread(userId, next));
  }, [userId]);

  const contextLine = useMemo(() => {
    const parts: string[] = [`capacity=${habits.capacity}`];
    if (habits.singleMove) parts.push(`today's locked single move: ${habits.singleMove.title} (proof: ${habits.singleMove.requiredProof})`);
    const repeated = habits.patterns.filter((p) => p.count >= 2).slice(0, 3);
    if (repeated.length) parts.push(`avoidance radar: ${repeated.map((p) => `${p.title} x${p.count} (${p.kinds.join("/")})`).join("; ")}`);
    const parked = habits.state.parkingLot.filter((p) => p.status === "parked").slice(0, 5);
    if (parked.length) parts.push(`parking lot: ${parked.map((p) => p.text).join("; ")}`);
    return parts.join(" | ");
  }, [habits.capacity, habits.singleMove, habits.patterns, habits.state.parkingLot]);

  const send = useCallback(async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || !thread || sendingRef.current) return;
    sendingRef.current = true;
    const userMsg = createTextMessage("user", text);
    const withUser: CoachThread = { ...thread, messages: [...thread.messages, userMsg] };
    persist(withUser);
    setInput("");
    setSending(true);
    const local = buildLocalCoachReply(text, {
      capacity: habits.capacity,
      singleMove: habits.singleMove,
      avoidance: habits.patterns,
    });
    let reply: CoachMessage;
    try {
      const { data, error } = await supabase.functions.invoke("coach", {
        body: { message: text, history: coachHistory(thread.messages), context: contextLine },
      });
      const responseText = typeof data?.response === "string" ? data.response.trim() : "";
      if (error || !responseText) throw new Error(error?.message ?? "empty");
      const pc = data?.proofContract;
      const move: CoachMove = pc && typeof pc.title === "string"
        ? { title: pc.title, requiredProof: String(pc.requiredArtifact ?? local.proposedMove.requiredProof), mode: String(pc.mode ?? "auto") }
        : local.proposedMove;
      reply = createTextMessage("assistant", responseText, { source: "ai", proposedMove: move });
    } catch {
      reply = createTextMessage("assistant", local.text, {
        source: "local",
        proposedMove: local.proposedMove,
        notice: "Coach is offline. This reply came from the on-device rules.",
      });
    }
    persist({ ...withUser, messages: [...withUser.messages, reply] });
    sendingRef.current = false;
    setSending(false);
  }, [input, thread, sending, persist, habits.capacity, habits.singleMove, habits.patterns, contextLine]);

  const lockIn = (msg: CoachMessage) => {
    const move = msg.metadata?.proposedMove;
    if (!move) return;
    habits.lockMove({ ...move, lockedAt: new Date().toISOString(), sourceMessageId: msg.id });
    toast.success("Locked in as today's Single Move");
  };

  const newThread = () => {
    if (!userId) return;
    const { thread: t, threads: all } = createCoachThread(userId);
    setThreads(all);
    navigate(threadHref(t.id));
  };

  const removeThread = (id: string) => {
    if (!userId) return;
    const remaining = deleteCoachThread(userId, id);
    setThreads(remaining);
    if (id === threadId) navigate(threadHref(remaining[0]?.id), { replace: true });
  };

  const repeated = habits.patterns.find((p) => p.count >= 2);

  const Shell = embedded ? "div" : AppShell;
  return (
    <Shell>
      {!embedded && <Seo title="Coach" description="A multi-turn accountability Coach that turns talk into one proof-backed move." path="/coach" />}
      <div className={embedded ? "flex w-full min-w-0 flex-col gap-3 lg:flex-row" : "mx-auto flex w-full max-w-6xl gap-4 px-3 py-4 md:px-6"}>
        <aside className="hidden w-60 shrink-0 flex-col gap-2 md:flex">
          <Button onClick={newThread} variant="outline" size="sm" className="justify-start">
            <MessageSquarePlus className="mr-2 h-4 w-4" />New thread
          </Button>
          <nav aria-label="Coach threads" className="flex flex-col gap-1 overflow-y-auto">
            {threads.map((t) => (
              <div key={t.id} className={cn("group flex items-center rounded-md border border-transparent text-sm", t.id === threadId ? "border-primary/40 bg-primary/10" : "hover:bg-muted/40")}>
                <Link to={threadHref(t.id)} className="min-w-0 flex-1 truncate px-2 py-2">{t.title}</Link>
                <button aria-label={`Delete thread ${t.title}`} onClick={() => removeThread(t.id)} className="px-2 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100 focus:opacity-100">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </nav>
        </aside>

        <section className="flex min-h-[32rem] min-w-0 flex-1 flex-col rounded-lg border border-border/60 bg-card/40">
          <header className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold">{thread?.title ?? "Coach"}</h1>
              <p className="truncate text-xs text-muted-foreground">
                {habits.singleMove ? `Single Move: ${habits.singleMove.title}` : "No Single Move locked today"}
              </p>
            </div>
            <Button size="sm" variant={habits.capacity === "low" ? "default" : "outline"} onClick={() => habits.setCapacity(habits.capacity === "low" ? "normal" : "low")}>
              <BatteryLow className="mr-1.5 h-3.5 w-3.5" />{habits.capacity === "low" ? "Low capacity on" : "Low capacity"}
            </Button>
            <Button size="sm" variant="outline" className="md:hidden" onClick={newThread} aria-label="New thread">
              <MessageSquarePlus className="h-4 w-4" />
            </Button>
          </header>

          {threads.length > 1 && (
            <div className="flex gap-2 overflow-x-auto border-b border-border/60 px-3 py-2 md:hidden">
              {threads.map((t) => (
                <Link key={t.id} to={threadHref(t.id)} className={cn("shrink-0 max-w-[10rem] truncate rounded-full border px-3 py-1 text-xs", t.id === threadId ? "border-primary/50 bg-primary/10" : "border-border/60")}>{t.title}</Link>
              ))}
            </div>
          )}

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
            {repeated && (
              <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{avoidanceCallout(repeated)}</p>
            )}
            {thread && thread.messages.length === 0 && (
              <div className="py-10 text-center text-sm text-muted-foreground">
                Tell the Coach what you are working on. It will push back until there is one move and one proof.
              </div>
            )}
            {thread?.messages.map((m) => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[90%] rounded-lg px-3 py-2 text-sm", m.role === "user" ? "bg-primary text-primary-foreground" : "border border-border/60 bg-background/60")}>
                  {m.metadata?.notice && (
                    <p className="mb-1 flex items-center gap-1 text-[11px] text-muted-foreground"><WifiOff className="h-3 w-3" />{m.metadata.notice}</p>
                  )}
                  <p className="whitespace-pre-wrap break-words">{messageText(m)}</p>
                  <div className="mt-1 flex items-center gap-2 text-[10px] opacity-60">{timeLabel(m.metadata?.createdAt)}</div>
                  {m.role === "assistant" && m.metadata?.proposedMove && (
                    <div className="mt-2 rounded-md border border-primary/30 bg-primary/5 p-2 text-xs">
                      <p className="font-medium">{m.metadata.proposedMove.title}</p>
                      <p className="text-muted-foreground">Proof: {m.metadata.proposedMove.requiredProof}</p>
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="outline" className="h-7" onClick={() => lockIn(m)}
                          disabled={habits.singleMove?.sourceMessageId === m.id}>
                          <Lock className="mr-1 h-3 w-3" />{habits.singleMove?.sourceMessageId === m.id ? "Locked in" : "Lock in as Single Move"}
                        </Button>
                        <Link to={workspaceHref("proof", location.search)}><Button size="sm" className="h-7">Log proof</Button></Link>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Coach is thinking…</div>
            )}
            <div ref={endRef} />
          </div>

          <div className="border-t border-border/60 p-3">
            <div className="mb-2 flex flex-wrap gap-2">
              {QUICK_REPLIES.map((q) => (
                <button key={q.label} type="button" disabled={sending}
                  onClick={() => { if (q.label === "Low Capacity Day") habits.setCapacity("low"); void send(q.text); }}
                  className="rounded-full border border-border/60 px-3 py-1 text-xs hover:border-primary/50 hover:bg-primary/10 disabled:opacity-50">
                  {q.label}
                </button>
              ))}
            </div>
            <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }}
                placeholder="What are you working on? (Ctrl/Cmd + Enter to send)"
                aria-label="Message the Coach"
                rows={2}
                maxLength={4000}
                className="min-h-[3rem] resize-none"
              />
              <Button type="submit" disabled={sending || !input.trim()} aria-label="Send">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </section>
      </div>
    </Shell>
  );
}

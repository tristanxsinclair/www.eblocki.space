import { logRuntimeDiagnostic, recordDiagnosticSession } from "@/lib/mobile/runtime-diagnostics";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { identify, reset as resetAnalytics } from "@/lib/analytics";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({ user: null, session: null, loading: true, signOut: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let authRevision = 0;
    // 1. set up listener FIRST
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!active) return;
      authRevision += 1;
      recordDiagnosticSession(s);
      logRuntimeDiagnostic(`auth.${_event}`);
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) identify(s.user.id, { email: s.user.email });
      else resetAnalytics();
    });
    // 2. then fetch existing session
    const initialRevision = authRevision;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) logRuntimeDiagnostic("auth.restore", { error });
      // A later sign-in/refresh/sign-out event wins over this startup snapshot.
      if (authRevision === initialRevision) {
        recordDiagnosticSession(data.session);
        setSession(data.session);
        setUser(data.session?.user ?? null);
        if (data.session?.user) identify(data.session.user.id, { email: data.session.user.email });
      }
      logRuntimeDiagnostic("auth.restore");
    }).catch((error) => {
      if (active) logRuntimeDiagnostic("auth.restore", { error });
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return <Ctx.Provider value={{ user, session, loading, signOut }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

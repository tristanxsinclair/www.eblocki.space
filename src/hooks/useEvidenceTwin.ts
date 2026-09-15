import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./useAuth";
import { supabase } from "@/integrations/supabase/client";
import { loadEvidenceTwin } from "@/lib/eblocki/evidence-twin-loader";

export function useEvidenceTwin() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["evidence-twin", user?.id], enabled: !!user, retry: false,
    staleTime: 0, queryFn: () => loadEvidenceTwin(supabase, user!.id) });
}

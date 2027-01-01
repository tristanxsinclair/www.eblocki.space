DROP POLICY IF EXISTS "Authenticated users can view anonymised learning patterns" ON public.anonymised_learning_patterns;
REVOKE SELECT ON TABLE public.anonymised_learning_patterns FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.anonymised_learning_patterns TO service_role;

DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.anonymised_learning_patterns'::regclass) THEN
    RAISE EXCEPTION 'Learning patterns must remain protected by row-level security';
  END IF;
  IF has_table_privilege('anon', 'public.anonymised_learning_patterns', 'SELECT') OR has_table_privilege('authenticated', 'public.anonymised_learning_patterns', 'SELECT') THEN
    RAISE EXCEPTION 'Ordinary callers must not read learning patterns';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.anonymised_learning_patterns', 'SELECT') THEN
    RAISE EXCEPTION 'Trusted server read access must be preserved';
  END IF;
END
$$;
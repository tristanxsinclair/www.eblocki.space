import { readFileSync } from 'node:fs';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const tables = ['proof_artifacts', 'proof_commitments', 'coach_interactions', 'court_verdicts'];
const base = readFileSync('supabase/migrations/20260512165835_fab031cf-58ac-4454-829a-a6288defcd22.sql', 'utf8');
const cle = readFileSync('supabase/migrations/20260520031545_213c4cc8-5d1d-4916-9ec3-53294c05cb23.sql', 'utf8');
await db.exec(`CREATE ROLE authenticated; CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.sub', true)::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;`);
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
for (const table of tables) {
  await db.exec(`CREATE TABLE public.${table}(user_id uuid); ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT ON public.${table} TO authenticated; INSERT INTO public.${table} VALUES('${a}'),('${b}');`);
  const policy = (base+'\n'+cle).split(';').find(s => /CREATE POLICY/i.test(s) && s.includes(`ON public.${table} `));
  if(!policy) throw new Error('Missing source policy '+table);
  await db.exec(policy+';');
}
await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub='${a}';`);
for (const table of tables) {
  const result = await db.query(`SELECT * FROM ${table}`);
  if(result.rows.length !== 1 || result.rows[0].user_id !== a) throw new Error('Cross-user read '+table);
  let blocked=false; try { await db.exec(`INSERT INTO ${table} VALUES('${b}')`); } catch { blocked=true; }
  if(!blocked) throw new Error('Cross-user write '+table);
}
console.log('PASS: actual source policies isolate reads and reject cross-user inserts for four Twin input tables under authenticated role. Local PGlite only.');
await db.close();

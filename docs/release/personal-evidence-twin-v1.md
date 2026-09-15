# Personal Evidence Twin v1 — source release receipt

## Pre-implementation audit (2026-09-15)

KNOWN: fetched origin/main is 2fd05effe6cb381fafcd640f5cbc93f66b3c1380, PRs 128–130 merged; no open PRs. Original checkout is codex/modern-student-app with unrelated native changes. Implementation uses isolated codex/personal-evidence-twin worktree. Today and Profile are compressed student surfaces. Canonical scorer and persisted assessment contain structural academic evidence and comparative correction outcomes. CLE remains sole settlement writer. Commitments reference Coach interactions and settled artifacts. Temporal engine/calibration/history already exist, but current Coach Edge context only reads five recent artifact metadata records and pending commitments. Intervention memory groups by artifact archetype and currently allows one success to rank first. Legacy assessment is nullable. Own-user RLS and parent ownership guards exist in source.

ASSUMED: persisted version-1 assessments represent the current canonical scorer; this is structural evidence, not independent marking or factual correctness. A commitment with no artifact link has no observed counted completion; it does not prove no work happened. No goal-to-domain link exists for free-text onboarding goals, so active modes and commitments identify active domains.

NEEDS VERIFICATION: deployed correction migration, generated types versus live schema, authenticated original/correction/Court/XP flow, actual RLS and concurrency. No Supabase CLI, linked project reference, authenticated test session, database credentials or Supabase connector found. Public frontend config is not management access. No deployment claim or migration application is made. The June architecture snapshot and old gated roadmap describe superseded product structure; historical production evidence gaps remain valid until observed.

## Design

Derived, bounded 90-day evidence window; no new persistent user records. Shared deterministic source is bundled for the Edge Function. Authenticated user-scoped reads and defensive owner filtering precede aggregation. Missing schema/read errors disable personalisation without breaking the existing student overview. Capability claims are restricted to existing academic structural dimensions and versioned snapshots; other standards remain unknown. Transfer and durable mastery remain unverified. No new Court, XP, scoring, identity or forecast engine.

## Implemented systems

- `evidence-twin.ts`: typed 90-day / 500-row-per-source derived view, defensive owner filtering, Court-backed counted/strong/elite counts, domain-separated structural capabilities, raw quality differences, correction target history, pending/Coach commitments, active-day frequency, neglected active areas, confidence and evidence IDs. Full histories stay outside model context. Academic dimensions come only from the registered academic applied standard. Other standards have no invented capability dimensions.
- Canonical action rule: latest critical explanation/application correction; otherwise earliest pending commitment; otherwise remaining correction; otherwise an active area needing baseline proof; otherwise supported linked intervention; otherwise fresh evidence. Free-text goals cannot establish a verified domain blocker. Each action includes evidence, reason, artifact, success condition and any displaced commitment. Latest comparable child replaces its parent as the next correction candidate; the child's remaining gap stays visible.
- Existing `intervention-memory.ts` extended with linked observational outcomes. Group by domain, exact requested artifact and standard. Require at least three observed counted completions and a conservative score of at least 0.6 for supported recommendations. Score = successes/(matured observations+2), further reduced for fewer than three successes. Unobserved completion matures after seven days. Recent pending work is not counted as failed. One success is weak evidence; repeated missing counted completion lowers confidence. Existing calibration summary also requires repeated evidence and separates domains.
- `evidence-twin-loader.ts` / `useEvidenceTwin.ts`: five session-scoped input reads, optional isolated query cache, no dependency added to the hardened student overview's required reads. SELECT * on artifacts tolerates older schema lacking assessment metadata. Errors mean unavailable, never invented zero history. Row caps are disclosed and prevent supported intervention promotion.
- Coach: shared source generated into `_shared/evidence-twin.js`, loaded after `auth.getUser()` using the request's authenticated client. Client-supplied user IDs/models are ignored. Compact evidence is composed into existing server game context; selected deterministic action remains authoritative over remote wording and during AI outages. Specialised review/source-bank routes remain intact. The response returns a validated selected action so UI links preserve parent/commitment identity. Corrections and existing commitments do not create competing commitments. Browser fallback uses the same context/selector. No provider or credentials added.
- Existing temporal context accepts the Twin as an optional composition input, including one command, artifact and displaced action. No second forecast calculation; Twin forecast confidence remains unknown without a verified forecast input.
- Today keeps focus, work logging, week, next tasks and recent work. Only its main command and quiet reason change. Profile adds What your work shows. Proof submission invalidates both derived caches. Built-in mode hints now resolve through the existing registry when no saved mode exists; verified correction parent still owns correction context.
- Privacy-safe telemetry: command shown, proof-link opened (not falsely called submitted), resolved/unresolved comparative target outcomes. Properties contain only enums/counts/status, no work, assessment text or conversations. Existing correction-submission telemetry remains.

## Limitations and conservative unknowns

The Twin describes structural evidence, not factual correctness, intelligence, personality, motivation, diagnosis, durable mastery or verified novel transfer. Persisted assessment provenance is inherited from PR #130's client-scored, immutable snapshots; this release does not upgrade that into independent server marking. Court rows remain the authority for counting. Score deltas never establish causal learning or regression.

A linked commitment proves an observed counted completion, not every submission. Weak artifacts may be unlinked, and recommendation-only history lacks reliable artifact wording; those outcomes remain unknown. `requestedStandardMet` remains unknown because counted completion alone does not certify every criterion. Correction comparison outcomes are retained alongside the raw score and lost/remaining dimensions. No causal attribution or claimed improvement in future behaviour is made from a small sample. Intervention confidence is recomputed from subsequent linked outcomes, not persisted as a trait.

Histories are bounded to 90 days and 500 recent records per source (100 active modes). Old parents outside the window remain incomparable. Very old commitments can fall outside the bounded read; truncation is explicit. No free-text goal parser, capability graph, extra route, new forecast, new scoring/settlement engine or additional persistent user record was introduced. Export/deletion continue to operate on the existing records from which the Twin is rebuilt.

## External release gate

Observed 2026-09-15: public-key read-only REST request for `proof_artifacts?select=id,parent_artifact_id,assessment&limit=0` returned HTTP 200 at the configured Supabase endpoint. This proves the two fields are exposed by that endpoint. It does **not** prove migration version, triggers/functions, generated-type parity, production target identity or authenticated behaviour. No migrations were added or applied, and no Edge Function was deployed.

Still required with approved staging/production access:

1. Identify the deployment target and inspect migration history, `guard_proof_assessment`, `guard_assessed_history`, `guard_proof_completion`, `cle_court`, triggers and policies read-only. Apply only confirmed unapplied required additive migrations using the existing migration checklist.
2. Regenerate/compare deployed types and deploy the Coach function with the generated shared bundle.
3. Using two authenticated test users, submit original psychology evidence, follow the application correction, verify stored parent/comparison, exactly one Court/XP settlement per legitimate artifact, no duplicate evidence settlement, no rebind of parent's commitment, and cross-user denial.
4. Confirm Dashboard/Profile/Coach refresh against that live history. The local tests below do not substitute for this receipt.

## Acceptance evidence

`evidence-twin.test.tsx` runs the exact definitions → application command → applied correction → resolved structural application → next discrimination command sequence with canonical scoring/comparison functions, renders Profile, and tests different Coach contexts for the same question. It never claims mastery. `correction-coherence.spec.ts` repeats the sequence through the actual browser form, persistence mock, Today link and Profile after navigation. Existing correction suites retain the single-parent-commitment-write check. The actual Edge handler test uses an authenticated client fixture, ignores a supplied foreign user/model, returns the correction under AI-unconfigured fallback, creates only a Coach interaction and rejects unauthenticated requests.

Database validation uses the actual CLE/migration code in disposable PGlite, not a replacement JavaScript settlement model. A separate policy test extracts the source policies and runs as the authenticated role for proofs, commitments, Coach interactions and Court verdicts. These prove local policy behaviour, not deployed RLS or concurrent production transactions.

## Verification receipt

| Command | Observed result |
| --- | --- |
| `npm test` | PASS: 50 files, 395 tests |
| `npm run lint:eblocki` | PASS: no warnings/errors |
| `npm run lint` | PASS: zero errors, 12 pre-existing warnings in untouched files |
| `npx tsc --noEmit -p tsconfig.app.json` | PASS |
| `npm run build` | PASS; existing large-chunk advisory |
| `npm run perf:bundle-size` | PASS: every chunk within budget |
| `npm run preview -- --host 127.0.0.1 --port 4173` then `npm run smoke:routes` | PASS: 12 routes HTTP 200; route availability, not authenticated deployment proof |
| `E2E_BASE_URL=http://127.0.0.1:8087 npx playwright test tests/e2e/student-app.spec.ts tests/e2e/correction-coherence.spec.ts` | PASS: 18 tests, including 320/375/390/768/1440 containment and the application-correction acceptance scenario |
| `PGLITE_MODULE=/tmp/eblocki-correction-db/node_modules/@electric-sql/pglite/dist/index.js node scripts/test-correction-database.mjs` | PASS: migration replay and actual CLE settlement assertions |
| `PGLITE_MODULE=/tmp/eblocki-correction-db/node_modules/@electric-sql/pglite/dist/index.js node scripts/test-evidence-twin-rls.mjs` | PASS: source RLS policy isolation under authenticated role |
| `npm run check:judgment-generated` | PASS: MCP build, application build and zero judgment-generated diff |
| `npm run check:evidence-twin-generated` | PASS: generated Edge bundle matches source |
| `npm run mobile:sync` / `npx cap sync` | PASS: iOS, Android, web sync |
| `xcodebuild -project ios/App/App.xcodeproj -scheme App -sdk iphonesimulator -configuration Debug -derivedDataPath /tmp/eblocki-twin-ios CODE_SIGNING_ALLOWED=NO build` | PASS: simulator build |
| `ANDROID_HOME=/Users/tristansinclair/Library/Android/sdk ./gradlew assembleDebug` (from `android`) | PASS: debug APK build |
| `git diff --check` | PASS |

Android's first attempt without an SDK path failed with SDK location not found; setting the existing SDK path resolved it. Native sync's machine-specific symlink path rewrites were removed from the source diff. No native platform source changes are shipped. Dependencies use the existing local node_modules through a worktree symlink; no dependency or lockfile changes. The 320px Profile screenshot was visually inspected in addition to browser containment assertions. Native compilation is not a signed-store release or on-device runtime certification; Snapdragon/Windows execution was not available.

Exploratory failures were corrected: a test fixture's nullable content typing; an accidentally passed extra component prop; a preserved legacy intervention return label; Node-vs-jsdom transpiler setup; and the built-in mode-hint routing gap caught by the browser acceptance test. Results above refer to corrected checks, not those attempts.

## Release scope

Source implementation is on `codex/personal-evidence-twin`, isolated from the older dirty native checkout. No remote push, production publication, migration application, live-user mutation or provider configuration change is part of this receipt. The next release action is the authenticated staging correction/settlement gate described above.

## Files in this change

- `docs/ARCHITECTURE_SNAPSHOT.md`
- `docs/release/personal-evidence-twin-roadmap.md`
- `docs/release/personal-evidence-twin-v1.md`
- `docs/release/phase-7-1-beta-release-gate.md`
- `docs/release/phase-7-beta-release-gate.md`
- `docs/release/wp0-production-truth-receipt.md`
- `package.json`
- `scripts/build-evidence-twin.mjs`
- `scripts/test-evidence-twin-rls.mjs`
- `src/components/eblocki/EvidenceSummary.tsx`
- `src/hooks/useEvidenceTwin.ts`
- `src/lib/eblocki/__tests__/evidence-twin-edge.test.ts`
- `src/lib/eblocki/__tests__/evidence-twin-loader.test.ts`
- `src/lib/eblocki/__tests__/evidence-twin.test.tsx`
- `src/lib/eblocki/analytics.ts`
- `src/lib/eblocki/coach-response.ts`
- `src/lib/eblocki/evidence-twin-coach.ts`
- `src/lib/eblocki/evidence-twin-loader.ts`
- `src/lib/eblocki/evidence-twin.ts`
- `src/lib/eblocki/intervention-memory.ts`
- `src/lib/eblocki/temporal-coach-context.ts`
- `src/pages/Coach.tsx`
- `src/pages/Dashboard.tsx`
- `src/pages/Profile.tsx`
- `src/pages/Proof.tsx`
- `supabase/functions/_shared/evidence-twin.js`
- `supabase/functions/coach/index.ts`
- `tests/e2e/correction-coherence.spec.ts`
- `tests/e2e/student-app.spec.ts`

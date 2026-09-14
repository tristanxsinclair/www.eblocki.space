# iOS native runtime diagnosis — 2026-09-14

## KNOWN: two independently reproduced causes

### Dashboard / Profile / Plan: unused column breaks the shared overview

`src/components/eblocki/StudentPageState.tsx` renders “Your information couldn't be loaded. Check your connection and try again.” It is a presentation component, not an exception boundary. Dashboard, Profile and StartToday pass it only `isError`; the underlying React Query error is not displayed.

`useStudentOverview` requests `profiles.full_name,email,access_level`. In the installed iOS app, the backend returned **HTTP 400 / SQLSTATE 42703 / `column profiles.access_level does not exist`**. All the other overview database reads returned 200. The first result error is thrown after `Promise.all`, failing the entire shared query. The name still renders because it falls back to cached auth metadata/email.

Evidence: [before.json](native-runtime/before.json). The original `dist/index.html`, synced iOS index and installed index shared SHA-1 `bc4c1478de49b87e8b602b07a749bddbe98aafc2`, independently reconfirmed before instrumentation. This was not an outdated Xcode bundle.

Repair: select only `full_name,email`. No consumer uses the selected `account.access_level`. The repository migration `supabase/migrations/20260710190000_profiles_subscription_columns.sql` defines the missing column, but this diagnosis does not claim that migration was applied to the deployed project. No database or monetisation migration was run.

### Settings: duplicate subscription channel throws and unmounts React

The original app's direct `/settings` route returned 200 for settings reads, then raised:

`Error: cannot add postgres_changes callbacks ... after subscribe().`

The redacted exact exception is in [settings-before.json](native-runtime/settings-before.json). Settings calls `useEntitlement` → `useSubscription`; BillingCard also calls `useSubscription`. Both requested the same `subs-${user.id}` channel. Supabase reuses an existing topic, and `RealtimeChannel.on` throws when callbacks are added after subscription (confirmed in installed SDK source). There was no React route error boundary, so the effect exception could remove the whole application UI.

Repair: each hook effect owns a unique channel topic and removes its own channel on cleanup. A monotonic suffix also prevents remount collisions during delayed unsubscribe. Subscription reads, access-level calculation, Founder priority, feature access and purchase guards are unchanged.

## KNOWN: provider and request dependency trace

| Layer | Requests / dependency | Can prevent authenticated content? |
|---|---|---|
| `main.tsx` | analytics initialization; non-awaited native bootstrap/status bar/keyboard/lifecycle | No awaited data gate |
| QueryClientProvider, TooltipProvider, toasters, BrowserRouter | No required backend reads | No data gate |
| AuthProvider | Supabase `getSession`; SDK session validation/refresh as needed; `onAuthStateChange` | `loading` gates all protected routes. Previously a rejected restoration promise never cleared it; now catch/finally settles loading and a newer auth event wins over an old restore snapshot |
| Protected | User/loading check; `useTimezoneSync` reads onboarding `timezone,timezone_source`, may upsert timezone | Auth gates rendering; timezone runs asynchronously and is not awaited |
| NetworkBanner | Native Network status/listener or browser online state | Indicator only; does not hide routes |
| PageTransition | CSS animation and scroll reset | No data reads |
| AppShell | Auth email, navigation; push permission/registration and optional `push_tokens` upsert | No awaited data gate |
| Dashboard welcome gate | Onboarding `seen_welcome,completed_onboarding`; one proof artifact | Failure opens the gate; successful first-use state can redirect to Welcome |
| Dashboard / Profile / StartToday | Shared overview below | One query error triggers StudentPageState for these pages; not a global provider |
| Settings | Configuration, onboarding profile, modes; entitlement and child panels below | Previously coupled settings promise/rejection could leave a permanent loading screen; independent read errors now hide only affected forms, with retry. Account/navigation stay available even while reads are pending |
| RouteErrorBoundary (added inside Protected) | No data read; fallback includes AppShell | Contains render/effect exceptions within a route; pathname key resets it on navigation |

Overview's seven reads, all user-scoped:

1. `profiles`: `full_name,email`, `id` filter (removed unused `access_level`).
2. `user_onboarding_profiles`: identity summary, roles, goals, coaching style, timezone.
3. `user_modes`: active mode ID, display name, description, sorted by display name.
4. `daily_control_sheets`: prime objective/next action for the local day.
5. `proof_commitments`: five pending tasks ordered by due date and creation.
6. `proof_artifacts`: eight recent entries plus exact total count.
7. `proof_artifacts`: current week's entries plus count.

The overview still fails visibly if required data fails; it does not invent zero progress or silently present missing data as successful. Every individual result/exception now has a named diagnostic wrapper. Settings uses independent settled reads so a failed section cannot turn into editable default data or block account actions.

Settings-specific reads:

- `performance_os_config`, `user_onboarding_profiles`, `user_modes`.
- Two subscription-hook consumers: environment-scoped `subscriptions` reads when existing payment configuration allows, plus independently owned realtime listeners.
- NotificationPreferences: `notification_preferences`, onboarding timezone fields, latest `notification_log`.
- PasswordSecurity, feedback, export and account deletion invoke APIs only on user action. Edge Function checkout/portal paths are not involved in rendering and were not changed.

## KNOWN: auth, storage, environment and CORS checks

- Installed simulator runtime: `platform=ios`, `origin=capacitor://localhost`.
- Existing WebKit localStorage session restored across app termination/relaunch; present=true, expired=false. `/auth/v1/user` returned 200 before and after repair. No credentials or personal row data were collected in diagnostic artifacts.
- The client uses WebKit `localStorage`, `persistSession: true`, `autoRefreshToken: true`; no custom native storage adapter. Safari's HTTPS storage is distinct from the native origin. Neither origin nor storage configuration changed.
- Both compiled/synced bundles contain `https://imeghpjrqlmifkltuqdx.supabase.co` and match the configured publishable key (boolean comparison only). See [environment-check.json](native-runtime/environment-check.json). A command-line fetch of production web assets failed with HTTPError, so no production-asset equivalence is claimed; the user's Safari success remains a supplied fact.
- Requests with `Origin: capacitor://localhost`: anonymous zero-row REST read returned 200 with matching allow-origin; REST and auth-refresh OPTIONS returned 200 with `*` and the requested headers; Coach OPTIONS returned 200 with `*` and auth/apikey/content-type/x-client-info allowed. See [cors-probes.json](native-runtime/cors-probes.json).
- Actual authenticated native REST success and the specific 400 database response establish that CORS/networking was not the captured dashboard failure. No CORS, ATS, App Bound Domains, Capacitor origin or endpoint settings were changed. An OPTIONS response does not establish success for every API operation.
- Source inspection of Edge Functions showed wildcard/shared CORS responses. No Edge Function must complete to render the failing overview or Settings. Token refresh on an expired session was not forced or observed during this run.

## Temporary development-only diagnostics

`src/lib/mobile/runtime-diagnostics.ts` requires both `import.meta.env.DEV` and `VITE_NATIVE_DIAGNOSTICS=true`. Example: `VITE_NATIVE_DIAGNOSTICS=true npm run dev`. Ordinary production `npm run build` remains silent even if the flag is set. `--mode development` alone does not make a Vite build a development runtime.

Structured `[eblocki-runtime]` events include request name, sanitized host/endpoint, HTTP status, allowlisted Supabase error code/message, platform/origin, and session-present/session-expired booleans. Requests are observed at the Supabase fetch layer and named overview/Settings reads, auth lifecycle and the route boundary. No headers, keys, tokens, query filters, response data, user IDs, email or arbitrary exception content are logged. Unknown messages are deliberately redacted; the verified missing-column and realtime errors are supported. No telemetry upload or persistent production log was added.

The simulator evidence used a temporary local probe injected into the installed web assets, recording only redacted request/error metadata and DOM success booleans. Only its dedicated diagnostic storage key was read. It did not export session values or API response rows. The probe and its dedicated storage key were removed; [bundle-verification.json](native-runtime/bundle-verification.json) confirms final index/asset equality. After verification, the installed app is restored to the final synced web bundle. This is a same-shell JavaScript test, not a newly signed native binary build.

## Verification

- `npm test`: **PASS — 52 test files, 416 tests**, including 14 added regression cases. [tests.txt](native-runtime/tests.txt)
- `npx tsc --noEmit -p tsconfig.app.json`: **PASS**. [typecheck.txt](native-runtime/typecheck.txt)
- `npm run build`: **PASS**, existing >500 kB chunk warning. [build.txt](native-runtime/build.txt)
- `npx cap sync ios`: **PASS**, 8 plugins. [cap-sync-ios.txt](native-runtime/cap-sync-ios.txt)
- `npm run lint`: **0 errors / 12 warnings**. [lint.txt](native-runtime/lint.txt)
- `git diff --check`: PASS.
- Same iPhone 17 Pro / iOS 26.5 simulator, same native shell and persisted account: dashboard profiles read becomes 200, heading renders, generic error absent; Settings reads return 200, heading and account actions render, no route error. [dashboard-after.json](native-runtime/dashboard-after.json), [settings-after.json](native-runtime/settings-after.json)

Regression cases: deployed-schema-compatible overview; preservation of original query error; simultaneous subscription consumers; StrictMode/remount channel cleanup; diagnostic error redaction; sanitized URLs; production logging disabled; development status/session logging; Settings resolved errors and thrown errors with retry; permanently pending Settings read; navigation from a crashed dashboard to Settings; rejected auth restoration; newer refreshed auth state wins.

## Exact files changed by this task

Production/debug source:

- `src/App.tsx`
- `src/components/eblocki/RouteErrorBoundary.tsx` (new)
- `src/hooks/useAuth.tsx`
- `src/hooks/useStudentOverview.ts`
- `src/hooks/useSubscription.ts` (channel lifecycle only)
- `src/integrations/supabase/client.ts` (diagnostic fetch wrapper)
- `src/lib/mobile/runtime-diagnostics.ts` (new)
- `src/pages/Settings.tsx`

New tests:

- `src/hooks/useAuth.restore.test.tsx`
- `src/hooks/useStudentOverview.test.tsx`
- `src/hooks/useSubscription.channels.test.tsx`
- `src/lib/mobile/__tests__/runtime-diagnostics.test.ts`
- `src/pages/__tests__/Settings.resilience.test.tsx`

Artifacts:

- `docs/debug/IOS_NATIVE_RUNTIME_DIAGNOSIS.md`
- `docs/debug/native-runtime/before.json`
- `docs/debug/native-runtime/settings-before.json`
- `docs/debug/native-runtime/dashboard-after.json`
- `docs/debug/native-runtime/settings-after.json`
- `docs/debug/native-runtime/cors-probes.json`
- `docs/debug/native-runtime/environment-check.json`
- `docs/debug/native-runtime/tests.txt`
- `docs/debug/native-runtime/typecheck.txt`
- `docs/debug/native-runtime/build.txt`
- `docs/debug/native-runtime/cap-sync-ios.txt`
- `docs/debug/native-runtime/lint.txt`
- `docs/debug/native-runtime/bundle-verification.json`

Pre-existing changes to `ios/App/App.xcodeproj/project.pbxproj`, the untracked `eblocki/` project and `supabase/.temp/` are untouched. No purchase flow, pricing, entitlement policy, product feature, backend schema or native platform policy was changed. No commit/push or store submission was performed.

## ASSUMED

The release will use this newly built/synced JavaScript and the same backend configuration. Existing account and subscription data remain authoritative. Safari's successful production deployment is not presumed to have identical JS assets to the local checkout.

## NEEDS DEVICE VERIFICATION

Build/install through Xcode and test a physical iPhone and normal release configuration; exercise expired-session refresh, long suspension/resume, offline recovery and sign-out/sign-in. This run preserved an unexpired existing session and tested the installed simulator shell with rebuilt web assets. No claim is made that every backend endpoint, every account state or every native lifecycle transition was exercised.

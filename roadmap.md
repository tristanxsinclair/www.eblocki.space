# Retention and accountability upgrade

- [ ] Add user-scoped local stores for threaded Coach history, daily capacity, parking-lot items, deferral signals, rituals, and cached verified proof.
- [x] (multi-turn done; streaming pending) Upgrade the Coach server boundary for authenticated multi-turn context and streamed responses with a deterministic offline fallback.
- [x] Build separate local Coach threads at dedicated `/coach/:threadId` links, with quick replies, keyboard sending, avoidance context, and Single Move lock-in.
- [ ] Surface verified-only streak and momentum feedback, interactive Proof Grid details, and pass-verdict micro-celebrations.
- [ ] Add fast Lock-In and Proof Wrap rituals, Low Capacity Mode, and a two-second Parking Lot drawer.
- [ ] Reduce proof-capture friction for notes, code, links, quick logs, and Cmd/Ctrl+Enter while preserving evidence scoring.
- [ ] Add focused deterministic tests and verify the critical desktop/mobile flows, offline reload restoration, build, and lint.

## Simple workspace cleanup

- [x] Consolidate Today, Coach, proof capture, and proof history; tuck modes/settings into a menu.
- [x] Keep obsolete daily tools and payment pages out of the workspace navigation without deleting user records.
- [x] Harden screenshot analysis, persisted evidence, upload/save failure handling, and private history links.
- [x] Verify focused tests, desktop/mobile workflow, and truthful live analysis/save results.
- [x] Replace the retired screenshot reader with the approved Gemini 3.8 Flash model.

## One-page daily usability

- [ ] Set or change today's Single Move directly in the workspace.
- [ ] Reduce proof capture to essential fields with a compact standard and one-tap attachment access.
- [ ] Make desktop and mobile navigation reflect the active workspace section.
- [ ] Verify task editing, proof prefill, attachment access, mobile layout, tests, lint, and build.

## CSGP public pilot page

- [x] Replace public landing and metadata with the supplied clinical CSGP pilot brief; preserve private app flows.
- [x] Implement a 20-second quarantine demo with state gating and honestly verified browser-only receipt signatures.
- [x] Verify demo rules, copy control, contact links, mobile/desktop layout, lint, and build (419 tests pass; browser signature/tamper checks pass).
- [ ] Remove hosting badge if permitted (blocked by current role or plan).

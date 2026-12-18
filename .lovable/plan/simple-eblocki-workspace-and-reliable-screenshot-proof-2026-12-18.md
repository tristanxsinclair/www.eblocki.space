# Simple Eblocki workspace and reliable screenshot proof

## Goal
Make everyday Eblocki one uncluttered signed-in page: Today, Coach, proof capture, and proof history. Keep modes and account settings behind a small menu. Preserve the charcoal/green design, separate Coach threads, existing user records, and evidence-before-completion rules. Keep Eblocki free and open source.

## Confirmed findings
- `src/App.tsx` currently exposes separate Today, game dashboard, Coach, proof, Arena, Character, Intel, and payment routes. `AppShell` displays eight navigation choices and a payment test banner.
- `Proof.tsx` already reads screenshot text through `ocr-extract`, includes that extracted text in scoring, uploads the file, and inserts attachment metadata.
- The artifact insert saves the original `content`, not the combined content used for scoring. Extracted screenshot evidence therefore does not persist in the artifact content through this path.
- Screenshot extraction failure does not disable the submit button; an image with no readable text is presented as ready. These states need an explicit distinction between saved attachment and analysed evidence.
- Attachment viewing uses stored signed URLs, generated for seven days during submission. History needs fresh links from the stored attachment path.
- The existing `proof-attachments` bucket is private. Live access policies restrict its files to the owning account folder; proof artifact access is restricted to the owning user.

## 1. Consolidate the daily workspace
- Reuse existing Today, Coach, and proof logic rather than building competing engines.
- Make `/dashboard` the canonical workspace. Show a compact Today summary, one main action, inline proof capture, a collapsible Coach conversation, and recent proof history.
- Keep Coach threads separate, selectable within the workspace, without opening a different daily screen.
- Retain stable section/thread identifiers in the URL. Preserve message and proof drafts when expanding, collapsing, or switching sections.
- Redirect old daily-tool links into the corresponding workspace section, preserving proof contract, mode, and Coach handoff context.
- Remove Arena, Character, Intel, classic Game Master, and monetisation from active navigation/routes. Do not delete user data or unrelated working services. Keep settings, modes, authentication, legal pages, and installation accessible from the menu or their necessary standalone flows.
- Remove duplicated chrome, payment banners, empty promotional panels, and developer-facing daily clutter. Keep concise empty, loading, and retry states.

## 2. Make screenshot proof dependable
- Put screenshot attachment directly beside the proof input, with preview, removal, progress, and an explicit status: reading, analysed, needs review, saving, saved, or failed.
- Validate supported image types and the existing 10 MB limit before processing. Prevent an older extraction result from overwriting a newer selected file.
- Harden the authenticated `ocr-extract` function. Use the Lovable AI Gateway SDK while preserving the existing model unless its supported contract requires an owner-approved replacement. Check current availability and types before implementation.
- Analyse only visible screenshot evidence: extract readable content, describe observable work where useful, and state limitations. Do not infer task completion or authorship merely from an uploaded image. Do not award success for model confidence.
- Show extracted observations for review. Distinguish original extraction from user edits. Require successful analysis, or an explicit attachment-only/manual-proof path that is labelled not image-verified, before submission.
- Save the screenshot and the exact evidence content used for scoring in the existing artifact record. Preserve the user's explanation and analysis provenance in clearly labelled content/feedback sections. Do not add a schema for information existing fields can hold safely.
- Do not show saved until upload and artifact insert both succeed. Preserve input on failure, prevent double submissions, and remove an orphan upload if the insert fails.
- Generate fresh private download/view links from `attachment_path` when history is opened. Handle old rows with missing paths or analysis content safely.

## 3. Keep proof outcomes honest and quick
- Reuse existing proof scoring and verdict logic; screenshot observations are evidence inputs, not a replacement verdict engine.
- Keep the next action and proof requirements visible without exposing advanced controls by default.
- Support Ctrl/Cmd+Enter for send/submit without bypassing validation or processing safeguards.
- Keep streak/momentum tied to the existing verified-evidence rules, never an attachment checkbox or a chat suggestion.

## Verification
- Add focused tests for section redirects/context preservation, thread/draft survival, screenshot validation, stale extraction prevention, failure gating, persisted scoring content, insert-failure cleanup, and legacy attachment viewing.
- Exercise the single-page flow in the running app at desktop and narrow phone widths: Coach → one move → screenshot → reviewed analysis → saved artifact → reopen history.
- Use a generated synthetic screenshot containing a known measurable output for the analysis check; no private user screenshot is needed. Test an unreadable image and extraction/upload/save errors as well.
- Verify account isolation through the existing access rules; do not loosen file visibility.
- Run relevant tests and targeted lint; inspect the fresh build check. Report live AI/storage verification separately from mocked checks. If no authenticated test session is available, state that blocker rather than claiming the end-to-end path passed.
- Do not publish automatically.

## Technical scope and safety
Primary files: `src/App.tsx`, `src/components/eblocki/AppShell.tsx`, `MobileBottomNav.tsx`, `src/pages/Dashboard.tsx`, `CoachThreads.tsx`, `Proof.tsx`, their shared workspace/proof helpers and tests, and `supabase/functions/ocr-extract/index.ts`.

No database migration is planned: existing artifact content, feedback, score, and attachment fields can hold the required record. Reconfirm field compatibility while implementing. Preserve current ownership policies, account flows, and legacy rows. Keep persisted account evidence in Lovable Cloud; local drafts and thread caches are not a claim that AI analysis works offline.

## Completion standard
A user can stay on one daily page, chat in a chosen thread, submit a screenshot-backed proof, see a truthful verdict, and reopen the saved screenshot and reviewed evidence without broken navigation or expired-link errors.

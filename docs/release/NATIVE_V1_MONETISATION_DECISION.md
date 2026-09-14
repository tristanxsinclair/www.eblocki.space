# Native v1.0 monetisation decision

Decision: Native v1.0 contains no external purchasing or external billing flow.

Reason: Reduce store-review risk and prioritise distribution for the first native release.

Web: Existing Stripe monetisation remains unchanged.

Native: Free to download; no checkout, billing portal, external upgrade CTA, or instruction to purchase elsewhere. Store download pricing must be set externally.

Entitlements: Existing account entitlement architecture remains intact unless a verified store requirement forces another change.

Deferred: Apple StoreKit / Google Play Billing implementation.

## KNOWN — implementation

`canPurchaseInCurrentRuntime()` delegates to the existing `isNative()` helper. It controls purchase surfaces only; it does not replace `isPaymentsConfigured()` or alter subscription queries.

- Native `/pricing`, `/founder`, and `/checkout/return` render only the unavailable-plans message and a Back to Eblocki link to `/`.
- Native UpgradeCard renders nothing. BillingCard displays the existing account access label without actions.
- Native UpgradeGate preserves entitled content and shows an access-only message for locked features. ProductMatchPanel is suppressed in native, including its commercial recommendations.
- Embedded Stripe checkout is guarded both before mounting the provider and before invoking create-checkout. Both portal handlers and the pricing handler are guarded.
- Web pricing, prices, Founder application, checkout requests, portal requests, and subscription interpretation remain unchanged. No server functions, schemas, entitlement production code, or native detection code changed.

## KNOWN — inspected files and audit findings

Complete tracked/non-ignored repository text search (case-insensitive): `stripe|checkout|portal|upgrade|pricing|purchase|subscribe`. Exact matching files and lines are in [repository-search.txt](native-v1-verification/repository-search.txt). Dependencies, generated ignored bundles, git internals and unrelated Supabase temporary files are excluded. Navigation expressions were also searched across `src` (`href=`, `window.open`, `window.location`, `navigate(`).

Focused source inspection:

- `src/pages/Pricing.tsx`
- `src/pages/Founder.tsx`
- `src/pages/CheckoutReturn.tsx`
- `src/pages/Settings.tsx`
- `src/pages/OAuthConsent.tsx`
- `src/pages/legal/Terms.tsx`
- `src/components/StripeEmbeddedCheckout.tsx`
- `src/components/PaymentTestModeBanner.tsx`
- `src/components/eblocki/UpgradeCard.tsx`
- `src/components/eblocki/BillingCard.tsx`
- `src/components/eblocki/UpgradeGate.tsx`
- `src/components/eblocki/ProductMatchPanel.tsx`
- `src/components/eblocki/InterestSignalCard.tsx`
- `src/components/eblocki/SinkSpaceAttribution.tsx`
- `src/components/eblocki/AppShell.tsx`
- `src/components/eblocki/MobileBottomNav.tsx`
- `src/components/eblocki/app-navigation.ts`
- `src/lib/eblocki/brand.ts`
- `src/lib/eblocki/access-level.ts`
- `src/lib/eblocki/product-matching.ts`
- `src/lib/mobile/native.ts`
- `src/lib/stripe.ts`
- `src/hooks/useSubscription.ts`
- `src/hooks/useEntitlement.ts`
- `src/hooks/useEntitlement.test.ts`
- `src/App.tsx`
- `src/main.tsx`
- `capacitor.config.ts`
- `package.json`
- `vitest.config.ts`
- `src/pages/__tests__/Landing.test.tsx`
- `src/lib/eblocki/__tests__/stripe-environment.test.ts`

All three client payment invocation sites are guarded. Pricing/Founder links occur inside guarded surfaces; primary desktop/mobile navigation has neither link. Founder currently uses an email application, not checkout, but is suppressed because it is reached from commercial offers. InterestSignalCard has no imports/callers and is not native-accessible. PaymentTestModeBanner is mounted only within web pricing. Other matches include proof-quality upgrades, React portals, realtime subscriptions, tests, dependencies, docs and server Stripe lifecycle code. Account deletion cancellation remains intact; it does not open external billing. No hardcoded external Stripe purchase URL or subscribe-on-web instruction was found in runtime source.

## KNOWN — files changed

Modified:

- `src/components/StripeEmbeddedCheckout.tsx`
- `src/components/eblocki/BillingCard.tsx`
- `src/components/eblocki/ProductMatchPanel.tsx`
- `src/components/eblocki/UpgradeCard.tsx`
- `src/components/eblocki/UpgradeGate.tsx`
- `src/pages/CheckoutReturn.tsx`
- `src/pages/Founder.tsx`
- `src/pages/Pricing.tsx`

Added:

- `src/lib/mobile/purchases.ts`
- `src/components/NativePlansUnavailable.tsx`
- `src/pages/__tests__/NativeMonetisation.test.tsx`
- `src/hooks/useSubscription.native.test.ts`
- This decision document.
- `docs/release/native-v1-verification/{tests.txt,build.txt,cap-sync.txt,lint.txt,routes.txt,repository-search.txt}`.

## KNOWN — verification

- `npm test`: PASS, 47 files / 402 tests. Added 47 cases across two new files: monthly/yearly web checkout, web portal and management, native direct routes, free/Pro/Founder billing and upgrade surfaces, standalone checkout blocking, feature gating, recommendation suppression, actual subscription-hook interpretation across web/iOS/Android including Founder priority and canceled-period access. Stripe and backend calls are mocked; no real charge was made.
- `npm run build`: PASS, 2.50 seconds; Vite warns about a chunk larger than 500 kB.
- `npx cap sync`: PASS for Android, iOS and web; 8 plugins per native platform. No tracked native project changes resulted. This copies assets and updates plugins; it does not compile or sign native binaries.
- `npm run lint`: PASS with 0 errors / 12 warnings. Existing dependency/fast-refresh warnings remain, including unchanged ProductMatchPanel effect dependency behavior.
- `npm run smoke:routes`: PASS, all 12 configured routes return HTTP 200 using Vite preview at port 4173. This is HTTP smoke, not authenticated/device UI testing. Direct native purchase routes are covered by component-router tests.
- `git diff --check`: PASS.
- Exact command output is retained in the verification directory.

## ASSUMED

The submitted app uses this synced local bundle and Capacitor reports native accurately. Existing payment environment configuration remains present for entitlement reads: the unchanged subscription hook requires it. A missing configuration still yields Free under existing behavior.

## NEEDS EXTERNAL VERIFICATION — remaining risks

- Test signed iOS/Android builds on devices, including direct routes, Settings, free/Pro/Founder accounts, and absence of checkout/portal network calls. Unit tests simulate native detection.
- Verify free download pricing, review notes, screenshots, metadata and distribution configuration in App Store Connect and Play Console.
- Obtain store review of existing cross-platform entitlements. No store compliance or approval is claimed from these checks.
- Validate live web checkout/portal and production entitlement data with the deployed backend; mocked tests do not prove live payment completion.
- Existing general outbound surfaces (configured parent-studio attribution, user attachment URLs and OAuth server redirects) are not purchase CTAs in inspected source. Their external destinations and future remote content were not audited. Reassess if configured as a purchase workaround.
- Server payment endpoints remain available for web. The native UI policy is not server-side attestation or protection against modified clients.

Unrelated pre-existing `supabase/.temp/` remains untouched. No commit, push, store submission, pricing redesign or billing SDK implementation was performed.

# Truckload optional customer address — review and release plan

**Draft for owner approval only.** Based on main commit `8cf524710ff6184df6e6bb308bcaec5543183fe1`. No push, deployment, hosted schema/data modification, live login, email or App Store Connect change was made.

## Commit review

- The December 21 contact-details commit stores first name, last name and phone in the private `driver_profiles` table. It adds an optional post-verification profile step and the owner-only dashboard response.
- It does not collect a mailing address. The previous name fields were both required when a user chose Save, although the entire step could be skipped. This draft makes every contact field individually optional.
- Existing row-level security restricts each profile to its authenticated owner; the admin RPC is service-role-only and the Edge Function checks the verified Auth identity and administrator email. The update preserves those boundaries rather than adding public profile access.
- The existing public-stats endpoint still reveals the aggregate registered-driver count. It does not expose addresses, but conflicts with the owner's earlier instruction to restrict count visibility to administrators. This draft does not change that endpoint or its existing count behavior; resolve that separately before release if administrator-only counts are required.
- The existing archive is reversible and deliberately retains contact data. Existing deletion requests create review records rather than automatically deleting accounts. Confirm the real deletion procedure (including cascading profile removal and exceptions) before production/App Store release.

## Customer experience

After email verification and password creation on the web (or native sign-in), the user can save optional first/last name and phone, optionally expand **Mailing address (optional)**, or skip. A returning customer can expand **Account → My profile → Contact information** and edit or clear any address component. No address is collected before sign-in, no geolocation or external address-verification service is used, and no new dependency is needed. Address values are self-reported and unverified. Existing legacy unsplit display names are preserved when saving just an address.

| Database column | Label | Character limit |
| --- | --- | ---: |
| address_line1 | Street address | 150 |
| address_line2 | Apartment / suite | 150 |
| address_city | City | 100 |
| address_region | State / province | 100 |
| address_postal_code | ZIP / postal code | 32 |
| address_country | Country | 100 |

All six fields accept blank or partial international addresses, have browser autocomplete hints, and use plain-text length/control-character constraints. Empty strings represent absence. No address is written when the customer presses Skip; clearing the form and saving removes the stored address. Address values live in the profile, not in trip data, trip CSVs, backup payloads, analytics events, authentication metadata, or public responses. Confirm actual third-party analytics/tag configuration before release.

## Administration and retention

Addresses shown on the existing private dashboard are collapsed by default, read-only, unverified and rendered as text, including for archived profiles. The dashboard clears private rows on sign-out or denied requests. No new search by sensitive address fields, address export, public directory, or admin editing permission. Service-role credentials remain server-side. Review permissions and access logs on a staging project before release. Make sure the configured administrator identity is correct; consider MFA before broader launch.

New migration: `20261222085421_customer_address_fields.sql`. Existing accounts receive blank defaults; no fabricated/backfilled addresses, no existing profile changes beyond adding empty columns. Existing software can keep using its old contact fields. The migration extends the existing admin overview function without granting clients access to that function.

## Privacy and release coordination

- Updated the website privacy disclosure to describe optional collection, purpose (account support), authorized access, removal by editing, archiving, and deletion; confirm that this purpose reflects actual business use.
- Confirm retention limits and applicable legal obligations with privacy/legal review; do not treat archive as deletion. Set the privacy policy's effective date to the actual publication date when approved, not this draft's preparation date.
- Review App Store Connect App Privacy answers for **Contact Info → Physical Address**: proposed disclosure is collected, linked to the user's account, used for App Functionality, not tracking (subject to verification of actual practices). Apple definitions: https://developer.apple.com/app-store/app-privacy-details/ . Account deletion guidance: https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/ .
- Verify GTM does not read or transmit profile fields; inspect all analytics, logs, crash reports, and native builds. Verify deletion including any retained copies, rather than assuming the request endpoint completes deletion.

## Checks and rollout (not performed on production)

1. Owner approval to push a review branch/PR; confirm exact current main ref before applying.
2. Verify the deployed schema, current migration history, grants and RPC against repository expectations with read-only checks. Do not indiscriminately apply unrelated pending migrations (including the separately drafted subscription migration). Back up the database. Apply only prerequisites and approved address migration in an isolated staging project; do not create or import real customer data.
3. Run `npm ci`, `npm run build:cloud`, `npm test`; run the local mocked browser regression `node tests/customer-address-browser.cjs` (requires Playwright with Chromium; set CHROMIUM_PATH if appropriate). Run staging test accounts for anonymous/other customer/admin access, profile save/clear, archive/reactivation and real deletion. Verify on a physical iPhone and desktop/mobile browsers.
4. Once owner approves production deployment separately, migrate the backend first, verify grants/constraints and the service-only RPC, then publish the matching privacy policy and rebuilt web assets. Confirm the admin dashboard and legacy clients; coordinate Capacitor sync/TestFlight/iOS submission separately.
5. If frontend rollback is required, restore previous web assets first. The migration is additive: leave the fields intact to avoid destroying addresses already saved. Any destructive data/schema rollback requires a separate reviewed decision.

## Test evidence

Baseline: 55/55 existing automated tests passed. Updated suite: 60/60 passed, including local embedded PostgreSQL migration/role assertions, mocked native/web registration & profile flows, and admin Edge authorization. No hosted database access. Local Chromium browser regression also passed at a 390px mobile viewport using synthetic request fixtures: collapsed address step, save failure/retry, clear, sign-out, denied administrator access, safe plain-text rendering and access revocation. WebKit, physical iPhone and real staging Supabase end-to-end tests remain release gates. Supabase hosted advisors were not run because no hosted changes were made; run on staging before deployment.

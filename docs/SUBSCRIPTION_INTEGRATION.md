# Truckload paid iPhone launch

## Approved product model

- Paid professional app: no permanently free calculator or free functional tier in the public release.
- Eligible monthly trial and active subscribers receive the entire app: calculator, rate confirmation scanning, saved trips, expense tracking, business tools, exports, and automatic sync.
- New customers see a brief value proposition, sign in with Apple (or another configured method), and explicitly start a trial or purchase a plan. No trial or automatic charge begins just by signing in.
- US launch targets: $4.99/month or $49.99/year.
- One-month introductory free trial for eligible monthly subscribers, followed by automatic renewal at $4.99/month (US launch target) unless canceled. The $49.99/year plan is a separate, explicitly selected purchase, with no automatic conversion from the trial to annual billing. Use Apple's calendar-month duration, not a fixed 30 days.
- Both plans belong to one subscription group; one introductory trial per eligible Apple account/group.
- Annual savings versus twelve monthly payments: $9.89 (about 16.5%).
- On expiration or cancellation, keep existing records accessible for viewing/export/deletion; do not erase them. When access expires, prevent new calculations, scanning, trip creation, record editing, and tracking tools. Users retain account management, viewing/exporting existing records, account deletion and restoring purchases. A canceled subscription remains active until the paid/trial period ends if Apple's entitlement says so.

These are approved launch targets, **not live products or charges**. Actual localized price, duration, trial eligibility and offer text must come from StoreKit.

## Customer experience

Account: Sign in with Apple first, with configured alternative sign-in methods; plan and subscription status; automatic record sync status; manage subscription; restore purchases; account deletion; help and privacy. No manual backup chores once account sync is released. Keep legacy backup and original documents safely available during migration. Show a clear pending-sync/offline indicator and retry automatically. Ask before importing old guest data into an account; do not mix records from different accounts.

Suggested eligible purchase disclosure: “1 month free, then [StoreKit localized monthly price]/month. Renews automatically unless canceled. Manage or cancel in Apple subscription settings.” Ineligible customers see regular price without a trial claim.

## Beta transition and development gate (not yet production)

The public website currently serves a functional free beta. Do not leave an equivalent unrestricted calculator website as an alternative to paid iPhone access at launch. Transition it to a product landing page and an authenticated legacy-data viewing/export path only after migration and data recovery are verified; notify existing users before access changes. Retain the present beta during development.

The subscription UX policy module defines access states and read-only access after expiration. It is development-only, not purchase validation, and is not connected to the live UI. Real authorization must be enforced by the authenticated backend, not this client-side policy.

The additive driver_records migration and account-sync core/client implement per-record account isolation, conditional writes, conflict detection, tombstones, owner-scoped pagination and account deletion cascade. They are not wired into production UI or applied to the production backend. No automatic sync or paid access is enabled yet. The current legacy account screen hides less-used backup controls under expandable details; it remains honest that backups are manual.

Remaining gates:

1. Staging Supabase project: apply the additive migration; verify isolation and capacity; implement account-scoped on-device store, explicit import from legacy backup and guest data, automatic retry, reconciliation conflict UI, and sign-out isolation. Keep the old records intact until verified. Store PDFs/photos in a separate private, owner-scoped bucket only after file quotas, policies and deletion are tested; current documents remain device-local.
2. App Store Connect: create subscription group and monthly/yearly products, configure prices and a one-month free introductory offer on the monthly product only. Use confirmed product IDs and StoreKit product metadata. Build StoreKit 2 (or maintained Capacitor integration), restore purchases, subscription management, and eligibility-aware trial UI. Validate supported iOS versions.
3. Backend: verify Apple's signed transactions with Apple's official server library, bind purchases to Truckload account using appAccountToken, handle App Store Server Notifications V2, validate bundle/product/environment, and reconcile purchases, expiration, revocations, billing retry and grace period. Only server-verified entitlement can authorize premium writes; prevent replay/account switching. Never grant paid access based on localStorage, a user-editable flag, or unverified client data.
4. Enable the paid-only calculator and premium tools only after entitlement enforcement is implemented. Handle entitlement verification outages distinctly from expired access; never present an outage as a subscription failure or silently start a purchase. Keep export/read/delete access available after expiration. Configure reliable email delivery, private file access, backups, monitoring and rate/size limits. Verify deletion across the account, records and documents.
5. Test signed-in and offline journeys across two devices, guest-to-account migration, expired/canceled/refunded subscription, eligible and ineligible trials, restoration on a different device, interrupted sync and data recovery. Load-test using representative record volumes for 5,000 users; measure database, storage and egress costs before choosing a production plan.
6. Verify privacy policy, terms and purchase disclosures; complete physical iPhone, StoreKit sandbox, TestFlight and App Review testing before enabling public paid subscriptions.

Apple reference: https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-introductory-offers-for-auto-renewable-subscriptions

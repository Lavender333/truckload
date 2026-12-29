# Required account and private sync release
This branch is deliberately not merged into the public Pages deployment until end-to-end acceptance passes.

## Provisioned production database
The additive migration `20261229025722_driver_account_sync.sql` was applied to the existing production project after owner/cross-account SQL checks in rolled-back transactions. It introduces account-keyed record snapshots (including trips, fuel, business expenses/budgets and truck settings) and document metadata, with RLS, authenticated-only grants, revision checks, and a private file bucket. No billing or subscription configuration was changed. Legacy backups and device records are preserved.

## Client behavior
- A verified non-anonymous session is required before loading the calculator, dashboard or record scripts. A returning web session is persisted; the iPhone bridge stores sessions securely.
- Email one-time codes support new and returning accounts without password setup. Existing password login remains available. iPhone Apple sign-in uses the existing native bridge. Web OAuth buttons are prepared for Google and Apple using PKCE.
- Record saves queue by account and restore on a new device. A compare-and-swap revision prevents silently overwriting changes from another device; conflicts preserve local and server data and require reconciliation.
- Original PDFs/photos are stored in the private bucket in the driver's account folder. Document metadata and a durable IndexedDB retry queue accompany device-local copies. Large files remain subject to Supabase project upload/storage and device limits; the scanner has no fixed page or load-count limit.
- The existing admin endpoint gains explicit, audited per-customer record inspection and short-lived original file links. The branch includes both endpoint source and the rebuilt admin UI. Deploy the endpoint only after its existing authorization/audit behavior passes regression testing.
- No automatic migration can claim old unowned browser records: the signed-in driver must affirm ownership. Existing manually backed-up records may restore, without deleting the old backup.

## Acceptance gates before production website activation
1. Configure and verify the exact web redirect URL `https://lavender333.github.io/truckload/dist/` in Supabase Auth. Enable Apple web OAuth with the registered Apple Services ID and valid server-side signing secret, and Google OAuth with the correct Google client ID/secret and redirect. Never commit provider credentials. Native Android app and Google native sign-in need their own Android integration, signing configuration and device test.
2. On a staging deployment with a synthetic test account, verify web email code, provider redirects, reload session restoration, sign-out, account switching, and admin disabled-account handling. Test iPhone Keychain/native Apple sign-in with a signed device build.
3. Verify real original PDF/photo upload/download and restored document links on a second device, offline retry including removal, and large-file failure messaging. Test concurrent edits by two sessions, conflicts and recovery. Address document concurrency and reconciliation if needed before activation.
4. Exercise legacy migration for device-only and cloud-backup users; ensure original local records and PDFs are never erased without consent. Test browser storage quota and reconnect.
5. Regression-test PDF import of multiple loads, calculator, dashboard gross/net, editing, exports, fuel/business costs, account profile, support requests, subscription status and accessibility.
6. Validate admin workspace access and audit rows with a real authorized admin and a non-admin denial. Ensure active driver accounts cannot access another account's records or original file paths. Verify account deletion procedure removes sync rows and private original files through Storage API before deleting Auth account; retain only lawful records. Confirm policy wording and user access disclosure before launch.
7. Only then deploy the admin endpoint and merge this branch to main. Verify Pages deployment; do not activate billing or submit to Apple as part of this release.

## Tests executed
Node tests for account sync, native/email sign-in mocks and existing verified-session restoration, UI calculations/dashboard, backup legacy helpers, large PDF scanning and rate confirmation parsing pass. Production RLS and CAS revision checks were run inside rolled-back transactions; the private bucket and four folder-scoped Storage policies were confirmed. Security advisors found no new table security warnings; the pre-existing leaked-password-protection warning remains. Real provider sign-in, deployed authenticated file transfer, Android native integration, full multi-device document concurrency and admin endpoint deployment have not yet been verified.

# Truckload administration and removal requests

Admin URL: https://lavender333.github.io/truckload/dist/admin.html

Only the verified Supabase Auth account with email `the currently configured administrator email` is authorized by the server. The page itself is public static HTML; its data and review operations require a validated bearer token and the owner email returned by Auth. Client-side profile metadata never grants access. Sign in using the existing driver account and an email code. Sessions are memory-only; reload requires sign-in again. No service key is in the browser bundle.

## Operations

- Overview: verified accounts, accounts with one latest backup, new verified accounts created within 30 days, pending removal requests and open support messages. Admin accounts are included in verified-account counts.
- Driver lookup: literal email substring, creation time, last Auth sign-in and latest backup time, 50 per page. No trip/financial payloads are shown.
- Removal requests and support messages: oldest first, 50 per page, assignment to the sole authorized owner or unassigned, private internal notes and separate customer-visible updates. Updates are transactional and revision-checked.
- Support: new submissions are saved before forwarding through Web3Forms. Failed forwarding does not lose the inbox message. Existing Web3Forms history is not imported. A retry with the same request UUID cannot forward twice. Drivers can read their support status/updates only after verifying the matching email; submission addresses are otherwise unverified.
- Service health: counts of best-effort client-reported email-code request and backup failures (24 hours), failed support forwards, and five recent incidents from Supabase's public status feed. These are not a complete monitor or proof of delivery; no historical failures are backfilled. Unavailable feeds are explicitly labelled. Client event reports are anonymous and may be inaccurate; no alerts or paid monitoring were enabled.
- Activity: who, what, when, status, assignment and notes for reviews performed after this update. Activity is append-only for the service role. Older deletion-request audit rows remain in their original restricted table.
- Customer-visible updates appear in the app, not automatically by email. Support messages can be submitted without an account. A driver signs in with the same email to see updates.

Internal notes are in server-only tables, separate from driver-readable removal requests. Public inbox ingestion has a 20-per-hour network/action limit (daily salted hash; no source IP stored), length and topic checks; Supabase still sees normal connection metadata. This is basic abuse resistance, not CAPTCHA or a substitute for provider limits. Rate-limit records and event history require a future explicit retention policy; no purge task was added.

There is no permanent-delete action in this dashboard. The legacy `delete-account` endpoint now records a request, including for older apps that send `DELETE MY ACCOUNT`. It never returns `deleted:true`, revokes sessions or deletes Auth users. Authenticated database users no longer have DELETE permission on `driver_backups`.

Driver requests are submitted only through the authenticated service. The service derives ownership from the validated user, not a caller-supplied ID. Drivers have read-only access to their own request status and notes; they cannot update or delete requests/audit history or grant themselves administrator access.

## Manual fulfillment and Apple review

The owner requested no automatic permanent deletion. This is a request-and-review system, not a completed data-erasure service. Before App Store release, define an actual fulfillment process, a reasonable processing timeframe, completion notification and lawful retention policy. Apple permits manual processing, but requires users to initiate account deletion in the app and expects the account and associated personal data to be removed unless retention is legally required. Simply closing a ticket or retaining everything indefinitely does not meet that requirement. Reference: https://developer.apple.com/support/offering-account-deletion-in-your-app/ .

No automated email notification or reminder was added. The owner must review the dashboard and support inbox and communicate with customers. The app displays request status and customer-visible notes. Admins cannot remotely erase device-local records; provide device-specific guidance when needed. Account and audit foreign keys deliberately prevent accidental cascading deletion; any future approved erasure/anonymization process must explicitly handle those records.

## Deployment and verification

`20261107184713_reviewed_deletion_requests.sql` was applied through the Supabase SQL editor to project `wxaghlxbiglxaqnbtjky`, along with its four foreign-key indexes. Reconcile migration history before future CLI deployments; do not blindly reapply existing objects.

`delete-account` and `admin-dashboard` were deployed through the dashboard. Both use `verify_jwt=false` at the legacy gateway and validate the token themselves with `auth.getUser`; the admin service additionally checks verified email and rejects anonymous users.

Initial release checks passed: 26 Node tests including real Postgres policy/audit/revision tests and Edge authorization tests; Chromium/WebKit customer-request and admin-dashboard interaction tests; hosted rollback-only owner isolation, permission denial, revision and audit tests; missing/invalid-token requests to the live admin service returned 401. The signed iPhone build passed. The full owner email-code session against the live admin dashboard still needs owner participation; automated browser tests use mocked service responses.

Hosted security advisor after refresh: zero errors; an existing Auth warning reports leaked-password protection disabled (the dashboard previously indicated this protection requires Pro; the current driver flow now supports passwords). The informational RLS-without-policy item on `deletion_request_events` is intentional: all client grants are revoked and no client policy is provided; only the backend service can access audit records. No paid plan change was made.

Performance advisor initially reported missing foreign-key indexes. All four covering indexes were subsequently created in a separate committed query and verified in pg_indexes (request user/reviewer and event request/actor).

## November 8 dashboard/password update

Migration `20261108043329_admin_operations.sql` adds server-only operations tables, service-only overview and transactional review functions. Apply before deploying `admin-dashboard` and new `app-inbox`. The latter accepts support and diagnostic writes, but reads require a verified email; admin reads/reviews remain owner-only. Both use explicit service-side checks; no privileged keys are shipped to clients.

Driver flow: email code → password setup (12–128 characters in UI) → future password sign-in. Set/reset password verifies a new email code without creating a new user. Existing code-only users use that path. Admin dashboard continues to require an email code. Sessions remain memory-only; no password or token is written to localStorage. The local password policy minimum is 12 characters. The hosted email provider was also configured for a 12-character minimum and secure password changes after recent sign-in. Leaked-password screening remains a paid-plan setting; no upgrade was purchased.

Current verification: 30 Node tests passed, including operations-table isolation, transactional reviews, conflict prevention, support-read ownership, email-forward failure preservation and duplicate suppression. Chromium and WebKit passed driver password setup/sign-in/reset/cancel, backup operations, admin support/review/history and logout-clearing checks. Hosted rollback-only tests passed overview lookup, review, private grants, stale writes and audit; no test customer records were retained. Live unauthenticated overview/support reads returned 401. New live password setup and authenticated owner dashboard use still require the owner to enter their own code/password. Fuel account provider setup is temporarily hidden; manual Diesel/DEF purchases and stored fuel data remain available.

Current hosted Security Advisor: zero errors; leaked-password screening remains disabled because the dashboard limits it to Pro. Six informational no-policy findings correspond to deliberately server-only tables with all client grants revoked.

## Website and registration metrics

The six metric cards show consenting website sessions, estimated distinct browsers, total verified drivers, new verified drivers in the selected period, today's visits and today's registrations. Choose 7, 30 or 90 calendar days; daily rows and boundaries use UTC. Registration means first email verification (not password setup or an unverified signup); the owner email is excluded from these growth metrics. Existing Overview account counts still include the owner.

Visit measurement begins when this metrics update is published, with no historical backfill. It runs only after website analytics consent, never in the native app or admin page. A random browser ID resets after 30 days; a tab session resets on a page load after 30 minutes. Reloads retry the same session ID and do not increase counts. Turning analytics off removes local measurement IDs and prevents further events, but does not delete earlier server records. Clearing storage, multiple browsers/tabs/devices, bot traffic or blocked requests affect estimates. No conversion rate is shown because opt-in website traffic and all-platform registration counts cover different populations.

`20261108161317_admin_metrics.sql` adds server-only visit storage and aggregate metrics. The public ingestion endpoint accepts only consent-marked UUIDs, ignores caller timestamps, uses server time and existing per-network limits; the owner-only dashboard exposes aggregates. No emails, account IDs, URL paths or business records are attached to visit events. No paid analytics service was added. Define event retention before broad production launch. Privacy text was updated to describe this collection.

## Account profiles and administrator-only registration counts
Use the existing restricted administrator login at https://lavender333.github.io/truckload/dist/admin.html with the authorized administrator email. The server checks the verified identity for every dashboard call. No new password or administrative account was generated.

The Customer accounts list shows the optional first and last name, verified account email, optional customer-provided (unverified) phone number, active/archived status, archive date, registration, last sign-in and backup date. The profile step may be skipped and edited later. Existing display names are retained; they are not automatically split. Search by name or email. Total registrations include active and archived profiles, with active and archived counts available to administrators. The count excludes the administrator. It is an account count, not a measure of concurrent app usage or proof of occupation. The public UI does not display registration counts. The retired public-stats endpoint returns HTTP 410 without any count; the protected admin-dashboard endpoint remains the source of administrator metrics.

Archive account is a reversible, explicit customer choice, not permanent deletion. Archiving keeps the Auth identity, profile and previously saved cloud records; it does not upload device-local information, lock the user out, cancel Apple billing, or replace the separate permanent deletion request. Reactivation clears the archive status. The profile's foreign key cascades when Auth is genuinely deleted; the end-to-end deletion process remains a release gate. No existing account was automatically archived.

Production schema and endpoint added on 2026-12-21: driver_profiles, updated admin_overview, service-only registered_driver_count and public-stats Edge Function. The separately drafted subscription billing-retention migration was not deployed.

### Draft: optional customer mailing address
The reviewed address update adds optional mailing address components to the same post-verification profile, preserving existing names and account status. It expands the service-only overview response and displays addresses in collapsed, read-only customer details for verified administrators. Address values are customer-provided and unverified; users may clear them and save changes. The draft adds no public customer-data access. See [address review and release plan](CUSTOMER-ADDRESS-REVIEW.md) for tests, open privacy decisions and rollout gates. **Not deployed.**

### Customer account management
Administrators can expand **Manage customer account** for any verified customer, edit optional names, phone and mailing address, archive or reactivate the profile, and disable or restore sign-in. A confirmed reason (10–500 characters) is required; the admin activity log records the administrator, timestamp, customer ID, action, result and reason. Profile edits and audit entries are atomic. Sign-in changes use the Supabase Auth admin API and log intent and outcome separately; refresh the dashboard if a result could not be confirmed. The owner account is protected.
- Archiving retains data and does not block sign-in; customers can still self-reactivate as before. Restore sign-in does not unarchive a profile, and profile reactivation does not remove a sign-in ban.
- Disable applies a 100-year reversible Auth ban and restrictive RLS for cloud profiles and backups, including outstanding access tokens. Local/offline records and the public calculator are unaffected. Privacy/support request channels remain available.
- Editing does not modify verified authentication email, passwords or subscriptions; it modifies optional contact information only. No action deletes accounts, records or backups, or cancels subscriptions.
- Deploy the customer-management migration before the admin-dashboard Edge Function and website. Test with non-production customer accounts, not live customer accounts.

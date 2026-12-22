# Truckload release gates — status must reflect verified behavior

## Implemented in source
- Native-feeling interface, navigation and branding; calculator, saved trips, expense tracking, OCR review, fuel and business reporting.
- Native haptic feedback bridge, unified Apple/email welcome, secure session storage bridge and StoreKit 2 purchase/restore/manage integration behind disabled native flags.
- Apple standard EULA link and privacy link in Account and the gated subscription screen.
- Current privacy policy accurately distinguishes native email codes from website password access.
- Private, purpose-limited billing reference retention schema with expiration and service-only purge function (draft; not deployed). No marketing retention, deleted account archives, or raw business data.

## Not yet release-ready
- Account sync foundation in separate draft PR: implement production owner isolation, migration, automatic sync and conflict recovery; preserve local records until verified.
- Configure native Apple sign-in and official button, secure Apple token revocation and session tests.
- Configure App Store Connect monthly and annual products, eligible one-month monthly trial, agreements, tax and banking; verify subscriptions, notifications, refunds, renewals, paid access restrictions and reviewer access.
- Implement and test end-to-end permanent account deletion. Existing request/administrative review is not proof of deletion. Confirm customer notification and legally compliant timeframe; no indefinite queue.
- Review privacy manifest/SDK report and App Store privacy questionnaire for the final archive. Use Apple standard EULA in metadata or a legally reviewed custom EULA.
- Build signed app with current supported SDK, TestFlight on physical iPhone, screenshot capture, age rating, support URLs and reviewer login.
- No paid launch until all release gates are verified.

## Account deletion and lawful retention
User decision: retain only records required for billing, tax, fraud prevention or other legal obligations. Apple requires actual account deletion, not deactivation alone. The operator must determine and document the specific legal basis and retention period for each category with qualified legal/tax advice. A general preference to retain customer data is not a legal basis.

Before deletion completion:
1. Verify the requesting user's identity; notify them of the processing timeframe, retained categories and separate Apple cancellation steps. Offer exports before deletion; no forced support contact.
2. Where Apple sign-in is linked, revoke Apple credentials securely. Invalidate sessions and prevent writes.
3. Retain only genuinely required transaction references in the isolated retention registry. Do not retain email, name, account identifier, trip history, load documents, credentials or full backups there. If additional fields are legally necessary, document the exact obligation before extending the schema. No marketing or account restoration using these records.
4. Purge all non-required account-related data, including backups, sync records, support records, request events and third-party copies; resolve foreign keys before deleting Supabase Auth identity. Confirm that old tokens cannot access data. Do not treat an admin status change as completion.
5. Send completion confirmation and record only the minimum non-identifying evidence of processing. Keep locally stored records separate and provide a clear path to remove them.
6. Schedule and monitor expiry cleanup; run the service-only purge on the approved schedule. Verify actual database migrations, RLS, service grants and deletion using a disposable staging user before deploying.

The retention schema is a foundation, NOT a completed account-deletion worker, and is not live. No real customer data was changed. No retention period has been chosen on the owner's behalf.

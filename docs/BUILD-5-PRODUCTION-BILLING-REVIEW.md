# Build 5 production billing integration — staged review only

Product contract: $4.99/month with a one-month introductory free trial for eligible accounts, and $49.99/year. Both product IDs are allowlisted. Keep the basic manual calculator free, and retain record read/export and account deletion access after expiry. Production billing infrastructure was installed on December 23, 2026 after explicit approval. No existing customer records, runtime billing flags, App Store submission or real charges were changed.

## Implemented and tested
- Account- and Apple-environment-scoped, short-lived server entitlement leases and separate paid workspace records, with RLS and compare-and-set revisions.
- Signed App Store Server Notifications V2 endpoint with atomic notification UUID deduplication and entitlement invalidation. On a valid linked notification, the next authenticated status check must re-query Apple's current state. This deliberately avoids granting or permanently removing access based on a possibly delayed event. The handler does not persist raw JWS.
- Review-only client primitives for private account/environment storage, sync with verified lease and revision checks, detaching local document references, preserving the free calculator, and discarding stale account-switch responses. These primitives are not yet integrated in the actual screens. Do not automatically copy legacy unclaimed data.
- 12 targeted Node and local PGlite tests passed, including cross-account/environment access, expiration, notification deduplication, stale verification and sync conflict cases.

## Staging
On December 23, 2026, both new migrations were applied to Truckload Staging (not production). The updated verifier was deployed (version 3) and notification handler deployed (version 1). RLS and denied anonymous reads on all three new tables were confirmed against staging. The notification handler additionally requires APPLE_NOTIFICATIONS_ENABLED=true, and the verifier requires APPLE_SUBSCRIPTIONS_ENABLED=true. No runtime billing secrets or flags were changed. Deployment status is not proof of Apple API access or a genuine purchase.

## Production preparation
Three additive billing migrations (subscription links, entitlement/workspace and notification receipts) were applied to production. The four new tables have RLS enabled and disallow anonymous reads; clients cannot insert subscription links, paid entitlements or notification receipts. The verifier and notifications function were deployed at version 1 with JWT verification enabled for account verification and Apple JWS verification for notifications. No Apple credentials or billing runtime flags were set. Deployment does not mean that genuine Apple purchases or notifications have been tested.

## Release gates still open
1. Wire up the actual native and web screens, account-isolated local records, foreground and periodic lease refresh, sync, conflict resolution, and explicit legacy migration. Use the verified response's top-level environment when normalizing the nested verification. Separate Sandbox and Production data. Preserve only the free calculator for unsigned users.
2. Allow native production StoreKit only in a deliberate release configuration. Verify the sandbox/review route and production route, without treating a sandbox transaction as a production entitlement.
3. Configure and test Apple credentials in staging, register the staging V2 notification URL in the Apple Sandbox notification settings, request a real signed test delivery, and verify real monthly trial and annual purchases, restoration, renewals, cancellation (access until expiry), refunds, expiry and account switching on TestFlight. Build 4 was signed locally but transaction results have not been evidenced.
4. Reconcile current Apple subscription state on foreground/periodic access and verify invalidation behavior on genuine Apple notifications. Review clock skew, missed notification reconciliation, retention and account deletion.
5. Only after these tests pass, configure production secrets, validate the deployed backend, prepare a production-enabled signed release archive with an unused build number, validate it in Xcode Organizer, and select it with both subscriptions in App Store Connect.

This branch remains a work-in-progress review branch. Do not use it as a production archive or bypass the existing release safeguards.

# Build 7 — native Sign in with Apple

This review branch adds the native sign-in capability and validates its signed entitlement. It preserves email sign-in and the Build 6 monthly/annual subscription contract. It does not enable live billing or change customer records.

Before enabling the Apple provider in the production Supabase dashboard, deploy the web OAuth visibility guard to the live website or configure the separate Apple Services ID/OAuth secret; otherwise the currently deployed website may advertise a nonworking Apple login. Native-only configuration: allow client ID `online.truelavender.truckload`; retain email requirement and leave OAuth secret empty. Do not add a Services ID until browser OAuth is configured.

In Xcode, confirm the App target, Signing & Capabilities, True Lavender LLC, automatic signing, and Sign in with Apple. Enable the capability on the Apple Developer App ID if provisioning needs it. Archive:
```sh
TRUCKLOAD_BUILD_NUMBER=7 bash scripts/archive-ios-production-review.sh
```
Verify first-time sign-in (including Hide My Email), returning login, cancel/error fallback, optional profile name, account identity across devices (relay email may differ from an existing email account), subscription consent, entitlement restoration, cancellation and refunds in TestFlight before review. Do not automatically merge relay addresses. Email sign-in remains available for reviewers. Account deletion must include Apple's token revocation requirements before public release; the existing deletion-request flow is not verified to implement that. Do not submit until the sandbox review path and privacy disclosures are verified.

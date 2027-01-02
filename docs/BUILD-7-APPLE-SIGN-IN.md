# Build 7 — native Sign in with Apple

This review branch adds the native sign-in capability and validates its signed entitlement. It preserves email sign-in and the Build 6 monthly/annual subscription contract. It does not enable live billing or change customer records.

January 1, 2027: the website visibility guard was deployed to main (3119df8cdfe525511c5fb6d8ab9bcf07ed2f61b5). The production Supabase dashboard confirmed Apple Enabled for native client ID `online.truelavender.truckload` with email required. The website was reloaded after activation and still displayed email login with web Apple hidden. Browser OAuth remains disabled until a separate Services ID and OAuth secret are configured.

In Xcode, confirm the App target, Signing & Capabilities, True Lavender LLC, automatic signing, and Sign in with Apple. Enable the capability on the Apple Developer App ID if provisioning needs it. Archive:
```sh
TRUCKLOAD_BUILD_NUMBER=7 bash scripts/archive-ios-production-review.sh
```
Verify first-time sign-in (including Hide My Email), returning login, cancel/error fallback, optional profile name, account identity across devices (relay email may differ from an existing email account), subscription consent, entitlement restoration, cancellation and refunds in TestFlight before review. Do not automatically merge relay addresses. Email sign-in remains available for reviewers. Account deletion must include Apple's token revocation requirements before public release; the existing deletion-request flow is not verified to implement that. Do not submit until the sandbox review path and privacy disclosures are verified.

## Submission gates

- Xcode signing on True Lavender LLC and App ID capability must be independently verified; the remote environment cannot produce an Xcode archive. Apple Developer and App Store Connect require an authenticated session.
- The production subscription verifier and notification functions are deployed, but secrets and real purchases have not been verified. The paid shared-workspace migration is not yet applied; do not make production writes dependent on entitlement before test coverage and user access/export checks pass.
- Complete the age questionnaire, app privacy label, content rights, iPad 13-inch screenshots, iPhone assets and video, and encryption compliance in App Store Connect. Attach both monthly and annual subscriptions to the app version. Verify reviewer credentials and the isolated Sandbox review path.
- Privacy and terms disclose Apple authentication and subscription data, but actual collection and applicable Apple declarations must be confirmed. Account deletion must be tested and Apple token revocation completed.

# Build 4 — internal subscription QA (not public release)

The current release source deliberately disables public billing. Build 4 is reserved for a signed staging-only archive to test subscriptions; the public candidate will need a new unused build number after QA and completion of public-billing gates. The temporary branch does not modify main or deploy anything. The existing iOS and subscription tests execute during sandbox preparation.

On the owner's Mac with Xcode 27+ and True Lavender LLC signing, use a fresh checkout of this branch and run:

```sh
TRUCKLOAD_BUILD_NUMBER=4 bash scripts/archive-ios-subscription-qa.sh
```

Check App Store Connect first; if build 4 has already been uploaded, use the next unused number. If Xcode isn't selected, choose the installed Xcode in Xcode Settings > Locations > Command Line Tools. The script validates the actual archive SDK, minimum iOS, build number, bundle, sandbox-only flags, staging URL and publishable key, web assets and signature. Open the QA archive in Organizer and use internal TestFlight distribution only; do not submit it for App Review.

This script does not upload, enable production billing, or modify any database. The staging verifier must be configured with valid Apple credentials; a successful archive alone does not prove any transaction. On an isolated test device test eligible and ineligible monthly, annual purchase, restore, cancellation, renewal, expiry/refund, account switching, and unavailable verification. Record results before public release. Do not test using real customer records.

Public release remains blocked on server-authorized paid access and safe account-isolated sync, live server notification verification and reconciliation, production/sandbox environment handling for Apple review, and device tests. Replace the two draft review captures with signed-build screenshots if the final UI differs. Both subscription records are already attached to the Apple review draft. Attach the production candidate only, then submit the app and products together once all gates pass.

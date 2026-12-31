# Build 6: latest UI and shared paid workspace review

This branch is a review candidate, not a public release. Main and production data remain unchanged.
The shared workspace requires an active, fresh, server-verified Production Apple subscription for edits and cloud writes on iOS and web. One account can use both. Existing ownership rules and records are preserved. Web users subscribe on an Apple device using the same account; independent web checkout requires a separate payment provider integration. Contact details, account deletion and support remain available without a subscription. The app's paid gate currently does not include an expired subscriber's data export interface; existing server-owned reads remain permitted. Provide a read/export path before rollout.

The monthly and annual products are online.truelavender.truckload.monthly and online.truelavender.truckload.annual. Confirm US prices $4.99 monthly and $49.99 annual, monthly introductory offer one month free for eligible users, and both in same subscription group. Apple bills automatically only after the user consents; a calendar month is not always exactly 30 days. App Store Connect configuration and server secrets must independently be verified.

Do not activate the restrictive RLS migration in production before verifying Apple credentials, product settings, live status refresh, expired/canceled/refunded/renewed purchases, cross-device login and data access. The existing verifier and notification functions require server-side Apple configuration; sandbox status must never authorize writes to production shared records. Test with isolated staging fixtures/backend before rollout; this candidate blocks sandbox from the production shared workspace. Apple's review path for sandbox accounts needs separate isolation before submission.
The archive script builds a production-capable Xcode candidate and validates local signing, SDK and assets; no upload. Use Xcode 27 or later, True Lavender LLC and a currently unused build number:
```sh
TRUCKLOAD_BUILD_NUMBER=6 bash scripts/archive-ios-production-review.sh
```
Once fully tested, schedule coordinated web + backend rollout and App Store submission. Do not enable a paid gate on the live website while purchases are unavailable.

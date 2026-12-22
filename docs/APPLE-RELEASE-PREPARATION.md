# Truckload: Xcode 27 and subscription sandbox — review candidate
December 22, 2026. Xcode 27 / iOS 15 minimum update.
The approval requirement is unchanged: no push, deployment, billing activation,
App Store upload or production data changes without owner approval.

## Xcode workflow
The GitHub workflow selects the Apple Silicon xcode-27 hosted runner. It checks
Xcode and both iOS SDK versions before the existing tests and unsigned builds,
and verifies the built app SDK and minimum iOS version. All native deployment
targets are iOS 15.0; Capacitor regenerates the SPM manifest from the project.
The Xcode 27 build and device tests must still pass. Devices below iOS 15 will
no longer be supported.

## Signed archive on the owner's Mac
1. In Xcode Settings > Accounts, confirm True Lavender LLC is signed in.
2. In App Store Connect, confirm the next unused build number and version.
3. From a clean, approved repository checkout on the Mac:
   ```sh
   export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
   xcodebuild -version
   TRUCKLOAD_BUILD_NUMBER=<next-unused-integer> npm run ios:archive:signed
   ```
   Replace the placeholder with the actual unused number, without angle brackets.
4. The command runs tests, syncs the web assets, archives with automatic signing,
   and checks the app signature, team, bundle ID, iOS SDK and minimum iOS version. It does not upload.
   A sandbox-enabled archive is rejected by this public-archive checker.
5. In Xcode Organizer choose the archive, then Validate App and review the results
   (select the appropriate distribution signing and profile if prompted).
   Organizer validation, App Store distribution signing, and a signed archive
   require the owner's Mac / Apple account. Local signature validation is not
   Apple server acceptance. No certificate or private key should be sent via chat.
   Do not use Distribute App to upload until the owner approves.

## Apple product setup (sandbox first)
Use App Store Connect > Truckload > Subscriptions with authorized access.
Use one auto-renewing group, with the two products at the same service level:

| Product | Duration | US target price | Introductory offer |
|---|---|---|---|
| online.truelavender.truckload.monthly | 1 month | $4.99 | 1 month free for eligible Apple accounts |
| online.truelavender.truckload.annual | 1 year | $49.99 | None |

Use Apple's price selection. StoreKit displayPrice is authoritative, including
local currency. Trial eligibility is Apple-controlled; signing in never initiates
a purchase. No subscription has been created or verified in App Store Connect
by this work. See Apple's introductory offer setup:
https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-introductory-offers-for-auto-renewable-subscriptions/

## Isolated sandbox build
The primary Info.plist retains subscriptions=false, and the new code accepts only
the explicitly sandbox-enabled setting, with server environment confirmed Sandbox.
A distinct Keychain service isolates the sandbox login. Local trip/document storage
is still device-local and is NOT partitioned by account: **use a clean test device
or simulator, not a phone containing live records**. Use a real Sandbox Apple
tester on a dedicated device for server verification; local Xcode StoreKit
receipts are not equivalent to Sandbox-signed transaction receipts.

1. Create/verify a separate Supabase staging project. Apply the subscription links
   migration there only and deploy the updated verify-apple-subscription function.
   Configure its server-side Apple credentials as described in NATIVE_APP_INTEGRATION.md,
   with APPLE_STORE_ENVIRONMENT=Sandbox and APPLE_SUBSCRIPTIONS_ENABLED=true.
   Do not copy production data, private keys, or the service role key into the app.
2. From the approved complete checkout (Node 22+, Xcode 27+), run:
   ```sh
   export TRUCKLOAD_STAGING_SUPABASE_URL='https://your-staging-ref.supabase.co'
   export TRUCKLOAD_STAGING_SUPABASE_PUBLISHABLE_KEY='sb_publishable_...'
   npm run ios:subscription:sandbox
   ```
   This makes a new ignored build/subscription-sandbox/ios project copy, with
   a sandbox-only feature flag and staging public configuration. It refuses the
   production URL and non-publishable key. No production deployment is performed.
3. Open build/subscription-sandbox/ios/App/App.xcodeproj. Run with automatic
   signing under True Lavender LLC on an isolated test device. Use email sign-in
   if Sign in with Apple has not been configured. Never submit this Sandbox-only
   copy as a public build. Do not install over real driver data.
4. Sign in with a disposable staging account. Verify monthly trial eligibility,
   ineligible monthly purchase, annual purchase, cancellation, pending/restored
   transactions, expiration/refunds, account mismatch, and unavailability.
   Test that the production environment response cannot trigger a purchase.

## Remaining public billing gates — not approved or complete
StoreKit catalogue and transaction verification do not by themselves constitute
a paid release. Before enabling production billing, finish account-isolated
storage and record migration, automatic sync, backend entitlement enforcement,
verified App Store Server Notifications V2 and reconciliation, and the paid-only
feature gate with expired-account read/export/delete access. Confirm Apple
sign-in/deletion and staging tests. On the website retain the free beta until
data recovery/transition is ready. Then obtain approval for production changes,
run signed release archive and Apple Organizer validation, and test via TestFlight.
Production billing remains deliberately disabled in this review candidate.

# Native iPhone integration — release candidate, not activated

Truckload's website and current beta remain unchanged in access behavior. Native haptics run after successful saves and tab changes; they do nothing on the website. The two native feature flags in App/Info.plist default to false. Do not change them in production until the following release gates pass.

## Sign in with Apple
- In the Apple Developer portal, enable Sign in with Apple for `online.truelavender.truckload`. In Xcode, add the Sign in with Apple capability to the App target (updates its entitlements and signing capability). Confirm the provisioning profile supports it.
- Configure the Supabase Apple provider for the native bundle identifier. The Swift bridge sends Apple's identity token with a securely generated SHA-256 nonce; Supabase verifies the token using the original nonce. No new email/password step for Apple customers. The session is stored in the device-only Keychain, not browser localStorage; signed-in identity is revalidated on startup.
- Verify private relay, returning Apple users, cancel, expired/revoked credentials, sign-out, network interruption, existing-account identity linking, and account-switch isolation on a real device. Before enabling, use an Apple-compliant button (official artwork/native equivalent) and complete in-app account deletion, including Apple's token revocation requirements.

## App Store Connect
Set up one auto-renewable subscription group and two products (these IDs are proposed; use these exact values or change the allowlist consistently):
- `online.truelavender.truckload.monthly`: USD $4.99/month, **one-month** introductory free trial for eligible customers. Apple calculates eligibility and dates; once accepted, it renews monthly unless cancelled.
- `online.truelavender.truckload.annual`: USD $49.99/year, explicit alternate; no introductory offer configured.
- Apple controls storefront prices, tax, eligibility and purchase confirmation. Verify local prices and ensure the annual plan has no trial. No purchase follows signup automatically. Complete subscription disclosures (duration, price, Terms of Use and Privacy Policy), review metadata, agreements, banking and tax setup before submitting.

## Supabase verification (staging only until tested)
Apply the new migration and deploy `verify-apple-subscription` to a separate staging project. The Edge Function imports Apple's official server library; test its Node compatibility in the deployed Edge runtime before release. Configure the following server-side secrets, never frontend settings or Git:
- `APPLE_SUBSCRIPTIONS_ENABLED` (default absent/disabled; set true only in staging after configuration)
- `APPLE_STORE_ENVIRONMENT` = Sandbox or Production (use separate deployments)
- `APPLE_APP_ID` (numeric App Store ID)
- `APPLE_IAP_PRIVATE_KEY`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` (App Store Connect in-app purchase API key)
- `APPLE_ROOT_CA_BASE64_JSON` (JSON array of base64 DER Apple root certificates from Apple's PKI site)
- Standard Supabase URL and service role key, already supplied to deployed Edge Functions.

The verification endpoint authenticates the caller, verifies Apple-signed transactions and Apple’s current subscription status, matches app-account token and product/environment, and records only an immutable original transaction/account link. Revoked, upgraded, expired and retry-only subscriptions do not grant active access. The native bridge finishes verified transactions only after the server acknowledges them; restore/relaunch/foreground reconciliation retry unfinished purchases. No client-generated entitlement or arbitrary access toggle.

Before production:
1. Exercise StoreKit sandbox on iPhone: eligible/ineligible trial, purchase cancellation, pending approval, refund/revocation, expiry, renewal, grace/retry, plan changes, restore, network outages, account mismatch, two devices. Confirm valid JWS verification and online Apple certificate revocation checks in deployed runtime.
2. Add and verify App Store Server Notifications V2, background reconciliation/transaction updates, backend rate limiting and monitoring. Server access policy must enforce entitlement on paid writes; connect the account record sync and subscription-access policy. The current beta does not have a live paywall yet.
3. Verify the same account can restore purchases while not accidentally claiming another account's records. Confirm existing records remain viewable/exportable/deletable for expired users, and account deletion is handled appropriately.
4. Add a branded onboarding/paywall with Apple-approved terms/screens, turn on native flags only in an appropriately signed test build, and test with TestFlight before production.

## Native welcome screen
The iPhone account screen presents Continue with Apple (only after the native capability is enabled) and Continue with email. Email expands a single code flow: existing verified email accounts sign in, new customers can create an account, and no password is required on iPhone. Both paths leave subscription selection separate; there is no purchase or upload merely from signing in. The existing website create/sign-in/reset-password flow remains available. An email used with Apple's private relay may be different from the customer's normal email; do not silently merge distinct accounts. Test existing/new email confirmations with the configured Supabase OTP templates, returning sign-in, Apple cancellation, and switching methods. The Apple-branded control remains a release gate before activating Apple sign-in.

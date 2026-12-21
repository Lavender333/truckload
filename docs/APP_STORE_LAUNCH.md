# Truckload iPhone launch — beta first

## Current build

- App name: Truckload; bundle identifier: `online.truelavender.truckload`.
- Team: True Lavender LLC (`24YM7QGF6R`); automatic signing configured.
- Existing iOS project uses Capacitor 7 with Swift Package Manager. Keep the existing bundle identifier and app container.
- Native icon: 1024 × 1024, no alpha. iOS deployment target 14.0; older runtimes still require testing.
- Current app includes calculator, saved estimates and final expenses, fuel and business records, document review, local storage and optional manual account backups. Billing, automatic sync and Apple/Google login remain out of the current build.

## 1. Prepare and run on iPhone

In a Mac terminal at the repository root:

```sh
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
npm ci
npm run ios:prepare
npm run ios:build:device
npm run ios:open
```

The device build command is an unsigned Release compilation check, not an installable or store-ready binary. GitHub CI runs it as well as an unsigned Simulator build.

In Xcode, choose True Lavender LLC under App → Signing & Capabilities, confirm automatic signing, and select the connected unlocked iPhone as the destination. Run (⌘R). Verify the existing data stays intact. If the device requests trust or Developer Mode, the owner must complete that on the phone. See [physical device QA](DEVICE_TEST_CHECKLIST.md).

## 2. Prepare TestFlight

1. Sign into [App Store Connect](https://appstoreconnect.apple.com/) as the authorized True Lavender developer. Locate the Truckload app record or create it if it does not exist, using the existing bundle ID. Verify any agreements or membership requirements.
2. Confirm the next unique App Store version/build number in App Store Connect before setting it in Xcode. Do not reuse an uploaded build number.
3. In Xcode choose Any iOS Device (arm64) and Product → Archive. Alternatively run `npm run ios:archive` on a Mac with working signing; it creates `build/Truckload.xcarchive`.
4. In Organizer select Distribute App → TestFlight Internal Only for an internal-only pilot (or the standard App Store Connect distribution option if this specific build will later be considered for public review). Validate and upload. No public release is created merely by uploading an archive.
5. After processing, create an internal TestFlight testing group; add the authorized tester. Install TestFlight on iPhone, open the invitation, and install Truckload. Test with disposable account data and documents, not customer records. Complete the physical QA checklist.

## 3. App Store listing and review

Prepare [draft listing metadata](APP_STORE_METADATA.md), screenshots captured from the actual device/simulator, age rating, privacy answers matching actual data collection and third-party requests, encryption/export-compliance answers, support URL, and reviewer contact/demo account. Review third-party SDK privacy manifests and required-reason APIs against the actual archive. Do not guess export compliance, privacy answers, or App Review outcomes.

The in-app account-deletion request must be tested through completion, including server records; Apple's account-deletion requirement applies even to a free account. Verify accessibility, offline operation, PDF/CSV import and export via iOS Files, and data retention on relaunch.

## 4. Paid public release gate

The beta is not the final paid app. Public launch will require an active subscription or eligible trial for all operational tools, including the calculator. Customers whose access expires can view/export existing records and manage their account. Transition the unrestricted website beta to a marketing/download page with a secure legacy data recovery path. Before submitting the paid version:

- Complete automatic secure per-account storage and sync with safe legacy record migration and document handling.
- Implement Sign in with Apple, optional Google/email sign-in, secure session persistence and sign-out isolation.
- Configure the approved $4.99/month plan with a one-month introductory free trial that renews monthly unless canceled; $49.99/year is an explicit separate selection.
- Fetch actual StoreKit pricing/eligibility, verify Apple purchase entitlements server-side, provide restore and cancellation handling, and test sandbox transactions and expired subscriptions.
- Complete [subscription integration](SUBSCRIPTION_INTEGRATION.md) and [physical device QA](DEVICE_TEST_CHECKLIST.md).

Do not publish as a fully functional subscription app until these gates pass.

## December 21, 2026 verification

Xcode 26.3 is installed. 33 automated tests passed on the development workspace (including draft sync tests). Capacitor asset sync passed. The fresh unsigned Release build was attempted; this session could not access Xcode's SwiftPM/Clang cache and simulator/device services, so compilation, signing, installation, archive and TestFlight upload are **not verified**. Signed device installation succeeded in the prior November session, not on the current build. No billing was activated, no app submitted for review.

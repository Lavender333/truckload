# Subscription sandbox — Xcode Cloud (internal testing only)

This isolated branch prepares the existing **Sandbox-only** purchase integration using the staging Supabase project. It does not enable real customer billing, change the production site or create a production-ready archive.

## First-time Xcode Cloud setup

1. In Xcode, open Truckload's App project, go to the Report navigator, select Cloud and choose Get Started. Use the True Lavender LLC Apple team and authorize access to the Truckload GitHub repository if requested.
2. Create an archive workflow with Xcode 27 or newer. Configure it to run **only** on branch `release/subscription-sandbox-cloud`. Choose the App scheme. Set the workflow to internal TestFlight testing only, not public App Store distribution. If the default workflow uses main, don't use it for this sandbox build.
3. Run the workflow on the sandbox branch. Its executable `ios/App/ci_scripts/ci_post_clone.sh` installs Node dependencies, runs tests, syncs Capacitor assets and sets the sandbox-only flags and staging configuration after tests pass.
4. Verify the generated build in TestFlight. Use an isolated test device and disposable staging account, never a device containing real trip data. Do not submit this sandbox build for App Review.
5. Capture an actual in-app screenshot showing each subscription offer; test the eligible one-month trial, standard monthly purchase, yearly purchase, restoration, cancellation, refunds and account isolation. Record outcomes, not just successful installation.

## Release requirements

The separately verified production implementation must enforce paid access and account isolation, secure account sync, Apple server notification verification, and reconciliation of renewals/refunds. Build a new production archive only after these checks pass. This branch is not intended to be merged into main without revising the sandbox-only safeguards.

Use App Store Connect > Subscriptions > each individual product > Review Information to upload the matching screenshots. Add the app version, membership group and both products to the same submission. Do not represent sandbox test purchase behavior as live billing.

# Physical iPhone QA and TestFlight evidence

**Status: NOT RUN.** Check boxes only after performing each test and recording iPhone model, iOS version, build number, tester and date.

- [ ] Install signed iOS build on physical iPhone.
- [ ] Open every tab; verify no clipped content and usable keyboard behavior.
- [ ] Calculate sample trip; verify costs and earnings independently.
- [ ] Save trip; force quit; reopen; verify persistence.
- [ ] Finalize trip and confirm weekly dashboard results.
- [ ] Import CSV and export CSV using iOS Files share/document handling.
- [ ] Attach PDF, JPEG and PNG rate confirmations; review OCR and rescan; delete document.
- [ ] Test first-run OCR with Wi-Fi, cellular, and offline.
- [ ] Verify local-data warning, low-storage failure and app reinstall data loss messaging.
- [ ] Verify VoiceOver, Dynamic Type, contrast, touch targets and reduced motion.
- [ ] Verify privacy/support links and any permission prompts.
- [ ] Verify subscription purchase, restore, cancel/expiration after StoreKit implementation.
- [ ] Verify account creation, password reset, logout, deletion and second-device sync after backend implementation.
- [ ] Capture authentic iPhone screenshots for required App Store display sizes.
- [ ] Upload signed archive to App Store Connect and record TestFlight build ID.
- [ ] Invite internal testers; record crashes and fix blocking bugs.

Release decision: BLOCKED until backend-dependent requirements and subscription tests pass.

## Customer experience acceptance — iPhone first

- [ ] In the current development beta, a new driver lands directly on Check numbers first without sign-up or a paywall. In the paid launch, the customer sees a brief value proposition, then signs in and explicitly confirms the trial or plan; no permanent free calculator or analytics prompt.
- [ ] Upload a rate confirmation or enter the essential load fields manually; optional fields are easy to find but do not block a quick estimate.
- [ ] Enter prices and miles with the numeric keyboard. An invalid field inside a collapsed section opens that section and can be corrected.
- [ ] Estimate shows Profit, Break-even or Loss in words as well as color; verify fuel defaults and lumper warning contrast.
- [ ] Tap Save this estimate twice rapidly: only one record is created for that estimate. View saved trips goes directly to Trips.
- [ ] Complete a trip later, check positive and loss results, and verify all saved data survives reopening.
- [ ] For the paid launch only: sign in with Apple without a separate password, securely stay signed in on relaunch, and sync records when online. Confirm an intentional sign-out hides the account's private records; existing guest records are never silently uploaded.
- [ ] For the paid launch only: start the eligible one-month trial explicitly; show the verified $4.99/month renewal price and cancellation terms. Annual billing ($49.99/year) is a separate choice. The entire app is unlocked during a verified active trial/subscription only. Sign-in alone does not start billing.
- [ ] For the paid launch only: restore a subscription and account records on another iPhone; verify cancel/expiration, account deletion, no loss of existing trip records, and no silent overwrite or duplicate uploads. Expired customers can view and export past records, but cannot calculate, scan, or create/edit trips. Test that the old website does not offer unrestricted free feature access after launch.

The first six checks apply to the current beta; the final three require native authentication, account sync and StoreKit implementation and cannot be marked complete yet.

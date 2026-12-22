# Truckload: usability redesign (approval required)

Base: GitHub main `05cb1f5fa062195810769c9d81024e7178697628` (approved optional customer address release).

## Changes for review
- Scan rate confirmation first; manual-entry shortcut and six core trip fields arranged in distinct Route and Load cards, matching the attached design direction.
- Target rate, optional load details, and expenses in closed sections; running estimated expense total appears when inputs are valid. Existing defaults and input validations preserved.
- Live estimated profit, profit per total mile, profit per day, total costs, target and break-even guidance. Clearing or invalidating an input removes stale estimates. Explicit estimate action focuses the result; Edit load returns to the form; saving remains manual and repeating the same estimate action does not duplicate trips.
- Existing five mobile tabs preserved; larger controls, numeric keyboards, and sticky estimate action with live amount, above the mobile tab bar.
- Account-only analytics, support, legal, backup; permanent account deletion last, only available when signed in, with checkbox and confirmation. No deletion processing logic or database records changed.
- Navy/amber palette, 12px corners, consistent spacing, loss/profit colors; separate light and dark result appearances. The target comparison uses net profit per total mile rather than gross rate.
- Simpler labels and a concise scan review notice. Original business decision disclaimer preserved.
- Removed the public driver counter from the customer UI, consistent with the earlier owner request. The existing backend public-stats endpoint is not changed by this patch; making the aggregate inaccessible through the API requires a separate reviewed backend change.

## Motion refinements
- Buttons scale to 97% on press with 100ms ease-out feedback.
- Expenses expand/collapse in 200ms with a plus/minus indicator; native details remain the fallback.
- A newly visible result fades and rises 12px in 250ms (not on every keystroke).
- The scan progress indicator is indeterminate when a reliable overall percentage is unavailable; progress text remains visible. Failed scans offer retry and manual entry, and the indicator stops.
- Successful saves show Saved ✓ for two seconds, then Estimate saved; duplicate saving stays disabled.
- The selected tab highlight moves in 150ms. Reduce Motion disables scaling, sliding, expanding, animated progress, and smooth scrolling while preserving status text, controls, and feedback.

## Verification
- `npm test`
- `npm run build:cloud`
- `CHROMIUM_PATH=/path/to/chromium node tests/usability-browser.cjs`
- `CHROMIUM_PATH=/path/to/chromium node tests/customer-address-browser.cjs`
- Browser tests run locally with network access blocked or synthetic responses; they do not use production accounts or change production data.
- Native iOS hardware, VoiceOver, real document OCR and real Supabase actions not exercised in this local review. Synthetic OCR failure, retry, progress, successful recovery, and reduced motion are exercised in the Chromium regression.

No remote push, deployment, production migration, or production record changes are included. Obtain approval before publishing.

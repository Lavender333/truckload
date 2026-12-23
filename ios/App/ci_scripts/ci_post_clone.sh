#!/usr/bin/env bash
# Xcode Cloud: internal TestFlight sandbox builds ONLY.
set -euo pipefail
readonly sandbox_branch='release/subscription-sandbox-cloud'
if [[ "${CI_BRANCH:-}" != "$sandbox_branch" ]]; then
  echo "Refusing to enable sandbox billing outside $sandbox_branch." >&2
  exit 1
fi
: "${CI_PRIMARY_REPOSITORY_PATH:?Xcode Cloud repository path is required}"
cd "$CI_PRIMARY_REPOSITORY_PATH"

# Prefer Node 22+ already provided by the cloud image. Install from Homebrew
# only when required; no administrator privileges or signing secrets.
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  brew install node@22
  export PATH="$(brew --prefix node@22)/bin:$PATH"
fi
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'
bash scripts/check-xcode.sh
npm ci --no-audit --no-fund

# These are public staging connection settings, NOT service-role credentials.
# Intentionally fixed to staging; the existing preparation script also refuses
# the production backend and enables only Sandbox transaction verification.
export TRUCKLOAD_STAGING_SUPABASE_URL='https://jhmggblarsgdtpyclzln.supabase.co'
export TRUCKLOAD_STAGING_SUPABASE_PUBLISHABLE_KEY='sb_publishable_SiZtFcjLreN0ylZfNTR0VA_UvqqoEJa'
npm run ios:subscription:sandbox

# Xcode Cloud builds the original workspace rather than the ignored test copy.
# Transfer only the two sandbox-specific generated files into that workspace.
app='ios/App/App'
test_app='build/subscription-sandbox/ios/App/App'
cp "$test_app/Info.plist" "$app/Info.plist"
cp "$test_app/public/cloud-config.js" "$app/public/cloud-config.js"

[[ "$(/usr/libexec/PlistBuddy -c 'Print :TruckloadSubscriptionsEnabled' "$app/Info.plist")" == true ]]
[[ "$(/usr/libexec/PlistBuddy -c 'Print :TruckloadSubscriptionSandboxOnly' "$app/Info.plist")" == true ]]
node --input-type=module -e '
  import fs from "node:fs"; import vm from "node:vm";
  const ctx={window:{}}; vm.runInNewContext(fs.readFileSync("ios/App/App/public/cloud-config.js","utf8"),ctx);
  const c=ctx.window.TRUCKLOAD_CLOUD;
  if(c.enabled!==true||c.url!==process.env.TRUCKLOAD_STAGING_SUPABASE_URL||c.publishableKey!==process.env.TRUCKLOAD_STAGING_SUPABASE_PUBLISHABLE_KEY) process.exit(1);
'
echo 'Prepared internal TestFlight sandbox build. Never submit this archive for public App Store review.'

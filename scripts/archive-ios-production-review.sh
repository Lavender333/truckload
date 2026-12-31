#!/usr/bin/env bash
# Produce a production-capable candidate for TestFlight; do not upload or submit.
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/check-xcode.sh
: "${TRUCKLOAD_BUILD_NUMBER:?Set the next unused App Store Connect build number.}"
[[ "$TRUCKLOAD_BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]] || exit 1
workspace="$PWD/build/production-subscription-$TRUCKLOAD_BUILD_NUMBER"
archive="$PWD/build/Truckload-Production-$TRUCKLOAD_BUILD_NUMBER.xcarchive"
[[ ! -e "$workspace" && ! -e "$archive" ]] || { echo "Choose an unused build number."; exit 1; }
npm ci --no-audit --no-fund
npm run ios:prepare
mkdir -p "$workspace"
cp -R ios "$workspace/ios"
app="$workspace/ios/App/App"
# Use the approved road-sign artwork from the immutable Build 5 commit.
git fetch origin release/build-5-production-billing-review
icon="$app/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
git show 4d61d18e3af3b40b8a7026b5d93c83fcc3e9ffca:ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png > "$icon"
[[ "$(git hash-object "$icon")" == 364ed75081843492e2b8d954f5b86c353ddaa71d ]]
/usr/libexec/PlistBuddy -c 'Set :TruckloadSubscriptionsEnabled true' "$app/Info.plist"
/usr/libexec/PlistBuddy -c 'Set :TruckloadSubscriptionSandboxOnly false' "$app/Info.plist"
node --input-type=module - "$app/public/cloud-config.js" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import vm from 'node:vm';
const path=process.argv[2],context={window:{}};
vm.runInNewContext(readFileSync(path,'utf8'),context);
const config=context.window.TRUCKLOAD_CLOUD;
if(config?.url!=='https://wxaghlxbiglxaqnbtjky.supabase.co'||!/^sb_publishable_[-A-Za-z0-9_]+$/.test(config.publishableKey))throw Error('Expected production backend and public key only.');
writeFileSync(path,'window.TRUCKLOAD_CLOUD = '+JSON.stringify({...config,billingMode:'Production'})+';\n');
JS
xcodebuild -project "$workspace/ios/App/App.xcodeproj" -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  CURRENT_PROJECT_VERSION="$TRUCKLOAD_BUILD_NUMBER" DEVELOPMENT_TEAM=24YM7QGF6R \
  CODE_SIGN_STYLE=Automatic archive
bash scripts/validate-ios-archive.sh "$archive" --paid-review
echo "Production-capable candidate: $archive"
echo 'Local validation only. TestFlight purchase, restoration, refunds and cancellation must pass before public submission.'

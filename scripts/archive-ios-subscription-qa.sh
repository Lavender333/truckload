#!/usr/bin/env bash
# Signed internal TestFlight QA only. Never upload this archive for App Review.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname -s)" == Darwin ]] || { echo 'An authorized Mac with Xcode is required.' >&2; exit 1; }
bash scripts/check-xcode.sh
: "${TRUCKLOAD_BUILD_NUMBER:?Set the next unused build number.}"
[[ "$TRUCKLOAD_BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid build number.' >&2; exit 1; }
# These values are public staging connection settings, not server credentials.
export TRUCKLOAD_STAGING_SUPABASE_URL='https://jhmggblarsgdtpyclzln.supabase.co'
export TRUCKLOAD_STAGING_SUPABASE_PUBLISHABLE_KEY='sb_publishable_SiZtFcjLreN0ylZfNTR0VA_UvqqoEJa'
archive="$PWD/build/Truckload-QA-${TRUCKLOAD_BUILD_NUMBER}.xcarchive"
[[ ! -e "$archive" && ! -e build/subscription-sandbox ]] || { echo 'Use a clean checkout or move the previous QA archive and sandbox copy aside.' >&2; exit 1; }
npm ci --no-audit --no-fund
npm run ios:subscription:sandbox
project="$PWD/build/subscription-sandbox/ios/App/App.xcodeproj"
xcodebuild -project "$project" -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  CURRENT_PROJECT_VERSION="$TRUCKLOAD_BUILD_NUMBER" DEVELOPMENT_TEAM=24YM7QGF6R \
  CODE_SIGN_STYLE=Automatic -allowProvisioningUpdates archive
app="$archive/Products/Applications/App.app"
[[ -f "$app/Info.plist" && -f "$app/public/index.html" ]]
get() { /usr/libexec/PlistBuddy -c "Print :$1" "$app/Info.plist"; }
[[ "$(get CFBundleIdentifier)" == 'online.truelavender.truckload' ]]
[[ "$(get CFBundleVersion)" == "$TRUCKLOAD_BUILD_NUMBER" ]]
[[ "$(get DTPlatformName)" == iphoneos ]]
bash scripts/check-ios-archive-versions.sh "$(get DTSDKName)" "$(get MinimumOSVersion)"
node scripts/check-subscription-qa-config.mjs "$app/public/cloud-config.js" "$(get TruckloadSubscriptionsEnabled)" "$(get TruckloadSubscriptionSandboxOnly)"
[[ -f "$app/$(get CFBundleExecutable)" ]]
codesign --verify --deep --strict --verbose=2 "$app"
grep -qx 'TeamIdentifier=24YM7QGF6R' <<< "$(codesign -dv --verbose=4 "$app" 2>&1)"
echo "Signed QA archive locally validated: $archive"
echo 'Internal TestFlight only. Validate in Xcode Organizer; no upload occurred. Never submit this QA archive to App Review.'

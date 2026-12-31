#!/usr/bin/env bash
# Local validation only. Apple Organizer validation remains a separate step.
set -euo pipefail
archive="${1:?Provide the .xcarchive path}"
app="$archive/Products/Applications/App.app"
[[ -d "$app" && -f "$app/Info.plist" ]] || { echo 'Missing app in archive' >&2; exit 1; }
get() { /usr/libexec/PlistBuddy -c "Print :$1" "$app/Info.plist"; }
[[ "$(get CFBundleIdentifier)" == 'online.truelavender.truckload' ]]
bash "$(dirname "$0")/check-ios-archive-versions.sh" "$(get DTSDKName)" "$(get MinimumOSVersion)"
[[ "$(get DTPlatformName)" == iphoneos ]]
if [[ "${2:-}" == "--paid-review" ]]; then
  [[ "$(get TruckloadSubscriptionsEnabled)" == true && "$(get TruckloadSubscriptionSandboxOnly)" == false ]]
  grep -Fq '"billingMode":"Production"' "$app/public/cloud-config.js"
  [[ -f "$app/public/account-workspace.js" && -f "$app/public/account-sync.js" ]]
else
  [[ "$(get TruckloadSubscriptionsEnabled)" == false ]]
fi
installer="$(get CFBundleExecutable)"
[[ -f "$app/$installer" && -f "$app/public/index.html" ]]
codesign --verify --deep --strict --verbose=2 "$app"
details="$(codesign -dv --verbose=4 "$app" 2>&1)"
grep -qx 'TeamIdentifier=24YM7QGF6R' <<< "$details"
# Apple may sign an archive with a development identity before Organizer distribution;
# do not mistake that for an exported App Store distribution package.
grep -q '^Authority=' <<< "$details"
echo "Signed archive locally validated (bundle, SDK, minimum iOS, web assets, signature, team)."
echo 'Distribution signing and Apple server validation must be verified in Organizer.'


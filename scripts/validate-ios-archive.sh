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
if [[ "${2:-}" == --paid-review ]]; then
  [[ "$(get TruckloadSubscriptionsEnabled)" == true && "$(get TruckloadSubscriptionSandboxOnly)" == false ]]
  node --input-type=module - "$app/public/cloud-config.js" <<'JS'
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context={window:{}};
vm.runInNewContext(readFileSync(process.argv[2],'utf8'),context);
const c=context.window.TRUCKLOAD_CLOUD;
if(c?.billingMode!=='Production'||c.url!=='https://wxaghlxbiglxaqnbtjky.supabase.co'||!/^sb_publishable_[-A-Za-z0-9_]+$/.test(c.publishableKey))throw Error('Expected production config');
JS
  [[ -f "$app/public/paid-boot.js" ]]
else
  [[ "$(get TruckloadSubscriptionsEnabled)" == false ]] || { echo "Subscription-enabled archive requires explicit paid review validation." >&2; exit 1; }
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

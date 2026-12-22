#!/usr/bin/env bash
# Run on the authorized Mac. No upload, secret export, or production changes.
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/check-xcode.sh
: "${TRUCKLOAD_BUILD_NUMBER:?Set the next unused build number from App Store Connect.}"
[[ "$TRUCKLOAD_BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid build number' >&2; exit 1; }
npm ci --no-audit --no-fund
npm test
npm run build:cloud
npm run ios:sync
archive="$PWD/build/Truckload-${TRUCKLOAD_BUILD_NUMBER}.xcarchive"
[[ ! -e "$archive" ]] || { echo 'Archive already exists; choose an unused build number.' >&2; exit 1; }
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  CURRENT_PROJECT_VERSION="$TRUCKLOAD_BUILD_NUMBER" DEVELOPMENT_TEAM=24YM7QGF6R \
  CODE_SIGN_STYLE=Automatic archive
bash scripts/validate-ios-archive.sh "$archive"
echo "Archive available: $archive"
echo 'Next: Xcode Organizer > Validate App (requires Apple account access). No upload performed.'

#!/usr/bin/env bash
set -euo pipefail
if ! command -v xcodebuild >/dev/null; then
  echo 'Xcode is required. Run this on a Mac with Xcode 26 or later.' >&2
  exit 1
fi
version=$(xcodebuild -version | awk '/^Xcode / {print $2}')
device_sdk=$(xcodebuild -version -sdk iphoneos SDKVersion)
simulator_sdk=$(xcodebuild -version -sdk iphonesimulator SDKVersion)
for value in "$version" "$device_sdk" "$simulator_sdk"; do
  if [[ ! "$value" =~ ^[0-9]+([.][0-9]+)*$ ]] || (( ${value%%.*} < 26 )); then
    echo "Xcode and both iOS SDKs must be version 26 or later; found $value." >&2
    exit 1
  fi
done
printf 'Xcode %s; iPhoneOS SDK %s; simulator SDK %s\n' "$version" "$device_sdk" "$simulator_sdk"

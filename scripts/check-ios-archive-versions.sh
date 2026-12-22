#!/usr/bin/env bash
# Validate the actual compiled iOS metadata, not just the selected Xcode.
set -euo pipefail
sdk="${1:?Supply DTSDKName}"
minimum="${2:?Supply MinimumOSVersion}"
if [[ ! "$sdk" =~ ^iphoneos([1-9][0-9]*)([.][0-9]+)*$ ]] || (( ${BASH_REMATCH[1]} < 27 )); then
  echo "iPhoneOS SDK 27 or later required; found $sdk." >&2
  exit 1
fi
if [[ ! "$minimum" =~ ^([1-9][0-9]*)([.][0-9]+)*$ ]] || (( ${BASH_REMATCH[1]} < 15 )); then
  echo "Minimum iOS 15 or later required; found $minimum." >&2
  exit 1
fi
printf 'Archive SDK %s; minimum iOS %s\n' "$sdk" "$minimum"

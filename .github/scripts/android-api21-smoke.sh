#!/usr/bin/env bash
set -euo pipefail

readonly APP_ID="com.aistudio.mungilengine.kxqmzv"
readonly ACTIVITY_COMPONENT="${APP_ID}/com.example.MainActivity"

echo "ADB device inventory:"
adb devices -l
timeout 180 adb wait-for-device

echo "Waiting for Android boot completion:"
booted=false
for attempt in $(seq 1 60); do
  state="$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
  echo "boot-check attempt=$attempt state=$state"
  if [[ "$state" == "1" ]]; then
    booted=true
    break
  fi
  sleep 5
done
if [[ "$booted" != true ]]; then
  adb shell getprop ro.build.version.sdk || true
  adb logcat -d -t 3000 | tail -n 300 || true
  echo "API 21 emulator did not finish booting." >&2
  exit 1
fi

sdk="$(adb shell getprop ro.build.version.sdk | tr -d '\r')"
echo "Running Android API $sdk"
test "$sdk" = "21"

launch_and_check() {
  local label="$1"
  local log_file="$RUNNER_TEMP/mungil-engine-${label}-api21-logcat.txt"
  local start_output activity_dump process_list

  echo "Starting ${label} activity without waiting for first-frame timing:"
  adb logcat -c
  start_output="$(timeout 30 adb shell am start -n "$ACTIVITY_COMPONENT" 2>&1)" || {
    echo "$start_output"
    adb logcat -d -t 5000 | tail -n 400 || true
    echo "${label} activity manager start command failed." >&2
    return 1
  }
  echo "$start_output"
  sleep 12

  adb logcat -d -t 5000 > "$log_file"
  if grep -E "FATAL EXCEPTION|NoClassDefFoundError|VerifyError|Unable to start activity|Process: ${APP_ID}" "$log_file"; then
    echo "${label} APK emitted a fatal or class-linkage error on API 21." >&2
    tail -n 300 "$log_file" || true
    return 1
  fi

  process_list="$(adb shell ps)"
  if ! grep -F "$APP_ID" <<<"$process_list"; then
    echo "Application process ${APP_ID} was not present after ${label} launch." >&2
    tail -n 300 "$log_file" || true
    return 1
  fi

  activity_dump="$(adb shell dumpsys activity activities 2>&1)"
  if ! grep -F "com.example.MainActivity" <<<"$activity_dump"; then
    echo "MainActivity was not present in the API 21 activity task state." >&2
    tail -n 300 "$log_file" || true
    return 1
  fi

  echo "${label} APK process and MainActivity are active on API 21."
}

timeout 240 adb install -r app/build/outputs/apk/debug/app-debug.apk
launch_and_check "debug"

release_unsigned="app/build/outputs/apk/release/app-release-unsigned.apk"
release_smoke="$RUNNER_TEMP/mungil-engine-release-api21-smoke.apk"
"$ANDROID_HOME/build-tools/36.0.0/apksigner" sign \
  --ks "$HOME/.android/debug.keystore" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --ks-key-alias androiddebugkey \
  --out "$release_smoke" "$release_unsigned"
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --verbose "$release_smoke"
adb shell am force-stop "$APP_ID"
adb uninstall "$APP_ID"
timeout 240 adb install "$release_smoke"
launch_and_check "minified-release"

echo "Android API 21 debug and minified-release install/launch smoke tests passed."

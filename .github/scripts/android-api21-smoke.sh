#!/usr/bin/env bash
set -euo pipefail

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

timeout 240 adb install -r app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
timeout 90 adb shell am start -W -n com.aistudio.mungilengine.kxqmzv/com.example.MainActivity
sleep 8
if adb logcat -d -t 4000 | grep -E "FATAL EXCEPTION|NoClassDefFoundError|VerifyError|Unable to start activity"; then
  echo "Debug APK failed during Android 5.0 launch." >&2
  exit 1
fi

release_unsigned="app/build/outputs/apk/release/app-release-unsigned.apk"
release_smoke="$RUNNER_TEMP/mungil-engine-release-api21-smoke.apk"
"$ANDROID_HOME/build-tools/36.0.0/apksigner" sign \
  --ks "$HOME/.android/debug.keystore" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --ks-key-alias androiddebugkey \
  --out "$release_smoke" "$release_unsigned"
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --verbose "$release_smoke"
adb shell am force-stop com.aistudio.mungilengine.kxqmzv
timeout 240 adb install -r "$release_smoke"
adb logcat -c
timeout 90 adb shell am start -W -n com.aistudio.mungilengine.kxqmzv/com.example.MainActivity
sleep 8
if adb logcat -d -t 4000 | grep -E "FATAL EXCEPTION|NoClassDefFoundError|VerifyError|Unable to start activity"; then
  echo "Minified release APK failed during Android 5.0 launch." >&2
  exit 1
fi
echo "Android API 21 debug and minified-release install/launch smoke tests passed."

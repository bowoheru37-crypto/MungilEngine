# MUNGIL native Android validation

## Toolchain contract

The current native project declares Android Gradle Plugin 9.1.1, Kotlin 2.2.21, compile/target SDK 36 and JDK 17. AGP 9.1 requires Gradle 9.3.1 or newer. The CI job pins this toolchain rather than relying on a developer machine's globally installed Gradle.

The repository currently does not include a Gradle Wrapper. CI therefore installs the exact Gradle version directly. A checked-in wrapper (scripts plus verified wrapper JAR and distribution checksum) should be added in a separate controlled change.

## Required checks

- `gradle :app:testDebugUnitTest --no-daemon`
- `gradle :app:assembleDebug --no-daemon`
- Install and smoke-test the APK on a physical Android device.
- Verify import/export, lifecycle autosave, local AI queue cancellation, low-memory behavior, background/foreground transitions and touch controls.

## Compatibility note

The native app currently declares minSdk 24. This supports Android 7.0 and later, not Android 5.0. Do not lower minSdk without auditing every AndroidX/Compose dependency and testing the resulting APK. The itel A70 running Android 13 is within the current minimum API range.

## Performance note

Use Baseline Profiles and Macrobenchmark only after the app has stable startup/user journeys and repeatable measurements. Measure cold/warm startup, scrolling, frame pacing, memory and thermal behavior on real low-entry hardware. Emulator measurements are not substitutes for physical-device results.

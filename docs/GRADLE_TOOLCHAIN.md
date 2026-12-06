# Gradle Toolchain Policy

**Updated:** 6 December 2026  
**Repository:** MungilEngine  
**Scope:** Android build and Kotlin/Java CodeQL compilation

## Selected versions

| Component | Version | Policy |
|---|---:|---|
| Gradle | 9.9.3 | Latest stable release verified on 6 December 2026; pinned in CI |
| Android Gradle Plugin | 9.1.1 | Kept unchanged in this Gradle-only upgrade |
| Kotlin Gradle Plugin | 2.2.21 | Kept unchanged; Compose and serialization plugins share this version |
| JDK | 17 (Temurin) | Explicit CI runtime and Java source/target compatibility |
| Android SDK | compile/target 36 | Existing project target; do not change as part of Gradle upgrade |
| Minimum Android | API 24 | Existing compatibility floor |

## Compatibility rationale

- The official AGP 9.1.1 release notes declare Gradle 9.3.1 as the minimum/default version and JDK 17 as the minimum JDK.
- Gradle 9.9.3 is the latest stable Gradle release identified on the official Gradle release page at the update date. Gradle snapshots/nightlies are deliberately excluded.
- This change raises the Gradle distribution while leaving AGP, Kotlin, JDK, SDK levels, dependencies and app behavior unchanged. This isolates compatibility risk.
- Gradle's published distribution checksum for 9.9.3 is:

  `4f2135b741f272acc88c168a52202a0a63fceee0cd61ee753da79694cd2b1e4b`

## CI contract

Both Android CI and the Kotlin/Java CodeQL manual build use `gradle/actions/setup-gradle@v6` with the same explicit Gradle version. Each job prints `gradle --version` before invoking tasks.

Required Android validation:

- `:app:testDebugUnitTest`
- `:app:assembleDebug`
- `:app:assembleRelease`
- `:app:connectedDebugAndroidTest` on API 36 emulator
- Kotlin/Java CodeQL manual compilation
- Dependency Review and repository security/static-analysis workflows

The Web/TypeScript test matrix remains Node.js 22 and 24. External deployment quota errors are not source-build evidence.

## Wrapper status

The default branch did not contain `gradlew`, `gradlew.bat`, or `gradle/wrapper/gradle-wrapper.jar) at the time of this update. CI therefore provisions a pinned Gradle distribution through setup-gradle instead of claiming to use a wrapper.

A future wrapper adoption must commit the official wrapper scripts and JAR, verify the JAR provenance/checksum, set `distributionSha256Sum`, and test both Unix and Windows invocation. Do not add an incomplete wrapper or a fabricated binary.

## Performance and reliability policy

- Keep parallel execution and build caching enabled where currently configured.
- Do not enable configuration cache until AGP/Kotlin plugin diagnostics and all CI tasks prove compatibility.
- Do not lower heap limits or increase worker concurrency without measuring peak memory on CI and constrained developer machines.
- Record cold/warm build duration, cache hits, peak memory, APK size and warning counts before claiming performance gains.
- Avoid dynamic plugin/dependency versions. Version changes must be deliberate and reviewed.
- Keep build logic minimal; do not add convention plugins or extra Gradle modules without demonstrated duplication or maintenance cost.

## Rollback

If exact-head Android or CodeQL tasks fail due to Gradle 9.9.3 compatibility, revert only the pinned Gradle version to the last verified 9.3.1 while preserving the CI version assertion and failure evidence. Do not change AGP/Kotlin/SDK versions in the same rollback unless a separate root cause proves they are involved.

## Official references

- Gradle releases: https://gradle.org/releases/
- Gradle 9.9.3 release notes: https://docs.gradle.org/9.9.3/release-notes.html
- AGP 9.1.1 release notes: https://developer.android.com/build/releases/agp-9-1-0-release-notes
- AGP/Gradle compatibility table: https://developer.android.com/build/releases/about-agp
- Gradle setup action: https://github.com/gradle/actions

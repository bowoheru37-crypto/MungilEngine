# Getting Started

## Prerequisites

Use the versions pinned or required by the repository rather than installing arbitrary latest toolchains.

- Node.js 24.x for the current JavaScript/TypeScript toolchain.
- Bun for frozen dependency installation and repository scripts.
- JDK 17 and Android SDK/tooling compatible with the checked-in Gradle wrapper for Android development.
- GCC or Clang and CMake for native portable-core work.
- Emscripten for the optional WebAssembly build.

## Clone and install

```sh
git clone https://github.com/bowoheru37-crypto/MungilEngine.git
cd MungilEngine
bun ci
```

## Run the Web Studio

```sh
bun run dev
```

Open the local URL printed by the development server.

## Run quality checks

```sh
bun run lint
bun run test
bun run build
bun run verify:no-zod
bun run verify:env
```

Use the scripts actually defined in the current `package.json`; some CI-only checks require additional toolchains or services.

## Build and test Android

```sh
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
```

For broader acceptance, follow [Development and Quality](../DEVELOPMENT_AND_QUALITY.md). API 21 emulator compatibility and API 36 GLES3 instrumentation cover different test scopes. API level alone does not guarantee GLES3 support.

## Build the portable core

```sh
cmake -S portable-core -B portable-core/build -DCMAKE_BUILD_TYPE=Debug
cmake --build portable-core/build --parallel
ctest --test-dir portable-core/build --output-on-failure
```

For WASM, activate Emscripten and follow [the portable-core WASM instructions](../../portable-core/README-WASM.md).

## Environment and secrets

- Start from [`.env.example`](../../.env.example).
- Never commit API keys, OAuth secrets, signing keys, access tokens or production credentials.
- Keep provider secrets server-side; browser bundles and Android APKs must not contain privileged credentials.
- A configured variable is not proof that a service is reachable or correctly authorized.

## First contribution

1. Read [Architecture](Architecture.md) and the relevant canonical contract.
2. Check the [live roadmap](../ROADMAP_AND_STATUS.md) and open issues/PRs.
3. Find the existing implementation owner before editing.
4. Add focused regression tests and update the canonical documentation owner.
5. Verify the exact PR head; distinguish passed, failed, skipped and inconclusive checks.

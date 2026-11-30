# Build and verification status

- Original HTML: preserved, checksum verified.
- Sidecar code: Node.js syntax checked.
- Runtime kernel facade: present and connected to MCP command routing.
- Hierarchy: cycle detection, parent-aware world transforms and bounded depth verified.
- Collision: OBB SAT, circle-vs-OBB, circle-vs-circle and parent transforms verified.
- Collision overlay: pointer lifecycle and idempotent teardown tested.
- Engine extension unit suite: pass (expanded Run 5 regression coverage).
- MCP protocol smoke: pass (10 tools; initialize, discovery, physics and world-transform query).
- Game inline JavaScript syntax: pass.
- Browser runtime: not run (no browser binary/runtime harness detected in this environment).
- Android toolchain: `gradle`, `adb`, `javac` and Android SDK were not available in PATH; no APK/AAB can be produced here.
- GitHub cloning: not completed; previous run recorded DNS failure. Do not interpret the research shortlist as 100 cloned/inspected repositories.
- Physical-device metrics: none measured.

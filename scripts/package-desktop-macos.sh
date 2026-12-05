#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# macOS Universal Package Builder for Mungil Engine (v7.1.0)
# Packages standalone .app bundle for Apple Silicon & Intel
# =============================================================================

APP_BUNDLE="build/dist/macos/MungilEngine.app"
CONTENTS_DIR="${APP_BUNDLE}/Contents"
MACOS_DIR="${CONTENTS_DIR}/MacOS"
RESOURCES_DIR="${CONTENTS_DIR}/Resources"
APP_PAYLOAD="${RESOURCES_DIR}/app"

mkdir -p "${MACOS_DIR}" "${APP_PAYLOAD}"

echo "🍏 Packaging Mungil Engine Desktop (macOS Universal)..."

if [ ! -d "dist" ]; then
    npm run build
fi

cp -r dist package.json server.ts public portable-core "${APP_PAYLOAD}/"
if [ -f "public/icons/mungil-512.png" ]; then
    cp "public/icons/mungil-512.png" "${RESOURCES_DIR}/mungil-engine.png"
fi

cat << 'EOF' > "${CONTENTS_DIR}/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key>
    <string>mungil-engine-macos</string>
    <key>CFBundleIdentifier</key>
    <string>com.mungil.engine.desktop</string>
    <key>CFBundleName</key>
    <string>MungilEngine</string>
    <key>CFBundleDisplayName</key>
    <string>Mungil Engine</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>7.1.0</string>
    <key>CFBundleVersion</key>
    <string>710</string>
    <key>LSMinimumSystemVersion</key>
    <string>12.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
</dict>
</plist>
EOF

cat << 'EOF' > "${MACOS_DIR}/mungil-engine-macos"
#!/usr/bin/env bash
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(dirname "$DIR")/Resources/app"

cd "$APP_DIR"
export NODE_ENV=production
export PORT="${PORT:-3000}"

if command -v node >/dev/null 2>&1; then
    (sleep 1 && open "http://localhost:${PORT}") &
    if command -v npx >/dev/null 2>&1; then
        exec npx --no-install tsx server.ts "$@"
    else
        exec node --experimental-strip-types server.ts "$@"
    fi
else
    osascript -e 'display alert "Node.js 20+ Required" message "Please install Node.js 20+ LTS to launch Mungil Engine Desktop on macOS." as critical'
    exit 1
fi
EOF

chmod +x "${MACOS_DIR}/mungil-engine-macos"

mkdir -p build/dist/macos-universal
cd build/dist/macos
tar -czf ../macos-universal/mungil-engine-macos-universal.tar.gz MungilEngine.app/
cd ../macos-universal
sha256sum mungil-engine-macos-universal.tar.gz > mungil-engine-macos-universal.tar.gz.sha256
cd ../../..

echo "✅ macOS Universal package created at build/dist/macos-universal/mungil-engine-macos-universal.tar.gz"

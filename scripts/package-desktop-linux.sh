#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Linux Desktop Package Builder for Mungil Engine (v7.1.0)
# Packages standalone Linux x64 bundle (Express + Vite Dist + Portable C99 Core)
# =============================================================================

DIST_DIR="build/dist/linux-x64"
mkdir -p "${DIST_DIR}/bin" "${DIST_DIR}/app" "${DIST_DIR}/share/applications" "${DIST_DIR}/share/icons/hicolor/512x512/apps"

echo "📦 Building and packaging Mungil Engine Desktop (Linux x64)..."

if [ ! -d "dist" ]; then
    npm run build
fi

cp -r dist package.json server.ts public portable-core "${DIST_DIR}/app/"
if [ -f "public/icons/mungil-512.png" ]; then
    cp "public/icons/mungil-512.png" "${DIST_DIR}/share/icons/hicolor/512x512/apps/mungil-engine.png"
fi

cat << 'EOF' > "${DIST_DIR}/bin/mungil-engine-linux"
#!/usr/bin/env bash
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(dirname "$SCRIPT_DIR")/app"

cd "$APP_DIR"
export NODE_ENV=production
export PORT="${PORT:-3000}"

if command -v node >/dev/null 2>&1; then
    echo "🎮 Starting Mungil Engine Studio on http://localhost:${PORT} ..."
    if command -v npx >/dev/null 2>&1; then
        exec npx --no-install tsx server.ts "$@"
    else
        exec node --experimental-strip-types server.ts "$@"
    fi
else
    echo "❌ Error: Node.js 20+ is required to run Mungil Engine Desktop on Linux."
    exit 1
fi
EOF

chmod +x "${DIST_DIR}/bin/mungil-engine-linux"

cat << 'EOF' > "${DIST_DIR}/share/applications/mungil-engine.desktop"
[Desktop Entry]
Name=Mungil Engine
Comment=Itel A70 Hardened 2D/2.5D/3D Game Engine & AI Forge Studio
Exec=mungil-engine-linux
Icon=mungil-engine
Terminal=false
Type=Application
Categories=Development;Game;IDE;
Keywords=game-engine;pixel-art;3d;isometric;mungil;
StartupNotify=true
EOF

cd build/dist
tar -czf mungil-engine-linux-x64.tar.gz linux-x64/
sha256sum mungil-engine-linux-x64.tar.gz > mungil-engine-linux-x64.tar.gz.sha256
cd ../..

echo "✅ Linux x64 package created at build/dist/mungil-engine-linux-x64.tar.gz"

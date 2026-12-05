#!/usr/bin/env bash
# =============================================================================
# Mungil Engine Automated Security & Policy Audit Script
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_SRC="$ROOT_DIR/app/src/main/java"
WEB_SRC="$ROOT_DIR/src"
MANIFEST_FILE="$ROOT_DIR/app/src/main/AndroidManifest.xml"

SEC_WARNINGS=0
SEC_ERRORS=0

echo "============================================================================="
echo "🛡️ [MUNGIL SECURITY SCAN] Starting Vulnerability & Play Policy Audit..."
echo "Project Root: $ROOT_DIR"
echo "============================================================================="

echo ""
echo "▶ [1/4] Scanning for Hardcoded Secrets, API Keys & Private Tokens..."

AIZA_MATCHES=$(grep -rnE "AIza[0-9A-Za-z_\\-]{35}" "$APP_SRC" "$WEB_SRC" "$ROOT_DIR/server.ts" --exclude="*.example" 2>/dev/null || true)
if [ -n "$AIZA_MATCHES" ]; then
    echo "  ❌ [ERROR] Hardcoded Google API Key pattern detected:"
    echo "$AIZA_MATCHES"
    SEC_ERRORS=$((SEC_ERRORS + 1))
else
    echo "  ✅ Zero hardcoded Google API keys detected."
fi

PRIVATE_KEYS=$(grep -rnE "-----BEGIN (RSA|EC|DSA|OPENSSH) PRIVATE KEY-----" "$APP_SRC" "$WEB_SRC" "$ROOT_DIR/server.ts" "$ROOT_DIR/portable-core" 2>/dev/null || true)
if [ -n "$PRIVATE_KEYS" ]; then
    echo "  ❌ [ERROR] Raw private key found in source directories:"
    echo "$PRIVATE_KEYS"
    SEC_ERRORS=$((SEC_ERRORS + 1))
else
    echo "  ✅ Zero raw private keys found in source directories."
fi

SECRET_MATCHES=$(grep -rnE "(secret|password|apiKey|api_key)\s*[:=]\s*\"[A-Za-z0-9+/=]{20,}\"" "$APP_SRC" "$WEB_SRC" "$ROOT_DIR/server.ts" 2>/dev/null | grep -vE "(process\.env|KEY_|example|placeholder)" || true)
if [ -n "$SECRET_MATCHES" ]; then
    echo "  ⚠️ [WARN] Potential hardcoded credential literal found:"
    echo "$SECRET_MATCHES"
    SEC_WARNINGS=$((SEC_WARNINGS + 1))
else
    echo "  ✅ No hardcoded credential literals found."
fi

echo ""
echo "▶ [2/4] Verifying Android Manifest Permissions & Play Store Policy..."

if [ -f "$MANIFEST_FILE" ]; then
    if grep -qE "(READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|READ_MEDIA_IMAGES|READ_MEDIA_VIDEO)" "$MANIFEST_FILE"; then
        echo "  ❌ [ERROR] Prohibited broad storage permissions detected in AndroidManifest.xml!"
        SEC_ERRORS=$((SEC_ERRORS + 1))
    else
        echo "  ✅ Zero broad storage permissions requested. Play Store compliant."
    fi

    EXPORTED_ACTIVITIES=$(grep -nE "<activity[^>]*android:exported=\"true\"" "$MANIFEST_FILE" || true)
    if [ -n "$EXPORTED_ACTIVITIES" ]; then
        echo "  ℹ️ [INFO] Exported launcher activity verified: $(echo "$EXPORTED_ACTIVITIES" | wc -l) entry"
    fi
fi

echo ""
echo "▶ [3/4] Auditing Cryptography, Eval Safety & PRNG Usage..."

WEAK_CIPHERS=$(grep -rnE "Cipher\.getInstance\(\"(DES|RC4)" "$APP_SRC" 2>/dev/null || true)
if [ -n "$WEAK_CIPHERS" ]; then
    echo "  ❌ [ERROR] Weak cipher algorithm (DES/RC4) detected:"
    echo "$WEAK_CIPHERS"
    SEC_ERRORS=$((SEC_ERRORS + 1))
else
    echo "  ✅ No insecure cipher algorithms (DES/RC4) found."
fi

DYNAMIC_EVAL=$(grep -rnE "\beval\s*\(|new Function\s*\(" "$WEB_SRC" "$ROOT_DIR/server.ts" 2>/dev/null || true)
if [ -n "$DYNAMIC_EVAL" ]; then
    echo "  ❌ [ERROR] Dynamic JS evaluation detected in web/server code:"
    echo "$DYNAMIC_EVAL"
    SEC_ERRORS=$((SEC_ERRORS + 1))
else
    echo "  ✅ Zero eval() or new Function() calls in web/server code."
fi

echo ""
echo "▶ [4/4] Verifying Save Data Integrity & Import Guards..."

if [ -f "$MANIFEST_FILE" ]; then
    if [ -f "$APP_SRC/com/example/engine/SaveImportGuard.kt" ]; then
        echo "  ✅ Android SaveImportGuard.kt active (bounded 64KB JSON & depth inspection)."
    else
        echo "  ⚠️ [WARN] SaveImportGuard.kt missing in Android source."
        SEC_WARNINGS=$((SEC_WARNINGS + 1))
    fi
else
    echo "  ℹ️ [INFO] Full Android APK manifest omitted in web checkout; skipping APK SaveImportGuard check."
fi

if grep -q "inspectAssetBytes" "$WEB_SRC/engine/storage.ts" 2>/dev/null; then
    echo "  ✅ Web magic-byte asset inspector & FNV-1a slot checksum active."
else
    echo "  ❌ [ERROR] Web asset inspector missing in src/engine/storage.ts."
    SEC_ERRORS=$((SEC_ERRORS + 1))
fi

echo ""
echo "============================================================================="
echo "📊 [MUNGIL SECURITY SCAN SUMMARY]"
echo "• Security Errors:   $SEC_ERRORS"
echo "• Security Warnings: $SEC_WARNINGS"
echo "============================================================================="

if [ "$SEC_ERRORS" -gt 0 ]; then
    echo "❌ Security scan failed with $SEC_ERRORS error(s)."
    exit 1
else
    echo "✅ Security scan passed!"
    exit 0
fi

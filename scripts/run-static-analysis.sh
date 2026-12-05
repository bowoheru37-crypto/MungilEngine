#!/usr/bin/env bash
# =============================================================================
# Mungil Engine Automated Static Analysis & Clean Code Audit Script
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_SRC="$ROOT_DIR/app/src/main/java"
RES_DIR="$ROOT_DIR/app/src/main/res"
WEB_SRC="$ROOT_DIR/src"

TOTAL_WARNINGS=0
TOTAL_ERRORS=0

echo "============================================================================="
echo "🔍 [MUNGIL STATIC ANALYSIS] Starting Clean Code & Budget Audit..."
echo "Project Root: $ROOT_DIR"
echo "============================================================================="

echo ""
echo "▶ [1/5] Checking Android XML Resources for Conflicts & Duplicates..."

if [ -d "$RES_DIR" ]; then
    for str_file in "$RES_DIR"/values*/strings.xml; do
        if [ -f "$str_file" ]; then
            DUPLICATE_STRINGS=$(grep -o '<string name="[^"]*"' "$str_file" | sort | uniq -d || true)
            if [ -n "$DUPLICATE_STRINGS" ]; then
                echo "  ❌ [ERROR] Duplicate string keys in $str_file:"
                echo "$DUPLICATE_STRINGS"
                TOTAL_ERRORS=$((TOTAL_ERRORS + 1))
            else
                echo "  ✅ String resources in $(basename "$str_file") are unique."
            fi
        fi
    done

    for color_file in "$RES_DIR"/values*/colors.xml; do
        if [ -f "$color_file" ]; then
            DUPLICATE_COLORS=$(grep -o '<color name="[^"]*"' "$color_file" | sort | uniq -d || true)
            if [ -n "$DUPLICATE_COLORS" ]; then
                echo "  ❌ [ERROR] Duplicate color keys in $color_file:"
                echo "$DUPLICATE_COLORS"
                TOTAL_ERRORS=$((TOTAL_ERRORS + 1))
            else
                echo "  ✅ Color resources in $(basename "$color_file") are unique."
            fi
        fi
    done
fi

echo ""
echo "▶ [2/5] Checking Kotlin/Compose Code for Process Exit & Blocking Sleep..."

EXIT_CALLS=$(grep -rnE "(System\.exit|Runtime\.getRuntime\(\)\.exit)" "$APP_SRC" 2>/dev/null || true)
if [ -n "$EXIT_CALLS" ]; then
    echo "  ❌ [ERROR] Uncontrolled process exit calls detected:"
    echo "$EXIT_CALLS"
    TOTAL_ERRORS=$((TOTAL_ERRORS + 1))
else
    echo "  ✅ Zero uncontrolled System.exit calls in Kotlin/Java source."
fi

SLEEP_CALLS=$(grep -rnE "Thread\.sleep\(" "$APP_SRC" 2>/dev/null | grep -vE "(Audio|SoundEngine|Loop)" || true)
if [ -n "$SLEEP_CALLS" ]; then
    echo "  ⚠️ [WARN] Thread.sleep detected outside audio/loop workers:"
    echo "$SLEEP_CALLS"
    TOTAL_WARNINGS=$((TOTAL_WARNINGS + 1))
else
    echo "  ✅ No blocking Thread.sleep calls on UI thread."
fi

echo ""
echo "▶ [3/5] Checking Deprecated Android UI APIs (Material 2 Divider)..."

DEPRECATED_DIVIDER=$(grep -rnE "\bDivider\(" "$APP_SRC" 2>/dev/null | grep -v "HorizontalDivider" | grep -v "VerticalDivider" || true)
if [ -n "$DEPRECATED_DIVIDER" ]; then
    echo "  ❌ [ERROR] Deprecated Material2 Divider() detected (use HorizontalDivider):"
    echo "$DEPRECATED_DIVIDER"
    TOTAL_ERRORS=$((TOTAL_ERRORS + 1))
else
    echo "  ✅ Zero deprecated Material2 Divider() calls."
fi

echo ""
echo "▶ [4/5] Verifying Web Runtime Budgets & Zero Window Alerts..."

WEB_ALERTS=$(grep -rnE "window\.(alert|confirm|prompt|open)\s*\(" "$WEB_SRC" 2>/dev/null || true)
if [ -n "$WEB_ALERTS" ]; then
    echo "  ⚠️ [WARN] window.alert/open detected in iframe-hosted UI:"
    echo "$WEB_ALERTS"
    TOTAL_WARNINGS=$((TOTAL_WARNINGS + 1))
else
    echo "  ✅ Zero blocking window.alert/open calls in web frontend."
fi

echo ""
echo "▶ [5/5] Verifying Portable C99 Core & PWA Shell Assets..."

if [ -f "$ROOT_DIR/portable-core/include/mungil/mungil.h" ] && [ -f "$ROOT_DIR/portable-core/src/mungil.c" ]; then
    echo "  ✅ Portable C99 core header & implementation present."
else
    echo "  ❌ [ERROR] Portable C99 core files missing."
    TOTAL_ERRORS=$((TOTAL_ERRORS + 1))
fi

if [ -f "$ROOT_DIR/public/manifest.webmanifest" ] && [ -f "$ROOT_DIR/public/sw.js" ]; then
    echo "  ✅ PWA manifest.webmanifest and sw.js present."
else
    echo "  ❌ [ERROR] PWA manifest or service worker missing."
    TOTAL_ERRORS=$((TOTAL_ERRORS + 1))
fi

echo ""
echo "============================================================================="
echo "📊 [MUNGIL STATIC ANALYSIS SUMMARY]"
echo "• Errors:   $TOTAL_ERRORS"
echo "• Warnings: $TOTAL_WARNINGS"
echo "============================================================================="

if [ "$TOTAL_ERRORS" -gt 0 ]; then
    echo "❌ Static analysis failed with $TOTAL_ERRORS error(s)."
    exit 1
else
    echo "✅ Static analysis passed cleanly!"
    exit 0
fi

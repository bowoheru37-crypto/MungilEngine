#!/usr/bin/env bash
set -euo pipefail

config="app/google-services.json"
if [[ -s "$config" ]]; then
  echo "Using provided Google Services configuration."
  exit 0
fi

mkdir -p app
cat > "$config" <<'JSON'
{
  "project_info": {
    "project_number": "000000000000",
    "project_id": "mungilengine-ci-placeholder",
    "storage_bucket": "mungilengine-ci-placeholder.appspot.com"
  },
  "client": [
    {
      "client_info": {
        "mobilesdk_app_id": "1:000000000000:android:0000000000000000",
        "android_client_info": {
          "package_name": "com.aistudio.mungilengine.kxqmzv"
        }
      },
      "api_key": [
        {
          "current_key": "AIzaSyDUMMY_CI_ONLY_NOT_A_REAL_KEY_0000000000000000"
        }
      ],
      "services": {
        "appinvite_service": {
          "other_platform_oauth_client": []
        }
      }
    }
  ],
  "configuration_version": "1"
}
JSON

echo "Generated placeholder-only Google Services configuration for CI; no production Firebase credential is used."

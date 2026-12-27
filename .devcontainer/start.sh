#!/usr/bin/env bash
# Starts the app every time the codespace starts.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "${CODESPACE_NAME:-}" ]; then
  export APP_URL="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
else
  export APP_URL="http://localhost:3000"
fi
nohup npm start > /tmp/fleet.log 2>&1 &
for _ in $(seq 60); do
  if curl -fsS http://localhost:3000/api/health > /dev/null 2>&1; then
    echo "Ready: $APP_URL"
    echo "Sign in with admin@demo.local, manager@demo.local or employee@demo.local. Password: demo-password-1"
    exit 0
  fi
  sleep 1
done
echo "The app did not start:"; tail -30 /tmp/fleet.log; exit 1

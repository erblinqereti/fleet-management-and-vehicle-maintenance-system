#!/usr/bin/env bash
# Prepares the demo once, when the codespace is created.
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --no-audit --no-fund
npm run db:migrate
DEMO_PASSWORD=demo-password-1 npm run db:seed-demo
npm run build

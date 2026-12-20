#!/usr/bin/env bash
set -euo pipefail

# One-command redeploy after pushing updates to Git
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "==> Pulling latest code..."
git pull --ff-only

echo "==> Installing dependencies & rebuilding frontend..."
npm ci
npm run build

echo "==> Restarting BeaconSAR..."
pm2 restart beaconsar --update-env
echo "==> Redeploy complete!"

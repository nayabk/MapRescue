#!/usr/bin/env bash
set -euo pipefail

# BeaconSAR one-command Ubuntu 24.04 setup for AWS Lightsail, AWS EC2, or GCP Compute Engine.
# Usage:
#   sudo bash deploy/setup-ubuntu.sh rescue.yourdomain.com

DOMAIN="${1:-}"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_USER="${SUDO_USER:-$USER}"

if [[ -z "$DOMAIN" ]]; then
  echo "Usage: sudo bash deploy/setup-ubuntu.sh <your-domain>"
  echo "Example: sudo bash deploy/setup-ubuntu.sh rescue.yourdomain.com"
  exit 1
fi

echo "==> Setting up BeaconSAR in $APP_DIR for https://$DOMAIN (user: $APP_USER)"

# 1. System packages + Node.js 24 (required for built-in node:sqlite)
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 24 ]]; then
  echo "==> Installing Node.js 24..."
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

echo "==> Node version: $(node -v)"

# 2. Install PM2 globally
if ! command -v pm2 >/dev/null 2>&1; then
  echo "==> Installing PM2..."
  npm install -g pm2
fi

# 3. Install Caddy for automatic Let's Encrypt HTTPS + unbuffered SSE
if ! command -v caddy >/dev/null 2>&1; then
  echo "==> Installing Caddy..."
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

# 4. Install npm dependencies and build frontend bundle
echo "==> Installing dependencies & building frontend..."
sudo -u "$APP_USER" bash -lc "cd '$APP_DIR' && npm ci && npm run build"

# 5. Prepare .env file if missing
ENV_FILE="$APP_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=3000
APP_BASE_URL=https://$DOMAIN
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
EOF
  chown "$APP_USER:$APP_USER" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "==> Created $ENV_FILE — remember to add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET!"
else
  echo "==> Existing $ENV_FILE found (leaving untouched)."
fi

# 6. Configure Caddy reverse proxy with SSE streaming support
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000 {
        flush_interval -1
    }
}
EOF

systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

# 7. Start or restart BeaconSAR under PM2 and persist across reboots
echo "==> Starting BeaconSAR with PM2..."
sudo -u "$APP_USER" bash -lc "
  cd '$APP_DIR'
  if pm2 describe beaconsar >/dev/null 2>&1; then
    pm2 restart beaconsar --update-env
  else
    pm2 start server/index.js --name beaconsar
  fi
  pm2 save
"

# Enable PM2 boot startup for APP_USER
env PATH="$PATH:/usr/bin:/usr/local/bin" pm2 startup systemd -u "$APP_USER" --hp "$(eval echo ~"$APP_USER")" >/dev/null 2>&1 || true

echo ""
echo "================================================================="
echo "BeaconSAR is deployed!"
echo "URL: https://$DOMAIN"
echo ""
echo "Next step (to enable live Google Sign-In):"
echo "  1. In Google Cloud Console -> Credentials -> OAuth 2.0 Client ID:"
echo "     Authorized JavaScript origin: https://$DOMAIN"
echo "     Authorized redirect URI:      https://$DOMAIN/api/auth/google/callback"
echo "  2. Edit $ENV_FILE and fill in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET"
echo "  3. Restart app: pm2 restart beaconsar --update-env"
echo "================================================================="

#!/usr/bin/env bash
# Expose Omarchy Character Studio through a Cloudflare Tunnel.
# IMPORTANT: Create a Cloudflare Access application for your hostname BEFORE running this,
# otherwise the studio (which has no built-in login) is publicly reachable.
#
# Usage:
#   ./tunnel.sh <hostname>          e.g. ./tunnel.sh characters.demiggwp.me
#   TUNNEL_NAME=my-tunnel ./tunnel.sh <hostname>
set -euo pipefail

HOSTNAME_ARG="${1:-}"
TUNNEL_NAME="${TUNNEL_NAME:-omarchy-studio}"
PORT="${PORT:-4177}"
CF_DIR="$HOME/.cloudflared"
CONFIG="$CF_DIR/omarchy-studio.yml"

if [ -z "$HOSTNAME_ARG" ]; then
  echo "Usage: ./tunnel.sh <hostname>   (e.g. ./tunnel.sh characters.demiggwp.me)"
  exit 1
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "[tunnel] cloudflared not found. Install it with: sudo pacman -S cloudflared"
  exit 1
fi

if [ ! -f "$CF_DIR/cert.pem" ]; then
  echo "[tunnel] Not logged in to Cloudflare yet. Opening browser login..."
  cloudflared tunnel login
fi

if ! cloudflared tunnel list 2>/dev/null | awk '{print $2}' | grep -qx "$TUNNEL_NAME"; then
  echo "[tunnel] Creating tunnel '$TUNNEL_NAME'..."
  cloudflared tunnel create "$TUNNEL_NAME"
fi

TUNNEL_ID="$(cloudflared tunnel list 2>/dev/null | awk -v n="$TUNNEL_NAME" '$2==n {print $1}')"
if [ -z "$TUNNEL_ID" ]; then
  echo "[tunnel] Could not determine tunnel ID for '$TUNNEL_NAME'."
  exit 1
fi

echo "[tunnel] Routing DNS $HOSTNAME_ARG -> $TUNNEL_NAME..."
cloudflared tunnel route dns "$TUNNEL_NAME" "$HOSTNAME_ARG" || true

cat > "$CONFIG" <<EOF
tunnel: $TUNNEL_ID
credentials-file: $CF_DIR/$TUNNEL_ID.json

ingress:
  - hostname: $HOSTNAME_ARG
    service: http://127.0.0.1:$PORT
  - service: http_status:404
EOF

echo "[tunnel] Wrote $CONFIG"
echo "[tunnel] Reminder: protect https://$HOSTNAME_ARG with Cloudflare Access (Zero Trust > Access > Applications)."
echo "[tunnel] Starting tunnel (Ctrl+C to stop)..."
exec cloudflared tunnel --config "$CONFIG" run "$TUNNEL_NAME"

#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [ ! -d "node_modules" ]; then
  echo "[omarchy-character-studio] Installing dependencies..."
  npm install
fi

if [ ! -d "dist/client" ] || [ ! -d "dist/server" ]; then
  echo "[omarchy-character-studio] Building production bundle..."
  npm run build
fi

PORT="${PORT:-4177}"
echo "[omarchy-character-studio] Starting on http://localhost:${PORT}"
PORT="$PORT" npm start

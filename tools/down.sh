#!/usr/bin/env bash
# Stop everything the supervisor is running.
# the socket lives in /run, which the container may have cleared
mkdir -p "$ROOT/.devsuper" 2>/dev/null
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONF="$ROOT/tools/supervisord.conf"
supervisorctl -c "$CONF" stop all 2>/dev/null || echo "  nothing was running"
supervisorctl -c "$CONF" shutdown 2>/dev/null
pkill -f "cloudflared tunnel --url" 2>/dev/null
echo "stopped"

#!/usr/bin/env bash
# Bring the whole Ferixas stack up, and print the addresses.
#
#   tools/up.sh          start (or restart) everything
#   tools/up.sh --build  rebuild both Next apps first, then start
#
# Safe to run repeatedly. It stops anything already supervised, clears stray
# processes on the ports, then hands everything to supervisord, which keeps the
# five processes alive from then on.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONF="$ROOT/tools/supervisord.conf"
SOCK="$ROOT/.devsuper/s.sock"
# /run is wiped with the container, so the socket directory cannot be assumed.
mkdir -p "$ROOT/.devsuper"

export PATH="/system/conda/node/nvm/versions/node/v22.23.5/bin:$PATH"
mkdir -p "$ROOT/.devsuper" "$ROOT/.devlogs"

BUILD=0
[ "${1:-}" = "--build" ] && BUILD=1

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

# ── stop whatever is already running ───────────────────────────────────────
if [ -S "$SOCK" ]; then
  say "Stopping the supervised stack"
  supervisorctl -c "$CONF" stop all >/dev/null 2>&1
  supervisorctl -c "$CONF" shutdown >/dev/null 2>&1
  sleep 2
fi

# Anything left holding the ports is from an older manual start and would make
# supervisord's own children fail to bind. Clear them by port, not by guesswork.
for port in 8010 3000 3001; do
  pids=$(ss -lptn "sport = :$port" 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u)
  for pid in $pids; do
    [ -n "$pid" ] && kill -9 "$pid" 2>/dev/null && echo "  freed port $port (pid $pid)"
  done
done
pkill -f "cloudflared tunnel --url" 2>/dev/null && echo "  stopped old tunnels"
# Old hostnames sit in these logs. Clearing them means the wait loop below cannot
# mistake yesterday's address for today's.
: > "$ROOT/.devlogs/tun-admin.log"
: > "$ROOT/.devlogs/tun-store.log"
sleep 1

# ── builds, only when asked or missing ─────────────────────────────────────
if [ "$BUILD" = "1" ]; then
  say "Building the shop"
  ( cd "$ROOT/FerixCommerce/WebPhase/marketplace" && npx next build ) | tail -3
  say "Building the console"
  ( cd "$ROOT/FerixCommerce/WebPhase/admin" && npx next build ) | tail -3
fi

for app in marketplace admin; do
  if [ ! -d "$ROOT/FerixCommerce/WebPhase/$app/.next" ]; then
    say "No build found for $app — building it now"
    ( cd "$ROOT/FerixCommerce/WebPhase/$app" && npx next build ) | tail -3
  fi
done

# ── start ──────────────────────────────────────────────────────────────────
say "Starting supervisord"
supervisord -c "$CONF" >/dev/null 2>&1
sleep 3

# Wait for the tunnels to publish a hostname. A new one each start — that is the
# one downside of the free quick tunnel, and the reason URLS.txt is rewritten.
say "Waiting for public addresses"
admin_url=""; store_url=""
for i in $(seq 1 40); do
  admin_url=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$ROOT/.devlogs/tun-admin.log" 2>/dev/null | tail -1)
  store_url=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$ROOT/.devlogs/tun-store.log" 2>/dev/null | tail -1)
  [ -n "$admin_url" ] && [ -n "$store_url" ] && break
  sleep 2
done

# Health, not hope.
# Give the three services a moment to bind before judging them.
for i in $(seq 1 20); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:8010/)" = "200" ] && break
  sleep 2
done
api_ok=$(curl -s -o /dev/null -w '%{http_code}' --max-time 6 http://127.0.0.1:8010/)
store_ok=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://127.0.0.1:3000/)
admin_ok=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://127.0.0.1:3001/)

{
  echo "Ferixas — addresses as of $(date -u '+%Y-%m-%d %H:%M UTC')"
  echo
  echo "  Console    ${admin_url:-<none yet — see .devlogs/tun-admin.log>}"
  echo "  Shop       ${store_url:-<none yet — see .devlogs/tun-store.log>}"
  echo
  echo "  Local API      http://127.0.0.1:8010   ($api_ok)"
  echo "  Local shop     http://127.0.0.1:3000   ($store_ok)"
  echo "  Local console  http://127.0.0.1:3001   ($admin_ok)"
  echo
  echo "These change when the tunnels restart. Re-run tools/up.sh to refresh."
} | tee "$ROOT/URLS.txt"

say "Done"
cat "$ROOT/URLS.txt"

#!/usr/bin/env bash
# What is running, and is it healthy.
# the socket lives in /run, which the container may have cleared
mkdir -p "$ROOT/.devsuper" 2>/dev/null
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONF="$ROOT/tools/supervisord.conf"
echo "── supervised processes ──────────────────────────────"
supervisorctl -c "$CONF" status 2>/dev/null || echo "  supervisord is not running — start it with tools/up.sh"
echo
echo "── local ports ──────────────────────────────────────"
for p in 8010 3000 3001; do
  printf "  %s  http://127.0.0.1:%s  %s\n" "$p" "$p" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:$p/ || echo 000)"
done
echo
echo "── current public addresses ─────────────────────────"
[ -f "$ROOT/URLS.txt" ] && sed -n '3,5p' "$ROOT/URLS.txt" || echo "  none recorded yet"

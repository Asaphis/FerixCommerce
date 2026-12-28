#!/usr/bin/env bash
# Launch one Next app, finding node for ourselves.
#
# supervisord starts children with a bare environment, and node here lives under a
# versioned path that changes when the runtime is rebuilt. Hard-coding it broke
# with "can't find command .../npx". So the directories are searched in order and
# the first real node wins.
#   tools/run-next.sh <app-dir> <port>
set -uo pipefail
APP="$1"; PORT="$2"

for d in /system/conda/node/nvm/versions/node/*/bin \
         /root/.config/Accio/external-tools/*/node/bin \
         /usr/local/bin /usr/bin; do
  if [ -x "$d/node" ]; then PATH="$d:$PATH"; break; fi
done

if ! command -v node >/dev/null 2>&1; then
  echo "run-next: no node found on this machine" >&2
  exit 127
fi

cd "$APP" || exit 1
# next's own entry point, rather than npx — one less moving part
exec node node_modules/next/dist/bin/next start -p "$PORT"

#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
# The archive carries its ARM64 runtime. A source checkout uses the system Node.
if [[ -x ../runtime/node ]]; then
  NODE_BIN=${NODE_BIN:-../runtime/node}
else
  NODE_BIN=${NODE_BIN:-node}
fi
exec "$NODE_BIN" device/terminal.mjs "$@"

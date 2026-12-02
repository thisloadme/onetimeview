#!/bin/sh
set -eu

if [ "${1:-}" = node ] && [ "${2:-}" = server.js ]; then
  clamd --config-file=/etc/clamav/clamd.conf &
  freshclam --daemon --foreground --config-file=/etc/clamav/freshclam.conf &
fi

exec "$@"

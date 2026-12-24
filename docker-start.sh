#!/bin/sh
set -eu

cert="${TLS_CERT_PATH:-}"
key="${TLS_KEY_PATH:-}"

if [ -n "$cert" ] || [ -n "$key" ]; then
  if [ ! -f "$cert" ] || [ ! -f "$key" ]; then
    echo "TLS_CERT_PATH and TLS_KEY_PATH must point to readable certificate files" >&2
    exit 1
  fi
  export TRUST_PROXY=1
  node /app/tls-proxy.mjs &
fi

exec node server.js

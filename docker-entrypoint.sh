#!/bin/sh
set -eu
mkdir -p /data/files /keys
chown -R app:app /data /keys
chmod 700 /data /data/files /keys
if [ -f /keys/master.key ]; then
  chmod 600 /keys/master.key
fi
if [ -n "${TLS_CERT_PATH:-}" ] || [ -n "${TLS_KEY_PATH:-}" ]; then
  if [ ! -f "${TLS_CERT_PATH:-}" ] || [ ! -f "${TLS_KEY_PATH:-}" ]; then
    echo "TLS_CERT_PATH and TLS_KEY_PATH must point to readable certificate files" >&2
    exit 1
  fi
  mkdir -p /tmp/tls
  cp "$TLS_CERT_PATH" /tmp/tls/cert.pem
  cp "$TLS_KEY_PATH" /tmp/tls/key.pem
  chown -R app:app /tmp/tls
  chmod 755 /tmp/tls
  chmod 644 /tmp/tls/cert.pem
  chmod 600 /tmp/tls/key.pem
  export TLS_CERT_PATH=/tmp/tls/cert.pem
  export TLS_KEY_PATH=/tmp/tls/key.pem
fi
exec gosu app "$@"

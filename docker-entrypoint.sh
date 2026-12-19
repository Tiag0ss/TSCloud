#!/bin/sh
set -eu
mkdir -p /data/files /keys
chown -R app:app /data /keys
chmod 700 /data /data/files /keys
if [ -f /keys/master.key ]; then
  chmod 600 /keys/master.key
fi
exec gosu app "$@"

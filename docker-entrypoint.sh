#!/bin/sh
set -eu
mkdir -p /data/files /keys
chown -R app:app /data /keys
exec gosu app "$@"

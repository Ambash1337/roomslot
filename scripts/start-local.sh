#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .next/standalone/.next
cp -R .next/static .next/standalone/.next/
cp -R public .next/standalone/
export DATABASE_PATH="$(node --env-file-if-exists=.env -p 'require("node:path").resolve(process.env.DATABASE_PATH || "data/roomslot.db")')"
export HOSTNAME=127.0.0.1
exec node --env-file-if-exists=.env .next/standalone/server.js

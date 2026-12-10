#!/bin/sh
set -eu
# Mount a persistent Railway volume at /pb_data and restore the existing
# database there before starting. These migrations extend the existing schema.
if [ ! -f /pb_data/data.db ] && [ -f /seed/data.db ]; then
  cp -a /seed/. /pb_data/
fi
if [ ! -f /pb_data/data.db ]; then
  echo 'Restore the existing PocketBase database to the /pb_data volume before starting.' >&2
  exit 1
fi
exec /app/pocketbase serve --http="0.0.0.0:${PORT:-8080}" \
  --dir=/pb_data --hooksDir=/app/pb_hooks \
  --migrationsDir=/app/pb_migrations --automigrate=false

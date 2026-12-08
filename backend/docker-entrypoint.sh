#!/bin/sh
set -e
# Apply database migrations before the API starts (SDD section 8).
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  alembic upgrade head
fi
exec "$@"

#!/usr/bin/env bash
# Runs the full `npm run check` and prints only a verdict plus the tail of the log on failure.
#   npm run check:full
set -uo pipefail
log="$(mktemp)"
if npm run check >"$log" 2>&1; then
  echo "check OK"
  rm -f "$log"
else
  echo "check FEILET – siste 40 linjer (full logg: $log):"
  tail -n 40 "$log"
  exit 1
fi

#!/usr/bin/env bash
# Serves the newest main (plus any open PRs) to Expo Go from one fixed worktree,
# always on port 8083, so the phone keeps using the same address.
#
#   npm run test:server              # main
#   npm run test:server -- 253 260   # main + PR 253 + PR 260
#   npm run test:server -- --no-start 253   # prepare the worktree only
set -euo pipefail

PORT=8083
start=1
prs=()
for arg in "$@"; do
  case "$arg" in
    --no-start) start=0 ;;
    *[!0-9]* | '') echo "Unknown argument: $arg (expected PR numbers)" >&2; exit 2 ;;
    *) prs+=("$arg") ;;
  esac
done

# The main checkout, also when run from another worktree.
root="$(dirname "$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)")"
tree="$root/.worktrees/phone"

git -C "$root" fetch -q origin main
[ -d "$tree" ] || git -C "$root" worktree add -q --detach "$tree" origin/main
if [ -n "$(git -C "$tree" status --porcelain)" ]; then
  echo "$tree has local changes; commit or remove them first." >&2
  exit 1
fi
# Stop older Expo servers for this repository only, before the files under them change.
stop_servers() {
  for pid in $(pgrep -f 'expo start' || true); do
    ps -o command= -p "$pid" | grep -qE '^([^ ]*/)?(node|npm|npx)( [^ ]+)* ([^ ]*/)?expo start( |$)' || continue
    cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' || true)"
    case "$cwd/" in
      "$root"/*) echo "Stopping Expo server $pid ($cwd)"; kill "$pid" 2>/dev/null || true ;;
    esac
  done
  for _ in $(seq 20); do
    lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1 || return 0
    sleep 0.5
  done
  echo "Port $PORT is still in use by another program." >&2
  exit 1
}
[ "$start" = 0 ] || stop_servers

git -C "$tree" checkout -q --detach origin/main
for pr in ${prs[@]+"${prs[@]}"}; do
  git -C "$tree" fetch -q origin "pull/$pr/head"
  if ! git -C "$tree" merge -q --no-edit FETCH_HEAD; then
    git -C "$tree" merge --abort
    echo "PR $pr conflicts with main or an earlier PR; nothing was started." >&2
    exit 1
  fi
done

env_file="$tree/apps/mobile/.env.local"
if [ ! -f "$env_file" ]; then
  echo "Missing $env_file (Supabase URL and anon key for the phone, see docs/OPERATIONS.md)." >&2
  exit 1
fi

# Install only when the lock file changed since the last install here.
lock="$(git -C "$tree" hash-object package-lock.json)"
stamp="$tree/node_modules/.stormfit-lock"
if [ "$(cat "$stamp" 2>/dev/null || true)" != "$lock" ]; then
  (cd "$tree" && npm ci)
  echo "$lock" >"$stamp"
fi

echo "Serving $(git -C "$tree" log -1 --format='%h %s')"
[ "$start" = 1 ] || exit 0

cd "$tree/apps/mobile"
exec npx expo start --lan --port $PORT --clear

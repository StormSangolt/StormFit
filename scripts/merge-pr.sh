#!/usr/bin/env bash
# Squash-merges a PR with an explicit message once CI is green, then waits for main.
#   npm run merge:pr -- 253 "fix(auth): sign out offline (#253)" "What and why"
#   npm run merge:pr -- --skip-main-ci 253 "..." "..."   # batch: skip waiting for CI on main
# Skipping is safe when the PR is 0 behind main and CI OK passed: the squash commit has the PR head's tree.
set -euo pipefail

skip_main_ci=''
if [ "${1:-}" = --skip-main-ci ]; then
  skip_main_ci=1
  shift
fi
if [ $# -ne 3 ] || [[ ! "$1" =~ ^[0-9]+$ ]] || [ -z "$2" ] || [ -z "$3" ]; then
  echo 'Usage: npm run merge:pr -- [--skip-main-ci] <PR> "<commit title>" "<commit message>"' >&2
  exit 2
fi
pr="$1" title="$2" message="$3"
if printf '%s\n%s\n' "$title" "$message" | grep -qiE 'co-authored-by|claude-session|claude code|claude\.ai/|anthropic'; then
  echo 'The commit title or message contains AI attribution.' >&2
  exit 2
fi

read -r base sha <<<"$(gh pr view "$pr" --json baseRefName,headRefOid --jq '"\(.baseRefName) \(.headRefOid)"')"
if [ "$base" != main ]; then
  echo "PR $pr targets $base, not main; not merging." >&2
  exit 1
fi
behind="$(gh api "repos/{owner}/{repo}/compare/main...$sha" --jq .behind_by)"
if [ "$behind" != 0 ]; then
  # Behind is fine only when main and the PR changed different files, and the PR has no migrations (AGENTS.md).
  rebase="run: gh pr update-branch $pr --rebase"
  if [ -n "$skip_main_ci" ]; then
    echo "PR $pr is $behind commits behind main, so CI on main must be checked; drop --skip-main-ci or $rebase" >&2
    exit 1
  fi
  # GitHub lists at most 300 files per comparison.
  files='if (.files | length) >= 300 then error("too many files to compare") else .files[] | .filename, (.previous_filename // empty) end'
  pr_files="$(gh api "repos/{owner}/{repo}/compare/main...$sha" --jq "$files" | sort -u)"
  main_files="$(gh api "repos/{owner}/{repo}/compare/$sha...main" --jq "$files" | sort -u)"
  if grep -qE '^(supabase/migrations|apps/mobile/drizzle)/' <<<"$pr_files"; then
    echo "PR $pr has migrations and is $behind commits behind main; $rebase" >&2
    exit 1
  fi
  shared="$(comm -12 <(printf '%s\n' "$pr_files") <(printf '%s\n' "$main_files"))"
  if [ -n "$shared" ]; then
    printf 'PR %s is %s commits behind main and both changed:\n%s\n%s\n' "$pr" "$behind" "$shared" "$rebase" >&2
    exit 1
  fi
fi
# Read all output first: with pipefail, `grep -q` closing the pipe early fails the pipeline.
checks="$(gh pr checks "$pr" || true)"
if ! grep -qE $'^CI OK\tpass' <<<"$checks"; then
  echo "CI OK has not passed on PR $pr; not merging." >&2
  exit 1
fi
# The sha makes GitHub refuse the merge if the branch changed after the check.
merged="$(gh api -X PUT "repos/{owner}/{repo}/pulls/$pr/merge" \
  -f merge_method=squash -f sha="$sha" -f commit_title="$title" -f commit_message="$message" --jq .sha)"
echo "Merged PR $pr as ${merged:0:7}"
if [ -n "$skip_main_ci" ]; then
  echo 'Not waiting for CI on main (--skip-main-ci)'
  exit 0
fi

run=''
for _ in $(seq 30); do
  run="$(gh run list --workflow ci.yml --branch main --commit "$merged" --limit 1 --json databaseId --jq '.[0].databaseId // empty')"
  [ -n "$run" ] && break
  sleep 2
done
if [ -z "$run" ]; then
  echo 'No CI run on main found yet; check it with: gh run list --branch main' >&2
  exit 1
fi
gh run watch "$run" --exit-status --interval 15 >/dev/null
echo 'CI on main passed'

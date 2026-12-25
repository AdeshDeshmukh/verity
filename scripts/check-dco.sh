#!/usr/bin/env bash
set -euo pipefail

base=${1:?Provide the base revision}
head=${2:?Provide the head revision}

# The first push to a branch has no previous tip.
if [[ $base == 0000000000000000000000000000000000000000 ]]; then
  base=refs/remotes/origin/main
fi

commits=$(git rev-list "$base..$head")
if [[ -z $commits ]]; then
  echo "No commits to check in $base..$head" >&2
  exit 1
fi

failed=0
while read -r commit; do
  author=$(git show -s --format='%an <%ae>' "$commit")
  signoffs=$(git show -s --format='%(trailers:key=Signed-off-by,valueonly)' "$commit")
  if ! grep -Fxq -- "$author" <<< "$signoffs"; then
    echo "Commit $commit needs a Signed-off-by trailer matching its author." >&2
    failed=1
  fi
done <<< "$commits"

exit "$failed"

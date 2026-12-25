#!/usr/bin/env bash
set -euo pipefail

checker="$(cd "$(dirname "$0")" && pwd)/check-dco.sh"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
git init -q "$repo"
cd "$repo"
git config user.name 'Test Author'
git config user.email 'author@example.com'

# Create synthetic histories without touching the contributor's branch.
tree=$(git mktree </dev/null)
author='Signed-off-by: Test Author <author@example.com>'
other='Signed-off-by: Other Person <other@example.com>'
base=$(git commit-tree "$tree" -m 'Baseline')
git update-ref refs/remotes/origin/main "$base"
valid=$(printf 'Signed\n\n%s\n%s\n' "$other" "$author" | git commit-tree "$tree" -p "$base")
unsigned=$(git commit-tree "$tree" -p "$base" -m 'Unsigned')
later=$(git commit-tree "$tree" -p "$unsigned" -m 'Signed tip' -m "$author")
wrong=$(git commit-tree "$tree" -p "$base" -m 'Wrong signer' -m "$other")
body=$(git commit-tree "$tree" -p "$base" -m 'Body only' -m "$author" -m 'More text')

expect_failure() {
  local output
  if output=$(bash "$checker" "$base" "$1" 2>&1) || [[ $output != *"$2"* ]]; then
    echo "Expected rejection containing '$2', got '$output'" >&2
    exit 1
  fi
}

bash "$checker" "$base" "$valid"
bash "$checker" 0000000000000000000000000000000000000000 "$valid"
expect_failure "$later" "$unsigned"
expect_failure "$wrong" "$wrong"
expect_failure "$body" "$body"
expect_failure "$base" 'No commits to check'
echo 'DCO checks passed.'

# Contributing to Verity

Keep each pull request focused on one change a reviewer can verify independently.

## Prepare the change

1. Start from `main` and use a short branch name such as `fix/date-cutoff` or `docs/setup`.
2. Give the commit and pull request a descriptive title, such as `fix: exclude midnight after the end date`.
3. Keep related tests with the implementation. Separate unrelated refactoring.

## Show what you verified

- For a bug fix, include the input, expected result and behavior before and after the change.
- For comparison logic, check individual scenario outcomes as well as the overall verdict.
- For storage changes, use a disposable test database. Verify that earlier snapshots still reopen.
- For visible changes, include screenshots and check keyboard navigation and narrow screens.

Use the [pull request template](.github/pull_request_template.md) to record the checks you ran and any limitations.

## Before submitting

Review the staged changes with `git diff --cached`. Keep local credentials, database files and build output out of the commit. Use synthetic examples in reports, screenshots and test fixtures.

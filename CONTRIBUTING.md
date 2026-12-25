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

## Sign off each commit

Read the [Developer Certificate of Origin](https://developercertificate.org/).
If you can certify your contribution, use `git commit -s` to add your
`Signed-off-by` line. It must match the commit author's name and email.
Keep the matching sign-off in the final message when squash merging.

Run `bash scripts/check-dco.sh origin/main HEAD` to check your branch locally.
The [CI workflow](.github/workflows/ci.yml) checks sign-offs on pull requests to `main`. It runs the Node.js 24 build, lint, test type checks and unit tests. It repeats the date checks in Los Angeles and Kolkata time zones.

## Run the acceptance checks

Follow the [local setup](README.md#run-locally) and [test commands](README.md#development-and-tests). Use a disposable MongoDB instance. The tests create and drop isolated databases. Keep `MONGODB_TEST_URI` separate from the application database.

The acceptance job runs `npm run test:coverage` with MongoDB and `npm run test:browser` with Chromium. Check the [verification notes](docs/testing.md#clean-installation) for the difference between coverage runs and distinct test counts.

## Before submitting

Review the staged changes with `git diff --cached`. Keep local credentials, database files and build output out of the commit. Use synthetic examples in reports, screenshots and test fixtures.

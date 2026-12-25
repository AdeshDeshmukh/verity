<h1 align="center">Verity</h1>

<p align="center">
  Compare two revisions, catch regressions and share the evidence in a pull request.
</p>

<p align="center">
  <a href=".github/workflows/ci.yml"><img alt="CI · GitHub Actions" src="docs/badges/ci.svg"></a>
  <a href="docs/testing.md"><img alt="Coverage · 85% minimum" src="docs/badges/coverage.svg"></a>
  <a href="LICENSE"><img alt="License · MIT" src="docs/badges/license.svg"></a>
</p>

<p align="center">
  <a href="#run-locally"><strong>Run locally</strong></a> ·
  <a href="docs/walkthrough.md">Screenshots</a> ·
  <a href="docs/example-verification.md">Example report</a> ·
  <a href="#how-it-works">Architecture</a> ·
  <a href="docs/api.md">API</a> ·
  <a href="#development-and-tests">Tests</a> ·
  <a href="#code0-development-experience">Code0 reviews</a>
</p>

<p align="center">
  <video controls playsinline preload="metadata" width="100%" poster="docs/demo-cover.jpg" src="docs/verity-demo.mp4" aria-label="Verity demo showing how the failure moves from S4 to S5">
    <a href="docs/verity-demo.mp4"><img src="docs/demo-cover.jpg" alt="Watch the Verity demo. Both revisions pass four checks, but the failure moves from S4 to S5."></a>
  </video>
</p>

<p align="center">
  <a href="docs/verity-demo.mp4"><strong>Watch the demo</strong> (1:02 · 1080p)</a> ·
  <a href="docs/verity-demo.md">Transcript</a> ·
  <a href="docs/verity-demo.en.srt">English captions</a>
</p>

**Would you merge a fix if the pass count stayed at 4/5?** In the demo, the patch restores a missing September record and accidentally lets October 1 through. Verity puts the two changed scenarios side by side so you can see exactly what happened.

| UTC | Original | Patch | Fix |
| --- | --- | --- | --- |
| **S4** · Sep 30, 15:00 | Fail | **Pass** | Pass |
| **S5** · Oct 1, 00:00 | Pass | **Fail** | Pass |
| **Passed** | **4/5** | **4/5** | **5/5** |

The filter should include all of September 30 and exclude October 1. The other three checks pass throughout. The fix uses `timestamp < startOfNextDay`. [Read the exported evidence for the incomplete fix](docs/example-verification.md).

## Run locally

Use Git, Node.js **22.18+ on the 22.x line or 24+**, npm with workspaces, MongoDB Community Server and a recent browser. The commands below use a POSIX shell.

**1. Install from the lockfile.** Copy the example configuration once on a fresh checkout.

```sh
git clone https://github.com/AdeshDeshmukh/verity.git
cd verity
npm ci
cp .env.example .env
```

**2. Start MongoDB.** Skip this step if it already runs on `127.0.0.1:27017`. Otherwise leave this terminal open.

```sh
mkdir -p .data
mongod --dbpath .data --bind_ip 127.0.0.1 --port 27017
```

**3. Start the app.** In a second terminal at the repository root, run the following command.

```sh
npm run dev
```

Open [Verity](http://127.0.0.1:5173/) or the URL Vite prints. Select **Explore demo → Changes only** to see S4 and S5. The [health check](http://127.0.0.1:4000/api/health) should return `{"status":"ok","database":"ready"}`.

<details>
<summary>Configuration, isolated databases and port conflicts</summary>

The [environment template](.env.example) sets `PORT=4000` for Express. Vite proxies `/api` to Express. `MONGODB_URI` points to `verity` and `MONGODB_TEST_URI` points to **a separate disposable** `verity_test`. Keep `.env` private. Tests need permission to create indexes and create and drop isolated databases.

To run a second copy, use a fresh data directory and unused ports. Match the MongoDB port in both URIs and the `mongod` command, keep the database names distinct and change `PORT` for the API. Check for shell variables overriding `.env`. [Clean installation record](docs/testing.md#clean-installation)

</details>

## Try the demo

Express runs three date filters against five synthetic records. The example draws on [GreedyBear PR #1678](https://github.com/GreedyBear-Project/GreedyBear/pull/1678). Verity supplies its own filters, including a deliberately incomplete fix.

<p align="center">
  <a href="docs/verity-demo.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/regression.png">
      <img width="872" src="docs/demo-preview.gif" alt="The dashboard highlights S4 and S5. Selecting Correct fix changes the candidate from four passing checks to five.">
    </picture>
  </a>
</p>

1. Choose **Explore demo**. Switch between **Original** and **Incomplete fix**. Select S4 or S5 in a chart or row to inspect the evidence. **Changes only** isolates the changed scenarios.
2. Choose **Replay fix** to walk through the September example, or select **Correct fix** directly. S5 stays excluded and the result becomes **Verified for recorded scenarios**.
3. Choose **Save snapshot** and **Open saved snapshot**. The saved review opens in a new tab. Use **Export Markdown** to preview the evidence and **Copy Markdown** to share it.
4. In the live demo, change the end date to October 1. Both runs pass 5/5, yet the original already passed the target. The verdict is **Original bug unconfirmed**. **Reset demo** restores September 30 and the incomplete fix.

The inspector stacks below the table on phones. Use Tab and Enter to inspect scenarios. The motion setting starts from the browser's reduced-motion preference. The footer toggle controls animations.

<details>
<summary>Compare the corrected result with a manual review</summary>

| Correct fix · 5/5 | Manual review · changed input |
| --- | --- |
| [![The correct filter excludes October 1 and passes all five scenarios.](docs/screenshots/correct-fix.png)](docs/screenshots/correct-fix.png) | [![A manual comparison needs review because the candidate used a different input.](docs/screenshots/manual-review.png)](docs/screenshots/manual-review.png) |

[Browse all 12 screenshots](docs/walkthrough.md)

</details>

## Record a real comparison

For your own project, run the checks yourself and record both outcomes. Verity compares your evidence locally. It never executes code from your repository.

1. Choose **New report**. Describe the problem, prerequisites and reproduction steps. Define 1–100 required scenarios, each with an input and expected output. Select the target that reproduces the bug, then choose **Create report**.
2. Under **Record verification**, enter distinct revisions, dataset, environment and steps. **Copy original conditions to candidate** also copies inputs, expectations and test references. Revision labels and observed results stay separate.
3. Enter each side's status and output. For a reproduced target failure, choose **Reproduced the reported symptom** and explain it. Use **Not recorded**, **Skipped** or **Blocked** when appropriate. **Exact value** checks type and value. **Contributor judgment** relies on the reported assessment.
4. If you edit or copy conditions over filled results, recheck the marked observations. Revision or shared setup changes affect that whole side. A scenario edit affects its own row. Repeating a copy leaves existing warnings in place. Confirm a rechecked result or change status to start a fresh observation.
5. Choose **Save verification**. Review the verdict, warnings and each revision's evidence. A changed input can leave a row inconclusive even when the candidate passed. Open **Reports** and select a report to revisit earlier verifications or record another pair.

[See a manual example](docs/walkthrough.md#review-a-manual-comparison) where both candidate checks pass but one uses the wrong input.

## How it works

[Data model](#data-model) · [Repository structure](#repository-structure) · [Request lifecycle](docs/architecture.md#preview-and-save) · [Verdict rules](docs/architecture.md#comparison-policy)

### Architecture

React keeps drafts in the browser. A single Express server validates requests with Zod and uses the same comparison engine for the UTC demo and manual submissions.

<a href="docs/diagrams/architecture.svg">
  <picture>
    <source media="(max-width: 700px)" srcset="docs/diagrams/architecture-mobile.svg">
    <img width="100%" src="docs/diagrams/architecture.svg" alt="React calls Express over HTTP. Express previews the demo in memory, saves snapshots to MongoDB and reads them back for review or export.">
  </picture>
</a>

- **Preview.** Express runs both demo revisions in memory. Changing the date, replaying the fix or resetting the demo makes no database writes.
- **Compare.** The engine matches required scenarios by ID and flags missing observations. Changes to inputs, expectations or the environment can make a passing result inconclusive. **Verified** requires the original bug to be reproduced and fixed, every required scenario to be preserved or resolved, and no comparison warnings.
- **Save.** Verity saves the report first, then the verification. The browser checks the returned evidence and acknowledges receipt. Retrying the same request with the same save key returns the original result. Changing the payload under that key returns HTTP 409.

### Data model

One report can have **zero or more verifications**. Express checks that the parent report exists before saving a verification. The highlighted fields show how the two MongoDB collections connect.

<a href="docs/diagrams/data-model.svg">
  <picture>
    <source media="(max-width: 700px)" srcset="docs/diagrams/data-model-mobile.svg">
    <img width="100%" src="docs/diagrams/data-model.svg" alt="Selected fields in reports and verifications. Each verification references reports._id through reportId and embeds a copy of the plan, both runs and the comparison.">
  </picture>
</a>

- **Plan.** Each scenario has an ID, test reference, input, expected value and assertion mode. `targetId` identifies the scenario that reproduces the reported bug.
- **Evidence.** The server assigns `manual` or `computed-demo` as the source. Each run records its revision, conditions, scenario definitions and observations.
- **History.** Reopening a verification or exporting Markdown reads the saved snapshot without rerunning the comparison. Later saves leave earlier evidence intact. Acknowledgement changes only recovery metadata.

[Lifecycle and verdict rules](docs/architecture.md) · [Indexes and retry behavior](docs/architecture.md#recovery) · [API examples and errors](docs/api.md)

## Repository structure

```text
verity/
├── .github/              CI workflow and pull request template
├── client/
│   ├── src/              React views, API client, styles and component tests
│   └── vite.config.ts    Development server and API proxy
├── server/
│   ├── src/              Express routes, comparison, storage and export
│   ├── test/             Unit, HTTP and MongoDB integration tests
│   └── browser/          Playwright workflows against the built app
├── scripts/              Commit sign-off check
├── docs/                 Design notes, API, test evidence, screenshots and demo
├── .env.example          Local and test database configuration
├── package.json          Workspace commands
└── package-lock.json     Pinned dependency tree for npm ci
```

| If you're reviewing… | Start with | Follow with |
| --- | --- | --- |
| A verdict | [Scenario comparison](server/src/compare.ts) | [Boundary cases](server/test/compare.test.ts) |
| A save or retry | [Client save flow](client/src/useSave.ts) → [Routes](server/src/report-routes.ts) → [Store](server/src/report-store.ts) | [MongoDB tests](server/test/verifications.integration.test.ts) |
| The interactive demo | [Dashboard](client/src/Dashboard.tsx) → [Demo state](client/src/Demo.tsx) → [UTC filters](server/src/demo.ts) | [Browser workflows](server/browser/review.mjs) |
| The exported report | [Markdown formatter](server/src/markdown.ts) | [Rendering tests](server/test/markdown.test.ts) |

## Development and tests

The [latest recorded clean run](docs/testing.md) passed **230 distinct tests**. The counts below include the history pagination work in [#26](https://github.com/AdeshDeshmukh/verity/issues/26).

| Suite | Passed | What it checks |
| --- | ---: | --- |
| React | 97 | Drafts, interrupted saves, pagination and the comparison UI |
| Server and HTTP | 89 | Evidence validation, verdicts, request limits and export |
| MongoDB | 39 | Concurrent saves, retries, immutable snapshots and history queries |
| Chromium | 5 | End-to-end workflows, keyboard navigation and narrow screens |

[CI](.github/workflows/ci.yml) checks DCO sign-offs, lint, types, builds, tests and date boundaries in Los Angeles and Kolkata. Both workspaces enforce **85% minimum coverage** for statements, branches, functions and lines. Coverage reruns existing tests. The [32 acceptance checks](docs/testing.md#phase-7-acceptance) overlap the suites above.

**Fast checks** run from the repository root after `npm ci` without MongoDB.

```sh
npm run lint
npm run typecheck:tests
npm test
npm run build
```

**Integration, coverage and browser checks** require a disposable MongoDB test database. If Chromium is missing, run `npx playwright install chromium` once or set `CHROMIUM_EXECUTABLE_PATH` to a compatible executable. The browser suite rebuilds the app and starts its own server.

```sh
npm run test:integration
npm run test:coverage
npm run test:browser
```

<details>
<summary>Technology stack and production build preview</summary>

| Tools | Role |
| --- | --- |
| React 19, TypeScript 5.9, Vite 7 | Forms, comparison views, shared types, local proxy and browser build |
| Node.js, Express 5, Zod 4 | HTTP routes, validation, demo execution and comparison |
| MongoDB, Mongoose 9, MongoDB Node.js driver 7 | Document storage, connection lifecycle and native collection operations |
| Vitest 4, React Testing Library, Supertest 7 | Component behavior, comparison rules and HTTP contracts |
| Playwright 1.66, Chromium, ESLint 10 | Browser workflows and static checks |

`npm run build` type-checks both workspaces and produces `client/dist` and `server/dist`. Stop the development servers, run `npm run start -w @verity/server` and, in a second terminal, `cd client && ../node_modules/.bin/vite preview`. Use the printed preview URL.

</details>

[Contributing and commit sign-off](CONTRIBUTING.md) · [Test evidence](docs/testing.md) · [Restart and export checks](docs/testing.md#reviewer-walkthrough)

## Limits and troubleshooting

- **Access.** Local setup is for one user and requires no sign-in. The [hosted setup](docs/vercel.md) uses a shared password for API access. Everyone with the password can view the same reports.
- **Scope.** Verity accepts contributor observations and runs the bundled demo only. Verification covers the recorded scenarios. Review exports for private details before sharing. There is no automatic redaction.
- **Input.** Reports and previews accept up to 256 KiB. Paired verifications accept 1 MiB. Use unique keys within each JSON object. Use **Text** for identifiers and literal digits. JSON preserves typed values such as `false` and `null` and rejects unsafe or lossy numbers. [Input limits](docs/api.md#validation-limits)
- **Connection.** If the API port is busy, change `PORT` and restart both processes. If MongoDB is unavailable, check its address, start the service, then choose **Retry connection** and **Retry loading**. The demo preview needs only Express.
- **Drafts.** Returning from the demo refreshes the report history and keeps the form open. Verity asks before leaving an edited form. Reload and tab-close prompts depend on the browser. Drafts stay in memory and can still be lost if the tab closes.
- **Long histories.** Use **Load more** for the next 25 reports or verifications. **Pending only** finds saves awaiting confirmation across the full history. [See the controls](docs/walkthrough.md#long-histories)
- **Interrupted save.** For **Save outcome unknown**, check history in a new tab before retrying the same inputs. For **Confirmation failed**, use **Retry confirmation** or **Confirm save** in history. Identical pending submissions can share one record. [Recovery details](docs/architecture.md#recovery)
- **Clipboard.** If copying fails, the preview text is selected for manual copying with Ctrl+C or ⌘C.

## Code0 development experience

Five CodeZero reviews in VS Code used Codex as the provider. The [development record](docs/code0.md) separates suggestions from subsequent implementation and independent checks.

| Review | CodeZero contribution | Verification and decision |
| --- | --- | --- |
| 1. Health | Identified a timeout reported as an offline API | A failing component test led to a distinct timeout state and a successful retry check. |
| 2. Verdicts | Found omitted S5 and contradictory exact results could pass | Reproduced both, then required a separate scenario plan and consistent outputs. |
| 3. Storage | Traced isolation, source labels and validation order | Real MongoDB and restart checks confirmed the behavior. Kept the design. |
| 4. React | Suggested distinct expected values and found stale navigation, precision and lost-reply issues | Form tests and dropped browser replies verified the fixes to input checks, navigation and save recovery. |
| 5. Recovery and export | Flagged confirmation races, a reserved BSON key and ambiguous Markdown | Database concurrency tests, rendered tables and Chromium checks verified the fixes and follow-up coverage. |

---

[Run locally](#run-locally) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

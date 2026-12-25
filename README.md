# Verity

[![CI · GitHub Actions](docs/badges/ci.svg)](.github/workflows/ci.yml) [![Coverage · 85% minimum](docs/badges/coverage.svg)](docs/testing.md#clean-installation) [![License · MIT](docs/badges/license.svg)](LICENSE)

**Both revisions pass 4 of 5 checks. Did the fix just move the bug?**

Verity compares two revisions scenario by scenario. See which failure disappeared, which check broke and why. Save the evidence locally and export a Markdown report for your pull request.

[Run locally](#run-locally) · [53-second demo (MP4)](docs/verity-demo.mp4) · [All 10 screenshots](docs/walkthrough.md) · [Example Markdown report](docs/example-verification.md)

[Architecture](#how-it-works) · [Data model](#data-model) · [Repository structure](#repository-structure) · [API](docs/api.md) · [Tests](#development-and-tests) · [Code0 reviews](#code0-development-experience)

![Both revisions pass 4 of 5 checks. S4 is resolved, but the candidate now includes October 1 at midnight and fails S5.](docs/screenshots/regression.png)

## Why four passes can hide a regression

Imagine asking for every record **through September 30, 2026 UTC**. The original filter stops at the start of the day. A patch moves the cutoff to the next midnight but includes that instant too.

| Scenario | Expected | Original | Incomplete fix | Correct fix |
| --- | --- | --- | --- | --- |
| S1–S3 · Sep 28 and 29 at noon, Sep 30 at midnight | Include | Include | Include | Include |
| S4 · Sep 30 at 15:00 | Include | **Exclude** | Include | Include |
| S5 · Oct 1 at 00:00 | Exclude | Exclude | **Include** | Exclude |
| **Passes** | | **4/5** | **4/5** | **5/5** |

The patch fixes S4 and breaks S5. A reviewer can ask for `timestamp < startOfNextDay` and keep both checks in the regression suite.

<details>
<summary>See the corrected filter and the manual review workflow</summary>

| Correct fix · 5/5 | Manual review · changed input |
| --- | --- |
| [![The correct filter excludes October 1 and passes all five scenarios.](docs/screenshots/correct-fix.png)](docs/screenshots/correct-fix.png) | [![A manual comparison needs review because the candidate used a different input.](docs/screenshots/manual-review.png)](docs/screenshots/manual-review.png) |

</details>

[GreedyBear PR #1678](https://github.com/GreedyBear-Project/GreedyBear/pull/1678) inspired the example. Verity runs its own three filters on five synthetic records. The incomplete fix is a teaching example. No upstream code runs here.

| To try Verity | Start here | Source of evidence |
| --- | --- | --- |
| Explore the date boundary | [Explore demo](#try-the-demo) | Express executes the bundled filters. |
| Review a fix in your project | [New report](#record-a-real-comparison) | You run the checks and record what each revision did. |

## Run locally

Use Git, **Node.js 22.18+ on the 22.x line or Node.js 24+**, npm with workspace support, MongoDB Community Server and a recent browser. The [clean installation](docs/testing.md#clean-installation) used Node.js 26.5.0, npm 11.17.0, MongoDB 8.2.1 and Chromium 152. Commands below use a POSIX shell.

```sh
git clone https://github.com/AdeshDeshmukh/verity.git
cd verity
npm ci
cp .env.example .env
```

Copy the template once on a fresh checkout. Keep an existing `.env` private. The [template](.env.example) sets the API `PORT` to `4000`, `MONGODB_URI` to the local `verity` database and `MONGODB_TEST_URI` to **a separate, disposable** `verity_test` database. Both default to loopback port 27017. Use a local test server that permits creating indexes and creating and dropping isolated databases.

For an isolated run alongside an existing workspace, choose an unused API port and use a new MongoDB data directory. Set the same unused MongoDB port in both URIs and in the command below. Keep the two database names distinct. Check that your shell has no exported values overriding `.env`.

If MongoDB already runs there, skip this step. Otherwise start it in its own terminal from the project root and leave it running.

```sh
mkdir -p .data
mongod --dbpath .data --bind_ip 127.0.0.1 --port 27017
```

In another terminal at the repository root, run **`npm run dev`**. Open [the workspace](http://127.0.0.1:5173/) or the URL Vite prints if that port is busy. Vite forwards `/api` to Express. The [health endpoint](http://127.0.0.1:4000/api/health) should return `{"status":"ok","database":"ready"}`.

## Try the demo

1. Choose **Explore demo**. Switch between **Original** and **Incomplete fix**. Select S4 or S5 in a chart or row to inspect the evidence. **Changes only** isolates the changed scenarios.
2. Choose **Replay fix** to walk through the September example, or select **Correct fix** directly. S5 stays excluded and the result becomes **Verified for recorded scenarios**.
3. Choose **Save snapshot** and **Open saved snapshot**. The saved review opens in a new tab. Use **Export Markdown** to preview the evidence and **Copy Markdown** to share it.
4. In the live demo, change the end date to October 1. Both runs pass 5/5, yet the original already passed the target. The verdict is **Original bug unconfirmed**. **Reset demo** restores September 30 and the incomplete fix.

The inspector stacks below the table on phones. Use Tab and Enter to inspect scenarios. The motion setting starts from the browser's reduced-motion preference. The footer toggle controls animations.

## Record a real comparison

1. Choose **New report**. Describe the problem, prerequisites and reproduction steps. Define 1–100 required scenarios, each with an input and expected output. Select the target that reproduces the bug, then choose **Create report**.
2. Under **Record verification**, enter distinct revisions, dataset, environment and steps. **Copy original conditions to candidate** also copies inputs, expectations and test references. Revision labels and observed results stay separate.
3. Enter each side's status and output. For a reproduced target failure, choose **Reproduced the reported symptom** and explain it. Use **Not recorded**, **Skipped** or **Blocked** when appropriate. **Exact value** checks type and value. **Contributor judgment** relies on the reported assessment.
4. If you edit or copy conditions over filled results, recheck the marked observations. Revision or shared setup changes affect that whole side. A scenario edit affects its own row. Repeating a copy leaves existing warnings in place. Confirm a rechecked result or change status to start a fresh observation.
5. Choose **Save verification**. Review the verdict, warnings and each revision's evidence. A changed input can leave a row inconclusive even when the candidate passed. Open **Reports** and select a report to revisit earlier verifications or record another pair.

[See a manual example](docs/walkthrough.md#review-a-manual-comparison) where both candidate checks pass but one uses the wrong input.

## How it works

### Architecture

React keeps drafts and the current selection in the browser. One Express process handles validation, comparison and persistence. Both workflows use the same comparison rules.

```mermaid
flowchart TB
    UI["React workspace"] --> Client["API client"]
    Client --> API["Express routes"]
    API --> Valid["Zod validation"]
    Valid --> Demo["UTC demo filters"]
    Demo --> Compare["Compare by scenario ID"]
    Valid -->|Manual runs| Compare
    Compare --> Preview["Preview in memory"]
    Valid -->|Create report| Store["Report and snapshot store"]
    Compare -->|Save snapshot| Store
    API -->|Reopen by ID| Store
    Store <--> DB[("MongoDB")]
    Store -->|Saved evidence| MD["Markdown export"]
    classDef browser fill:#e6e2fa,stroke:#8174ab,color:#272239
    classDef engine fill:#d7ebfb,stroke:#6191b1,color:#192f48
    classDef saved fill:#d3f3ea,stroke:#418879,color:#163f39
    class UI,Client browser
    class API,Valid,Demo,Compare,Preview engine
    class Store,DB,MD saved
```

**Preview** validates a date and variant, executes both runs in memory and returns the comparison. Replay and reset use previews without writing to MongoDB.

**Compare** matches each run to the report's required scenarios by ID. Changing an input, expectation or environment can invalidate a comparison even when the candidate passes. Missing observations stay visible. A **Verified** verdict requires a reproduced and resolved target with comparable, complete evidence across the required checks.

**Save** stores the report first, then a separate verification. The browser checks the returned evidence and confirms receipt. Reusing a save key with the same request retrieves the original result. Reusing it with different data returns HTTP 409.

[Follow the preview and save sequence](docs/architecture.md#preview-and-save) · [Trace the verdict decision](docs/architecture.md#comparison-policy)

### Data model

MongoDB stores two collections. A report defines the plan and can have zero or more verifications. The ER diagram shows selected fields. Express checks the parent report before saving a verification.

```mermaid
erDiagram
    direction LR
    reports ||--o{ verifications : "has snapshots"
    reports {
        ObjectId _id PK
        string mode
        string project
        string title
        string targetId
        array scenarios
        array steps
        date createdAt
    }
    verifications {
        ObjectId _id PK
        ObjectId reportId "references reports._id"
        string source
        object reportSnapshot
        object original
        object candidate
        object comparison
        date createdAt
    }
```

- **Plan.** Each embedded scenario has an ID, test reference, input, expected value and assertion mode. `targetId` identifies the reported bug.
- **Evidence.** Each run records its revision, conditions, scenario definitions and observations. The server assigns `manual` or `computed-demo` as the source.
- **History.** Each verification embeds a copy of the report, both runs and the comparison. Reopening or exporting uses that snapshot. Acknowledgement changes recovery metadata only. Later saves leave earlier evidence intact.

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

| Tools | Role |
| --- | --- |
| React 19, TypeScript 5.9, Vite 7 | Forms, comparison views, shared types, local proxy and browser build |
| Node.js, Express 5, Zod 4 | HTTP routes, validation, demo execution and comparison |
| MongoDB, Mongoose 9, MongoDB Node.js driver 7 | Document storage, connection lifecycle and native collection operations |
| Vitest 4, React Testing Library, Supertest 7 | Component behavior, comparison rules and HTTP contracts |
| Playwright 1.66, Chromium, ESLint 10 | Browser workflows and static checks |

Run these from the root after `npm ci`. The integration and browser suites require MongoDB. The browser suite starts its own server. If Chromium is absent, run `npx playwright install chromium` once or point `CHROMIUM_EXECUTABLE_PATH` at an existing compatible executable. For example, use `CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)" npm run test:browser` if `chromium` is on your PATH.

```sh
npm run lint
npm run typecheck:tests
npm test
npm run test:integration
npm run test:coverage
npm run build
node_modules/.bin/tsc --noEmit --module NodeNext --target es2022 --skipLibCheck --strict server/test/*.ts
npm run test:browser
```

`npm test` covers the client and server without MongoDB. `npm run build` type-checks both workspaces and produces `client/dist` and `server/dist`. The browser command repeats that build. To inspect the build locally, stop the development servers, run `npm run start -w @verity/server` and, in a second terminal, `cd client && ../node_modules/.bin/vite preview`. Use the printed preview URL.

| Regression suite | PR #20 baseline | What it checks |
| --- | ---: | --- |
| React | 91 | Drafts, interrupted saves, comparison views and export |
| Server and HTTP | 87 | Evidence, verdicts, validation and API responses |
| MongoDB | 34 | Concurrent saves, retries and immutable snapshots |
| Chromium | 3 | End-to-end workflows, keyboard controls and narrow screens |

[Verification record](docs/testing.md#clean-installation) · **215 distinct tests passed at the PR #20 baseline**. See the follow-up checks in the verification record. Coverage reruns the client and server suites, including MongoDB. [CI](.github/workflows/ci.yml) enforces an 85% minimum for statements, branches, functions and lines in each workspace. The [32 acceptance checks](docs/testing.md#phase-7-acceptance) overlap these tests and are counted separately.

[Coverage by workspace](docs/testing.md#coverage) · [Restart and export checks](docs/testing.md#reviewer-walkthrough)

See [Contributing](CONTRIBUTING.md) for the checks to run and how to sign off each commit.

## Limits and troubleshooting

- **Scope.** One local user, no sign-in or access controls. Verity accepts contributor observations and runs the bundled demo only. Verification covers the recorded scenarios. Review exports for private details before sharing. There is no automatic redaction.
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

[MIT license](LICENSE)

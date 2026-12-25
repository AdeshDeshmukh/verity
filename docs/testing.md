# Verification notes

[Back to Verity](../README.md)

## History pagination · issue #26

A clean copy with the pagination changes passed **230 distinct tests** on 26 December 2026. The run used Node.js 26.5.0, MongoDB 8.2.1 and Chromium 153.0.8010.12. It included 97 client, 89 server and HTTP, 39 MongoDB integration and 5 browser tests. The DCO checker tests, lint, strict test type checks, both builds and both time-zone reruns passed. Client and server line coverage reached 94.12% and 96.02%. All four metrics cleared 85% in both workspaces.

**Scale check.** Each collection held 2,000 synthetic records based on the September 30 demo and its incomplete fix. Each verification belonged to one report. The measurements compare uncompressed JSON response sizes against `299dc66`. Verification responses include the parent report. The document counts come from MongoDB execution statistics for the corresponding first-page sort and limit.

| History | Previous response | First page | Documents examined before → after |
| --- | ---: | ---: | ---: |
| Reports | 350,013 bytes | 4,454 bytes | 2,000 → 26 |
| Verifications | 407,445 bytes | 6,603 bytes | 2,000 → 26 |

The first page returns 25 summaries and checks one extra row for a continuation. These measurements describe payload size and query work. They do not measure end-to-end latency or index build time.

- [MongoDB regressions](../server/test/verifications.integration.test.ts) traverse two pages with tied timestamps, a newer insert between reads and a pending acknowledgement at the boundary. [HTTP tests](../server/test/report-errors.test.ts) reject invalid options before storage access.
- [React tests](../client/src/Workflow.test.tsx) retry a failed page, filter pending saves and ignore a delayed page after a refresh with an edited draft. [Chromium](../server/browser/review.mjs) checks both lists at 390 px, keyboard focus on the first added link and confirmation of a pending snapshot beyond page one.

## Clean installation

**215 distinct tests passed, with no failures or skips.** This local run used the application and lockfile from [`7f2052a`](https://github.com/AdeshDeshmukh/verity/commit/7f2052a802c7acb02d6cf2134106ea58c7b7f31e) with the documentation prepared for PR #20. The [earlier CI run](https://github.com/AdeshDeshmukh/verity/actions/runs/51823477537) belongs to PR #19.

The [setup instructions](../README.md#run-locally) were checked on macOS with Node.js 26.5.0, npm 11.17.0, MongoDB 8.2.1 and Chromium 152. The clean copy had no dependencies, configuration or build output. MongoDB used a temporary directory and loopback ports. Chromium was selected through `CHROMIUM_EXECUTABLE_PATH`.

| Check | Result |
| --- | --- |
| Install and build | `npm ci` installed 398 packages without warnings. npm reported zero vulnerabilities across 401 audited packages at install time. The dependency tree, lint, strict server test type checks and both production builds passed. |
| `npm test` | 91 React tests and 87 server and HTTP tests passed. |
| `npm run test:integration` | 34 tests passed against a real MongoDB instance. |
| `npm run test:browser` | 3 Chromium workflows passed, covering oversized submissions and retry, narrow layouts, keyboard scrolling, preview and save, calendar transitions and reduced motion. |
| Time zones | All 15 demo and preview tests passed again in both `America/Los_Angeles` and `Asia/Kolkata`. |
| Availability | Direct and proxied health checks returned 503 during an outage and 200 after MongoDB restarted. The same API process recovered. Invalid configuration and both shutdown paths were checked. |

### Coverage

`npm run test:coverage` repeated the 91 React and 121 server tests, including the 34 MongoDB tests. Each metric must reach 85% independently in each workspace. Browser workflows run separately.

| Workspace | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: |
| Client | 90.62% | 89.57% | 91.81% | 92.83% |
| Server | 94.67% | 95.12% | 94.69% | 95.69% |

### Workspace follow-up

The workspace branch adds two React tests for discard confirmation and recovery after a failed history refresh. A Chromium workflow saves a second snapshot for an open report and checks that the draft survives the return from the demo. The original clean-install counts above predate these checks.

### Reviewer walkthrough

A second clean copy used the example configuration with isolated ports and `npm run dev`. Chromium saved the incomplete fix, the correct fix and a manual verification across two reports. After restarting the application, database and browser, all three snapshots reopened from history. The saved responses and Markdown matched their pre-restart values.

All ten [API routes](api.md) were exercised. The [example export](example-verification.md) matched the live demo export after substituting the two generated IDs and trimming trailing whitespace. The local documentation check resolved relative links and heading anchors, rendered four Mermaid diagrams, decoded ten screenshots and checked the 53.44-second demo video through its final frame.

### Evidence follow-up

The evidence branch adds checks for independent report and paired verification limits, UTF-8 byte counts, duplicate JSON keys and recipe differences in saved reviews and exports. Boundary tests exercise both limits at minus one, exactly the limit and plus one byte. The browser test adds bytes in transit so the server-side 413 retry remains covered alongside local size checks.

## Historical results

The following counts describe earlier development runs. They are retained for traceability and are separate from the current suite.

### Dependency refresh

**25 December 2026 · Dependency refresh · 186 passed, zero failed, zero skipped.** The [setup instructions](../README.md#run-locally) use the root lockfile for both workspaces. The clean copy started without installed dependencies, build output or local configuration. Node.js 26.5.0, npm 11.17.0, MongoDB 8.2.1 and Chromium 153 were used on macOS with separate development and test databases.

| Check | Result |
| --- | --- |
| Dependency installation | `npm ci` installed 386 packages. npm checked 389 packages and reported zero vulnerabilities and no install warnings. `npm ls --all` completed without dependency errors. These observations apply to this lockfile and run date. |
| Static checks | ESLint 10.17.0, strict server test type checking and the client and server production builds passed. Client validation and timeout errors now preserve their causes with the same visible messages. |
| Automated suites | Vitest 4.1.12 ran 89 React, 61 server and 33 real MongoDB tests. Playwright ran all three Chromium workflows including the shared calendar transition and reduced motion. |
| Existing data | With Mongoose 9.13.6 and the MongoDB driver 7.9.1, the API reopened a copy of the earlier synthetic database. All three snapshots, their parent reports, history summaries and Markdown matched the pre-upgrade results. |

The root manifest records the install-script policy for npm versions that support it. It permits the pinned esbuild 0.28.2 postinstall and declines the optional fsevents install script. The locked tooling requires Node.js 22.18 or later on the 22.x line, or 24 and above. The minimum version was checked against package metadata. The suite ran on Node.js 26.5.0.

### Earlier clean installation

**25 December 2026 · 186 passed, zero failed, zero skipped.** A separate copy contained only the intended repository files. It started without `node_modules`, build output, a local database or `.env`. The [README setup](../README.md#run-locally) used `npm ci`, the example configuration, an isolated MongoDB process and separate development and test databases. The package download cache was available. This exercised a local release candidate before publication.

| Check | Result |
| --- | --- |
| Installation and build | 404 packages installed. ESLint, the strict server test type check and both production builds passed. |
| Automated suites | 89 React, 61 server, 33 real MongoDB and 3 Chromium tests passed. |
| Persistence | Saved the incomplete and correct fixes under one report and a manual verification under another. Restarted MongoDB, Express and Vite, then reopened all three snapshots from history in a new Chromium session. Stored evidence, verdicts and Markdown matched the pre-restart results. |
| Documentation | Exercised all ten HTTP routes and the documented examples. Rendered the architecture, entity relationship and sequence diagrams locally. |

The environment matched the [integrated run](#integrated-workspace) below. The earlier lockfile produced an ESLint 9.39.5 deprecation warning and install-script notices for esbuild and fsevents. A subsequent online install with that lockfile reported five dependency findings. The refresh above supersedes those results. The restart and documentation checks are separate from the automated test count.

## Integrated workspace

**25 December 2026 · 186 passed, zero failed, zero skipped.** This rerun used the existing working tree and installed dependencies after the dashboard and calendar transition were integrated. It did not repeat the clean installation or the entire [32-check acceptance matrix](#phase-7-acceptance). Earlier sections below are historical results.

Node.js 26.5.0, npm 11.17.0, MongoDB 8.2.1, Playwright 1.66.1 and Chromium 153.0.8010.12. The run used a separate local test database and the existing browser via `CHROMIUM_EXECUTABLE_PATH`. [Setup and commands](../README.md#development-and-tests)

| Check | Observed result |
| --- | --- |
| `npm run lint` | ESLint passed |
| Strict server test type check | Passed with `node_modules/.bin/tsc --noEmit --module NodeNext --target es2022 --skipLibCheck --strict server/test/*.ts` |
| `npm test` · client | 89 passed across five files. 44 workflow, 27 demo, 7 form-value, 7 API client and 4 health tests |
| `npm test` · server | 61 passed across five files. 35 comparison, 8 demo, 5 preview, 10 Markdown and 3 health tests |
| `npm run test:integration` | 33 passed. One real database smoke test and 32 report, snapshot, validation, concurrency and export cases |
| `npm run test:browser` | Client type check, Vite production build and server TypeScript build passed, followed by 3 Chromium workflows |

The [browser suite](../server/browser/review.mjs) serves the built app with Express on loopback. Each workflow creates a randomly named database and removes it afterward. The [integration suite](../server/test/verifications.integration.test.ts) uses separate random databases. The [smoke test](../server/test/mongodb.integration.test.ts) inserts and removes one identified record in the designated test database.

1. **Draft recovery and narrow evidence.** At 390 × 844 an oversized verification received 413 with no insert. A corrected retry created one snapshot. Repeated spaces remained visible, a long project name wrapped and the focused table scrolled by keyboard.
2. **Demo and history.** The workspace fit at widths 320, 390, 655, 743 and 1280. Enter selected a scenario. Filtering and replay left the database empty. Saving the corrected September fix created one report and one snapshot. The saved view reopened after reset with its evidence intact.
3. **Motion.** Chromium observed the shared calendar animation entering and leaving the comparison. Toggling motion off suppressed the next transition. The other dashboard workflow also checked the initial reduced-motion setting.

The [React workflow](../client/src/Workflow.test.tsx) and [demo tests](../client/src/Demo.test.tsx) cover stale replies, changed inputs, rejected saves and receipt retries. [Value entry](../client/src/form-values.test.ts) and [comparison tests](../server/test/compare.test.ts) guard precision and false verification. [Markdown tests](../server/test/markdown.test.ts) exercise both exact text and rendered cells.

### Documentation checks

Separate from the 186 tests, the [capture walkthrough](walkthrough.md) used the built app, real Express and disposable MongoDB data. Both September and both October preview combinations matched the [boundary table](#browser-journeys-and-limits). The two September snapshots had distinct IDs. The manual noon example showed **Needs review** after changing S2. The [sample export](example-verification.md) matched the earlier snapshot's preview and API response byte for byte.

A separate check exercised all ten [API routes](api.md), including both documented manual payloads and the demo preview fields. The architecture flowchart and lifecycle sequence rendered locally with Mermaid 11.12.0. The original silent recording used a separate run that saved the correct fix. All 1,336 frames of that earlier edit decoded. The [narrated demo](verity-demo.md) uses the same capture. These checks cover local Chromium and local Markdown tooling. They do not establish cross-browser compatibility, live GitHub rendering or a full accessibility audit.

## Earlier runs

## Local prerequisites

| Check | Observed result |
| --- | --- |
| Node.js and npm | Node.js 26.5.0 and npm 11.17.0 available |
| MongoDB | An isolated MongoDB 8.2.1 instance accepted a test insert. The read matched the original record. Deleting it left zero records. The temporary database was removed and the server stopped. |

The initial database check used the Node.js MongoDB driver directly.

## Phase 1 checks

| Check | Observed result |
| --- | --- |
| `npm test` | Six tests passed. Three cover the React network error, database outage and timeout with retry. Three cover Express readiness and error responses. |
| `npm run test:integration` | One test passed with local MongoDB 8.2.1 and a separate test database. The API reported readiness and the test created, read and removed its record. |
| Vite proxy and live Express | With MongoDB stopped, the proxy returned HTTP 503. Starting MongoDB returned HTTP 200 and ready status through the same API process. |
| `npm run lint` and `npm run build` | Both passed. |

The timeout test first failed with the original API-unavailable message. After the fix it passed by confirming the timeout message and a successful retry. The test triggers the abort directly rather than waiting five seconds. The live proxy check used HTTP requests. Browser walkthroughs are recorded in the later sections.

## Phase 2 checks

| Check | Observed result |
| --- | --- |
| Comparison engine | 28 tests passed. Two tests reproduced false verified verdicts before the fix and passed afterward. They cover S5 missing from both runs and a passing exact check with inconsistent output. Additional cases cover a contradictory failure, an explicit manual judgment, and both runs trying to change an exact check to manual. |
| Synthetic date-filter example | 8 tests passed. Results recompute when the date changes. Invalid calendar dates and unknown variants are rejected. |
| Existing React and API tests | All six passed on rerun. |
| Real MongoDB integration | One test passed. The same Express instance also returned 503 through Vite while MongoDB was offline and 200 after MongoDB started. |
| Build, lint and test type check | Passed. |

On September 30, 2026 in UTC, the original and incomplete fixes both pass 4 of 5 scenarios. The incomplete fix resolves S4 and regresses S5. The correct fix passes all five and preserves the original success on S5. This example runs Verity's bundled filters on synthetic data.

The comparator receives the required scenarios, their expected results and their assertion modes independently of both observations. Exact checks compare JSON values. A manual result records the contributor's judgment.

## Phase 3 checks

| Check | Observed result |
| --- | --- |
| `npm test` | All 42 existing React, API, comparison and demo tests passed. |
| `npm run test:integration` | Seven tests passed with real MongoDB 8.2.1, including six new route tests. They covered create/list/read, two independent snapshots, manual evidence with a required check omitted, validation with no writes, forged metadata, and malformed versus unknown IDs. |
| Live process restart | Created two demo snapshots through Vite and Express. After restarting Express, both returned the same JSON as when saved and both appeared on the report. The report list returned 503 when MongoDB was initially offline. |
| Build, lint and type checking | Client and server builds, lint, and a strict type check of the new integration test passed. |

The tests use temporary local services and isolated MongoDB data. Phase 3 verifies the API through HTTP. Phase 4 added the React report workflow.

## Phase 4 checks

| Check | Observed result |
| --- | --- |
| React workflow | Four new tests passed. They cover report creation and saved-review reload, retaining a report draft on API rejection, copying conditions without copying outcomes, retaining verification evidence on save failure, and displaying the server verdict and ordered comparison rows. |
| Full automated suite | All 46 React and server tests and all seven MongoDB integration tests passed. |
| Chromium at 390 px | Created a report through the React app, triggered a real HTTP 400 with identical revision labels, and confirmed the evidence stayed in the form. Corrected the revision, saved the comparison, reloaded, and reopened it from the report. No page-level horizontal overflow or uncaught page errors. |
| Lint and build | Both passed. |

## Phases 0–4 reliability checks

The follow-up run on 25 December 2026 passed **75 automated tests**. The earlier Phase 4 count predates the S2 test and the additional regression coverage.

| Check | Observed result |
| --- | --- |
| `npm test` | 22 client tests and 44 server tests passed. The server total includes 33 comparison, 8 fixture and 3 HTTP tests. |
| `npm run test:integration` | All 9 tests passed with MongoDB 8.2.1. Invalid numbers and oversized requests returned 400 and 413 respectively, with no new records. Booleans, strings, null and absent observations stayed distinct after reopening. |
| `npm run lint` and `npm run build` | Both passed. The server test files also passed a separate strict TypeScript check. |
| Local startup | A separate working-tree copy installed dependencies with `npm ci --offline` from a populated npm cache and ran `npm run dev`. The environment template used isolated ports, separate database URLs and a persistent local data directory. Express returned 503 while MongoDB was offline and 200 after it started. |

### Regressions checked

- The S2 test suggested during the CodeZero review passed on its first run. The original expected value was `false`, the candidate expected value was `null`, the row was inconclusive and the verdict was **Needs review**. A separate engine test kept an S5 regression visible alongside an S2 warning. [Workflow tests](../client/src/Workflow.test.tsx) · [Comparison tests](../server/test/compare.test.ts)
- Tests reproduced retained results after copying over a populated run and editing a single expectation. They now confirm that the affected results require review, repeated copies preserve pending confirmations, and changing status clears previous output. Reordering object keys alone leaves the result valid.
- The server originally accepted unsafe integers nested inside JSON. Both signs now fail validation. A browser test rejected `1e400` before serialization could convert it to null. [MongoDB tests](../server/test/verifications.integration.test.ts)
- Controlled requests covered read deadlines, navigation cancellation, a stalled save, a lost connection and a missing or malformed save acknowledgement. The forms keep the draft on failed saves. [API tests](../client/src/report-api.test.ts)

### Live recovery walkthrough

In Chromium at 390 px, a manual comparison retained its evidence after an HTTP 400. Changing the candidate revision and copying different conditions each blocked saving until confirmation. Switching from Pass through Blocked to Pass cleared the old output.

The browser harness forwarded a verification POST to Express, waited for HTTP 201 and then dropped the reply. The form showed **Save outcome unknown** and kept its entered output. The history link opened in a separate tab. The browser sent one verification POST, the report listed one snapshot and its saved JSON matched after a MongoDB restart and browser reload. At that stage manual resubmission could create duplicates. The subsequent recovery audit covers the change.

## Phase 4 CodeZero follow-up

On 25 December 2026 the full rerun passed **90 automated tests**. A separate copy used the lockfile and cached packages with Node.js 26.5.0 and MongoDB 8.2.1.

| Check | Result |
|---|---|
| `npm test` | 35 client and 45 server tests passed |
| `npm run test:integration` | 10 tests passed against isolated MongoDB databases |
| `npm run lint`, `npm run build` | Passed, along with a strict TypeScript check of the server test files |

### What the new tests cover

- **Navigation.** Both forms previously redirected the user when a 201 arrived after the URL changed but before cleanup ran. The regression tests resolve a pending request in that interval and check that the reports page stays active. The existing test also covers a reply after unmount. [Workflow tests](../client/src/Workflow.test.tsx)
- **Numeric precision.** CodeZero surfaced `1e-400` and `-0` becoming zero. Independent checks also found `1.0000000000000001` becoming `1` and `0.10000000000000001` becoming `0.1`. The browser now flags the affected field before POST. Raw JSON requests with these values returned 400 and left collection counts unchanged. Nested objects and arrays follow the same rule. Equivalent decimal spellings remain valid. [Value tests](../client/src/form-values.test.ts) · [MongoDB tests](../server/test/verifications.integration.test.ts)
- **Lost acknowledgement.** The new workflow test passed before the corrections. It records the submitted verification in memory and rejects the reply, then checks for one POST, preserved fields and a new-tab link to the correct report.

In a separate 390 px Chromium walkthrough, six invalid numeric submissions produced zero POSTs. The browser stayed on Reports when the URL changed immediately before the verification response reached the form. Dropping a real 201 after insertion left one saved snapshot for that attempt. The original draft remained visible and the snapshot reopened after restarting MongoDB.

## Phase 5 demo and retry safety

On 25 December 2026, **121 tests passed** in an isolated copy of the workspace with MongoDB 8.2.1. The browser walkthrough was separate from this count.

| Check | Result |
|---|---|
| `npm test` | 56 client tests and 50 server tests passed |
| `npm run test:integration` | 15 tests passed against temporary MongoDB databases |
| `npm run lint`, `npm run build` | Passed along with strict TypeScript checking of the server tests |

### Demo evidence

The [preview route tests](../server/test/demo-preview.test.ts) exercise both candidates on both dates without a database. On September 30, S4 should be included and S5 excluded. Both candidates fix S4. The incomplete fix includes S5 and leaves the total at 4/5. The correct fix excludes S5 and passes 5/5. On October 1 the original passes all five, so neither comparison confirms the bug.

The [React tests](../client/src/Demo.test.tsx) check the regression count through incomplete, correct, October 1 and reset (1 → 0 → 0 → 1). A stale September response arriving during a reset to September cannot enable saving. The late October response cannot replace the reset result. [Workflow tests](../client/src/Workflow.test.tsx) cover manual drafts and stale confirmations with successful and failed previews.

### Recovery evidence

The [MongoDB suite](../server/test/verifications.integration.test.ts) repeats each request over a new connection and checks the response body, location, saved ID and document counts. Six concurrent requests with the same key produced a single report. Six concurrent requests for one snapshot also produced a single document. A changed date or candidate under the same scoped key returned 409. Existing unkeyed records remained valid, a fresh key produced a new snapshot, and malformed or unsupported keys returned 400.

The Chromium harness intercepted each response separately after the server returned 201. Counts below refer to the date under test, after an explicit retry. The browser did not resubmit automatically.

| Interruption | Before the fix | After the fix |
|---|---|---|
| Drop the report response | 2 reports, 1 snapshot | 1 report, 1 snapshot, original report ID |
| Drop the verification response | 1 report, 2 snapshots | 1 report, 1 snapshot, original verification ID even after a same-tab reload |
| Change the variant only in the browser response | UI accepted inconsistent metadata | No success link. Retry returned the original snapshot |

The browser also reopened the exact comparison table for each fix, preserved stale S4 evidence at 390 px and created a distinct snapshot for a deliberate second save. Reset left the saved history intact. A separate manual recovery check reopened a saved verification after restarting MongoDB.

The original demo used tab storage for retries. The audit below supersedes that limitation.

## Phase 0 to 5 audit

On 25 December 2026 a clean copy installed from the lockfile with `npm ci --offline --no-audit --no-fund` using cached packages, Node 26.5.0 and npm 11.17.0. The install warned about the locked ESLint 9 version and install script approvals for esbuild and fsevents. No packages or approval settings changed.

| Check | Final result |
|---|---|
| `npm test` | 66 client tests and 51 server tests passed |
| `npm run test:integration` | 22 tests passed on a temporary MongoDB 8.2.1 instance |
| Total | **139 passed**, up from 121. No skipped tests in the final run |
| `npm run lint` and `npm run build` | Passed |
| `node_modules/.bin/tsc --noEmit --module NodeNext --target es2022 --skipLibCheck --strict server/test/*.ts` | Passed |

### What the tests caught

- [Connection status](../client/src/App.test.tsx) distinguished a malformed response from a network failure. Starting MongoDB after an initial 503 restored readiness in the same API process.
- [Comparison](../server/test/compare.test.ts) and [value entry](../client/src/form-values.test.ts) reject fields that validation would drop, unpaired surrogates, invalid field names, excessive nesting and ambiguous environment labels. The database tests confirmed zero inserts for rejected requests and preserved valid non-ASCII strings and embedded nulls in values.
- [Storage](../server/test/verifications.integration.test.ts) covers concurrent manual retries, changed evidence under an existing key, fresh connections, previous scalar keys, key aliases after confirmation, parent isolation and typed input matching. Five concurrent keyed submissions created one manual report and one verification. Each confirmed record still reopened with its original evidence.
- [React workflow](../client/src/Workflow.test.tsx) covers retaining a draft on inconsistent replies, key reuse, key rotation on edits, navigation, blocked storage and repeatable confirmation from history. The demo control stays disabled during a manual submission so a late success cannot interrupt another view.
- [Demo responses](../client/src/Demo.test.tsx) must agree with the selected date, variant, report ID, saved plan, both runs and preview comparison. A mismatched success leaves the save unconfirmed. [Read checks](../client/src/report-api.test.ts) reject responses for a different saved ID.

### Reproduce the closed-tab checks

These Chromium checks ran separately from the 139 tests. They require the API and a disposable database. Use a browser test harness or local proxy to withhold the response **after** the server returns 201. Blocking the outgoing request exercises a different case.

1. Block access to both local and session storage. Submit one of the operations below. Capture the server's returned ID before dropping the browser reply.
2. Confirm the unknown-outcome warning and close the original tab. Open a fresh browser context with the same storage restrictions against the same database.
3. Repeat the original inputs, including the report for manual evidence or the date and variant for the demo. Check the resulting ID and the counts from the report list and verification history.

| Lost response | Observed after explicit retry |
|---|---|
| Manual report | Same report ID and one matching report |
| Manual verification | Same snapshot ID and one verification on that report |
| Demo report, October 4 | Same report ID and one report with one snapshot |
| Demo verification, October 5 | Same snapshot ID and one report with one snapshot |

After confirmation, intentionally repeating the manual verification created a second, distinct ID. A separate walkthrough confirmed both September 30 fixes, the October 1 results, preview and reset without inserts, stale evidence at 390 px, and unchanged review data after restarting MongoDB. A brief Vite proxy refusal during startup cleared when Express began listening.

### Limits

Pending matches are scoped to this single-user database. Two identical pending requests may share an ID. Check history before creating another identical copy. Retries with a previously bound UUID keep returning the original document after confirmation. A new key after confirmation is a new save. Recovery does not preserve unsent drafts or reconstruct data that never reached the database. The fresh-browser walkthrough used Chromium only.

## Phase 6 Markdown export

On 25 December 2026 the full run passed **156 tests** in an isolated workspace with the same source files, Node 26.5.0 and MongoDB 8.2.1. All 17 new tests passed. No tests were skipped.

| Check | Result |
| --- | --- |
| `npm test` | 75 client tests and 56 server tests passed |
| `npm run test:integration` | 25 tests passed with real MongoDB |
| `npm run lint`, `npm run build` | Passed |
| Strict TypeScript check of `server/test/*.ts` | Passed |

- [Formatter tests](../server/test/markdown.test.ts) used a saved verdict deliberately different from the one a fresh comparison would return. The formatter preserved it and left the input unchanged. Other cases covered reversed scenario definitions, S2 changing while S5 regressed, missing definitions, typed values, skipped and blocked cases, setup failures, pipes, newlines, inline ticks and code fences.
- [Database tests](../server/test/verifications.integration.test.ts) counted one verification lookup per export and zero parent report reads. The first export stayed byte-identical after saving a different fix and editing the parent report in the disposable database. Manual evidence retained its warnings after reconnect. Invalid and unknown IDs returned 400 and 404.
- [React tests](../client/src/Workflow.test.tsx) covered on-demand loading, copy and fallback selection, incorrect response identity or media type, unavailable and missing exports, retry, navigation and the planned expectation in a missing cell.

### Browser verification

In Chromium at 390 px, the saved manual result and both September 30 demo results matched the API verdicts. The read-only preview and intercepted clipboard text each matched the complete response. A simulated clipboard denial selected the entire preview. This checked browser behavior without writing to the system clipboard. The review stayed within the narrow viewport.

The [incomplete fix export](example-verification.md) showed 4/5 → 4/5, S4 resolved and S5 regressed. The correct fix showed 4/5 → 5/5 and S5 preserved. Exporting the first ID again produced identical bytes. The manual export also matched after restarting MongoDB. The example contains synthetic records only.

## Phase 6 review fixes

On 25 December 2026 the isolated rerun passed **175/175 tests** with Node 26.5.0 and MongoDB 8.2.1. This adds 19 cases to the initial Phase 6 run and extends the navigation test. No tests were skipped.

| Command | Result |
| --- | --- |
| `npm test` | 82 client and 61 server tests passed |
| `npm run test:integration` | 32 MongoDB tests passed, then passed again on three separate disposable instances |
| `npm run lint` and `npm run build` | Both passed |
| `node_modules/.bin/tsc --noEmit --module NodeNext --target es2022 --skipLibCheck --strict server/test/*.ts` | Passed |

### Save timing

The [MongoDB tests](../server/test/verifications.integration.test.ts) run actual writes and delay delivery of one driver's reply. While the retry waits, a second API request confirms the original and optionally saves an identical copy. In the old implementation the retry returned 500 or the newer copy. All four cases now return the original ID and evidence for both the retry and another replay. The collection contains one record without a later copy and two with it.

A separate test sends 12 simultaneous requests with independent keys for each manual and demo report and snapshot path. Each group produced one record. A fresh key first seen by MongoDB after confirmation is a new intent. An already bound key remains associated with the original. No browser storage or database transactions are required.

The [demo](../client/src/Demo.test.tsx) and [manual workflow](../client/src/Workflow.test.tsx) tests hold or fail the confirmation PUT. They check blocked reset, distinct saves, retry without repeating a POST, navigation while confirming and key rotation after returning from history. The delayed Markdown test checks that both copy attempts use B when A arrives late.

In a separate Chromium run with real Express and MongoDB, a held PUT kept reset disabled. After releasing it, the harness requested a second identical snapshot and dropped its 204 response after the server confirmed the save. **Retry confirmation** sent only another PUT. The run ended with one report, two verification POSTs, two different saved IDs and three confirmation PUTs. The previous mobile, blocked-storage, dropped-response, restart and clipboard checks also passed. A Vite connection refusal during API startup cleared once Express began listening.

### Evidence and Markdown

- The MongoDB tests reject a reserved `_bsontype` field with HTTP 400 and zero inserts in the affected collection. The [client tests](../client/src/form-values.test.ts) check the field name in the error and retain literal text.
- [Markdown tests](../server/test/markdown.test.ts) distinguish newlines, carriage returns, tabs and null characters from typed escapes. Marked 16.4.2 is a test-only renderer. The rendered target row kept all four cells, its complete failure note and the original JSON encoding. This tests a GFM-compatible renderer locally. No report was posted to GitHub.

## Phase 7 acceptance

**25 December 2026 · 32 of 32 acceptance checks passed after two display fixes.** The [Phase 7 follow-up](#phase-7-follow-up) brought the automated suite to 181 passing tests. The IDs below identify behaviors. Several tests can cover one behavior.

### Environment and results

The run used a disposable copy of the working tree, excluding local secrets, installed packages and build output. Installation used the lockfile with `npm ci --offline --no-audit --no-fund`, using cached packages on Node.js 26.5.0 and npm 11.17.0. The copy used `.env.example`, with separate application and test databases on disposable local MongoDB 8.2.1 processes. Only synthetic evidence was used.

| Check in the project root | Initial acceptance run |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 85 client and 61 server tests passed across 10 files |
| `npm run test:integration` | 33 passed across two files using real MongoDB, including simultaneous saves and confirmation races |
| `npm run build` | Client type check and Vite build passed. Server TypeScript build passed |
| `node_modules/.bin/tsc --noEmit --module NodeNext --target es2022 --skipLibCheck --strict server/test/*.ts` | Passed |
| Separate Chromium checks | Passed with the development servers and with the built client and Express server. Excluded from the 179-test total |

### Defects found and retested

1. **Long text widened the whole page.** At 390 × 844, the browser harness saved a report with unbroken project, title, problem and scenario labels of 98, 155, 116 and 96 characters respectively. The document was 1,076 px wide on both the report and saved review. Only the comparison table should scroll sideways. The [panel styles](../client/src/styles.css) now allow long tokens to wrap. Both pages measured 390 px after the fix. Keyboard scrolling inside the table still worked.
2. **The review collapsed significant spaces.** An exact value of `"two  spaces"` displayed as `"two spaces"` even though the API and Markdown retained both spaces. Evidence fields now preserve whitespace while allowing line breaks. Chromium returned both spaces in the S6 cell's visible text after the fix. Neither fix changes the saved values or verdicts.

The [workflow tests](../client/src/Workflow.test.tsx) check applied styles in jsdom and recovery from a 413. Actual layout and rendered text were measured separately in Chromium. New [demo](../client/src/Demo.test.tsx) and [MongoDB](../server/test/verifications.integration.test.ts) tests check saving after a late preview and exporting a mixed verdict after a second save. Existing checks now cover empty steps, an absent target, unsafe numbers in both input shapes and the overall verdict after a setup failure.

### Acceptance matrix

All rows passed. The primary automated evidence is in the [comparison tests](../server/test/compare.test.ts), [demo preview tests](../server/test/demo-preview.test.ts), [React workflow](../client/src/Workflow.test.tsx), [React demo](../client/src/Demo.test.tsx), [MongoDB integration tests](../server/test/verifications.integration.test.ts) and [Markdown tests](../server/test/markdown.test.ts).

| ID | Observed result | Evidence |
| --- | --- | --- |
| T01 | Creating a valid report returned 201 and a readable ID. | MongoDB and browser |
| T02 | Blank title, empty steps and whitespace-only steps returned 400 without insertion. | MongoDB and live API |
| T03 | Duplicate scenario IDs and absent or unknown targets returned 400 without insertion. | MongoDB and live API |
| T04 | An unknown, well-formed report ID returned 404. | MongoDB |
| T05 | A reproduced target symptom followed by a pass was resolved. | Comparator and browser |
| T06 | A previously passing S5 failed and counted as a regression. | Comparator and browser |
| T07 | A repeated target failure remained still failing. | Comparator |
| T08 | Passing checks stayed preserved. A passing original target left the bug unconfirmed. | Comparator and browser |
| T09 | Missing candidate evidence produced an inconclusive row. | Comparator |
| T10 | Changing S4 input or expectation raised a warning, made S4 inconclusive and withheld verification. | Comparator |
| T11 | Changing timezone or dataset yielded Needs review. | Comparator |
| T12 | The incomplete fix resolved S4 and regressed S5 even though both runs passed 4/5. | Comparator and browser |
| T13 | A setup failure followed by a pass left the original bug unconfirmed. | Comparator |
| T14 | Saving B returned a new ID. Reading A returned the original snapshot. | MongoDB and live API |
| T15 | Both snapshots matched the originals after stopping and restarting Express. A separate database restart preserved the saved review. | Live API and browser |
| T16 | The saved manual and computed sources, verdicts, IDs and warnings agreed with the Markdown preview and intercepted copy text. | Markdown and browser |
| T17 | Stopping MongoDB caused both list and save requests to return 503. The draft survived. After restart, Retry loading showed no reports and resubmission created exactly one. | Live browser |
| T18 | Opening the demo, switching the fix, changing the date and resetting twice left history empty. | Browser and preview tests |
| T19 | Editing a revision or copying different conditions retained old results and required confirmation. | React and browser |
| T20 | Editing one row invalidated only that row. Copying identical conditions did not clear the flag. | React |
| T21 | Overflow, underflow, unsafe integer, negative zero and two precision-losing decimals were blocked as scalar and nested form inputs. Raw invalid API requests returned 400 with zero invalid inserts. | React and MongoDB |
| T22 | Literal `"null"`, JSON null, booleans and missing observations stayed distinct after save, display and export. | MongoDB and browser |
| T23 | S2 showed original `false` and candidate `null`, an inconclusive row and Needs review. | React, MongoDB and browser |
| T24 | With that S2 change, S5 still counted as one regression in review and export. | Comparator, MongoDB and browser |
| T25 | Dropping a 201 after insertion left the draft and an unknown outcome. One initial POST was observed. History opened the persisted snapshot in a separate tab. | React and browser |
| T26 | A delayed September response arriving just before Save left October selected with both runs at 5/5. The POSTs used the October report and selected variant. | Controlled React responses |
| T27 | Demo preview and reset retained the manual draft and confirmation flags without changing report or snapshot counts. | React and browser |
| T28 | Interrupting the second demo write allowed recovery with the existing report ID. No duplicate parent appeared. | MongoDB and browser |
| T29 | A's Markdown remained byte-identical after B, including the source, warning and escaped failure note. | MongoDB and browser |
| T30 | An oversized report and an oversized verification each returned 413. Each retained the editable draft and wrote zero records to the affected collection. Correcting the oversized field saved one record. | React, MongoDB and browser |
| T31 | Late report and verification replies could not replace a newly selected route. | Controlled React responses and live verification navigation |
| T32 | `0.1` and `10e-2` reopened as the same number. Quoted digits remained text. | MongoDB |

### Browser journeys and limits

**Manual.** The browser harness created a report, entered both revisions, corrected an equal-revision 400, changed and copied conditions, reconfirmed the affected results and recovered a saved comparison through history after dropping its response. It reopened and exported the review after a database restart. A separate six-scenario fixture submitted through the API checked mixed evidence in the browser before and after restarting Express.

**Demo.** S4 is September 30 at 15:00 UTC. S5 is October 1 at 00:00 UTC. For a September 30 end date, S4 belongs in the result and S5 does not. The walkthrough checked the rows against these boundaries, saved and reopened both September fixes, then compared the original export with the one retrieved after saving the correction.

| UTC end date and candidate | S4 original → candidate | S5 original → candidate | Passes | Verdict |
| --- | --- | --- | --- | --- |
| Sep 30, incomplete | Excluded → included | Excluded → included | 4/5 → 4/5 | Regression detected |
| Sep 30, correct | Excluded → included | Excluded → excluded | 4/5 → 5/5 | Verified for recorded scenarios |
| Oct 1, either fix | Included → included | Included → included | 5/5 → 5/5 | Original bug unconfirmed |

**Recovery.** The harness also dropped responses after committed writes, closed the tab and retried in a fresh browser context with session and local storage blocked. Both manual and demo retries recovered the original IDs. An intentional subsequent save remained distinct. A delayed confirmation blocked reset, and retrying a lost confirmation sent only a PUT. During startup and the intentional Express restart, Vite briefly logged connection refusals before the API began listening. Health checks recovered.

**Scope.** The initial browser checks used local Chromium and temporary automation separate from the npm suite. Tab, Enter, arrow keys and Space exercised demo controls, focus and narrow table scrolling. Clipboard writes were intercepted and denied permission was simulated. No system clipboard or external publishing service was used. Other browser engines, physical phones and live GitHub rendering were outside this run. Recovery covers submitted evidence. Closing a tab still discards unsent edits.

### Phase 7 follow-up

**25 December 2026 · 181 passed, zero failed, zero skipped.** A fresh copy installed 403 packages from the lockfile with `npm ci --offline --no-audit --no-fund`. The final run used Node.js 26.5.0, npm 11.17.0, MongoDB 8.2.1, Playwright 1.66.1 and an existing Chromium 153.0.8010.12 headless executable.

| Command | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 86 client and 61 server tests passed |
| `npm run test:integration` | 33 passed against real MongoDB |
| `node_modules/.bin/tsc --noEmit --module NodeNext --target es2022 --skipLibCheck --strict server/test/*.ts` | Passed |
| `npm run test:browser` | Both production builds passed, then one Chromium workflow passed. Three additional runs of the same browser test passed and are counted only once. |

**Reproduce the browser check.** Run `npm ci` in the project root. Start MongoDB and set `MONGODB_TEST_URI` in the environment or root `.env` to a dedicated test instance as shown in [the environment template](../.env.example). The test needs permission to create and remove its own randomly named database. Install the browser once with `npx playwright install chromium`, or set `CHROMIUM_EXECUTABLE_PATH` to an existing Chromium executable as in this run. Then run `npm run test:browser`. It serves the built client and Express API on an ephemeral loopback port. No separate development server is needed. After the run, MongoDB listed no remaining databases with the browser or integration test prefixes.

**T30 and the saved review.** The [React test](../client/src/Workflow.test.tsx) checks both revisions, the original failure and the oversized candidate value after a 413. It checks the corrected payload and navigation to the saved review. The [Chromium test](../server/browser/review.mjs) sends a 262,145-character candidate output through Express. MongoDB contained zero snapshots after the 413 and one after the corrected 201. The saved original had one space and the candidate had two. The test checks the verified verdict, measures each rendered space, and checks that a 98-character project name fits both pages at 390 × 844. Tab reaches the comparison table and the arrow keys scroll it right and back.

**Failure checks.** Each change below was introduced separately in a disposable copy. The restored source matched the workspace before the final run.

| Deliberate change | Failure observed |
| --- | --- |
| Disable panel wrapping | The report widened to 943 px instead of 390 px. |
| Collapse spaces in result values | The candidate showed one space where the test expected two. |
| Remove the table region from the Tab order | Keyboard navigation could no longer reach the region. |
| Reset the candidate after a save error | The candidate revision was empty instead of `after`. |

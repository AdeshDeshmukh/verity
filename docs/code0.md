# Code0 development record

[Back to Verity](../README.md)

Five reviews on 25 December 2026 used CodeZero in VS Code with Codex as the provider. The requests below summarize the review conversations. Setup and follow-ups are excluded from the count.

The developer chose the tasks, supplied the review results and approved the fixes. Standalone Codex also assisted with implementation, documentation and running tests. Here, **independent check** means a separate test or reproduction outside the CodeZero review. The automated results do not imply a second human reviewer.

## Activity 1

**Health check and timeout.** The request asked CodeZero to trace React → Express → MongoDB and explain what Retry does. It found that a five-second timeout showed the same message as an offline API. A slow response cannot establish that the server is offline.

A [component test](../client/src/App.test.tsx) reproduced the misleading message before the fix. The accepted change gives timeouts a separate state and allows retry. The test triggers the abort directly. A separate proxy check observed 503 with MongoDB down and 200 after startup. The connection UI originally lived in App and now lives in [ConnectionStatus](../client/src/ConnectionStatus.tsx).

[Health client](../client/src/api.ts) · [Express](../server/src/app.ts) · [Connection](../server/src/db.ts) · [Results](testing.md#phase-1-checks)

## Activity 2

**Comparison correctness.** The request asked CodeZero to trace S4 and S5, including changed conditions, reordered rows, setup failures and missing evidence. It found two ways to obtain a false verified result. Removing S5 from both runs hid the regression. Marking S5 as passed with actual `true` and expected `false` also went unchallenged.

Both regression tests failed against the previous engine. The accepted fixes use a required plan independent of the runs and compare exact statuses to typed outputs. An omitted required definition now leaves an inconclusive row. A contradictory exact check produces **Needs review**. Contributor judgment stays explicit. The rerun passed 42 client and server tests and one MongoDB test.

[Evidence](../server/src/evidence.ts) · [Comparator](../server/src/compare.ts) · [Tests](../server/test/compare.test.ts) · [Results](testing.md#phase-2-checks)

## Activity 3

**Snapshot storage.** The request asked whether a later save could change an earlier snapshot, manual evidence could claim a computed source, or rejected input could write data. CodeZero exercised handlers with in-memory storage and reviewed the integration tests. It reported no gap in those cases.

Real MongoDB checks confirmed that distinct snapshots reopened independently, forged metadata failed, manual evidence stayed manual and invalid submissions left counts unchanged. A request may look up the parent before semantic validation fails. That lookup is read-only. Both records matched after an Express restart. The review supported retaining the save and read design.

[Input rules](../server/src/report-input.ts) · [Routes](../server/src/report-routes.ts) · [Store](../server/src/report-store.ts) · [Integration tests](../server/test/verifications.integration.test.ts) · [Results](testing.md#phase-3-checks)

## Activity 4

**React workflow and interrupted saves.** The request asked which wrong values, lost drafts or misleading verdicts the tests might miss. CodeZero noticed identical expected values in both fixtures. A focused test now compares original `false` with candidate `null` on S2. It passed on its first run. This was a test gap.

Later review found a redirect after navigation, underflow, signed zero and a missing lost-reply test. Local checks reproduced the navigation race on both forms and added two rounding examples beyond the review. The fixes guard the originating route and validate each original decimal token before serialization changes its meaning. The new lost-reply test passed before the fixes. Raw invalid requests produced zero inserts, and a dropped verification response left one saved snapshot that reopened through history. The rerun passed 90 tests.

[Navigation guard](../client/src/useSave.ts) · [Numeric rules](../server/src/evidence-value.ts) · [Form tests](../client/src/Workflow.test.tsx) · [Value tests](../client/src/form-values.test.ts) · [Results](testing.md#phase-4-codezero-follow-up)

### Activity 4 follow-up

**Interactive demo and save recovery · 25 December 2026.** The follow-up asked whether the tests would detect incorrect totals, stale preview responses, draft loss, accidental writes or a snapshot saved against the wrong inputs.

CodeZero used jsdom and in-memory collections to reproduce duplicate reports and snapshots after lost replies. It also showed that an inconsistent verification acknowledgement could produce a misleading success link. It suggested checks for the numeric regression count and a late response after returning to the original date.

A separate harness dropped actual 201 responses in Chromium after MongoDB had written each record. A second check changed the browser response and confirmed that the database still held the requested result. The comparison rules stayed unchanged because all four date and candidate combinations matched the expected S4 and S5 outcomes.

The [demo client](../client/src/demo-save.ts) now reuses a pending key until the view accepts the matching acknowledgement. The [store](../server/src/report-store.ts) enforces uniqueness. Both retry paths ended with one report and one snapshot. A deliberate new save received a new ID. [Regression tests](../client/src/Demo.test.tsx) · [Independent checks and limits](testing.md#phase-5-demo-and-retry-safety)

## Activity 5

**Save recovery and export review · 25 December 2026 · CodeZero in VS Code with Codex**

The request traced the workflow from report creation to Markdown export, including concurrent requests, interrupted saves, navigation and the September 30 and October 1 fixtures. CodeZero reported four defects from source inspection and in-memory checks. It did not run the MongoDB integration suite.

| CodeZero finding | Independent verification and decision | Outcome |
| --- | --- | --- |
| A fresh retry could lose the pending match during confirmation. | Delayed the first database write reply with real MongoDB. The old code returned 500. An additional independent case returned a newer identical copy instead of the original. Both affected reports and snapshots. | The [store](../server/src/report-store.ts) now matches and binds the retry key atomically. A uniqueness conflict resolves only by the bound key. |
| A second intentional demo save could recover the first ID. | Held the confirmation request and verified that the old demo allowed reset. Also checked manual saves and the case where the user finishes confirmation from history. | [React](../client/src/useSave.ts) waits for confirmation. A failed receipt can be retried by ID without sending another POST. Chromium verified distinct IDs after a delayed confirmation. |
| An object with the key `_bsontype` passed validation but failed during BSON serialization. | Reproduced the driver error and HTTP 500. Tested top-level and nested keys, including objects in arrays. | The [shared validator](../server/src/evidence-value.ts) rejects the key before insertion. Literal string values remain valid. |
| A line break and a literal `\n` produced identical Markdown. | Compared the actual exports and rendered a table containing backslashes, pipes, inline ticks and nested JSON. An adjacent backslash and pipe could also split a cell. | The [formatter](../server/src/markdown.ts) escapes raw text separately from JSON values. Tests distinguish literal escapes from control characters and check rendered cells. |

Both coverage suggestions were adopted. The delayed-export test now copies B before and after A arrives, and the Markdown test renders the table with Marked. The comparison rules and single-snapshot export path stayed in place because the tested verdicts and stored evidence agreed. [Independent results and limits](testing.md#phase-6-review-fixes)

### Independent Phase 7 verification

All four Activity 5 fixes passed the [acceptance rerun](testing.md#phase-7-acceptance), including the real MongoDB concurrency tests, interrupted confirmations, rejected reserved keys and stable Markdown after a later save. A mixed manual fixture retained a changed S2 expectation and an S5 regression after an Express restart. The initial suite passed 179 tests. Separate Chromium checks found two display issues with long tokens and repeated spaces. Both were fixed and retested independently.

### Activity 5 follow-up

**25 December 2026 · Phase 7.** CodeZero was asked to review the fixes in [styles.css](../client/src/styles.css) and [Review.tsx](../client/src/Review.tsx), plus the tests for delayed previews, oversized submissions and historical Markdown. CodeZero checked the layout in Chromium and exercised the Express handlers with in-memory storage. It found no new defect in those cases. It pointed out that jsdom could miss real overflow and keyboard scrolling failures, and that only the report form had a dedicated 413 recovery test.

A separate browser check measured the report and review at 390 px in Chromium, verified that both spaces occupied visible width and used Tab and the arrow keys to scroll the table. With real MongoDB, a late September response left the saved October snapshot unchanged, each corrected form saved once, and the earlier Markdown stayed byte-identical after another save.

Both suggestions led to permanent tests, a [Chromium workflow](../server/browser/review.mjs) and a [verification form recovery test](../client/src/Workflow.test.tsx). Deliberately breaking each behavior in a separate copy made the tests fail. The [restored suite passed all 181 tests](testing.md#phase-7-follow-up). This continues Activity 5.

[Concurrency cases](../server/test/verifications.integration.test.ts) · [Demo save tests](../client/src/Demo.test.tsx) · [Rendered Markdown](../server/test/markdown.test.ts) · [Current suite](testing.md#clean-installation)

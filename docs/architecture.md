# How Verity decides whether a fix holds

[Back to Verity](../README.md)

[Overview diagram](../README.md#how-it-works) · [HTTP reference](api.md) · [Test evidence](testing.md)

Verity serves one contributor working locally. React owns the draft and the selected view. One Express process owns validation, the bundled filters, the comparison rules and access to MongoDB. The comparison is bounded by the report size and runs synchronously. A separate service or queue would add another failure point to a short, interactive request.

## Preview and save

```mermaid
sequenceDiagram
    actor User
    participant UI as React and API client
    participant API as Express and Zod
    participant Demo as UTC filters
    participant Engine as Comparator
    participant DB as MongoDB
    User->>UI: Choose date and candidate or reset
    UI->>API: POST /api/demo/run
    API->>API: Validate date and variant
    API->>Demo: Generate plan and both runs
    Demo-->>API: Synthetic evidence
    API->>Engine: Compare against plan
    Engine-->>API: Rows, totals, warnings and verdict
    API-->>UI: 200 preview without saved IDs
    User->>UI: Save a comparison
    opt No report ID yet
        UI->>API: POST /api/reports with save key
        API->>DB: Save or recover validated report
        DB-->>API: Report
        API-->>UI: 201 and Location
        opt Manual report
            UI->>API: PUT report acknowledgement
            API->>DB: Release pending match
            API-->>UI: 204
        end
    end
    UI->>API: POST /api/reports/:id/verifications with save key
    API->>API: Validate ID, body and headers
    API->>DB: Load report
    alt Bundled demo
        API->>Demo: Recompute from stored date and chosen variant
        Demo-->>API: Both runs
    else Manual
        API->>API: Check distinct revision labels
    end
    API->>Engine: Compare against required plan
    Engine-->>API: Comparison
    API->>DB: Save or recover one snapshot
    DB-->>API: Stored snapshot
    API-->>UI: 201, Location and verification
    UI->>UI: Check identity and submitted evidence
    UI->>API: PUT verification acknowledgement
    API->>DB: Release pending match
    API-->>UI: 204
    User->>UI: Open review or request Markdown
    UI->>API: GET by verification ID
    API->>DB: Read one verification
    DB-->>API: Stored snapshot
    API-->>UI: JSON review or formatted Markdown
```

The first exchange is optional. A manual report starts at report creation. **Save snapshot** creates or reuses a demo report for the date. **Save verification** adds manual evidence to an existing report. The report can survive even if its first verification fails. These are separate operations.

[Demo.tsx](../client/src/Demo.tsx) increments a request sequence and clears the current result on every change. It also cancels obsolete requests. The sequence distinguishes two requests for September 30 separated by an October 1 request. The client checks the returned date and variant before displaying a result. Replay advances after a preview arrives and disables saving while playing. The preview handler has no store dependency. Health and history reads are separate.

[App.tsx](../client/src/App.tsx) keeps manual forms mounted under the demo. For home-to-demo navigation it can wait up to 180 ms for a populated view during the shared calendar transition. Browsers without View Transitions and users with motion off take the direct path. Returning from the demo fetches the current report again. A failed refresh keeps the last history visible with a retry action. The [draft guard](../client/src/useDraftGuard.ts) tracks edits in memory, requests confirmation on navigation and clears after a successful save. [Run drafts](../client/src/run-draft.ts) retain observations when conditions change and require confirmation on affected rows. This is a UI safeguard. A confirmation is a contributor statement.

## Comparison policy

The [comparison engine](../server/src/compare.ts) applies the first matching rule. A warning takes priority even when every candidate row passes.

```mermaid
flowchart TB
    A{Comparison warnings?} -->|Yes| B[Needs review]
    A -->|No| C{Any regression?}
    C -->|Yes| D[Regression detected]
    C -->|No| E{Any persistent failure?}
    E -->|Yes| F[Still failing]
    E -->|No| G{Original bug unconfirmed?}
    G -->|Yes| H[Original bug unconfirmed]
    G -->|No| I{All rows conclusive, no newly tested rows and target fixed?}
    I -->|No| J[Inconclusive]
    I -->|Yes| K[Verified for recorded scenarios]
    style D fill:#ffded7,color:#762315,stroke:#b94936
    style K fill:#c6f1e3,color:#154d42,stroke:#328172
```

1. [Request preparation](../server/src/report-input.ts) chooses the source. A manual run uses the saved scenario plan, even on a demo report. Only bundled execution produces `computed-demo`. The client cannot submit a verdict.
2. [The demo](../server/src/demo.ts) derives expectations by comparing UTC calendar dates. Its three filters independently compare timestamps with the start of the selected day or the next day. This keeps the expected result independent of the implementation under test. A fixed 86,400,000 ms step is specific to this UTC example.
3. [The comparator](../server/src/compare.ts) indexes each run by ID and visits every required ID in sorted order. It rejects duplicates, unknown definitions and observations without a definition in that run. Reordering the two runs cannot pair different scenarios. Omitting a required definition leaves an inconclusive row.
4. Dataset, environment and ordered steps must match across runs. A difference affects every row. Inputs, expected values, test references and assertion modes must match the plan for each supplied definition. A difference affects that row. Scenario labels are descriptive. Only differences between the two runs affect the verdict. The saved review and Markdown separately flag which runs differ from the report recipe. This advisory compares trimmed steps in order and cannot infer whether wording changes are equivalent.
5. Exact passes require deep equality of typed values. Exact assertion and reported-symptom failures require a mismatch. Contradictions raise warnings. Contributor judgment uses the supplied status. Neither mode can establish that a contributor actually ran a test.

| Comparable pair | Row outcome |
| --- | --- |
| Pass → pass or fail | Preserved or regression |
| Relevant failure → pass | Resolved. The target requires a reported symptom. A non-target assertion failure also qualifies. |
| Failure → failure | Still failing unless setup failed |
| Missing observation → pass or fail, both definitions present | Newly tested unless setup failed |
| Setup failure on either side, blocked or skipped result, missing candidate, or insufficient evidence | Inconclusive |

The target has a separate assessment. Passing on the original or failing there for a different reason leaves the original bug unconfirmed when comparable. A changed condition can make the target inconclusive. Recorded pass totals count statuses, including on rows that cannot be compared.

**Verdict priority** follows the first matching rule. Warnings yield **Needs review**, followed by **Regression detected**, **Still failing**, **Original bug unconfirmed**, then **Inconclusive** for an incomplete pair, newly tested row or unproven fix. Only the remaining case earns **Verified for recorded scenarios**. A warning on S2 can take precedence over a regression on S5 without hiding it from the rows or counts.

The engine builds maps and sorts required IDs, so ordering costs O(n log n) plus validation, value comparisons and indexing. The 100-scenario and request limits bound the work. [Review helpers](../server/src/review.ts) order the target first for manual review and Markdown. [The demo](../client/src/Dashboard.tsx) keeps the bundled rows in scenario order to show the time boundary.

## Storage and history

[Mongoose](../server/src/db.ts) manages a lazy connection with a shared opening attempt and a two-second server-selection timeout. [The store](../server/src/report-store.ts) uses native MongoDB collections. Zod and application rules validate requests. There are no Mongoose document models.

| Collection | Stored content | Read path |
| --- | --- | --- |
| `reports` | ObjectId, mode, project, title, problem, steps, prerequisites, optional issue URL, required scenarios, target ID, creation and update dates. Demo reports also have an end date. | Newest-first summaries. Report detail also fetches its verification summaries. |
| `verifications` | ObjectId, parent `reportId` as ObjectId, embedded `reportSnapshot`, source, both revisions and their evidence, optional demo parameters, comparison and creation date. | One ID returns the saved evidence. History projects revision labels, verdict, source and time. |

Each run carries its definitions, observations, dataset, environment and ordered steps. The comparison contains rows, per-run totals, outcome counts, warnings, target assessment and verdict. IDs become strings on the wire. The snapshot embeds the report as returned by the store. Its earlier verification history is not copied.

One document contains everything needed for a review. This duplicates small report definitions but avoids joins and recomputation when reopening or exporting. The API offers no evidence update or delete routes. Receipt metadata can change. Someone with direct database access could edit documents. There is no tamper-proof archive, multi-document transaction or guarantee of a consistent point-in-time view across separate list reads.

The [history queries](../server/src/history.ts) order summaries by `createdAt` and `_id` descending. The cursor resumes strictly after the last returned pair. This handles equal timestamps and newer inserts without counting or skipping previous rows. The [store](../server/src/report-store.ts) reads at most 26 summaries per page and returns up to 25. The extra row indicates whether another page exists.

On first read, the store creates `{ createdAt: -1, _id: -1 }` for reports and `{ reportId: 1, createdAt: -1, _id: -1 }` for verifications. Partial indexes support pending-only reads on manual reports and unconfirmed snapshots. These indexes add first-read and write costs. Existing records need no migration.

[SavedHistory](../client/src/SavedHistory.tsx) appends older entries on demand. A failed page leaves the visible rows and cursor available for retry. A successful refresh replaces the list and cancels any outstanding page request while the draft form stays mounted.

## Recovery

The browser gives a save a UUID v4 and requests pending recovery. The store keeps the bound keys in `idempotencyKey` and a temporary matching fingerprint in `recoveryKey`. Neither appears in the public saved object. Old scalar keys can still match. The fingerprint is SHA-256 of [canonical JSON](../server/src/canonical-json.ts) for the validated report, the manual pair or the demo parameters. Object field order is ignored. Array order and JSON types matter.

| Collection | Additional unique indexes, created on keyed writes |
| --- | --- |
| `reports` | `{ idempotencyKey: 1 }` and `{ recoveryKey: 1 }` |
| `verifications` | `{ reportId: 1, idempotencyKey: 1 }` and `{ reportId: 1, recoveryKey: 1 }` |

Each index includes only documents where its receipt field exists. This permits older and unkeyed records. The default `_id` index handles ID lookups.

- **Two submissions overlap.** A single-document upsert matches the pending fingerprint, sets evidence only on insertion and adds the UUID to a set. This binds a retry before confirmation can remove the pending match. On a duplicate-key error the fallback looks up only the bound UUID in scope. A different validated input under that UUID returns 409.
- **The POST reply is lost.** [The client](../client/src/report-api.ts) treats a timeout, connection loss, server error or inconsistent success as uncertain. It never automatically repeats the POST. Check history first. Retrying unchanged inputs can find an unconfirmed record from a fresh tab without browser storage. A bound UUID still retrieves its original result after confirmation.
- **The reply arrives.** The client checks 201, ID and Location. For manual submissions it checks returned inputs. [Demo saves](../client/src/demo-save.ts) check the parent, source, selection, plan, both runs and comparison against the preview. Navigation guards prevent a late reply from redirecting the new view. Cancelling a request cannot undo a committed insert.
- **Confirmation fails.** [The save hook](../client/src/useSave.ts) retains the saved ID. Retry the PUT alone or confirm from history. The PUT removes the pending match on manual reports and snapshots. Repeating it is safe. Browser demo reports keep their match for the date. After confirmation a fresh snapshot key represents another intentional save.

Identical pending requests in different tabs can share one result. A new key first seen after confirmation may create another record. There is no expiry for these keys, no account boundary and no recovery for unsent edits. Keep this workspace local.

## Markdown

[The formatter](../server/src/markdown.ts) takes one saved snapshot. It distinguishes omitted definitions from planned expectations, looks up each side separately and escapes raw text, JSON, pipes and backticks for a Markdown table. [The browser](../client/src/MarkdownExport.tsx) checks the response identity and media type through the API client, then copies the preview string. The snapshot stores the evidence and verdict. The formatter runs at export time, so a future formatter change could alter the text.

[Comparison tests](../server/test/compare.test.ts) · [Storage and concurrency tests](../server/test/verifications.integration.test.ts) · [Rendered Markdown tests](../server/test/markdown.test.ts)

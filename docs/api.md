# Verity HTTP API

[Back to Verity](../README.md)

Use the local Express base URL `http://127.0.0.1:4000` by default. Vite proxies the same paths. Send POST bodies as `application/json`. Each `:id` is a 24-character hexadecimal MongoDB ID. Responses are JSON unless specified. The API is for a trusted local workspace and has no authentication.

[App routes](../server/src/app.ts) · [Report routes](../server/src/report-routes.ts) · [Input schemas](../server/src/report-input.ts) · [Errors](../server/src/http-errors.ts)

| Method | Path | Input and purpose | Success | Typical errors |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | Check MongoDB connectivity | 200 `{"status":"ok","database":"ready"}` | 503 |
| POST | `/api/demo/run` | Preview an end date and candidate variant | 200 plan, demo parameters, source, runs and comparison, no saved ID | 400, 413 |
| POST | `/api/reports` | Create a manual plan or a demo report by date | 201 `{report}` and Location | 400, 409, 413, 503 |
| GET | `/api/reports` | List report summaries, newest first | 200 `{reports, nextCursor?}` | 400, 503 |
| GET | `/api/reports/:id` | Load plan and verification summaries | 200 `{report, verifications, nextCursor?}` | 400, 404, 503 |
| POST | `/api/reports/:id/verifications` | Submit two manual runs or a bundled variant for this report | 201 `{verification}` and Location | 400, 404, 409, 413, 503 |
| GET | `/api/verifications/:id` | Reopen a snapshot | 200 `{verification}` | 400, 404, 503 |
| GET | `/api/verifications/:id/markdown` | Format the saved snapshot | 200 UTF-8 `text/markdown`, Content-Location and no-store | 400, 404, 503 |
| PUT | `/api/reports/:id/acknowledgement` | Confirm receipt of a manual report, no body | 204, empty | 400, 404 including demo reports, 503 |
| PUT | `/api/verifications/:id/acknowledgement` | Confirm receipt of a verification, no body | 204, empty | 400, 404, 503 |

Braces in the table name response fields. Both list endpoints return summaries ordered by creation time and then ID, descending. An unconfirmed manual report or verification may include `pending: true` in its summary.

## History pages

Both history routes return up to 25 summaries. When `nextCursor` is present, pass it unchanged as the URL-encoded `cursor` query parameter on the same route. Stop when the field is absent. A report detail response includes the plan on each page.

- `GET /api/reports?pending=true` lists manual reports awaiting confirmation. The permanent demo recovery key never counts as pending.
- `GET /api/reports/:id?pending=true` lists unconfirmed snapshots for that report.
- To continue a filtered history, keep `pending=true` and append `&cursor=…`. Omit both parameters to refresh the newest entries.

Malformed or repeated cursors, a different parent or filter, and unsupported `pending` values return HTTP 400. A cursor is a position in the ordered history. Newer saves appear on refresh. Pending entries can disappear after confirmation.

## Try a preview

```sh
curl -sS http://127.0.0.1:4000/api/demo/run \
  -H 'Content-Type: application/json' \
  -d '{"endDate":"2026-09-30","candidateVariant":"incomplete"}'
```

Selected fields of the response follow. The full result also contains the plan, both runs, warnings and row-level evidence.

```json
{
  "source": "computed-demo",
  "demo": { "endDate": "2026-09-30", "candidateVariant": "incomplete" },
  "comparison": {
    "target": { "scenarioId": "S4", "assessment": "fixed" },
    "verdict": "regression-detected",
    "totals": {
      "original": { "passed": 4, "failed": 1, "incomplete": 0 },
      "candidate": { "passed": 4, "failed": 1, "incomplete": 0 },
      "outcomes": { "resolved": 1, "regression": 1, "still-failing": 0, "preserved": 3, "newly-tested": 0, "inconclusive": 0 }
    }
  }
}
```

To save the same example, POST `{"mode":"demo","endDate":"2026-09-30"}` to `/api/reports`. Append `/verifications` to the returned Location and POST `{"mode":"demo","candidateVariant":"incomplete"}`. Use the **second** Location to reopen the snapshot or append `/markdown` to export it. The other candidate is `correct`. Original is always the baseline. The server runs both filters again on save and takes the date from the stored report.

## Manual example

POST this plan to `/api/reports`.

```json
{
  "mode": "manual",
  "project": "Parcel",
  "title": "Noon dispatch",
  "observedProblem": "A noon order moves to tomorrow.",
  "steps": ["Place an order at noon UTC."],
  "targetId": "S1",
  "scenarios": [
    { "id": "S1", "label": "Noon", "testReference": "S1", "assertionMode": "exact", "input": "12:00:00", "expected": true }
  ]
}
```

POST the pair below to the report's verification endpoint. Expect a `manual` source and `verified` for this one recorded scenario. A manual pair submitted against a demo plan keeps the manual label. A demo variant submitted against a manual report is invalid.

```json
{
  "mode": "manual",
  "original": {
    "revision": "shipping-v1",
    "evidence": {
      "dataset": "weekday-orders",
      "environment": { "timezone": "UTC" },
      "steps": ["Place an order at noon UTC."],
      "scenarios": [
        { "id": "S1", "label": "Noon", "testReference": "S1", "assertionMode": "exact", "input": "12:00:00", "expected": true }
      ],
      "observations": [
        { "scenarioId": "S1", "status": "fail", "actual": false, "failure": { "kind": "reported-symptom", "detail": "The noon order moved to tomorrow." } }
      ]
    }
  },
  "candidate": {
    "revision": "shipping-v2",
    "evidence": {
      "dataset": "weekday-orders",
      "environment": { "timezone": "UTC" },
      "steps": ["Place an order at noon UTC."],
      "scenarios": [
        { "id": "S1", "label": "Noon", "testReference": "S1", "assertionMode": "exact", "input": "12:00:00", "expected": true }
      ],
      "observations": [
        { "scenarioId": "S1", "status": "pass", "actual": true }
      ]
    }
  }
}
```

## Validation limits

- Reports and previews accept **256 KiB (262,144 bytes)**. A paired verification accepts **1 MiB (1,048,576 bytes)** for two copies of the scenarios plus observations. Both limits are inclusive. The browser checks the UTF-8 size of the serialized body before sending. Very large observed outputs may still need shortening.
- Use unique field names within each JSON object. Repeated names, including equivalent Unicode escapes, return HTTP 400 before any write. Separate objects can reuse names. Text fields keep literal content. Unknown fields in strict request objects, including client-supplied verdicts or sources, fail validation.
- A manual report needs a nonblank project (up to 100 characters), title (160), observed problem (8,000), 1–50 nonempty steps (2,000 each), 1–100 unique scenarios and a target among them. Optional fields are `prerequisites` (8,000) and an HTTP(S) `issueUrl`.
- Each scenario has a nonempty ID, label and test reference, an assertion mode of `exact` or `manual`, input and expected output. Each run needs a distinct nonempty revision label (up to 200 characters), dataset, at least one step, a nonempty environment of string values and arrays of at most 100 definitions and 100 observations. Environment keys cannot have surrounding spaces.
- Pass and fail require `actual`. A failure also needs a nonempty detail and a kind of `reported-symptom`, `assertion`, `setup` or `other`. Missing, skipped and blocked observations accept an optional nonempty `note`. Omitted observations become missing. See the [evidence schema](../server/src/evidence.ts).
- Use JSON strings for literal text or significant digits. Typed values support booleans, null, numbers, strings, arrays and objects. Evidence values allow up to 48 nested levels. Use well-formed Unicode. Object keys cannot contain a null byte or equal `__proto__` or `_bsontype`.
- The [number check](../server/src/evidence-value.ts) accepts equivalent forms such as `0.1` and `10e-2`. It rejects negative zero, overflow, nonzero values rounded to zero, unsafe integers and decimals that change when serialized, such as `1.0000000000000001`. Numeric JSON input needs a runtime exposing the original token to the JSON reviver. This cannot recover digits lost by an external client before transmission.

## Save contract and errors

Send a distinct UUID v4 in `Idempotency-Key` for each intentional create. Reuse that key for retries. A matching validated request returns the same ID, 201 and Location. Report keys apply across reports. Verification keys apply within the parent report. Omitting the headers makes each POST an independent save.

The UI adds `Verity-Recovery: pending` with the UUID. This also matches identical pending input across tabs. After checking the response, PUT the appropriate acknowledgement for a manual report or any verification. A demo report keeps its date match. [See the concurrency and recovery guarantees](architecture.md#recovery).

Errors include `code` and `message`. Schema errors can include `fields` with `path` and `message`.

| HTTP | Code | Action |
| --- | --- | --- |
| 400 | `INVALID_JSON`, `INVALID_INPUT` | Correct syntax, IDs, headers or submitted evidence. |
| 404 | `NOT_FOUND` | Check the route, record ID and resource type. |
| 409 | `IDEMPOTENCY_CONFLICT` | Inspect the previous save. A changed valid input requires a new key. |
| 413 | `BODY_TOO_LARGE` | Reduce the request size and resubmit the corrected draft. |
| 503 | `DATABASE_UNAVAILABLE` | Check MongoDB and retry reads. Inspect saved history before retrying a write. |
| 500 | `INTERNAL_ERROR` | Investigate the failure and reconcile a possible save before retrying. |

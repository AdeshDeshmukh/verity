## `Verity synthetic demo` — `Inclusive end-date filter · 2026-09-30 UTC`

**Regression detected** · Computed demo · synthetic data · 2026-09-30 UTC

Recorded passes 4/5 → 4/5 · Regressions 1

- Target `S4` · fixed
- Original `demo:original` → Candidate `demo:incomplete`
- Report `6b2e864897c4e758bf12bf01` · Verification `6b2e864897c4e758bf12bf02`

### Scenario results

| Scenario | Original | Candidate | Outcome |
| --- | --- | --- | --- |
| `S4` · `Sep 30 at 15:00`<br>Target · Exact value | Fail<br>Expected `true`<br>Actual `false`<br>reported-symptom · `A record on or before the end date was excluded.` | Pass<br>Expected `true`<br>Actual `true` | Resolved |
| `S5` · `Oct 1 at midnight`<br>Exact value | Pass<br>Expected `false`<br>Actual `false` | Fail<br>Expected `false`<br>Actual `true`<br>assertion · `A record after the end date was included.` | Regression |
| `S1` · `Sep 28 at noon`<br>Exact value | Pass<br>Expected `true`<br>Actual `true` | Pass<br>Expected `true`<br>Actual `true` | Preserved |
| `S2` · `Sep 29 at noon`<br>Exact value | Pass<br>Expected `true`<br>Actual `true` | Pass<br>Expected `true`<br>Actual `true` | Preserved |
| `S3` · `Sep 30 at midnight`<br>Exact value | Pass<br>Expected `true`<br>Actual `true` | Pass<br>Expected `true`<br>Actual `true` | Preserved |

### Untested cases

None.

### Reproduction

Observed problem — `Selecting an end date excludes records from later on that date.`

Prerequisites — `Bundled synthetic UTC records.`

1. `Apply the inclusive UTC end-date filter to the synthetic records.`

In Verity, open **Explore demo**, set the UTC end date to `2026-09-30` and choose **Incomplete fix**.

### Test conditions

- **Original** `demo:original` · Dataset `synthetic-date-boundaries-v1` · Environment `{"timezone":"UTC","runtime":"Verity bundled date filters"}` · Steps `["Apply the inclusive UTC end-date filter to the synthetic records."]`
- **Candidate** `demo:incomplete` · Dataset `synthetic-date-boundaries-v1` · Environment `{"timezone":"UTC","runtime":"Verity bundled date filters"}` · Steps `["Apply the inclusive UTC end-date filter to the synthetic records."]`

### Scenario inputs

- `S4` · `{"timestamp":"2026-09-30T15:00:00Z","endDate":"2026-09-30"}` · Reference `inclusive-utc-end-date`
- `S5` · `{"timestamp":"2026-10-01T00:00:00Z","endDate":"2026-09-30"}` · Reference `inclusive-utc-end-date`
- `S1` · `{"timestamp":"2026-09-28T12:00:00Z","endDate":"2026-09-30"}` · Reference `inclusive-utc-end-date`
- `S2` · `{"timestamp":"2026-09-29T12:00:00Z","endDate":"2026-09-30"}` · Reference `inclusive-utc-end-date`
- `S3` · `{"timestamp":"2026-09-30T00:00:00Z","endDate":"2026-09-30"}` · Reference `inclusive-utc-end-date`

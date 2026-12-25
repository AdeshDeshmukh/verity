# Walk through Verity

[Back to Verity](../README.md) · [Watch the narrated demo · 1:02](verity-demo.mp4) · [Transcript](verity-demo.md) · [Captions](verity-demo.en.srt)

[Run locally](../README.md#run-locally) · [Read the exported report](example-verification.md) · [How the verdict works](architecture.md)

These are Chromium captures of the built React app using Express and an isolated MongoDB database. All records are synthetic. Desktop views use a 1,240 px page width. Long pages include the content below the fold. The history and export images focus on their respective panels.

## Start with a boundary

Select the two cards to flip the calendar. A filter through September 30 should include that afternoon and exclude the next midnight. **Explore demo** opens the comparison.

![Verity landing page with September 30, the two boundary records and Explore demo](screenshots/landing.png)

## Find the regression

Select **Changes only** to isolate S4 and S5. Select a bar or row to inspect the expected value and both outputs. The incomplete fix moved the failure from one input to another.

![Equal 4 of 5 totals with S4 resolved and S5 incorrectly included at midnight](screenshots/regression.png)

Choose **Save snapshot** to preserve the incomplete fix. Then select **Correct fix** and inspect S5. Excluding the upper bound preserves the original result for October 1. Save again to keep a second comparison.

![Correct fix passing all five checks with the next midnight excluded and no regressions](screenshots/correct-fix.png)

## Review a manual comparison

For a different example, create a report for a shipping cutoff. A noon order should qualify for same-day dispatch. One second later it should not. Use **Text** for the clock times and **JSON** for the boolean expectations.

![New report with the shipping problem, reproduction steps, two scenarios and S1 selected as the target](screenshots/new-report.png)

Record a failure for the original noon order and a pass for the candidate. For S2, deliberately change the candidate input to `12:00:02` before entering its result. The candidate now has two recorded passes, but the reviewer still needs a run at `12:00:01`. Verity flags S2 while keeping S1 resolved.

![Manual evidence with both revisions, a changed S2 input, an inconclusive row and a Needs review verdict](screenshots/manual-review.png)

## Reopen an earlier result

**Reports** lists the two examples. Open the date-filter report and choose the earlier verification.

![Saved manual shipping report and computed date-filter report](screenshots/reports.png)

![Two independent snapshots under the same date-filter report with different revisions and verdicts](screenshots/history.png)

The original snapshot still shows the regression after saving the correction. The live save and replay controls are absent from the saved view.

![Read-only incomplete fix snapshot showing S5 still regressed and the Export Markdown action](screenshots/saved-review.png)

### Long histories

When a history exceeds 25 entries, choose **Load more reports** or **Load more verifications**. Keyboard focus moves to the first newly loaded link.

![Load more reports after the first 25 summaries](screenshots/pagination.png)

Choose **Pending only** to find unconfirmed saves, even on older pages. Confirm a save here without submitting another copy. **Show all** returns to the newest entries.

![A single pending report with Confirm save and Show all](screenshots/pending.png)

## Share the evidence

Choose **Export Markdown**. Check the [complete generated text](example-verification.md) before using **Copy Markdown**. The IDs in this example belong to the disposable capture database.

![Selectable Markdown preview of the earlier 4 of 5 regression, with the Copy Markdown button](screenshots/markdown.png)

## On a narrow screen

At 390 px the inspector moves below the comparison. Select a row, then scroll down to its evidence. On wide manual tables, focus the table region with Tab and scroll with the arrow keys.

<img src="screenshots/mobile.png" width="390" alt="Phone-width demo with the scenario comparison stacked above the S5 inspector and save action">

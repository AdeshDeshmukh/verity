# Verity · Demo transcript

[Watch the demo](verity-demo.mp4) · [English captions](verity-demo.en.srt) · [Back to the README](../README.md)

The demo uses five synthetic records. Times are in UTC.

## 00:00 · Would you merge it?

Both versions pass four out of five tests. Would you merge this fix? Look at midnight. Verity shows us the patch just let October first slip into September.

*On screen* — Both runs pass four checks. S4 fails in the original, and S5 fails in the candidate. The mobile view scrolls to the midnight regression.

## 00:13 · Where the filter fails

We asked for every record through September thirtieth. The original filter stopped at midnight, so it missed this afternoon record. The patch brings it back. But it also includes the first instant of October.

*On screen* — The clock advances to 15:00 on September 30 (S4). The calendar flips to midnight on October 1 (S5). Only S4 belongs in the result.

## 00:29 · One fix, one regression

Turn on Changes only, and you can see the trade. One fix, one regression. Now watch what happens when we stop just before midnight. September stays in. October stays out. All five checks pass.

*On screen* — The comparison changes from `time <= Oct 1, 00:00` to `time < Oct 1, 00:00`. The corrected filter passes all five scenarios.

## 00:45 · From snapshot to pull request

Save a snapshot, and Verity keeps both revisions and the evidence together. Reopen it, export the Markdown, and paste it into your pull request. Now your reviewer can see exactly what changed.

*On screen* — The two revisions and the comparison stack into a saved snapshot. The Markdown preview opens, then a sample pull request shows five passing checks and no regressions.

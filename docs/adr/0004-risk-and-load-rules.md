# ADR 0004: Risk bins, load rules and mile attribution

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

The brief's risk table leaves boundaries open. Wind bins are written as whole numbers (25-34, 35-44), so 34.5 mph has no row. Rain and snow bins share their edges (0.10-0.25 and 0.25-0.50), so 0.25 has two rows. The top bins use different signs: wind is "≥55", rain is ">1.00", snow is ">3.0". Forecast values are decimals, so every one of these cases occurs.

The brief also asks for "Severe miles" and "High miles" but weather is sampled at points, so we need a rule for turning point levels into miles.

## Decision

Bins are continuous and the lower bound is inclusive, except where the brief's own sign says otherwise at the top.

| | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind mph | < 25 | [25, 35) | [35, 45) | [45, 55) | ≥ 55 |
| Rain in/hr | < 0.10 | [0.10, 0.25) | [0.25, 0.50) | [0.50, 1.00] | > 1.00 |
| Snow in/hr | < 0.5 | [0.5, 1.0) | [1.0, 2.0) | [2.0, 3.0] | > 3.0 |

So 34.5 mph is Moderate, 0.25 in/hr rain is High, exactly 1.00 in/hr rain and 3.0 in/hr snow are Severe, and 55 mph is No Travel. Values are classified as received, with no rounding first.

Load rules change the wind level only, and compare load weight with strict `>`:
- wind ≥ 55: No Travel for any load (already the table).
- wind in [45, 55) and load > 30,000 lb: No Travel.
- wind in [35, 45) and load > 40,000 lb: Severe.

Exactly 30,000 lb and 40,000 lb do not trigger. The weight compared is the load the user typed, not gross weight.

Checkpoint level = worst of wind (after load rules), rain and snow. If any of the three is unknown and the rest are below No Travel, the level is unknown.

Miles: a checkpoint's level applies from the midpoint between it and the previous checkpoint to the midpoint between it and the next. The first checkpoint starts at mile 0 and the last ends at the route's end. Every mile gets exactly one level, including the last partial interval.

Average risk = sum(level x miles) / miles with a known level, levels 0 to 4.

## Alternatives

- Round wind to a whole number first. Then 34.5 becomes 34 or 35 depending on the rounding mode, and the answer depends on an implementation detail.
- Upper bound inclusive on shared edges. Equally defensible for 0.25. Lower-inclusive matches the wind row, where 25 is clearly Moderate.
- Rain at exactly 1.00 as No Travel, to match wind's "≥". The brief wrote ">" for rain and snow, so we follow it.
- Apply load rules to gross weight. The brief says "load", and its thresholds (30,000 and 40,000 lb) read as cargo figures.
- Forward attribution: a checkpoint's level covers the interval after it. The destination checkpoint would then cover zero miles, and a mile could be graded by a sample almost a full interval behind it. Midpoints halve that distance.
- Worst of the two surrounding checkpoints. Cautious, but it doubles the miles of every bad sample.

## Consequences

- Each boundary has a test, so the choice is visible and cheap to change.
- At a 50 mile interval one sample stands for up to 50 miles of road. A narrow storm between checkpoints is missed. The 10 mile interval exists for that.
- The backend inserts vertices at the midpoints so `segments` line up with the attribution.
- A checkpoint with one unknown value and one No Travel value is No Travel. Known danger wins over missing data.
- Unknown miles are left out of the average, so a route with gaps can show a low average. Ranking handles this (ADR 0005) and the summary shows unknown miles next to it.

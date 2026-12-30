# ADR 0005: Route recommendation

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

The brief says to prefer, in order: fewest Severe miles, fewest High miles, lowest average risk, shortest travel time. Two problems with using that list as written.

First, it does not mention No Travel. Read literally, a route with 40 No Travel miles and 0 Severe miles beats a route with 0 No Travel miles and 5 Severe miles on the first rule. That sends the truck into the worst weather on the map.

Second, miles and averages are floats built from sums of segment lengths. Two routes that are equal for any practical purpose can differ at the tenth decimal, and then travel time never gets to break the tie.

## Decision

Routes are sorted by this key, compared left to right (lexicographic):

1. No Travel miles (added)
2. Severe miles, plus unknown miles
3. High miles
4. Average risk
5. Travel time

Before comparing, miles are rounded to 0.1 and average risk to 0.01. These are the same values the API returns, so what the user sees is what was compared.

Unknown miles count as Severe miles for ranking. A route with missing forecast cannot win on the strength of the gap.

If every route has No Travel miles, `do_not_depart` is true. The top-ranked route is still returned and shown as the least bad option, not as a recommendation.

The response carries a `reason` sentence naming the first rule that separated the winner from the runner-up, with both numbers.

## Alternatives

- The brief's four rules exactly. Fails the No Travel case above.
- Weighted score (for example miles x level squared, plus a time penalty). It would "balance" risk and time in the everyday sense, but every weight is our invention, the result is hard to explain to a driver, and the brief gives an order, not weights.
- Drop routes with No Travel miles, then apply the four rules. Same result when at least one clean route exists, but needs a second code path for when none does. One sort key covers both.
- Fold No Travel miles into Severe miles. Loses the difference between a bad stretch and a closed one.
- Treat unknown as Low or ignore it. A route through a forecast gap would look like the safest one.
- Compare raw floats. Time tie-break would almost never fire.

## Consequences

- The order is strict. A route with 0.1 fewer Severe miles wins even if it is three hours longer. That is what the brief's list says, and it is the cautious reading. Travel time only decides between routes that are equal on risk. The cards show time and miles for every route, so the driver can overrule it.
- When the weather is calm everywhere, all risk keys tie at zero and the fastest route wins. This is the common case and it behaves as a normal router would.
- Rounding to 0.1 mi means two routes 0.04 mi apart on Severe miles are treated as equal. Accepted: the weather sampling is far coarser than that.
- Counting unknown as Severe can rank a route with a forecast gap below one with real High weather. Cautious on purpose, and the UI shows unknown miles so the reason is visible.
- Adding rule 1 goes beyond the brief's text. It is stated in the README and in the UI's "how this was ranked" text.

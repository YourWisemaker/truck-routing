import pytest

from planner.recommendation import do_not_depart, explain, rank, summarize
from planner.sampling import Span
from tests.helpers import candidate


def test_average_is_weighted_by_miles_and_skips_unknown():
    summary = summarize([Span(0, 90, 0), Span(90, 100, 3), Span(100, 150, None)])
    assert summary.average_risk == 0.3
    assert summary.worst_level == 3
    assert summary.miles_by_level["unknown"] == 50


def test_all_unknown_has_no_average_or_worst_level():
    summary = summarize([Span(0, 100, None)])
    assert (summary.average_risk, summary.worst_level) == (None, None)


# Each winner is worse on every later criterion.
@pytest.mark.parametrize(
    ("winner", "loser", "reason"),
    [
        (
            candidate(severe=100, duration_s=90_000),
            candidate(low=99, no_travel=1),
            "Fewest No Travel miles (0.0 vs 1.0 on the next best route).",
        ),
        (
            candidate(low=0, high=95, severe=5, duration_s=90_000),
            candidate(low=94, severe=6),
            "Fewest Severe miles (5.0 vs 6.0 on the next best route). Tied on No Travel miles.",
        ),
        (
            candidate(moderate=95, high=5, duration_s=90_000),
            candidate(low=94, high=6),
            "Fewest High miles (5.0 vs 6.0 on the next best route). "
            "Tied on No Travel miles, Severe miles.",
        ),
        (
            candidate(low=90, moderate=10, duration_s=90_000),
            candidate(low=80, moderate=20),
            "Lowest average risk (0.10 vs 0.20 on the next best route). "
            "Tied on No Travel miles, Severe miles, High miles.",
        ),
        (
            candidate(low=100, duration_s=36_000),
            candidate(low=100, duration_s=39_600),
            "Shortest driving time (10 h 0 min vs 11 h 0 min on the next best route). "
            "Tied on No Travel miles, Severe miles, High miles, average risk.",
        ),
    ],
)
def test_each_criterion_decides_in_order(winner, loser, reason):
    assert rank([loser, winner]) == [1, 0]
    assert rank([winner, loser]) == [0, 1]
    assert explain([winner, loser]) == reason


def test_float_noise_does_not_block_the_time_tie_break():
    slow = candidate(low=90, moderate=10, duration_s=40_000)
    fast = candidate(low=90.00001, moderate=10.00001, duration_s=36_000)
    assert rank([slow, fast]) == [1, 0]


def test_unknown_miles_count_as_severe_and_the_reason_says_so():
    known, unknown = candidate(severe=5, low=95), candidate(low=90, unknown=10)
    assert rank([unknown, known]) == [1, 0]
    assert explain([known, unknown]) == (
        "Fewest Severe miles (5.0 vs 10.0 on the next best route). Tied on No Travel miles. "
        "Miles without a forecast count as Severe."
    )


def test_do_not_depart_only_when_every_route_has_no_travel_miles():
    clear, blocked, worse = (
        candidate(low=100),
        candidate(low=99, no_travel=1),
        candidate(low=90, no_travel=10),
    )
    assert not do_not_depart([blocked, clear])
    assert do_not_depart([worse, blocked])
    assert rank([worse, blocked]) == [1, 0]
    assert explain([blocked, worse]) == (
        "Do not depart: every route has No Travel miles. "
        "Fewest No Travel miles (1.0 vs 10.0 on the next best route)."
    )


def test_single_route_and_total_tie():
    route = candidate(low=100)
    assert explain([route]).startswith("Only one route exists")
    assert explain([route, route]) == "The top two routes tie on weather risk and driving time."

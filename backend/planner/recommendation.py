"""Route summaries, ranking, and the sentence that explains the winner."""

from collections.abc import Callable
from dataclasses import dataclass

from planner.risk import SEVERE
from planner.sampling import Span

LEVEL_NAMES = {
    0: "low",
    1: "moderate",
    2: "high",
    3: "severe",
    4: "no_travel",
    None: "unknown",
}


@dataclass(frozen=True)
class Summary:
    miles_by_level: dict[str, float]
    average_risk: float | None  # None when every mile is unknown
    worst_level: int | None


@dataclass(frozen=True)
class Candidate:
    summary: Summary
    duration_s: float

    def miles(self, name: str) -> float:
        return self.summary.miles_by_level[name]


@dataclass(frozen=True)
class Criterion:
    superlative: str
    name: str
    value: Callable[[Candidate], float]
    show: Callable[[float], str]


def summarize(spans: list[Span]) -> Summary:
    miles = dict.fromkeys(LEVEL_NAMES.values(), 0.0)
    for span in spans:
        miles[LEVEL_NAMES[span.level]] += span.length_mi
    known = [span for span in spans if span.level is not None]
    known_mi = sum(span.length_mi for span in known)
    weighted = sum(span.level * span.length_mi for span in known)
    return Summary(
        miles_by_level={name: round(value, 1) for name, value in miles.items()},
        average_risk=round(weighted / known_mi, 2) if known_mi else None,
        worst_level=max((span.level for span in known), default=None),
    )


def _severe_or_unknown_miles(candidate: Candidate) -> float:
    return round(candidate.miles("severe") + candidate.miles("unknown"), 1)


def _average_risk(candidate: Candidate) -> float:
    average = candidate.summary.average_risk
    return SEVERE if average is None else average


def _hours_minutes(minutes: float) -> str:
    hours, rest = divmod(minutes, 60)
    return f"{hours} h {rest} min"


# In order of importance. Values are rounded to what the user sees, so float noise never decides.
CRITERIA = (
    Criterion("Fewest", "No Travel miles", lambda c: c.miles("no_travel"), "{:.1f}".format),
    Criterion("Fewest", "Severe miles", _severe_or_unknown_miles, "{:.1f}".format),
    Criterion("Fewest", "High miles", lambda c: c.miles("high"), "{:.1f}".format),
    Criterion("Lowest", "average risk", _average_risk, "{:.2f}".format),
    Criterion("Shortest", "driving time", lambda c: round(c.duration_s / 60), _hours_minutes),
)


def rank(candidates: list[Candidate]) -> list[int]:
    """Candidate positions, best first."""

    def key(position: int) -> tuple:
        candidate = candidates[position]
        return (*(c.value(candidate) for c in CRITERIA), candidate.duration_s)

    return sorted(range(len(candidates)), key=key)


def do_not_depart(candidates: list[Candidate]) -> bool:
    return all(c.miles("no_travel") > 0 for c in candidates)


def explain(ranked: list[Candidate]) -> str:
    """Why the first candidate won, given candidates in rank order."""
    warning = "Do not depart: every route has No Travel miles. " if do_not_depart(ranked) else ""
    return warning + _compare(ranked)


def _compare(ranked: list[Candidate]) -> str:
    if len(ranked) == 1:
        return "Only one route exists for this trip, so there is nothing to compare it with."
    best, runner_up = ranked[:2]
    tied = []
    for criterion in CRITERIA:
        if criterion.value(best) != criterion.value(runner_up):
            return _decided_by(criterion, best, runner_up, tied)
        tied.append(criterion.name)
    return "The top two routes tie on weather risk and driving time."


def _decided_by(
    criterion: Criterion, best: Candidate, runner_up: Candidate, tied: list[str]
) -> str:
    a, b = (criterion.show(criterion.value(c)) for c in (best, runner_up))
    sentences = [f"{criterion.superlative} {criterion.name} ({a} vs {b} on the next best route)."]
    if tied:
        sentences.append(f"Tied on {', '.join(tied)}.")
    unknown = best.miles("unknown") + runner_up.miles("unknown")
    if criterion.value is _severe_or_unknown_miles and unknown:
        sentences.append("Miles without a forecast count as Severe.")
    return " ".join(sentences)

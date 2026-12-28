"""Shapes shared by every engine. An engine is a generator that yields (progress, frame) and returns a result."""

from collections.abc import Generator

Engine = Generator[tuple[float, dict], None, dict]


def kpi(key, label, unit, baseline, scenario, better="lower", digits=2):
    clean = lambda v: None if v is None else round(float(v), digits)  # noqa: E731
    return {"key": key, "label": label, "unit": unit, "baseline": clean(baseline), "scenario": clean(scenario), "better": better}


def chart(key, title, unit, x_label, series, points):
    return {"key": key, "title": title, "unit": unit, "xLabel": x_label, "series": [{"key": k, "label": v} for k, v in series], "points": points}


def rounded(values, digits=2):
    return [round(float(v), digits) for v in values]

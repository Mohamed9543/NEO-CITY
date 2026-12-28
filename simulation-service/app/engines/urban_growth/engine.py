"""Urban growth: yearly floor-space demand placed by a seeded multinomial logit choice."""

import numpy as np

from ...models.result import Engine, chart, kpi, rounded

# weight of: closeness to the centre, closeness to transit, closeness to green space, existing height
POLICIES = {"compact": (2.6, 1.8, 0.4, -0.2), "balanced": (1.0, 0.9, 0.9, -0.8), "dispersed": (-0.6, 0.2, 1.4, -1.8)}
HOME_AREA = 32  # m² per resident
NET = 0.8  # floor area / footprint area
GREEN_BUILD = 1.6  # m² of floor space per m² of green land lost
TRIPS = 0.62  # exponent of traffic growth against floor space: denser cities drive less per person


def run(city, params, seed) -> Engine:
    rng = np.random.default_rng(seed)
    b = city.buildings
    column = lambda f: np.array([f(x) for x in b], dtype=float)  # noqa: E731
    xz = np.array([(x.x, x.z) for x in b])
    codes = [d.code for d in city.districts]
    district = np.array([codes.index(x.district) for x in b])
    home = np.array([x.type == "residential" for x in b])
    fixed = np.array([x.type in ("civic", "hospital", "school", "transport", "industrial") for x in b])
    plate = column(lambda x: x.width * x.depth) * NET
    start = column(lambda x: x.floors)
    floors = start.copy()
    ceiling = np.floor(start * (1 + params.heightLimit / 100) + 1e-9)

    def closeness(kinds):
        points = np.array([(d.x, d.z) for d in city.districts if d.kind in kinds])
        if not len(points):
            return np.zeros(len(b))
        return np.exp(-np.sqrt(((xz[:, None] - points[None]) ** 2).sum(axis=2)).min(axis=1) / 350)

    weights = POLICIES[params.policy]
    appeal = weights[0] * closeness({"downtown"}) + weights[1] * closeness({"transport"}) + weights[2] * closeness({"green"})
    green = np.array([d.greenAreaM2 for d in city.districts])
    green0, buildable = green.sum(), green * (1 - params.greenProtection / 100)
    people0 = sum(d.population for d in city.districts)
    work0 = float((plate * start)[~home & ~fixed].sum())
    space0 = float((plate * start).sum())
    load0 = np.average([r.volume / r.capacity for r in city.roads], weights=[r.length for r in city.roads])
    unmet_home = unmet_work = 0.0
    infill = np.zeros(len(codes))
    points, frames = [], []

    def place(need, group):
        """Adds whole floors one at a time where the choice model prefers them; returns what did not fit."""
        nonlocal floors
        while need > 0:
            open_ = group & (floors + 1 <= ceiling) & (plate <= need * 1.5)
            if not open_.any():
                return need
            utility = appeal + weights[3] * (floors / start - 1) + rng.gumbel(0, 0.35, len(b))
            pick = int(np.argmax(np.where(open_, utility, -np.inf)))
            floors[pick] += 1
            need -= plate[pick]
        return 0.0

    def spill(need):
        """Demand that does not fit upwards takes unprotected green land."""
        for i in np.argsort(-buildable):
            land = min(buildable[i], max(0, need) / GREEN_BUILD)
            green[i] -= land
            buildable[i] -= land
            infill[i] += land * GREEN_BUILD
            need -= land * GREEN_BUILD
        return max(0.0, need)

    for year in range(1, params.years + 1):
        growth = (1 + params.annualGrowth / 100) ** year
        if params.annualGrowth >= 0:
            previous = (1 + params.annualGrowth / 100) ** (year - 1)
            unmet_home = spill(place((growth - previous) * people0 * HOME_AREA + unmet_home, home))
            unmet_work = spill(place((growth - previous) * work0 + unmet_work, ~home & ~fixed))
        people = people0 * growth - unmet_home / HOME_AREA
        space = float((plate * floors).sum() + infill.sum()) if params.annualGrowth >= 0 else space0 * growth
        load = load0 * (space / space0) ** TRIPS / (1 + params.roadInvestment / 100) ** year
        points.append({"x": year, "scenario": round(people), "baseline": round(people0)})
        frames.append((load, people))
        yield year / params.years, {
            "t": year, "label": f"Year {year}", **({"keys": {"buildings": [x.code for x in b]}} if year == 1 else {}),
            "floors": [int(f) for f in floors], "green": rounded(green / np.maximum([d.greenAreaM2 for d in city.districts], 1), 3),
            "kpi": {"Population": f"{people:,.0f}", "Road load": f"{100 * load:.0f}%", "Green per person": f"{green.sum() / max(people, 1):.0f} m²"},
        }

    load, people = frames[-1]
    added = np.bincount(district, plate * (floors - start), len(codes)) + infill
    height = float(np.average(floors, weights=plate))
    return {
        "summary": [
            kpi("population", "Population", "people", people0, people, "higher", 0),
            kpi("floorspace", "Built floor space", "thousand m²", space0 / 1000, (float((plate * floors).sum()) + infill.sum()) / 1000, "higher", 0),
            kpi("height", "Average height", "floors", np.average(start, weights=plate), height, "lower", 1),
            kpi("green", "Green space per person", "m²", green0 / people0, green.sum() / max(people, 1), "higher", 1),
            kpi("road", "Average road load", "% of capacity", 100 * load0, 100 * load, "lower", 1),
            kpi("unmet", "People without housing", "people", 0, unmet_home / HOME_AREA, "lower", 0),
        ],
        "charts": [chart("population", "Population", "people", "Years", [("scenario", "Scenario"), ("baseline", "Today")], points)],
        "highlights": {"title": "Floor space added by district", "unit": "thousand m²", "items": [{"code": codes[i], "district": codes[i], "value": round(added[i] / 1000, 1)} for i in np.argsort(-added) if added[i] > 0]},
        "facts": {"buildingsExtended": int((floors > start).sum()), "greenLostM2": round(float(green0 - green.sum())), "unmetWorkspaceM2": round(unmet_work)},
        "assumptions": [f"Each new resident needs {HOME_AREA} m² of floor space, and workspace grows at the same rate as population.", "Extra floors go up on existing plots first. What does not fit takes green land that is not protected.", f"Traffic grows with floor space to the power {TRIPS}."],
        "limitations": ["Land prices, demolition, planning consent and construction time are not modelled.", "Schools, hospitals and industry keep their present size.", "With negative growth, buildings empty but are not removed."],
    }

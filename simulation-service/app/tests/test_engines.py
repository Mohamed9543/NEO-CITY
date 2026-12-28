import json

import numpy as np
import pytest

from app.engines import ENGINES
from app.models.network import CellModel, Links, Turns

from .conftest import value

DEFAULTS = {"energy": {"solarAdoption": 0}, "pollution": {}, "traffic": {}, "evacuation": {}}


@pytest.mark.parametrize("kind", ENGINES)
def test_same_input_gives_the_same_output(simulate, kind):
    assert json.dumps(simulate(kind)) == json.dumps(simulate(kind))


@pytest.mark.parametrize("kind", ENGINES)
def test_frames_are_bounded_and_finite(simulate, kind):
    result, frames = simulate(kind)
    assert 1 <= len(frames) <= 120
    json.dumps([result, frames], allow_nan=False)
    assert result["assumptions"] and result["limitations"] and result["charts"][0]["points"]


@pytest.mark.parametrize("kind,params", DEFAULTS.items())
def test_unchanged_city_matches_its_baseline(simulate, kind, params):
    result, _ = simulate(kind, **params)
    for item in result["summary"]:
        if item["baseline"] is not None:
            assert item["scenario"] == pytest.approx(item["baseline"], rel=1e-6), item["key"]


def test_seed_changes_random_engines(simulate):
    assert simulate("traffic", seed=1)[0]["summary"] != simulate("traffic", seed=2)[0]["summary"]


# Traffic -------------------------------------------------------------------------------------------------


def test_cell_model_conserves_vehicles():
    links = Links(np.arange(3), np.array([0, 1, 2]), np.array([1, 2, 3]), np.full(3, 150.0), np.full(3, 14.0), np.full(3, 0.5), np.full(3, 0.145))
    model = CellModel(links, 2, 3.0)
    turns = Turns(np.array([0, 1]), np.array([1, 2]), np.ones(2))
    model.factor[2] = 0.1  # a bottleneck, so the queue has to spill back
    for _ in range(600):
        model.step(np.array([0.6, 0, 0]), turns, np.array([0, 0, 1.0]), 1.0)
    assert model.n.sum() + model.waiting.sum() + model.arrived == pytest.approx(360)
    assert model.n.min() >= 0 and (model.n <= model.room + 1e-9).all()
    assert model.arrived == pytest.approx(600 * model.dt * 0.05, rel=0.05)  # discharge equals the bottleneck
    assert model.waiting[0] > 0


def test_more_traffic_is_slower_and_less_is_faster(simulate):
    speeds = [value(simulate("traffic", trafficChange=c)[0], "speed") for c in (-40, 0, 40, 100)]
    assert speeds == sorted(speeds, reverse=True)


def test_closing_a_bridge_slows_the_network_and_empties_the_bridge(simulate):
    result, frames = simulate("traffic", closedRoads=["RD-118"])
    assert value(result, "speed") < value(result, "speed", "baseline")
    at = frames[0]["keys"]["roads"].index("RD-118")
    assert all(f["roads"][at] == -1 and f["vehicles"][at] == 0 for f in frames)


def test_incident_congests_its_own_road(simulate):
    _, frames = simulate("traffic", incidentRoad="RD-118", incidentSeverity=100, incidentStart=10, incidentDuration=15)
    at = frames[0]["keys"]["roads"].index("RD-118")
    before, during = (np.mean([f["roads"][at] for f in frames if lo < f["t"] <= hi]) for lo, hi in ((0, 10), (12, 25)))
    assert during > before + 0.3


def test_unknown_road_is_refused(simulate):
    with pytest.raises(ValueError, match="RD-999"):
        simulate("traffic", closedRoads=["RD-999"])


# Energy --------------------------------------------------------------------------------------------------


def test_energy_balance_closes(simulate):
    result, _ = simulate("energy", solarAdoption=100, windCapacity=120, season="summer")
    demand, grid, share = (value(result, k) for k in ("demand", "grid", "renewable"))
    assert demand - grid == pytest.approx(demand * share / 100, rel=0.01)
    assert value(result, "spare") > 0


def test_solar_adoption_is_monotone(simulate):
    grid = [value(simulate("energy", solarAdoption=a)[0], "grid") for a in (0, 25, 50, 100)]
    assert grid == sorted(grid, reverse=True) and grid[0] > grid[-1]


def test_efficiency_cuts_demand_proportionally(simulate):
    result, _ = simulate("energy", solarAdoption=0, consumptionCut=20)
    assert value(result, "demand") == pytest.approx(0.8 * value(result, "demand", "baseline"), rel=1e-3)


# Pollution -----------------------------------------------------------------------------------------------


def test_cleaner_traffic_and_stronger_wind_reduce_exposure(simulate):
    base = value(simulate("pollution")[0], "exposure")
    assert value(simulate("pollution", evShare=80)[0], "exposure") < base
    assert value(simulate("pollution", greenIncrease=100)[0], "exposure") < base
    assert value(simulate("pollution", windSpeed=8)[0], "exposure") < base
    assert value(simulate("pollution", trafficChange=50)[0], "exposure") > base


def test_plume_moves_downwind(simulate):
    def centre(direction):
        _, frames = simulate("pollution", hours=2, windDirection=direction)
        grid = frames[0]["grid"]
        field = np.array(frames[-1]["field"]).reshape(grid["rows"], grid["cols"])
        extra = np.maximum(0, field - 5)
        return (extra.sum(axis=0) @ np.arange(grid["cols"])) / extra.sum()

    assert centre(270) > centre(90) + 1  # a west wind carries pollution east


# Urban growth --------------------------------------------------------------------------------------------


def test_growth_respects_the_height_limit(simulate, city):
    _, frames = simulate("urban_growth", years=20, annualGrowth=4, heightLimit=50)
    assert all(now <= b.floors * 1.5 for now, b in zip(frames[-1]["floors"], city.buildings))


def test_full_protection_keeps_all_green_space(simulate):
    result, frames = simulate("urban_growth", years=30, annualGrowth=5, greenProtection=100, heightLimit=10)
    assert result["facts"]["greenLostM2"] == 0 and set(frames[-1]["green"]) == {1.0}
    assert value(result, "unmet") > 0


def test_population_follows_the_growth_rate(simulate):
    result, _ = simulate("urban_growth", years=10, annualGrowth=2, heightLimit=300)
    assert value(result, "population") == pytest.approx(value(result, "population", "baseline") * 1.02**10, rel=0.01)


# Evacuation ----------------------------------------------------------------------------------------------


def test_everyone_gets_out_and_slower_conditions_take_longer(simulate):
    base, _ = simulate("evacuation")
    slow, _ = simulate("evacuation", walkingSpeed=0.7)
    crowded, _ = simulate("evacuation", populationFactor=200, roadwayShare=0)
    assert value(base, "stranded") == 0
    assert value(slow, "clear") > value(base, "clear") and value(crowded, "clear") > value(base, "clear")
    # Nobody can be faster than walking the zone in a straight line from its nearest junction.
    assert value(base, "clear") > 2


def test_blocked_exits_are_reported_not_hidden(simulate, city):
    zone = next(d for d in city.districts if d.code == "GR")
    inside = {n.code for n in city.nodes if np.hypot(n.x - zone.x, n.z - zone.z) <= 150}
    closed = [r.code for r in city.roads if r.from_ in inside or r.to in inside]
    assert inside and len(closed) <= 20
    result, _ = simulate("evacuation", district="GR", radius=150, closedRoads=closed)
    assert value(result, "stranded") == value(result, "people") and value(result, "clear") is None

"""Energy: hourly demand of every building against rooftop solar, wind and grid import."""

import numpy as np

from ...models.result import Engine, chart, kpi, rounded

# mean temperature °C, daily swing, day length h, clear-sky peak W/m², mean cloud, mean wind m/s
SEASONS = {
    "winter": (6, 3, 9, 660, 0.55, 5.2), "spring": (14, 5, 13, 850, 0.42, 4.6),
    "summer": (24, 6, 15, 980, 0.25, 3.8), "autumn": (14, 4, 11, 760, 0.48, 4.9),
}
PANEL_KW_PER_M2 = 0.2
ROOF_SHARE = 0.45  # usable part of a roof
PERFORMANCE = 0.84  # inverter, wiring and soiling losses
REFERENCE_EFFICIENCY = 0.75
MAX_FRAMES = 112


def weather(season, hours, rng):
    mean, swing, daylight, peak, cloud_mean, wind_mean = SEASONS[season]
    hour = np.arange(hours) % 24
    slow = lambda size: np.interp(np.arange(hours), np.arange(0, hours + 12, 12), rng.normal(0, 1, len(np.arange(0, hours + 12, 12)))) * size  # noqa: E731
    cloud = np.clip(cloud_mean + slow(0.22), 0, 1)
    sun = np.where(np.abs(hour - 13) < daylight / 2, np.sin((hour - 13 + daylight / 2) / daylight * np.pi), 0)
    return {
        "temperature": mean + swing * np.sin((hour - 9) / 24 * 2 * np.pi) + slow(1.8),
        "irradiance": np.maximum(0, sun) * peak * (1 - 0.72 * cloud),
        "wind": np.clip(wind_mean + slow(1.6), 0.3, 14),
    }


def run(city, params, seed) -> Engine:
    rng = np.random.default_rng(seed)
    hours = params.days * 24
    sky = weather(params.season, hours, rng)
    b = city.buildings
    column = lambda f: np.array([f(x) for x in b], dtype=float)  # noqa: E731
    base = column(lambda x: x.grossArea * city.model.eui[x.type] / 8760)
    profile = np.array([city.model.occupancy[x.type] for x in b]) / 100
    efficiency, solar = column(lambda x: x.efficiency), column(lambda x: x.solarKw)
    district = np.array([[d.code for d in city.districts].index(x.district) for x in b])

    # A seeded order makes adoption nested: 40% includes every roof chosen at 30%.
    without = rng.permutation(np.flatnonzero(solar == 0))
    chosen = without[: round(len(without) * params.solarAdoption / 100)]
    added = np.zeros(len(b))
    added[chosen] = column(lambda x: x.width * x.depth)[chosen] * ROOF_SHARE * PANEL_KW_PER_M2

    def balance(hour, solar_kw, efficiency, wind_kw, occupancy_factor, behaviour):
        temperature = sky["temperature"][hour]
        comfort = 1 + 0.016 * max(0, 17 - temperature) + 0.024 * max(0, temperature - 23)
        occupancy = np.minimum(1, profile[:, hour % 24] * occupancy_factor)
        demand = base * (0.45 + 0.95 * occupancy) * comfort * REFERENCE_EFFICIENCY / efficiency * behaviour
        sun = solar_kw * sky["irradiance"][hour] / 1000 * PERFORMANCE
        wind = wind_kw * min(1, (sky["wind"][hour] / 8) ** 2)
        used = min(demand.sum(), sun.sum() + wind)
        return demand, sun, wind, used

    today = (solar, efficiency, city.model.windFarmKw, 1, 1)
    plan = (solar + added, np.minimum(1.4, efficiency * (1 + params.efficiencyGain / 100)), params.windCapacity * 1000, 1 + params.occupancyChange / 100, 1 - params.consumptionCut / 100)
    stride = int(np.ceil(hours / MAX_FRAMES))
    sums = {"baseline": np.zeros(5), "scenario": np.zeros(5)}
    peak = {"baseline": 0.0, "scenario": 0.0}
    saved, supply, comparison = np.zeros(len(city.districts)), [], []
    window = np.zeros(len(b))

    for hour in range(hours):
        old, _, _, old_used = before = balance(hour, *today)
        new, sun, wind, new_used = after = balance(hour, *plan)
        for name, (d, s, w, used) in (("baseline", before), ("scenario", after)):
            sums[name] += d.sum(), s.sum(), w, used, s.sum() + w - used
            peak[name] = max(peak[name], d.sum() - used)
        saved += np.bincount(district, (old - before[1]) - (new - sun), len(saved))
        window += new
        if (hour + 1) % stride and hour + 1 < hours:
            continue
        label = f"Day {hour // 24 + 1}, {hour % 24:02d}:00"
        from_solar = min(sun.sum(), new.sum())
        from_wind = min(wind, new.sum() - from_solar)
        comparison.append({"x": hour, "label": label, "scenario": round((new.sum() - new_used) / 1000, 2), "baseline": round((old.sum() - old_used) / 1000, 2)})
        supply.append({"x": hour, "label": label, "solar": round(from_solar / 1000, 2), "wind": round(from_wind / 1000, 2), "grid": round((new.sum() - new_used) / 1000, 2)})
        size = hour % stride + 1 if hour + 1 == hours and hours % stride else stride
        yield (hour + 1) / hours, {
            "t": hour, "label": label, "hour": hour % 24, **({"keys": {"buildings": [x.code for x in b]}} if len(comparison) == 1 else {}),
            "buildings": rounded(window / size, 0),
            "kpi": {"Demand": f"{new.sum() / 1000:.1f} MW", "Renewable": f"{100 * new_used / new.sum():.0f}%", "Grid import": f"{(new.sum() - new_used) / 1000:.1f} MW"},
        }
        window[:] = 0

    def metrics(name):
        demand, sun, wind, used, spare = sums[name] / 1000
        return demand, sun, 100 * used / demand, demand - used, (demand - used) * city.model.gridIntensity, spare, peak[name] / 1000

    a, c = metrics("baseline"), metrics("scenario")
    rank = np.argsort(-saved)
    return {
        "summary": [
            kpi("demand", "Electricity demand", "MWh", a[0], c[0], "lower", 1),
            kpi("solar", "Solar production", "MWh", a[1], c[1], "higher", 1),
            kpi("renewable", "Renewable share", "%", a[2], c[2], "higher", 1),
            kpi("grid", "Grid import", "MWh", a[3], c[3], "lower", 1),
            kpi("emissions", "Emissions from grid import", "t CO2e", a[4], c[4], "lower", 1),
            kpi("spare", "Renewable surplus not used", "MWh", a[5], c[5], "lower", 1),
            kpi("peak", "Peak grid import", "MW", a[6], c[6], "lower", 1),
        ],
        "charts": [
            chart("grid", "Grid import", "MW", "Hours", [("scenario", "Scenario"), ("baseline", "Baseline")], comparison),
            chart("supply", "How scenario demand is met", "MW", "Hours", [("solar", "Solar"), ("wind", "Wind"), ("grid", "Grid")], supply) | {"stacked": True},
        ],
        "highlights": {"title": "Net demand saved by district", "unit": "MWh", "items": [{"code": city.districts[i].code, "district": city.districts[i].code, "value": round(saved[i] / 1000, 1)} for i in rank if abs(saved[i]) > 50]},
        "facts": {"roofsAdded": len(chosen), "solarAddedKw": round(float(added.sum())), "hours": hours},
        "assumptions": [
            f"Grid electricity emits {city.model.gridIntensity} kg CO2e per kWh. New panels give {PANEL_KW_PER_M2 * 1000:.0f} W/m² over {ROOF_SHARE:.0%} of the roof.",
            "Baseline and scenario share the same generated weather, so every difference comes from the parameters.",
            "Building use follows the weekday occupancy profiles of the live twin.",
        ],
        "limitations": ["There is no storage: surplus renewable energy is counted but not carried to later hours.", "Prices, demand response and grid constraints are not modelled.", "Heating is assumed to be electric."],
    }

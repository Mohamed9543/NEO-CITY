"""Pollution: 2-D advection, diffusion and deposition of PM2.5 in the near-ground layer."""

import numpy as np

from ...models.result import Engine, chart, kpi, rounded

CELL = 48.0  # m
PADDING = 3  # cells around the city, so plumes leave the map before they reach the edge
BACKGROUND = 5.0  # µg/m³ carried in from outside
SURFACE_SHARE = 0.05  # fraction of the mixing height that street-level emissions fill
DIFFUSION = 12.0  # m²/s
EXHAUST, WEAR = 0.034, 0.022  # g per vehicle-km; electric vehicles emit only wear
INDUSTRY = 9.0e-7  # g per second per m² of industrial floor space
DEPOSIT, DEPOSIT_GREEN = 0.0015, 0.014  # m/s
MAX_FRAMES = 72
AQI = np.array([[0, 0], [9, 50], [35.4, 100], [55.4, 150], [125.4, 200], [225.4, 300], [325.4, 500]])


def to_aqi(pm):
    return np.interp(pm, AQI[:, 0], AQI[:, 1])


def run(city, params, seed) -> Engine:
    rng = np.random.default_rng(seed)
    box = city.bounds
    cols = int(np.ceil((box.maxX - box.minX) / CELL)) + 2 * PADDING
    rows = int(np.ceil((box.maxZ - box.minZ) / CELL)) + 2 * PADDING
    x0, z0 = box.minX - PADDING * CELL, box.minZ - PADDING * CELL
    cell = lambda x, z: (int(np.clip((z - z0) // CELL, 0, rows - 1)), int(np.clip((x - x0) // CELL, 0, cols - 1)))  # noqa: E731

    exhaust, wear, industry, green = (np.zeros((rows, cols)) for _ in range(4))
    nodes = {n.code: n for n in city.nodes}
    for road in city.roads:
        a, b = nodes[road.from_], nodes[road.to]
        slow = 1 + 0.6 * min(1.2, road.volume / road.capacity) ** 2  # stop-and-go traffic emits more
        for share in np.linspace(0.05, 0.95, 10):
            at = cell(a.x + (b.x - a.x) * share, a.z + (b.z - a.z) * share)
            grams = road.volume / 3600 * road.length / 1000 / 10
            exhaust[at] += grams * EXHAUST * slow
            wear[at] += grams * WEAR
    for b in city.buildings:
        if b.type == "industrial":
            industry[cell(b.x, b.z)] += b.grossArea * INDUSTRY
    for block in city.blocks:
        if block.ground in ("park", "garden"):
            for dx in np.arange(-block.width / 2 + CELL / 2, block.width / 2, CELL):
                for dz in np.arange(-block.depth / 2 + CELL / 2, block.depth / 2, CELL):
                    green[cell(block.x + dx, block.z + dz)] = 1.0 if block.ground == "park" else 0.45

    depth = params.mixingHeight * SURFACE_SHARE
    traffic = 1 + params.trafficChange / 100
    ev = params.evShare / 100

    def source(traffic_factor, ev_share, industry_factor):
        grams = exhaust * traffic_factor * (1 - ev_share) + wear * traffic_factor + industry * industry_factor
        return grams * 1e6 / (CELL * CELL * depth)  # µg/m³ per second

    deposit = lambda cover: (DEPOSIT + (DEPOSIT_GREEN - DEPOSIT) * np.minimum(1, cover)) / depth  # noqa: E731
    emit = {"baseline": source(1, 0.1, 1), "scenario": source(traffic, ev, 1 + params.industryChange / 100)}
    # Extra green cover thickens planted areas and adds street trees everywhere else.
    sink = {"baseline": deposit(green), "scenario": deposit(green * (1 + params.greenIncrease / 100) + 0.25 * params.greenIncrease / 100)}

    dt = min(20.0, 0.4 / (params.windSpeed * 1.35 * 1.42 / CELL + 4 * DIFFUSION / CELL**2))
    seconds = params.hours * 3600
    frames = min(MAX_FRAMES, params.hours * 6)
    # Demand follows the hour through building occupancy of offices, a proxy already in the snapshot.
    commute = np.array([0.16, 0.1, 0.07, 0.07, 0.11, 0.26, 0.54, 0.88, 1, 0.8, 0.68, 0.7, 0.74, 0.73, 0.72, 0.8, 0.94, 1.04, 0.96, 0.74, 0.54, 0.42, 0.32, 0.22])
    commute = commute / max(commute[params.hour], 0.05)
    wobble = rng.normal(0, 1, (params.hours + 2, 2))

    inside = np.zeros((rows, cols), bool)
    inside[PADDING:rows - PADDING, PADDING:cols - PADDING] = True
    owner = np.full((rows, cols), -1)
    for block in city.blocks:
        owner[cell(block.x, block.z)] = [d.code for d in city.districts].index(block.district)

    # Baseline and scenario advance together in one array with a border of background air. Upwind advection and
    # diffusion reduce to one weight per neighbour, and the time step keeps every weight positive.
    names = ("baseline", "scenario")
    air = np.full((2, rows + 2, cols + 2), BACKGROUND)
    emission, removal = np.stack([emit[n] for n in names]), np.stack([sink[n] for n in names])
    spread = DIFFUSION / CELL**2

    def advance(u, w, activity):
        west, east = spread + max(u, 0) / CELL, spread + max(-u, 0) / CELL
        north, south = spread + max(w, 0) / CELL, spread + max(-w, 0) / CELL
        mid = air[:, 1:-1, 1:-1]
        inflow = west * air[:, 1:-1, :-2] + east * air[:, 1:-1, 2:] + north * air[:, :-2, 1:-1] + south * air[:, 2:, 1:-1]
        air[:, 1:-1, 1:-1] = mid + dt * (inflow - (west + east + north + south) * mid + emission * activity - removal * (mid - 0.35 * BACKGROUND))

    time, points, mean_field = 0.0, [], np.zeros((rows, cols))
    exposure = {"baseline": 0.0, "scenario": 0.0}
    worst = {"baseline": 0.0, "scenario": 0.0}
    weight = np.zeros((rows, cols))
    for b in city.buildings:
        weight[cell(b.x, b.z)] += b.capacity
    weight /= max(weight.sum(), 1)

    for frame in range(1, frames + 1):
        end = seconds * frame / frames
        while time < end - 1e-6:
            hour = time / 3600
            i, f = int(hour), hour % 1
            shift = wobble[i] * (1 - f) + wobble[i + 1] * f
            speed = params.windSpeed * np.clip(1 + 0.12 * shift[0], 0.65, 1.35)
            angle = np.radians(params.windDirection + 9 * shift[1])
            u, w = -np.sin(angle) * speed, np.cos(angle) * speed  # wind blows from the given bearing; +z is south
            c0 = commute[(params.hour + i) % 24] * (1 - f) + commute[(params.hour + i + 1) % 24] * f
            advance(u, w, 0.25 + 0.75 * c0)
            time += dt
        field = {name: air[i, 1:-1, 1:-1] for i, name in enumerate(names)}
        now = {name: float((c * weight).sum()) for name, c in field.items()}
        for name, c in field.items():
            exposure[name] += now[name] / frames
            worst[name] = max(worst[name], float(c[inside].max()))
        mean_field += field["scenario"] / frames
        clock = params.hour * 60 + int(end / 60)
        points.append({"x": round(end / 3600, 2), "scenario": round(now["scenario"], 2), "baseline": round(now["baseline"], 2)})
        yield frame / frames, {
            "t": round(end / 60), "label": f"{clock // 60 % 24:02d}:{clock % 60:02d}", "hour": clock / 60 % 24,
            **({"grid": {"cols": cols, "rows": rows, "cell": CELL, "x0": x0, "z0": z0}} if frame == 1 else {}),
            "field": rounded(field["scenario"].ravel(), 1),
            "kpi": {"Average exposure": f"{now['scenario']:.1f} µg/m³", "Highest cell": f"{field['scenario'][inside].max():.0f} µg/m³", "AQI": f"{to_aqi(now['scenario']):.0f}"},
        }

    by_district = [(d.code, float(mean_field[owner == i].mean())) for i, d in enumerate(city.districts) if (owner == i).any()]
    a, b = exposure["baseline"], exposure["scenario"]
    return {
        "summary": [
            kpi("exposure", "Average PM2.5 where people are", "µg/m³", a, b, "lower"),
            kpi("aqi", "Air quality index", "AQI", to_aqi(a), to_aqi(b), "lower", 0),
            kpi("peak", "Highest PM2.5 in any cell", "µg/m³", worst["baseline"], worst["scenario"], "lower", 1),
            kpi("emitted", "PM2.5 emitted per hour", "g", *((e.sum() * CELL * CELL * depth / 1e6 * 3600) for e in (emit["baseline"], emit["scenario"])), "lower", 0),
        ],
        "charts": [chart("exposure", "PM2.5 where people are", "µg/m³", "Hours", [("scenario", "Scenario"), ("baseline", "Baseline")], points)],
        "highlights": {"title": "Average PM2.5 by district", "unit": "µg/m³", "items": [{"code": c, "district": c, "value": round(v, 1)} for c, v in sorted(by_district, key=lambda x: -x[1])]},
        "facts": {"cellMetres": CELL, "cells": rows * cols, "timeStepSeconds": round(dt, 1), "layerMetres": round(depth, 1)},
        "assumptions": [
            f"Background air holds {BACKGROUND:g} µg/m³. Street emissions fill the lowest {SURFACE_SHARE:.0%} of the mixing height.",
            f"Vehicles emit {EXHAUST * 1000:.0f} mg/km from exhaust and {WEAR * 1000:.0f} mg/km from tyres, brakes and road wear.",
            "Baseline and scenario share the same wind and mixing height.",
        ],
        "limitations": ["Buildings do not block or channel the wind, so street-canyon peaks are underestimated.", "Chemistry and secondary particles are not modelled.", "Emission factors are generic textbook values, not a local inventory. Do not use the output as a measurement."],
    }

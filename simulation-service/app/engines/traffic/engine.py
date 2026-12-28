"""Traffic: cell transmission model with two-phase signals and capacity-restrained routing."""

import numpy as np

from ...models.network import CellModel, Links, Turns, both_ways
from ...models.result import Engine, chart, kpi, rounded
from .demand import assign, match_counts, trip_shape, Router

SATURATION = 1800 / 3600  # vehicles per second per lane while the signal is green
JAM = 0.145  # vehicles per metre per lane
LOST_TIME = 4.0  # seconds per phase
FLARE = 1.6  # turning lanes at junctions add 60% discharge at the stop line
WARM_UP = 600  # seconds, not reported
MAX_FRAMES = 60


class Network:
    """One simulated scenario: demand, routes, signals and the vehicles on the road."""

    def __init__(self, city, trips, index, closed, cycle, green):
        self.roads = [r for r in city.roads if r.status != "closed" and r.code not in closed]
        if not self.roads:
            raise ValueError("Every road is closed, so there is nothing to simulate.")
        road, tail, head = both_ways(self.roads, index)
        value = lambda f: np.array([f(self.roads[i]) for i in road], dtype=float)  # noqa: E731
        lanes = value(lambda r: r.lanes * (0.5 if r.status == "restricted" else 1))
        self.links = Links(road, tail, head, value(lambda r: r.length), value(lambda r: r.speedLimit / 3.6), lanes * SATURATION, lanes * JAM)
        self.router = Router(self.links, len(city.nodes))
        flow, turns, ends, self.starts = assign(self.router, trips, lanes * SATURATION * 1800)
        through = np.maximum(turns.sum(axis=1) + ends, 1e-9)
        self.turns = Turns.from_matrix(turns / through[:, None])
        self.absorb = ends / through
        self.absorb[turns.sum(axis=1) + ends < 1e-9] = 1.0  # an unused approach simply empties
        distance, _ = self.router.paths(self.links.length / self.links.speed)
        self.unserved = float(trips[~np.isfinite(distance)].sum())
        self.model = CellModel(self.links, 2, 3.0, FLARE)
        self.flow = flow
        self._signals(city, cycle, green)

    def _signals(self, city, cycle, green):
        """Approaches on main roads share one phase, side streets the other. Equal junctions split by axis."""
        links, nodes = self.links, city.nodes
        main = np.array([self.roads[i].kind != "local" for i in links.road])
        delta = np.array([(nodes[h].x - nodes[t].x, nodes[h].z - nodes[t].z) for t, h in zip(links.tail, links.head)])
        east_west = np.abs(delta[:, 0]) > np.abs(delta[:, 1])
        self.first, share = np.zeros(len(links), bool), np.zeros(len(links))
        for node in range(len(nodes)):
            own = links.head == node
            mixed = main[own].any() and not main[own].all()
            self.first[own] = main[own] if mixed else east_west[own]
            share[own] = green if mixed else 0.5
        self.signal = np.array([nodes[h].signalized for h in links.head])
        self.cycle, self.share = cycle, share
        # Speed on an empty network, including the average wait at a red light. Congestion is measured against it,
        # so an ordinary red light does not count as a queue.
        effective = np.where(self.first, share, 1 - share)
        red = np.where(self.signal, ((1 - effective) * cycle + LOST_TIME) ** 2 / (2 * cycle), 0)
        self.pace = links.length / (links.length / links.speed + red)
        self.offset = (links.head * 0.38196601125) % 1 * cycle  # spreads the cycles evenly across junctions

    def gate(self, time):
        phase = (time + self.offset) % self.cycle
        change = self.share * self.cycle
        green = np.where(self.first, phase < change - LOST_TIME, (phase >= change) & (phase < self.cycle - LOST_TIME))
        return np.where(self.signal, green, True).astype(float)

    def advance(self, time, factor):
        self.model.step(self.starts / 3600 * factor * self.model.dt, self.turns, self.absorb, self.gate(time))


def run(city, params, seed) -> Engine:
    index = {n.code: i for i, n in enumerate(city.nodes)}
    known = {r.code for r in city.roads}
    if unknown := (set(params.closedRoads) | ({params.incidentRoad} - {None})) - known:
        raise ValueError(f"Unknown road: {', '.join(sorted(unknown))}")

    # The trip table starts from a gravity model and is corrected until it reproduces the live twin's road volumes.
    everything = Network(city, np.zeros((len(city.nodes),) * 2), index, (), 80, 0.5)
    free = everything.links.length / everything.links.speed
    distance, _ = everything.router.paths(free)
    counts = np.array([everything.roads[i].volume / 2 for i in everything.links.road])
    observed = float(counts @ everything.links.length) / 1000
    if observed <= 0:
        raise ValueError("The city reports no traffic at this hour, so there is nothing to simulate.")
    # The seed varies the trip table by a few percent: one seed is one plausible weekday.
    noise = np.random.default_rng(seed).normal(1, 0.05, distance.shape).clip(0.8, 1.2)
    trips = match_counts(everything.router, trip_shape(city, index, distance) * observed * 5, counts) * noise

    baseline = Network(city, trips, index, (), 80, 0.5)
    scenario = Network(city, trips * (1 + params.trafficChange / 100), index, set(params.closedRoads), params.cycleSeconds, params.arterialGreen / 100)
    incident = np.array([scenario.roads[i].code == params.incidentRoad for i in scenario.links.road])

    duration = params.durationMinutes * 60
    frames = min(MAX_FRAMES, params.durationMinutes)
    codes = [r.code for r in city.roads]
    totals = {"baseline": np.zeros(3), "scenario": np.zeros(3)}
    delay_by_road, points = np.zeros(len(codes)), []
    position = {code: i for i, code in enumerate(codes)}

    def simulate(network, start, end, incident_links=None):
        time = start
        while time < end - 1e-6:
            if incident_links is not None:
                active = params.incidentStart * 60 <= time < (params.incidentStart + params.incidentDuration) * 60
                network.model.factor = np.where(incident_links & active, 1 - params.incidentSeverity / 100, 1.0)
            # Demand rises to a peak mid-period and falls again, averaging 1.
            network.advance(time, 1 + 0.12 * np.sin(np.pi * (2 * max(time, 0) / duration - 0.5)))
            time += network.model.dt
        return time

    clocks = {"baseline": simulate(baseline, -WARM_UP, 0), "scenario": simulate(scenario, -WARM_UP, 0)}
    for network in (baseline, scenario):
        network.model.take()
        network.model.arrived = 0.0

    for frame in range(1, frames + 1):
        end = duration * frame / frames
        row = {}
        for name, network in (("baseline", baseline), ("scenario", scenario)):
            clocks[name] = simulate(network, clocks[name], end, incident if name == "scenario" else None)
            metres, seconds = network.model.take()
            waited = network.model.waiting.sum() * duration / frames
            ideal = (metres / network.pace).sum()
            totals[name] += metres.sum(), seconds.sum() + waited, ideal
            row[name] = metres, seconds
        metres, seconds = row["scenario"]
        by_road = lambda v: np.bincount(scenario.links.road, v, len(scenario.roads))  # noqa: E731
        road_speed = np.divide(by_road(metres), by_road(seconds), out=by_road(scenario.pace) / 2, where=by_road(seconds) > 1)
        congestion, speeds, vehicles = np.full(len(codes), -1.0), np.zeros(len(codes)), np.zeros(len(codes))
        reference = by_road(scenario.pace) / 2
        stored = by_road(scenario.model.n.sum(axis=1))
        for i, road in enumerate(scenario.roads):
            k, limit = position[road.code], road.speedLimit / 3.6
            speeds[k] = min(road_speed[i], limit) * 3.6
            congestion[k] = max(0.0, 1 - road_speed[i] / reference[i])
            vehicles[k] = stored[i]
        delay_by_road += np.bincount([position[scenario.roads[i].code] for i in scenario.links.road], np.maximum(0, seconds - metres / scenario.pace), len(codes))
        speed = {k: v[0].sum() / max(v[1].sum(), 1e-9) * 3.6 for k, v in row.items()}
        minute = round(end / 60, 1)
        points.append({"x": minute, "scenario": round(speed["scenario"], 1), "baseline": round(speed["baseline"], 1)})
        clock = params.hour * 60 + int(minute)
        yield frame / frames, {
            "t": minute, "label": f"{clock // 60 % 24:02d}:{clock % 60:02d}",
            **({"keys": {"roads": codes}} if frame == 1 else {}),
            "roads": rounded(congestion, 3), "speeds": rounded(speeds, 0), "vehicles": rounded(vehicles, 1),  # congestion -1 = closed
            "kpi": {"Average speed": f"{speed['scenario']:.0f} km/h", "Vehicles": f"{stored.sum():.0f}", "Waiting to enter": f"{scenario.model.waiting.sum():.0f}"},
        }

    def metrics(name, network):
        metres, seconds, ideal = totals[name]
        trips = max(network.model.arrived, 1)
        speed = metres / max(seconds, 1) * 3.6
        # Average-speed CO2 curve: about 160 g/km at 60 km/h, rising steeply in stop-and-go traffic.
        grams = 110 + 2200 / max(speed, 4) + 0.012 * max(speed - 60, 0) ** 2
        return {"speed": speed, "travel": seconds / trips / 60, "delay": (seconds - ideal) / trips, "trips": network.model.arrived * 3600 / duration,
                "congestion": 100 * (1 - ideal / seconds), "co2": metres / 1000 * grams / 1000, "waiting": network.model.waiting.sum()}

    a, b = metrics("baseline", baseline), metrics("scenario", scenario)
    worst = np.argsort(-delay_by_road)[:6]
    names = {r.code: r for r in city.roads}
    return {
        "summary": [
            kpi("speed", "Average speed", "km/h", a["speed"], b["speed"], "higher", 1),
            kpi("congestion", "Time lost to queues", "%", max(0, a["congestion"]), max(0, b["congestion"]), "lower", 1),
            kpi("travel", "Average trip time", "min", a["travel"], b["travel"], "lower"),
            kpi("delay", "Queue delay per trip", "s", max(0, a["delay"]), max(0, b["delay"]), "lower", 1),
            kpi("trips", "Trips completed per hour", "trips", a["trips"], b["trips"], "higher", 0),
            kpi("waiting", "Vehicles unable to enter at the end", "vehicles", a["waiting"], b["waiting"], "lower", 0),
            kpi("co2", "Exhaust CO2 in the period", "kg", a["co2"], b["co2"], "lower", 0),
        ],
        "charts": [chart("speed", "Average network speed", "km/h", "Minutes", [("scenario", "Scenario"), ("baseline", "Baseline")], points)],
        "highlights": {"title": "Roads with the most delay", "unit": "vehicle-hours", "items": [
            {"code": codes[i], "district": names[codes[i]].district, "value": round(delay_by_road[i] / 3600, 1)} for i in worst if delay_by_road[i] > 0]},
        "facts": {"timeStepSeconds": round(scenario.model.dt, 2), "cells": int(scenario.model.n.size), "unservedTripsPerHour": round(scenario.unserved)},
        "assumptions": [
            f"The trip table is estimated from the live twin's road volumes for {params.hour:02d}:00 on a weekday ({observed:,.0f} vehicle-kilometres per hour).",
            "Saturation flow is 1,800 vehicles per hour per lane, jam density 145 vehicles per km per lane, and each phase loses 4 seconds. Turning lanes add 60% at the stop line.",
            "Drivers know about closed roads in advance but not about the incident.",
        ],
        "limitations": [
            "Turning shares are fixed for the whole run, so drivers do not re-route when a queue forms.",
            "Signals run fixed two-phase plans without coordination or detection.",
            "Lane changing, buses, cyclists and parking manoeuvres are not modelled.",
        ],
    }

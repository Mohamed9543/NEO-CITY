"""Evacuation: pedestrians in a cell transmission model, choosing routes from current congestion."""

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

from ...models.network import CellModel, Links, Turns, both_ways
from ...models.result import Engine, chart, kpi, rounded

FLOW = 1.2  # people per second per metre of width
JAM = 4.5  # people per m² at standstill
PAVEMENT = 5.0  # m, both sides together
CELLS = 4
REROUTE = 60  # seconds between route updates
CHOICE = 25.0  # seconds; larger values spread people over more routes
CLEARED = 0.995
LIMIT = 6 * 3600
MAX_FRAMES = 90


class Crowd:
    def __init__(self, city, params, closed, factor, delay, speed, roadway):
        index = {n.code: i for i, n in enumerate(city.nodes)}
        self.city = city
        self.roads = [r for r in city.roads if r.code not in closed]
        if not self.roads:
            raise ValueError("Every road is closed, so nobody can leave.")
        road, tail, head = both_ways(self.roads, index)
        value = lambda f: np.array([f(self.roads[i]) for i in road], dtype=float)  # noqa: E731
        # Each direction gets half of the pavement and of the open roadway.
        width = (PAVEMENT + value(lambda r: r.width) * roadway) / 2
        self.width = width
        length = value(lambda r: r.length)
        self.links = Links(road, tail, head, length, np.full(len(road), speed), width * FLOW * min(1, speed / 1.3), width * JAM)
        centre = next((d for d in city.districts if d.code == params.district), None)
        if centre is None:
            raise ValueError(f"Unknown district: {params.district}")
        xz = np.array([(n.x, n.z) for n in city.nodes])
        self.safe = np.hypot(xz[:, 0] - centre.x, xz[:, 1] - centre.z) > params.radius
        if self.safe.all() or not self.safe.any():
            raise ValueError("The hazard zone must contain some intersections and leave others outside it.")
        self.start = np.zeros(len(xz))
        inner = np.flatnonzero(~self.safe)
        for b in city.buildings:
            if np.hypot(b.x - centre.x, b.z - centre.z) <= params.radius:
                people = b.capacity * city.model.occupancy[b.type][params.hour] / 100 * factor
                self.start[inner[np.argmin(((xz[inner] - (b.x, b.z)) ** 2).sum(axis=1))]] += people
        self.total = float(self.start.sum())
        self.model = CellModel(self.links, CELLS, 20.0)
        self.tau = delay * 60 / 2
        self.centre, self.time, self.left, self.next_route = centre, 0.0, 0.0, 0.0
        self.absorb = self.safe[head].astype(float)
        self.crowding = np.zeros(len(self.links))

    def departed(self, time):
        """Erlang-2 response curve: few leave at once, most near the average delay, some much later."""
        return 1.0 if self.tau == 0 else 1 - (1 + time / self.tau) * np.exp(-time / self.tau)

    def route(self):
        links, count = self.links, len(self.city.nodes)
        density = self.model.n.sum(axis=1) / (links.length * self.width)
        pace = links.speed * np.maximum(0.06, 1 - density / JAM)
        cost = links.length / pace
        # Distance to safety: one search from a virtual node joined to every safe intersection.
        exits = np.flatnonzero(self.safe)
        rows = np.concatenate([links.head, np.full(len(exits), count)])
        cols = np.concatenate([links.tail, exits])
        graph = csr_matrix((np.concatenate([cost, np.full(len(exits), 1e-3)]), (rows, cols)), shape=(count + 1, count + 1))
        to_safety = dijkstra(graph, indices=count)[:count]
        through = cost + to_safety[links.head]
        onward = np.isfinite(through) & (to_safety[links.head] < to_safety[links.tail] - 1e-6)
        best = np.full(count, np.inf)
        np.minimum.at(best, links.tail[onward], through[onward])
        pull = np.zeros(len(links))
        pull[onward] = np.exp(-(through[onward] - best[links.tail[onward]]) / CHOICE)
        total = np.bincount(links.tail, pull, count)
        self.choice = np.divide(pull, total[links.tail], out=np.zeros_like(pull), where=total[links.tail] > 0)
        meets = links.head[:, None] == links.tail[None, :]
        self.turns = Turns.from_matrix(meets * self.choice[None, :] * (1 - self.absorb[:, None]))
        self.stranded = float(self.start[(total == 0) & ~self.safe].sum())

    def advance(self, until):
        while self.time < until - 1e-6:
            if self.time >= self.next_route:
                self.route()
                self.next_route = self.time + REROUTE
            now = self.departed(self.time + self.model.dt)
            self.model.step(self.start[self.links.tail] * self.choice * (now - self.left), self.turns, self.absorb, 1.0)
            self.left, self.time = now, self.time + self.model.dt
            density = (self.model.n / (self.model.cell * self.width)[:, None]).max(axis=1)
            self.crowding += np.where(density > 1.5, self.model.dt, 0)

    @property
    def out(self):
        return self.model.arrived / max(self.total, 1e-9)


def milestones(make):
    crowd, marks, curve = make(), {}, []
    if crowd.total < 1:
        raise ValueError("Nobody is inside the hazard zone at this hour.")
    while crowd.time < LIMIT:
        crowd.advance(crowd.time + 15)
        curve.append((crowd.time, crowd.out))
        for level in (0.5, 0.9, CLEARED):
            if crowd.out >= level:
                marks.setdefault(level, crowd.time / 60)
        if crowd.out >= CLEARED:
            break
    return crowd, marks, curve


def run(city, params, seed) -> Engine:
    del seed  # the model has no random element
    plan = lambda: Crowd(city, params, set(params.closedRoads), params.populationFactor / 100, params.responseDelay, params.walkingSpeed, params.roadwayShare / 100)  # noqa: E731
    usual = lambda: Crowd(city, params, (), 1, 5, 1.3, 0.5)  # noqa: E731
    _, before, before_curve = milestones(usual)
    # First pass finds the clearance time, so the reported pass can use evenly spaced frames.
    first, after, _ = milestones(plan)
    end = first.time
    frames = min(MAX_FRAMES, max(20, int(end / 30)))
    crowd, points = plan(), []
    codes = [r.code for r in city.roads]
    position = {c: i for i, c in enumerate(codes)}
    peak = 0.0
    for frame in range(1, frames + 1):
        crowd.advance(end * frame / frames)
        people, density = np.zeros(len(codes)), np.full(len(codes), -1.0)
        busiest = (crowd.model.n / (crowd.model.cell * crowd.width)[:, None]).max(axis=1)
        for link, i in enumerate(crowd.links.road):
            k = position[crowd.roads[i].code]
            people[k] += crowd.model.n[link].sum()
            density[k] = max(density[k], busiest[link])
        peak = max(peak, float(busiest.max()))
        minutes = crowd.time / 60
        usual_out = np.interp(crowd.time, [t for t, _ in before_curve], [o for _, o in before_curve])
        points.append({"x": round(minutes, 1), "scenario": round(100 * crowd.out, 1), "baseline": round(100 * float(usual_out), 1)})
        yield frame / frames, {
            "t": round(minutes, 1), "label": f"+{int(minutes)} min", **({"keys": {"roads": codes}, "zone": {"x": crowd.centre.x, "z": crowd.centre.z, "radius": params.radius}} if frame == 1 else {}),
            "density": rounded(density, 2), "people": rounded(people, 0),  # density -1 = closed
            "kpi": {"Safe": f"{100 * min(1, crowd.out):.0f}%", "Walking": f"{crowd.model.n.sum():,.0f}", "Densest point": f"{busiest.max():.1f} people/m²"},
        }

    by_road = np.zeros(len(codes))
    for link, i in enumerate(crowd.links.road):
        k = position[crowd.roads[i].code]
        by_road[k] = max(by_road[k], crowd.crowding[link])
    names = {r.code: r for r in city.roads}
    missing = max(0.0, crowd.total - crowd.model.arrived)
    return {
        "summary": [
            kpi("people", "People in the zone", "people", usual().total, crowd.total, "lower", 0),
            kpi("half", "Half are safe after", "min", before.get(0.5), after.get(0.5), "lower", 1),
            kpi("ninety", "90% are safe after", "min", before.get(0.9), after.get(0.9), "lower", 1),
            kpi("clear", "Zone cleared after", "min", before.get(CLEARED), after.get(CLEARED), "lower", 1),
            kpi("density", "Highest crowd density", "people/m²", None, peak, "lower", 1),
            kpi("stranded", "People still inside", "people", 0, missing if CLEARED not in after else 0, "lower", 0),
        ],
        "charts": [chart("safe", "People who reached safety", "%", "Minutes", [("scenario", "Scenario"), ("baseline", "Baseline")], points)],
        "highlights": {"title": "Bottlenecks: time above 1.5 people/m²", "unit": "min", "items": [{"code": codes[i], "district": names[codes[i]].district, "value": round(by_road[i] / 60, 1)} for i in np.argsort(-by_road)[:6] if by_road[i] > 0]},
        "facts": {"timeStepSeconds": round(crowd.model.dt, 1), "cells": int(crowd.model.n.size), "noRoute": round(crowd.stranded)},
        "assumptions": ["The baseline uses the same zone and hour with no closures, a 5-minute average response, 1.3 m/s walking speed and half of the roadway open.", f"A street passes at most {FLOW} people per second per metre of width and stands still at {JAM} people per m².", "People leave on foot, know the way and choose routes from current crowding every minute."],
        "limitations": ["This is an educational planning model, not a certified emergency tool. Do not base safety decisions on it.", "Stairs, building exits, vehicles, mobility impairments and panic are not modelled.", "The hazard zone does not grow or move during the run."],
    }

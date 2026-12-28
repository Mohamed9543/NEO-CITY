"""Trip table and route choice."""

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

INCREMENTS = 8
GATEWAY_WEIGHT = 420  # through traffic at a city entrance, in resident equivalents
DISTANCE_DECAY = 1 / 200  # per second of free-flow travel time


def trip_shape(city, index, distance):
    """Gravity model: trips fall with travel time and rise with activity at both ends. Sums to 1."""
    xz = np.array([(n.x, n.z) for n in city.nodes])
    weight = np.array([GATEWAY_WEIGHT if n.isGateway else 20.0 for n in city.nodes])
    for b in city.buildings:
        weight[np.argmin(((xz - (b.x, b.z)) ** 2).sum(axis=1))] += b.capacity
    trips = np.outer(weight, weight) * np.exp(-np.where(np.isfinite(distance), distance, 1e6) * DISTANCE_DECAY)
    np.fill_diagonal(trips, 0)
    return trips / trips.sum()


class Router:
    def __init__(self, links, nodes):
        self.links, self.nodes = links, nodes
        self.at = np.full((nodes, nodes), -1)
        self.at[links.tail, links.head] = np.arange(len(links))

    def paths(self, cost):
        graph = csr_matrix((cost, (self.links.tail, self.links.head)), shape=(self.nodes, self.nodes))
        return dijkstra(graph, return_predecessors=True)

    def load(self, trips, cost):
        """All-or-nothing load. Returns link flow, turn flow, trips ending on a link, trips starting on a link."""
        size = len(self.links)
        flow, ends, starts, turns = np.zeros(size), np.zeros(size), np.zeros(size), np.zeros((size, size))
        distance, before = self.paths(cost)
        for origin in range(self.nodes):
            carried = np.where(np.isfinite(distance[origin]), trips[origin], 0.0)
            tree = before[origin]
            # Farthest first, so each node has collected everything beyond it before it passes the total on.
            for node in np.argsort(-np.where(np.isfinite(distance[origin]), distance[origin], -1)):
                parent = tree[node]
                if parent < 0 or carried[node] <= 0:
                    continue
                link = self.at[parent, node]
                flow[link] += carried[node]
                ends[link] += trips[origin, node]
                carried[parent] += carried[node]
                if parent == origin:
                    starts[link] += carried[node]
                else:
                    turns[self.at[tree[parent], parent], link] += carried[node]
        return flow, turns, ends, starts


def match_counts(router, trips, observed, rounds=12):
    """Estimates the trip table from link volumes: trips that use under-loaded roads grow, the others shrink."""
    links = router.links
    cost = links.length / links.speed + 4
    distance, before = router.paths(cost)
    order = np.argsort(np.where(np.isfinite(distance), distance, np.inf), axis=1)
    for _ in range(rounds):
        flow = router.load(trips, cost)[0]
        trips = trips * (observed @ links.length) / (flow @ links.length)
        gap = np.log(np.clip((observed + 20) / (router.load(trips, cost)[0] + 20), 0.2, 5))
        total, hops = np.zeros_like(trips), np.ones_like(trips)
        for origin in range(router.nodes):
            for node in order[origin, 1:]:
                parent = before[origin, node]
                if parent >= 0:
                    total[origin, node] = total[origin, parent] + gap[router.at[parent, node]]
                    hops[origin, node] = hops[origin, parent] + (parent != origin)
        trips = trips * np.exp(0.6 * total / hops)
    return trips


def assign(router, trips, capacity):
    """Incremental assignment: each slice of demand sees the delay caused by the slices before it."""
    links = router.links
    free = links.length / links.speed
    total = [0.0, 0.0, 0.0, 0.0]
    for _ in range(INCREMENTS):
        ratio = np.divide(total[0], capacity) if np.ndim(total[0]) else np.zeros(len(links))
        cost = free * (1 + 0.72 * np.minimum(ratio, 3) ** 4) + 4  # 4 s for each junction
        total = [a + b for a, b in zip(total, router.load(trips / INCREMENTS, cost))]
    return total

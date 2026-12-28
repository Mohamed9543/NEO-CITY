"""Directed link network and a vectorised cell transmission model (Daganzo, 1994).

Every road gives two directed links, each split into K equal cells. In one step a cell sends
min(vehicles that reach its end, capacity) and accepts min(capacity, free space the backward wave opens).
Vehicles and pedestrians use the same equations with different constants.
"""

from dataclasses import dataclass

import numpy as np

# Share of a blocked turn that also holds back the other turns of the same approach (0 = none, 1 = strict FIFO).
FIFO_SHARE = 0.5


@dataclass
class Links:
    road: np.ndarray  # index of the parent road
    tail: np.ndarray
    head: np.ndarray
    length: np.ndarray  # m
    speed: np.ndarray  # free speed, m/s
    capacity: np.ndarray  # units per second
    jam: np.ndarray  # units per metre

    def __len__(self):
        return len(self.road)


@dataclass
class Turns:
    """Sparse turning shares: `share` of the units leaving link `source` continue on link `target`."""

    source: np.ndarray
    target: np.ndarray
    share: np.ndarray

    @classmethod
    def from_matrix(cls, matrix):
        source, target = np.nonzero(matrix > 1e-9)
        return cls(source, target, matrix[source, target])


def both_ways(roads, index):
    """Row pairs (road, tail, head) for each direction of each road."""
    rows = [(i, index[r.from_], index[r.to]) for i, r in enumerate(roads)]
    rows += [(i, b, a) for i, a, b in rows]
    return (np.array(column, dtype=int) for column in zip(*rows))


class CellModel:
    def __init__(self, links: Links, cells: int, max_step: float, flare: float = 1.0):
        self.links = links
        self.flare = flare  # extra discharge at the stop line, from turning lanes
        self.cell = links.length / cells
        # Stability: nothing may cross more than one cell in a step.
        self.dt = float(min(max_step, (self.cell / links.speed).min()))
        self.n = np.zeros((len(links), cells))
        self.waiting = np.zeros(len(links))  # units queued at each link entrance
        self.limit = links.capacity * self.dt
        self.advance = (links.speed * self.dt / self.cell)[:, None]
        wave = links.capacity / (links.jam - links.capacity / links.speed)
        self.back = np.minimum(1.0, wave * self.dt / self.cell)[:, None]
        self.room = (links.jam * self.cell)[:, None]
        self.factor = np.ones(len(links))  # temporary capacity factor, for incidents
        self.distance = np.zeros(len(links))  # accumulators, cleared by `take`
        self.time = np.zeros(len(links))
        self.arrived = 0.0

    def step(self, demand, turns, absorb, gate):
        """demand: units entering per link; turns: `Turns` between links;
        absorb[i]: share of i that ends its trip at the head; gate[i]: 0..1 signal state."""
        size = len(self.links)
        limit = (self.limit * self.factor)[:, None]
        send = np.minimum(self.n * self.advance, limit)
        accept = np.minimum(limit, self.back * np.maximum(0, self.room - self.n))
        inner = np.minimum(send[:, :-1], accept[:, 1:])

        out = np.minimum(self.n[:, -1] * self.advance[:, 0], limit[:, 0] * self.flare) * gate
        wanted = out[turns.source] * turns.share
        self.waiting += demand
        entering = np.minimum(self.waiting, limit[:, 0])
        total = np.bincount(turns.target, wanted, size) + entering
        share = np.minimum(1.0, np.divide(accept[:, 0], total, out=np.ones_like(total), where=total > 1e-12))
        worst = np.ones(size)
        np.minimum.at(worst, turns.source, share[turns.target])
        moved = wanted * ((1 - FIFO_SHARE) * share[turns.target] + FIFO_SHARE * worst[turns.source])
        entered = entering * share
        done = out * absorb
        left = np.bincount(turns.source, moved, size) + done

        self.time += self.n.sum(axis=1) * self.dt
        self.distance += (inner.sum(axis=1) + left) * self.cell
        self.n[:, :-1] -= inner
        self.n[:, 1:] += inner
        self.n[:, -1] -= left
        self.n[:, 0] += np.bincount(turns.target, moved, size) + entered
        self.waiting -= entered
        self.arrived += done.sum()
        return done

    def take(self):
        """Distance (unit-metres) and time (unit-seconds) per link since the last call."""
        result = self.distance.copy(), self.time.copy()
        self.distance[:] = 0
        self.time[:] = 0
        return result

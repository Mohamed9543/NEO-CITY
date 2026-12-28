import json
import os
from pathlib import Path

import pytest

os.environ["SIM_SERVICE_TOKEN"] = "test-token-0123456789"  # never the one from .env

from app.engines import ENGINES  # noqa: E402
from app.schemas.city import City  # noqa: E402

SNAPSHOT = json.loads((Path(__file__).parent / "city.json").read_text())


@pytest.fixture(scope="session")
def city():
    return City(**SNAPSHOT)


@pytest.fixture(scope="session")
def simulate(city):
    def run(kind, seed=1, **params):
        schema, engine = ENGINES[kind]
        steps, frames = engine(city, schema(**params), seed), []
        while True:
            try:
                progress, frame = next(steps)
            except StopIteration as done:
                return done.value, frames
            frames.append(frame)
            assert 0 < progress <= 1

    return run


def value(result, key, side="scenario"):
    return next(k[side] for k in result["summary"] if k["key"] == key)

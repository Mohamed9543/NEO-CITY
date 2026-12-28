import time

import pytest
from fastapi.testclient import TestClient

from app.main import app

from .conftest import SNAPSHOT

client = TestClient(app, headers={"x-service-token": "test-token-0123456789"})


def start(run_id, kind="energy", speed=0, **params):
    return client.post("/v1/runs", json={"runId": run_id, "type": kind, "params": params, "seed": 1, "speed": speed, "city": SNAPSHOT})


def wait_for(run_id, *statuses, seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        body = client.get(f"/v1/runs/{run_id}").json()
        if body["status"] in statuses:
            return body
        time.sleep(0.02)
    pytest.fail(f"run stayed {body['status']}")


def test_token_is_required():
    assert client.get("/v1/runs/x", headers={"x-service-token": "wrong"}).status_code == 401
    assert client.get("/health", headers={"x-service-token": ""}).status_code == 200


def test_run_completes_with_a_reproducible_hash():
    assert start("a1").status_code == 202
    first = wait_for("a1", "completed")
    start("a2")
    second = wait_for("a2", "completed")
    assert first["progress"] == 1 and first["result"]["summary"]
    assert first["resultHash"] == second["resultHash"]
    assert len(client.get(f"/v1/runs/a1?since={len(first['frames'])}").json()["frames"]) == 0


def test_pause_resume_speed_and_stop():
    start("b1", speed=8)
    assert client.post("/v1/runs/b1/pause").json()["status"] == "paused"
    time.sleep(0.3)
    held = len(client.get("/v1/runs/b1").json()["frames"])
    time.sleep(0.4)
    assert len(client.get("/v1/runs/b1").json()["frames"]) == held
    client.post("/v1/runs/b1/resume")
    assert client.post("/v1/runs/b1/speed", json={"speed": 0}).json()["status"] == "running"
    wait_for("b1", "completed")
    start("b2", speed=1)
    assert client.post("/v1/runs/b2/stop").json()["status"] == "stopped"
    assert client.get("/v1/runs/b2").json()["result"] is None


def test_bad_input_is_refused():
    assert start("c1", solarAdoption=900).status_code == 422
    assert start("c2", nonsense=1).status_code == 422
    assert client.post("/v1/runs", json={"runId": "../x", "type": "energy", "params": {}, "seed": 1, "city": SNAPSHOT}).status_code == 422
    broken = {**SNAPSHOT, "roads": [{**SNAPSHOT["roads"][0], "from": "IX-999"}]}
    reply = client.post("/v1/runs", json={"runId": "c3", "type": "energy", "params": {}, "seed": 1, "city": broken})
    assert reply.status_code == 422 and "unknown intersection" in reply.json()["detail"]


def test_impossible_scenario_fails_with_a_reason():
    start("d1", kind="traffic", closedRoads=["RD-999"])
    assert "RD-999" in wait_for("d1", "failed")["error"]


def test_capacity_is_limited():
    ids = [f"e{i}" for i in range(12)]
    codes = [start(i, speed=0.5).status_code for i in ids]
    assert 429 in codes
    for i in ids:
        client.post(f"/v1/runs/{i}/stop")

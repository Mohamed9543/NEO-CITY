import hmac
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query
from pydantic import BaseModel, Field, ValidationError

from ..core.config import settings
from ..engines import ENGINES
from ..schemas.city import City
from ..services.runner import Runner

VERSION = "1.0.0"
runner = Runner(settings.sim_max_runs, settings.sim_keep_seconds)


def authorize(x_service_token: Annotated[str, Header()] = ""):
    if not hmac.compare_digest(x_service_token.encode(), settings.sim_service_token.encode()):
        raise HTTPException(401, "Invalid service token")


public = APIRouter()
router = APIRouter(prefix="/v1", dependencies=[Depends(authorize)])
RunId = Annotated[str, Path(pattern=r"^[\w-]{1,64}$")]


class RunRequest(BaseModel):
    runId: str = Field(pattern=r"^[\w-]{1,64}$")
    type: Literal["traffic", "energy", "pollution", "urban_growth", "evacuation"]
    params: dict
    seed: int = Field(ge=0, le=2**31)
    speed: float = Field(4, ge=0, le=64)
    city: City


class SpeedRequest(BaseModel):
    speed: float = Field(ge=0, le=64)


def find(run_id):
    run = runner.runs.get(run_id)
    if not run:
        raise HTTPException(404, "Run not found")
    return run


@public.get("/health")
def health():
    return {"status": "ok", "version": VERSION, "activeRuns": runner.active}


@router.post("/runs", status_code=202)
def start(body: RunRequest):
    schema, engine = ENGINES[body.type]
    try:
        params = schema(**body.params)
    except ValidationError as error:
        first = error.errors()[0]
        raise HTTPException(422, f"{'.'.join(map(str, first['loc']))}: {first['msg']}") from None
    run = runner.start(body.runId, engine(body.city, params, body.seed), body.speed)
    if not run:
        raise HTTPException(429, "The simulation service is busy. Wait for a run to finish and try again.")
    return {"status": run.status}


@router.get("/runs/{run_id}")
def progress(run_id: RunId, since: Annotated[int, Query(ge=0)] = 0):
    run = find(run_id)
    # Read the status first: once it says completed, every frame is already in the list.
    status, value = run.status, run.progress
    return {"status": status, "progress": value, "error": run.error, "frames": run.frames[since:],
            "result": run.result if status == "completed" else None, "resultHash": run.result_hash}


@router.post("/runs/{run_id}/speed")
def speed(run_id: RunId, body: SpeedRequest):
    return {"status": find(run_id).command("speed", body.speed)}


@router.post("/runs/{run_id}/{command}")
def command(run_id: RunId, command: Literal["pause", "resume", "stop"]):
    return {"status": find(run_id).command(command)}

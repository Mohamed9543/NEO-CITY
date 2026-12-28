"""Engine parameters. The API validates these first; this is the second, independent check."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

Codes = Annotated[list[Annotated[str, Field(max_length=20)]], Field(max_length=20)]


class Params(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class TrafficParams(Params):
    trafficChange: float = Field(0, ge=-80, le=150)
    hour: int = Field(8, ge=0, le=23)
    durationMinutes: int = Field(45, ge=15, le=120)
    closedRoads: Codes = []
    incidentRoad: str | None = Field(None, max_length=20)
    incidentSeverity: float = Field(60, ge=10, le=100)
    incidentStart: float = Field(10, ge=0, le=110)
    incidentDuration: float = Field(20, ge=5, le=120)
    cycleSeconds: float = Field(80, ge=40, le=160)
    arterialGreen: float = Field(50, ge=30, le=80)


class EnergyParams(Params):
    days: int = Field(3, ge=1, le=14)
    season: Literal["winter", "spring", "summer", "autumn"] = "winter"
    solarAdoption: float = Field(30, ge=0, le=100)
    efficiencyGain: float = Field(0, ge=0, le=50)
    consumptionCut: float = Field(0, ge=0, le=40)
    windCapacity: float = Field(45, ge=0, le=150)
    occupancyChange: float = Field(0, ge=-50, le=50)


class PollutionParams(Params):
    hours: int = Field(8, ge=2, le=24)
    hour: int = Field(7, ge=0, le=23)
    trafficChange: float = Field(0, ge=-100, le=100)
    evShare: float = Field(10, ge=0, le=100)
    industryChange: float = Field(0, ge=-100, le=100)
    greenIncrease: float = Field(0, ge=0, le=100)
    windSpeed: float = Field(2.5, ge=0.5, le=12)
    windDirection: float = Field(270, ge=0, lt=360)
    mixingHeight: float = Field(400, ge=100, le=1500)


class GrowthParams(Params):
    years: int = Field(15, ge=1, le=30)
    annualGrowth: float = Field(2, ge=-1, le=6)
    policy: Literal["compact", "balanced", "dispersed"] = "balanced"
    heightLimit: float = Field(60, ge=0, le=300)
    greenProtection: float = Field(80, ge=0, le=100)
    roadInvestment: float = Field(0.5, ge=0, le=5)


class EvacuationParams(Params):
    district: str = Field("DT", max_length=20)
    radius: float = Field(320, ge=150, le=700)
    hour: int = Field(14, ge=0, le=23)
    populationFactor: float = Field(100, ge=10, le=200)
    responseDelay: float = Field(5, ge=0, le=30)
    walkingSpeed: float = Field(1.3, ge=0.5, le=1.8)
    roadwayShare: float = Field(50, ge=0, le=100)
    closedRoads: Codes = []

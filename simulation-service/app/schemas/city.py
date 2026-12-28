"""The city snapshot sent by the API. Bounds keep a bad request from exhausting the service."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Coordinate = Annotated[float, Field(ge=-20000, le=20000, allow_inf_nan=False)]
Positive = Annotated[float, Field(gt=0, le=1e7, allow_inf_nan=False)]
NonNegative = Annotated[float, Field(ge=0, le=1e7, allow_inf_nan=False)]
Code = Annotated[str, Field(min_length=1, max_length=20)]


class Model(BaseModel):
    model_config = ConfigDict(extra="ignore")


class Bounds(Model):
    minX: Coordinate
    maxX: Coordinate
    minZ: Coordinate
    maxZ: Coordinate


class District(Model):
    code: Code
    name: str = Field(max_length=80)
    kind: str = Field(max_length=20)
    x: Coordinate
    z: Coordinate
    areaM2: Positive
    greenAreaM2: NonNegative
    population: NonNegative


class Block(Model):
    code: Code
    district: Code
    ground: str = Field(max_length=20)
    x: Coordinate
    z: Coordinate
    width: Positive
    depth: Positive


class Node(Model):
    code: Code
    x: Coordinate
    z: Coordinate
    signalized: bool
    isGateway: bool


class Road(Model):
    code: Code
    from_: Code = Field(alias="from")
    to: Code
    length: Annotated[float, Field(ge=10, le=5000)]
    lanes: int = Field(ge=1, le=6)
    width: Positive
    speedLimit: Annotated[float, Field(ge=5, le=130)]
    kind: Literal["ring", "arterial", "local"]
    capacity: Positive
    district: Code
    status: Literal["open", "restricted", "closed"]
    volume: NonNegative


class Building(Model):
    code: Code
    type: str = Field(max_length=20)
    district: Code
    x: Coordinate
    z: Coordinate
    width: Positive
    depth: Positive
    floors: int = Field(ge=1, le=300)
    grossArea: Positive
    capacity: NonNegative
    efficiency: Annotated[float, Field(ge=0.05, le=1.5)]
    solarKw: NonNegative


class ModelConstants(Model):
    occupancy: dict[str, Annotated[list[float], Field(min_length=24, max_length=24)]]
    eui: dict[str, Positive]
    gridIntensity: NonNegative
    windFarmKw: NonNegative


class City(Model):
    model: ModelConstants
    bounds: Bounds
    districts: list[District] = Field(min_length=1, max_length=50)
    blocks: list[Block] = Field(max_length=2000)
    nodes: list[Node] = Field(min_length=2, max_length=1500)
    roads: list[Road] = Field(min_length=1, max_length=3000)
    buildings: list[Building] = Field(min_length=1, max_length=5000)

    @model_validator(mode="after")
    def references_exist(self):
        nodes = {n.code for n in self.nodes}
        if any(r.from_ not in nodes or r.to not in nodes for r in self.roads):
            raise ValueError("a road refers to an unknown intersection")
        types = self.model.occupancy.keys() & self.model.eui.keys()
        if any(b.type not in types for b in self.buildings):
            raise ValueError("a building has an unknown type")
        if self.bounds.maxX - self.bounds.minX > 12000 or self.bounds.maxZ - self.bounds.minZ > 12000:
            raise ValueError("the city is larger than 12 km")
        return self

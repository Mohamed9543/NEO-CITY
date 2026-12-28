from ..schemas import params
from . import energy, evacuation, pollution, traffic, urban_growth

ENGINES = {
    "traffic": (params.TrafficParams, traffic.run),
    "energy": (params.EnergyParams, energy.run),
    "pollution": (params.PollutionParams, pollution.run),
    "urban_growth": (params.GrowthParams, urban_growth.run),
    "evacuation": (params.EvacuationParams, evacuation.run),
}

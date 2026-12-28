# Simulation engine

A FastAPI service with five independent engines. The API sends parameters, a seed and a snapshot of the city; the engine streams frames and ends with a result. The page draws those frames, so what moves on screen is what was calculated.

**All output is educational.** Parameters are textbook values, not a calibration of a real place.

## Shared rules

- **Reproducible.** The same input gives byte-identical output. Each result carries a SHA-256 of its content, and each run stores a hash of its input, the seed and the engine version.
- **Baseline and scenario run together** on the same demand and weather, so a difference comes from the change and not from chance.
- **Checked twice.** The API validates against the catalogue, the service validates again and rejects unknown fields.
- **Bounded.** At most 6 runs at once, 3 per person, and a limited number of frames.
- **Honest failures.** An impossible scenario, such as closing every road, fails with a reason.
- Assumptions and limits are part of every result and shown beside it.

## Traffic

A **cell transmission model** (Daganzo, 1994). Each direction of a road is split into cells. In a step a cell sends what its speed and capacity allow, and the next accepts what its free space allows, so queues build, spill back across junctions and dissolve.

- Demand: a gravity model, corrected until it reproduces the road volumes of the live twin at that hour.
- Routes: demand is assigned in 8 steps, each seeing the congestion of the earlier ones. Closed roads are avoided from the start.
- Signals: two phases per junction, main road against side street, with cycle and split as parameters.
- 1,800 vehicles per hour per lane, 145 per km at standstill, 4 s lost per phase, 10 minutes of warm-up that are not reported.

Limits: drivers do not change route once a queue forms, signals are not coordinated, no lane changes, buses or cyclists.

## Energy

An hourly balance for every building. Demand depends on type, area, occupancy, temperature and efficiency; rooftop solar on area, sun and cloud; wind on a power curve; the rest is imported.

- A roof chosen at 30% solar adoption is also chosen at 40%, so more adoption can never yield less.
- Limits: no storage and no grid constraints. Weather is generated per season.

## Pollution

PM2.5 on a 48 m grid: upwind **advection and diffusion** with deposition, higher over green space. Sources are traffic (exhaust and wear, more in stop-and-go) and industry. The time step keeps the scheme stable. AQI follows the 2024 US EPA breakpoints.

Limits: buildings do not channel the wind, so street-canyon peaks are too low; no chemistry.

## Urban growth

Each year adds floor space for new residents and work. A seeded **logit choice** places it by policy (compact, balanced or dispersed), within the height limit. What does not fit takes unprotected green land, and what still does not fit is reported as people without housing.

Limits: no land prices, demolition, permits or construction time.

## Evacuation

The traffic equations with pedestrian constants: 1.2 people per second per metre of width and 4.5 per m² at standstill. People leave along an Erlang-2 response curve and choose routes from current crowding every 60 s. The result is clearance time and the streets that become bottlenecks.

Limits: no stairs, building exits, vehicles or panic. **Not a certified emergency tool.**

## Protocol

| Call | Purpose |
|---|---|
| `POST /v1/runs` | Start with type, parameters, seed, playback speed and city |
| `GET /v1/runs/{id}?since=n` | Status, progress and frames after `n`; the result once complete |
| `POST /v1/runs/{id}/pause`, `/resume`, `/stop`, `/speed` | Control |
| `GET /health` | Version and number of active runs |

All but `/health` need the `X-Service-Token` header. Playback speed only paces the frames; it never changes the result.

## Adding an engine

1. Write `run(city, params, seed)` as a generator that yields `(progress, frame)` and returns the result, in `app/engines/<name>/`.
2. Add its parameters to `app/schemas/params.py` and register it in `app/engines/__init__.py`.
3. Describe it in `backend/src/modules/simulations/catalog.js`. The form is built from that.
4. Draw its frames in `frontend/src/features/simulations/scene.js`.
5. Test reproducibility, conservation and the direction of each main effect.

# Architecture

A modular monolith for the API, a separate service for computation, and a static web app.

```mermaid
flowchart LR
  B[Browser<br/>React + Three.js] -->|HTTPS, cookies| N[Nginx<br/>TLS, static files, headers]
  N -->|/api, /socket.io| A[API<br/>Express + Socket.IO]
  A --> M[(MongoDB)]
  A -.optional.-> R[(Redis)]
  A -->|service token| S[Simulation service<br/>FastAPI + NumPy]
  A -.optional.-> L[LLM provider]
```

Only Nginx is reachable from outside. In development Vite serves the web app and proxies `/api` and `/socket.io`, so cookies stay same-origin.

## The twin

`backend/src/city/` holds the city as pure functions:

- `generator.js` turns a seed into districts, blocks, roads, intersections, buildings, sensors and assets. The same seed always gives the same city.
- `model.js` turns the city and a moment into its state: traffic on every road, demand and solar output of every building, air quality, weather.

`services/twin.js` keeps the stored city in memory. Edits go to MongoDB first and then update the twin, which announces the change to every open page. Because state is a function of the stored records and the time, domains stay coherent: closing a road moves its traffic to other roads, which moves emissions, which moves the air-quality index.

## A request

```mermaid
sequenceDiagram
  participant W as Web app
  participant R as Route table
  participant S as Service
  participant D as MongoDB / twin
  W->>R: PATCH /api/v1/roads/RD-020
  R->>R: rate limit, session, CSRF token, permission, Zod
  R->>S: validated input only
  S->>D: write, audit, refresh the twin
  S-->>W: { success, data }
  D-->>W: city:changed over Socket.IO
```

`utils/routes.js` is the only way to add an endpoint. Each entry must state exactly one access rule and its input schema, or the API refuses to start. The same entries produce the OpenAPI document and [API.md](API.md).

## A simulation

```mermaid
sequenceDiagram
  participant W as Web app
  participant A as API
  participant P as Simulation service
  W->>A: create, start
  A->>P: parameters, seed, snapshot of the city
  loop every 400 ms
    A->>P: new frames?
    A-->>W: simulation:progress
  end
  P-->>A: result and its hash
  A->>A: store result, frames, input hash
  A-->>W: simulation:finished
```

The snapshot makes a run independent of later edits. Running engines live in the service's memory; if it restarts, the API marks the run as failed with the reason.

## Web app

- `pages/`: one file per area, loaded on demand. The 3D engine is a separate chunk that only pages with a city load.
- `features/city3d/`: the engine, see [3D_ENGINE.md](3D_ENGINE.md).
- `components/`: the shared interface kit, charts and the 2D city map.
- `lib/query.js`: server data (TanStack Query). `stores/` and `features/city3d/store.js`: interface state (Zustand). The two are never mixed.
- Tokens never reach JavaScript. An expired session is renewed once, for all waiting requests together.

## Scaling

One API instance needs nothing beyond MongoDB. For more, set `REDIS_URL` (shared limits, cache and Socket.IO events), run the writers on one instance (`JOBS_ENABLED=false` on the others) and use sticky sessions. Two limits apply: simulation progress is tracked by the instance that started the run, and an edit reaches the in-memory twin of the instance that handled it. Run a single API instance until both are moved to Redis.

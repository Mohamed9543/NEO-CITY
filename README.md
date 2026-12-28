# NEO CITY

**Understand. Simulate. Optimize.** A 3D smart-city digital twin: explore a city, inspect every building, road and sensor, watch modelled traffic, energy and air quality, run reproducible what-if simulations, and compare the results.

> **Every value is synthetic.** Neo City does not exist. Its data comes from a deterministic model and is labelled that way in the interface, in exports and in AI answers. The evacuation engine is a planning exercise, not an emergency system.

![The 3D explorer](frontend/public/media/explorer.webp)

## What is inside

| Part | Technology | Folder |
|---|---|---|
| Web app, 15 areas, procedural 3D city | React, Vite, React Three Fiber, Tailwind, TanStack Query, Zustand | [frontend/](frontend/) |
| API, live channel, access control | Node.js, Express, MongoDB, Socket.IO, optional Redis | [backend/](backend/) |
| Five simulation engines | Python, FastAPI, NumPy, SciPy | [simulation-service/](simulation-service/) |
| Containers, HTTPS proxy, backups | Docker Compose, Nginx | [infrastructure/](infrastructure/) |

The starting dataset has 6 districts, 231 buildings, 136 road segments, 80 intersections and 125 sensors.

## Run it locally

You need Node.js 22 or newer, Python 3.12 or newer and MongoDB on port 27017. Redis is optional.

```bash
npm install
node scripts/setup-env.mjs                        # writes .env with new random secrets
cd simulation-service
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt  # Linux/macOS: .venv/bin/pip
cd ..
npm run dev                                        # API 4100, simulation service 8100, web 5180
npm run seed                                       # once, in a second terminal, then restart npm run dev
```

Seeding while the simulation service runs also adds six finished sample scenarios.

Open <http://localhost:5180>. **Explore demo** needs no account. For the other roles, sign in with one of these addresses and the password in `SEED_PASSWORD` in your `.env`:

| Address | Role | Can |
|---|---|---|
| `admin@neocity.test` | Super administrator | Everything |
| `cityadmin@neocity.test` | City administrator | Operate, analyse, archive, manage people |
| `analyst@neocity.test` | Urban analyst | Run simulations, create reports |
| `operator@neocity.test` | Operator | Handle alerts, edit infrastructure |

`npm run seed -- --reset` replaces the city **and deletes its history, alerts and simulations**.

Emails are written to `backend/.outbox/` until you set `SMTP_URL`.

## Test it

```bash
npm test            # API, web and simulation suites
npm run test:e2e    # whole stack in a real browser, on its own ports and database
```

`test:e2e` needs a browser once: `cd frontend && npx playwright install chromium`, or set `CHROME_PATH`. See [docs/TESTING.md](docs/TESTING.md).

## Run it in containers

```bash
node scripts/setup-env.mjs
docker compose up --build -d      # https://localhost:8443, self-signed certificate at first
```

Read [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) before exposing it to anyone.

## NEO AI

`AI_PROVIDER` in `.env` selects who answers. `local` (the default) is a rule-based analyst, not a language model, and says so. `anthropic` and `openai` (any OpenAI-compatible server) need `AI_API_KEY`; the key stays on the server. Empty turns the assistant off, and the page says that. Every provider only reaches the city through the same read-only tools, limited to what the signed-in person may see.

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) · [Security](docs/SECURITY.md) · [3D engine](docs/3D_ENGINE.md) · [Simulation engine](docs/SIMULATION_ENGINE.md) · [Testing](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md) · [Decisions](docs/DECISIONS.md) · [Design](DESIGN.md) · [Status](PROJECT_STATUS.md)

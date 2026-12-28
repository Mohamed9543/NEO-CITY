# Testing

| Command | Covers | Needs |
|---|---|---|
| `npm test -w backend` | 57 tests: sign-in, sessions, roles on every route, city model, API, simulations, live channel, AI providers | MongoDB |
| `npm test -w frontend` | 20 tests: API client, 3D generators and vehicles, components | Nothing |
| `npm run test:sim` | 36 tests: conservation, reproducibility, direction of effects, service protocol | Python environment |
| `npm run test:e2e` | 21 browser tests of the production build: visitor and staff journeys, two-step sign-in, adding a building at tablet width, no-WebGL mode, accessibility of 12 pages | MongoDB, Python, a browser |

The suites use databases named `neocity_test_*` and ports 5190, 4110 and 8110, so they never touch your data or a running `npm run dev`. Tests with a language model use a local stand-in; no request leaves the machine.

## Browser journeys

- A visitor starts the demo, picks buildings in the 3D scene and changes layers.
- A new user registers, confirms the address, resets the password.
- An analyst runs a traffic scenario, pauses and resumes it, reloads, exports CSV and PDF.
- A city administrator closes a road, and its traffic drops to zero.
- An administrator adds a user, changes the role and suspends the account.
- NEO AI answers from the model and keeps the conversation.
- Without WebGL the city is an interactive plan.

Accessibility is checked with axe (WCAG 2.2 A and AA rules). Automated checks find only part of the problems; no screen-reader session was done.

## Performance and dependencies

```bash
node scripts/measure-3d.mjs        # needs npm run dev; GPU=high selects the discrete card
npm audit
simulation-service/.venv/Scripts/pip-audit -r simulation-service/requirements.txt
```

CI (`.github/workflows/ci.yml`) runs all of this except the 3D measurement, and also builds and starts the containers. Failing browser tests are named on the run's page. To repeat its conditions here (no graphics card, one test at a time), set `CI=1` and run `npm run test:e2e`.

## A lesson worth keeping

A pause test failed once in a slow run. The cause was real: right after a pause the API could still answer "running", and the page then stayed there. `realtime.test.js` now checks it. When a browser test fails only sometimes, look at its recorded trace before running it again.

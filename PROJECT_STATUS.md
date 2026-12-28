# Project status

28 December 2026. All 15 areas are implemented and connected to the API. Phases 0 to 18 are done; phase 19 is partly open.

## Evidence

| Check | Result |
|---|---|
| API tests | 57 of 57 passed |
| Web tests | 20 of 20 passed |
| Simulation tests | 36 of 36 passed |
| Browser tests, production build | 21 of 21 passed |
| Visual check: every page at 768 px, main pages at 390, 1024, 1280 and 1920 px | Done, 28 December |
| `npm audit`, `pip-audit` | No known vulnerabilities |
| Security scan (Semgrep, Grype, manual review) | 6 confirmed weaknesses, all fixed 28 December (docs/SECURITY.md) |
| 3D frame time at High | 13.9 ms on Intel UHD, 5.2 ms on RTX 2050 |
| Production mode of the API, by hand | Passed, see docs/SECURITY.md |
| CI on GitHub: all suites, audits, container build and start | Passed, 28 December (`6bd7e4e`) |
| Containers: build, cold start, HTTPS, browser check, isolation | Passed, 28 December |
| Backup and restore after deliberate damage | All 22 collections back: same content and indexes (sensor readings compared by count) |

## Open

1. The containers were not tried on a public server, with a real certificate or with email delivery.
2. No external penetration test. Extra hardening that the scan suggested is open (docs/SECURITY.md, known limits).
3. Error tracking is not connected. Distance-based LOD is not implemented (docs/DECISIONS.md, 10).
4. Run one API instance only (docs/ARCHITECTURE.md, Scaling).

One API test worker crashed once (native exit 0xC0000409) while other suites ran beside it. It did not happen again and the cause is unknown.

## Continue here

Do the open hardening in docs/SECURITY.md (known limits) before the platform goes online.

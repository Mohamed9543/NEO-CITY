# Security

What is protected, how, what was tested, and what is still open. This is a self-review with automated tests, **not an independent audit or penetration test**.

## Threat model

| Asset | Threat | Defence |
|---|---|---|
| Accounts | Guessing, credential stuffing | Argon2id (19 MiB, 2 passes), 12-character minimum, 8 tries per account and address in 15 minutes, 100 per account from all addresses together (an address that signed in before stays welcome), counted before the password is checked, request limits, optional TOTP with replay protection and one-time recovery codes |
| Accounts | Finding out who is registered | Same answer for unknown accounts at sign-in, registration and reset, sent before any email work so that timing gives nothing away |
| Sessions | Theft through script injection | HttpOnly cookies; no token ever reaches JavaScript or localStorage; strict CSP |
| Sessions | Ending someone else's | Signing out needs the access token or the refresh secret, never only an id |
| Demo visitors | Seeing each other | They share one account, so sessions and conversations are limited to the visitor's own session |
| Sessions | Replayed refresh token | Rotation on every use. A spent token that returns ends the session (15 s grace for two tabs) |
| Writes | Cross-site requests | SameSite=Strict, an Origin check, and an HMAC token bound to the session |
| Functions | Doing more than a role allows | One permission per route, enforced by the server. Role and status are read from the database on every request, never from the token or the client |
| Other people's data | Guessing an id | Ownership checks on sessions, conversations, notifications and simulation control |
| Database | Operator injection | Zod parses every parameter, query and body; handlers only receive the parsed value, so an object can never stand where a string belongs |
| Live channel | Listening without permission | Cookie authentication and Origin check at connect, a permission per channel, validated and rate-limited messages, disconnect as soon as the session is revoked |
| NEO AI | Prompt injection, tool abuse | A fixed list of read-only tools, checked against the caller's permissions. No shell, no queries, no writes. Output is rendered as text, never HTML |
| Simulation service | Direct use, exhaustion | Not published, shared token compared in constant time, second validation, bounded sizes and number of runs |
| Exports | Formulas in spreadsheets | Cells that start like a formula are neutralised in CSV |
| Outgoing requests | SSRF | The server only calls addresses from its own configuration. No user input reaches a URL host |
| Logs | Leaked secrets | Method, path without query string, status, id. Never bodies, cookies or tokens |

There is no file upload.

## Cookies

| Cookie | Content | Lifetime | Script access |
|---|---|---|---|
| `nc_at` | Signed access token | 10 minutes | No |
| `nc_rt` | Refresh token, sent to `/api/v1/auth` only, stored hashed | 14 days (demo: 1) | No |
| `nc_csrf` | CSRF token | As the refresh token | Yes, by design |

## Roles

| | Super admin | City admin | Analyst | Operator | Viewer |
|---|---|---|---|---|---|
| View city, data, alerts, reports; use NEO AI | ✓ | ✓ | ✓ | ✓ | ✓ |
| Run simulations, create reports | ✓ | ✓ | ✓ | | |
| Handle alerts, edit infrastructure | ✓ | ✓ | | ✓ | |
| Archive infrastructure, manage people, read the audit log | ✓ | ✓ | | | |
| Manage administrators, change configuration | ✓ | | | | |

`backend/src/config/permissions.js` is the source. The administration page shows it read-only: changing what a role may do is a code change with a review, not a click.

## Verified on 26 December 2026

- `npm audit`: 0 known vulnerabilities. `pip-audit` on the service's requirements: none known.
- Automated tests cover the rows above for authentication, rotation and reuse, CSRF, foreign origins, guessing in parallel and from many addresses, forged sign-out, demo visitors kept apart, MFA replay, operator injection, ownership, socket access and revocation. One test calls **every** route as an anonymous visitor and as each role and compares the answer with the matrix.
- Production mode started once by hand: cookies are `Secure`, API documentation is off, a foreign origin gets 403, no shared-password staff accounts are created, and it refuses to start with `COOKIE_SECURE=false`.
- The browser tests run with the CSP and headers that Nginx sends.

## Scan of 28 December 2026

Semgrep 1.190 (free engine, so no data flow across files), Grype 0.124 on the five images, `npm audit`, `pip-audit`, a manual review and live tests. Six weaknesses were confirmed and fixed the same day: demo visitors could list and end each other's sessions; a session could be ended with its id alone; demo conversations could be opened by id; parallel guesses passed the limit; the reset form answered more slowly for real accounts; and the web image used a retired Nginx branch (CVE-2026-141128 applied; fixed in 1.30.9). The rule sets `p/express` and `p/yaml` no longer exist and did not run.

## Not done, and known limits

- No external penetration test.
- `style-src` allows inline styles, which the 3D library, charts and motion library need. Scripts do not.
- On Docker Desktop every visitor arrives from Docker's own address, so limits per address apply to all of them together, and 8 wrong tries by anyone pause sign-in to that account for up to 15 minutes. On a Linux server the real address is seen.
- With a paid AI provider, demo visitors have a limit per minute but none per day.
- Turning off two-step verification needs the password, not a code.
- The API uses the MongoDB administrator account and receives all of `.env`. Backups are not encrypted. CI actions are pinned to a tag, not a commit.
- Rate limits are per process without Redis, and fail open if Redis is down.
- Secrets are environment variables. Use your platform's secret store in production.

## Reporting a problem

Describe it privately to the maintainers, not in a public issue.

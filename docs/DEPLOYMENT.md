# Deployment

> **Status, 28 December 2026.** Built and run on Docker 28.5 (Windows, WSL 2): cold start, HTTPS, live updates and a simulation in a real browser, network isolation, backup and restore. Not tested: a public server, a real certificate, email delivery.

## With Docker Compose

```bash
node scripts/setup-env.mjs
docker compose up --build -d
docker compose ps
```

`docker compose down` stops everything and keeps the data. Adding `-v` **deletes the database**.

Open <https://localhost:8443>. The first start creates the city and one administrator: `SEED_ADMIN_EMAIL` and `SEED_PASSWORD` from `.env`. The other staff accounts only exist in development; add people under Administration.

| Service | Reachable from | Limits |
|---|---|---|
| `web` (Nginx) | Host, 8080 and 8443 | 0.5 CPU, 128 MB |
| `api` | `web` | 1.5 CPU, 768 MB |
| `simulation`, `mongo`, `redis` | Internal network only, no internet route | see `docker-compose.yml` |
| `seed` | Runs once and exits | |

Our containers and Redis run as ordinary users with a read-only file system, no capabilities and rotated logs. MongoDB and Redis need passwords and publish no port.

## Before real users

1. **Address.** Set `PUBLIC_URL=https://city.example.org` in `.env`. It becomes the allowed origin, the target of the HTTP redirect and the base of links in emails.
2. **Certificate.** Replace the self-signed one: mount a folder with `tls.crt` and `tls.key` at `/etc/nginx/certs`, readable by user 101, or put a load balancer with its own certificate in front (then also read the note below).
3. **Email.** Set `SMTP_URL` and `MAIL_FROM`. Without them production sends nothing, so verification and password reset do not work.
4. **Access.** Change the administrator's password, turn on two-step sign-in, and decide on `REGISTRATION_ENABLED` and `DEMO_MODE`.
5. **Secrets.** Move them to your platform's secret store. Changing `DATA_ENCRYPTION_KEY` makes stored MFA secrets unreadable.
6. **Backups.** Turn them on and test a restore.

**With a second proxy in front**, set `TRUST_PROXY` to `2` in `docker-compose.yml` and change `X-Forwarded-For` in `nginx.conf` to `$proxy_add_x_forwarded_for`. Otherwise all visitors share one rate limit.

## Backups

```bash
docker compose --profile backup up -d     # daily, newest 14 kept in ./backups
```

For a single backup now:

```bash
docker compose --profile backup run --rm backup once
```

A restore **replaces** the collections with those in the file. Stop the API first, because it keeps the city in memory:

```bash
docker compose stop api
docker compose --profile backup run --rm backup restore neocity-<date>.archive.gz
docker compose start api
```

Copy backups to another machine. A backup on the same disk does not survive that disk.

## Watching it

- `GET /health/live`: the process answers. `GET /health/ready`: database connected and city loaded.
- Administration, System shows every dependency.
- Logs are JSON lines on standard output with a request id that also reaches the user in error messages. Send them to your log service and alert on `level >= 50` and on `/health/ready`.
- **Error tracking is not connected.** Errors are logged with their stack; add a service such as Sentry in `backend/src/middleware/errors.js` if you use one.
- `SIGTERM` closes sockets, then the database, within 10 seconds.

## Cloud options

| Option | How |
|---|---|
| One virtual machine | This Compose file. The simplest choice for a team or a demo |
| Container platform (ECS, Cloud Run, Azure Container Apps, Fly.io) | The three images, MongoDB Atlas, managed Redis. Needs WebSocket support and one API instance, see [ARCHITECTURE.md](ARCHITECTURE.md#scaling) |
| Static host and container | `frontend/dist` on a CDN, with `/api` and `/socket.io` routed to the API **on the same domain**, because cookies are SameSite=Strict |

MongoDB must support time-series collections (5.0 or newer).

# Single-VPS production deployment (prepared; NOT an executed deployment)

## Architecture
A single Linux VPS runs `docker compose -f deploy/compose.prod.yml` with a private PostgreSQL 17 service, **exactly one** Express+Socket.IO+maintenance API service, and a Caddy static frontend/reverse proxy. Caddy issues TLS certificates automatically once real DNS records and ports 80/443 work. Browser API and Socket.IO use the **same origin**; `TRUST_PROXY=true` is enabled only on the private API behind Caddy so rate limits use the true client IP. Never publish API port 4000 with that setting; the production Vite client falls back to `window.location.origin`. A named image volume is mounted at `/data/meal-images`; a named PG volume is independent of containers. No Redis, Kubernetes or external image vendor is required. This is suitable only for **single-host** deployments.

## Prerequisites / one-time manual work
1. Provision a Linux VPS with Docker Engine + Compose plugin. Configure backups, secure SSH, firewall 80/443, DNS A/AAAA for an owned domain, and host monitoring; confirm no competing web server occupies ports.
2. From the checked-out repo, create an ignored secrets file, **never commit it**:
   `copy deploy\.env.production.example deploy\.env.production` (Windows CMD) or `cp deploy/.env.production.example deploy/.env.production` (Linux). Replace the domain and BOTH placeholder secrets. Use strong, randomly generated, URL-safe (base64url) values; never paste credentials into Issues or PRs. Verify that `.env.production` is ignored. Avoid special unencoded URL metacharacters in DB password because Compose builds `DATABASE_URL` from it.
3. Create an encrypted backup of any previous production PostgreSQL database and image files BEFORE deployment/migration. For an existing DB, inspect `server/prisma/migrations/20261220000100_restore_file_image_storage/migration.sql`: it deliberately blocks when unbacked-up `imageData` rows remain. Manual image export/verification is required in that case; do not bypass the guard or drop data.
4. Check config interpolation (does not create containers):

```sh
docker compose --env-file deploy/.env.production -f deploy/compose.prod.yml config --quiet
```

5. Launch a **single** API instance; Prisma `migrate deploy` runs on startup (never `migrate reset`). Do not scale the `api` service: `CRON_ENABLED=true` must have only ONE scheduler process.

```sh
docker compose --env-file deploy/.env.production -f deploy/compose.prod.yml up -d --build
docker compose --env-file deploy/.env.production -f deploy/compose.prod.yml ps
docker compose --env-file deploy/.env.production -f deploy/compose.prod.yml logs --tail 100 api web
```

6. After DNS/TLS activation, from a DIFFERENT network open `https://YOUR_REAL_DOMAIN/` and `https://YOUR_REAL_DOMAIN/api/health`, log in with intentionally created non-demo production accounts, test ordering, role access, Socket.IO reconnect, image upload/display, and maintenance `NO_SHOW` after expiry. Demo seed is forbidden under `NODE_ENV=production` and must never be enabled with public demo credentials.

## Acceptance & restart/redeploy checks
- `GET /api/health` returning 200 is a liveness smoke check only; it does NOT prove database connectivity, websocket, valid roles, or data persistence. Independently inspect `/api/menu` and role protections with a trusted HTTP client, then run the human three-role scenario. Do not rely on code from a later PR at this stage.
- Upload a manager JPEG; preserve its URL. Restart `api` and `web` **without volumes deletion**; verify image remains available. Check order records and migration history remain unchanged.
- Generate a past-due test slot in a controlled NON-PRODUCTION demo environment; verify a single maintenance cycle and repeated cycle without duplicate NO_SHOW notifications. Confirm only one API replica runs.
- Confirm TLS certificate, HTTPS page, same-origin API, Socket.IO WebSocket upgrade/reconnect, and a client reload on nested React route.
- Verify `/api/health` response through public domain; monitor application/database logs and disk space.

## Backup / restore
- Use a scheduled, encrypted `pg_dump` of the production PostgreSQL database, plus a separate backup of **the `image_data` volume**; test restores into an isolated non-production environment. Never rely on Docker container snapshots alone.
- Persist and back up Caddy's certificate storage (`caddy_data`). Keep `.env.production` in a secrets manager or private protected location.
- Avoid `docker compose down -v`, changing the PG volume name, or running `prisma migrate reset`. For rollback, revert app image only after assessing schema compatibility; do not automatically roll back data migrations.

## Limits and explicit pending items
No account, VPS, DNS, production domain, production secrets, CI execution, public URL, backups, or live smoke tests were created by this delivery ZIP. Deployment is **READY TO CONFIGURE / NOT DEPLOYED**. The VPS operator is responsible for host patching, encrypted backup restoration drills, log rotation and operational monitoring.

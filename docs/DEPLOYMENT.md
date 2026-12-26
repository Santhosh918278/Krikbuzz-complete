# Deployment

The container serves the built frontend, HTTP API and WebSocket endpoint from one origin. Keep the process running continuously. A static-only host cannot run the simulator or hold WebSocket connections. There is no provisioned public address in the archive.

## Option A · Long-running container service

1. Deploy the root Dockerfile with the repository root as its build context. Keep the default startup command. It applies the checked-in Prisma migrations, then starts Express on the assigned PORT. The default is 5000.
2. Supply an empty persistent PostgreSQL database using DATABASE_URL. Use a direct migration-capable connection if necessary. Provision a private Redis instance for multiple replicas. Configure matching REDIS_URL and a unique shared REDIS_CHANNEL for that deployment. Leave REDIS_URL unset for a single process without Redis.
3. Set a random JWT_SECRET of at least 32 characters, FRONTEND_URL to the exact public HTTPS origin, ADMIN_EMAIL and ADMIN_PASSWORD to new private values, and one AI key with a JSON-capable AI_MODEL. Use only host-managed secret settings. VITE variables are public. Configure VAPID keys and subject for wicket notifications.
4. Enable HTTPS and WebSocket upgrades on /ws. Use /api/health for liveness. Set TRUST_PROXY_HOPS only when every path to the app passes through that exact number of trusted proxies. Keep private ports inaccessible to the public.
5. Start a single instance, verify migrations and then scale to two instances sharing the database, Redis, JWT and push settings. Keep both services awake throughout evaluation. Back up PostgreSQL, monitor disk use and review provider limits.
6. Run the hosted checks in [Testing](TESTING.md). Confirm the score keeps moving with no browser open, and test an incognito visit from a second device.

## Option B · Dedicated Docker server with a public domain

Use a server you control with Docker Compose, Node and npm. Set DNS for the hostname to the server and allow inbound TCP 80 and 443. Do not use development settings from a different machine. From the project root on that server, run `npm run setup` and protect the generated backend/.env. Add a single DOMAIN entry with the real hostname, such as `DOMAIN=cricket.example.org`. Do not add a scheme, port or path. Set your provider and optional VAPID values in the same environment file. The public overlay assumes a direct connection from the browser to the included Caddy proxy.

```sh
docker compose --env-file backend/.env -f compose.yaml -f compose.public.yaml --profile pair config --quiet
docker compose --env-file backend/.env -f compose.yaml -f compose.public.yaml --profile pair up --build -d --wait
docker compose --env-file backend/.env -f compose.yaml -f compose.public.yaml --profile pair ps
```

The overlay adds a Caddy reverse proxy with persistent certificate data and balances traffic across the two app instances. The base Compose ports for data services and app debugging bind to loopback. Keep them behind the firewall. Open the HTTPS site and test both the API and native WebSocket. Set up monitoring for uptime, certificate renewal and PostgreSQL backups. Only use this overlay on a dedicated server where you control the hostname and ingress. For maintenance, use the same file flags and profile with `down` to stop the stack while retaining volumes. Avoid `down -v` when preserving data.

Reference material for this optional overlay is available in the [Caddy reverse proxy documentation](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) and [HTTPS guide](https://caddyserver.com/docs/automatic-https).

## Operational checks

- The scheduler runs automatically for demo. The separate scorer path is /scorer.
- Set a provider usage limit before running continuously. Monitor admin status, repeated API failures, processing queue size and the age of the most recent delivery. A health response alone cannot verify the simulator or AI.
- If a service worker is carrying an older UI after an upgrade, reload with the network connected. Change the cache version for future shell releases.
- Avoid printing environment values in logs. Run a repository and history secret review before pushing. Keep real administrator login details private.
- For native Node without a container, install all dependencies with npm ci, run npm run build and npm run db:deploy, then npm start. Run the service under a supervisor behind an HTTPS proxy.

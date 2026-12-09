# Warranty Claims

Techs file warranty claims (customer and vehicle details plus photos) from an iPhone. A reviewer edits each claim, chats with the tech about it, and exports its photos named in the warranty company's convention.

v1 runs in **test mode**, on a laptop or on the demo server: anonymous sessions and made-up data only. Never enter real customer data.

- Design: `docs/superpowers/specs/2026-11-19-warranty-claims-design.md`
- Plan: `docs/superpowers/plans/2026-11-19-warranty-claims-v1.md`
- Deployment: `docs/superpowers/specs/2026-12-07-deployment-design.md` (design), `docs/superpowers/plans/2026-12-07-demo-deployment.md` (plan) and `docs/deploy-runbook.md` (the server, by hand)

## Dev setup

You need Docker and [`uv`](https://docs.astral.sh/uv/). `uv` installs Python 3.14 for the backend by itself. The system `python3` isn't used.

1. **Start the dev services** from the repo root:

   ```sh
   docker compose up -d
   ```

   - **Postgres 18** on `localhost:5432`, with databases `warranty` (dev) and `warranty_test` (tests). Nothing else on the laptop may be using port 5432.
   - **SeaweedFS**, S3-compatible photo storage, on port 9000. Its access keys are in `docker/seaweedfs/s3.json`.
   - **Mailpit**, which catches all outgoing email. Read it at http://localhost:8025.

2. **Set up the backend** in `backend/`:

   ```sh
   uv sync                                          # creates .venv with Python 3.14 and all dependencies
   uv run python -m app.setup_bucket                # creates the photo bucket, its upload expiry and CORS
   uv run uvicorn app.main:app --reload --port 8000
   ```

   Run `app.setup_bucket` once, and again whenever `ALLOWED_ORIGINS` changes. It's safe to run repeatedly.

   The defaults in `app/config.py` work for local development. To change a setting, copy `.env.example` to `backend/.env` and edit it.

3. **Run the backend tests** in `backend/`:

   ```sh
   uv run pytest
   ```

4. **Start the frontend** in `frontend/` with `npm run dev` (from Task 11). It serves the app at http://localhost:5173 and forwards `/api` to the backend.

## Testing on your iPhone

The phone reaches the laptop over Wi-Fi, so every address it uses must be the laptop's LAN IP, not `localhost`.

1. Find the laptop's LAN IP: `ipconfig getifaddr en0` on macOS.
2. In `backend/.env`, set:

   ```sh
   APP_BASE_URL=http://<LAN-IP>:5173
   ALLOWED_ORIGINS=["http://<LAN-IP>:5173","http://localhost:5173"]
   S3_ENDPOINT_URL=http://<LAN-IP>:9000
   ```

3. Allow incoming connections on ports 5173 (the app) and 9000 (photo storage) through the laptop's firewall.
4. Rerun `uv run python -m app.setup_bucket` in `backend/`. Photo storage only accepts uploads from `ALLOWED_ORIGINS`, and it read them when it last ran.
5. Restart the backend. Then, on the phone, open `http://<LAN-IP>:5173`.

## Running the production containers locally

The Compose `app` profile runs the app the way production will (design §17): Caddy serves the built frontend and passes `/api` to a backend container. It uses the same Postgres, SeaweedFS and Mailpit as dev, so the two setups share claims and photos.

1. **Create `.env` in the repo root** with the laptop's LAN IP. Compose reads it from there, not from `backend/.env`.

   ```sh
   echo "LAN_IP=$(ipconfig getifaddr en0)" > .env
   ```

2. **Build and start** from the repo root:

   ```sh
   docker compose --profile app up --build -d
   ```

   - `setup-bucket` sets up the photo bucket, then exits. The bucket accepts uploads from port 8080 and from the dev server on 5173.
   - `backend` runs the migrations, then starts.
   - Rerun this command after code changes: `--build` rebuilds the images.

3. **Open `http://<LAN-IP>:8080`** on the phone and on the laptop. Use the LAN IP on the laptop too: the backend only accepts requests from that address. Ports 8080 and 9000 must be open in the laptop's firewall.
4. **Stop** with `docker compose --profile app down`. The data stays in Docker's volumes. This stops the dev services too; `docker compose up -d` brings back only those.

**Only Caddy is reachable from outside,** on port 8080. The backend container publishes no port: Caddy reaches it over Docker's internal network. That's why uvicorn can safely trust the forwarded headers it receives.

If `LAN_IP` isn't set, bucket setup fails with an error naming `lan-ip-not-set`, and the backend doesn't start.

If the laptop's Wi-Fi IP changes, update `LAN_IP`. An old one makes bucket setup time out after a few minutes, and `docker compose logs setup-bucket` names the old address.

## Deploying

The demo runs at `https://warranty.bingliscodes.fyi`, behind one shared site password, on a small VPS. Photos live in Cloudflare R2.

- **A push to `main` deploys.** GitHub Actions runs the tests on every push. On a push to `main` it then builds both images, pushes them to `ghcr.io` tagged with the commit SHA, and connects to the server over SSH to run `deploy/deploy.sh` with that SHA. A failed test stops the run, and nothing deploys.
- **Work happens on a branch.** Once it's approved, `main` moves by fast-forward (`git merge --ff-only`) and is pushed.
- **Server work** follows `docs/deploy-runbook.md`: how the server was built (§1–§8) and the day-to-day jobs (§9).
- **Logs and email:** Dozzle (logs) and Mailpit (the demo's email) listen only on the server's `127.0.0.1`. Open them through an SSH tunnel, `ssh -L 8081:127.0.0.1:8081 -L 8025:127.0.0.1:8025 <admin>@<ip>`, then http://localhost:8081 and http://localhost:8025.
- **Rollback:** run the deploy script with an older commit's SHA (runbook §9). Every commit's images stay in `ghcr.io`. A rollback doesn't undo database migrations, so past a migration, fix forward with a new commit instead.

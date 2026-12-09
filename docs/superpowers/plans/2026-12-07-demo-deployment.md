# Demo Deployment Implementation Plan

> **For agentic workers:** Build this plan one task at a time and stop after each task for the owner's review. Follow "How we build" in `CLAUDE.md`, which overrides the continuous-execution rule in the superpowers execution skills. Work on the `deploy` branch; Task 5 fast-forwards `main` to it. Review depth for each task is in "Build order and review depth" below. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the app online as a demo at `https://warranty.bingliscodes.fyi`, behind one shared site password, with every push to `main` tested, built and deployed by GitHub Actions.

**Architecture:**
- **The server:** a DataPasa VPS-1 (London, Ubuntu 24.04) runs `docker-compose.prod.yml`: Caddy (site password and HTTPS certificates), the backend, Postgres, Mailpit and Dozzle. Only Caddy is published to the internet. Mailpit's inbox and Dozzle listen on `127.0.0.1`, for an SSH tunnel.
- **Photos:** Cloudflare R2. Browsers reach it through pre-signed URLs, as in v1.
- **The pipeline:** one GitHub Actions workflow. Tests run on every push and pull request. On a push to `main` it then builds both images, pushes them to `ghcr.io`, and connects to the server over SSH as `deploy`, whose key can only run `deploy.sh <sha>`.

**Tech Stack:** Docker Compose, Caddy 2.11 (`basic_auth`), GitHub Actions, GitHub's container registry (`ghcr.io`), POSIX `sh`, Ubuntu 24.04 (UFW, unattended-upgrades), Cloudflare DNS and R2.

**Spec:** `docs/superpowers/specs/2026-12-07-deployment-design.md`, approved 2026-12-07. It builds on the v1 design (`docs/superpowers/specs/2026-11-19-warranty-claims-design.md`, §4, §15, §17) and reuses the images from v1's Task 17 (`docs/superpowers/plans/2026-11-19-warranty-claims-v1.md`).

**Where to run:** the code in Tasks 1, 2 and 4 on the owner's laptop. The server and dashboard steps in Tasks 3–5 are run by the owner, with Claude explaining each command first.

## Global Constraints

**What's reachable (spec §2, §5)**
- From the internet, only Caddy (80, 443) and SSH (22) answer. Postgres and the backend publish no port. Mailpit's inbox and Dozzle publish on `127.0.0.1` only.
- Docker's published ports skip UFW, so the Compose file, not the firewall, decides what's public.

**Secrets (spec §2, §6, §7, §8)**
- The repo, the images and the workflow logs are public. No secret goes into any of them.
- The app's secrets live only in the server's `.env` (`/srv/warranty-claims/.env`, mode 600, owned by `deploy`). The bcrypt hash there is single-quoted, because it contains `$`.
- GitHub holds exactly three secrets: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` and `DEPLOY_HOST`.
- Nothing `deploy.sh` or the workflow prints may contain a `.env` value. So no `set -x`, `env` or `docker compose config` in either.
- No third-party action handles the deploy key.
- The owner gives Kim the site password in person or by text, never in git or a log.

**Deploys (spec §8)**
- Images: `ghcr.io/bingliscodes/warranty-claims-backend` and `ghcr.io/bingliscodes/warranty-claims-frontend`. Each is tagged with the full commit SHA and with `main`, and is public.
- Only pushes to `main` build and deploy. A test failure stops the run.
- Rollback means running `deploy.sh` with an older SHA. Migrations are never downgraded: fix forward.
- Never run `docker compose down -v` on the server. It deletes the database and Caddy's certificates, and Let's Encrypt issues at most 5 certificates for the same name per week.

**Kept from v1**
- No real customer data, in the demo claims too: made-up names, `example.com` emails and the sample VIN `1M8GDM9AXKP042788`.
- Customer phone numbers and addresses stay out of logs. Dozzle shows logs in a browser.
- The laptop's dev setup and `app` profile keep working as before, with no password.
- Commits never credit Claude or Anthropic. Push only when the owner says so.

## Plan decisions [Proposal]

The spec leaves these to the builder (§14) or doesn't settle them. The owner approved them all with the plan on 2026-12-08. Those marked **(changes the spec)** were written into the spec that day.

1. **How Caddy gets the password only on the server.** The image's `Caddyfile` gains `import /etc/caddy/site-auth*.caddy`. Caddy ignores an import glob that matches no file, so the laptop stays password-free. A committed snippet, `deploy/caddy/site-auth.caddy`, holds `basic_auth` with `{$SITE_USER}` and `{$SITE_PASSWORD_HASH}`, and only `docker-compose.prod.yml` mounts it. The routing and caching rules stay in one file.
2. **A short server `.env`** (changes the spec, §7). It holds only what's secret or specific to the server, eight lines: `COMPOSE_FILE`, `SITE_ADDRESS`, `SITE_USER`, `SITE_PASSWORD_HASH`, `POSTGRES_PASSWORD`, `S3_ENDPOINT_URL`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`.
   - The Compose file builds `DATABASE_URL` from `POSTGRES_PASSWORD`, and `APP_BASE_URL`, `ALLOWED_ORIGINS` and `MAIL_FROM` from `SITE_ADDRESS`, so they can't disagree. It sets the fixed values itself (Task 1).
   - Every `.env` value is required (`${VAR:?}`). A missing one stops Compose with the variable's name, never its value.
3. **`name: warranty-prod`** at the top of the prod Compose file. On the laptop it then never shares containers or volumes with the dev setup.
4. **How a deploy checks health.** The backend gets a Compose healthcheck that calls `/api/health` from inside its own container, with Python's `urllib` (the slim image has no `curl`). `deploy.sh` runs `docker compose up -d --wait`, which fails if the backend isn't healthy in time. The site password never gets in the way.
5. **`deploy.sh` details.**
   - It takes the SHA from `SSH_ORIGINAL_COMMAND`, or from its first argument for hand runs.
   - It pulls only the two app images. Postgres, Mailpit and Dozzle are pinned, so `up` pulls them only when their tag changes. Docker Hub limits anonymous pulls per hour, and the server pulls anonymously.
   - The installed copy is owned by root, so nothing running as `deploy` can change what the key runs.
   - **Changed 2026-12-09 (found during the build):** root ownership only stops edits in place. `deploy` owns `/home/deploy`, so it could still swap the file. That adds nothing, because `docker` membership is as good as root. What limits the key is that it can run nothing but the script. The owner kept the script where it is.
6. **`deploy.sh`'s test is a pytest file in `backend/tests/`**, so `uv run pytest` and CI run it with no extra step.
7. **The build job uses plain `docker login`, `docker build` and `docker push`.** No third-party actions, and no build cache (about 2–3 minutes per image).
8. **Mailpit keeps its messages in a volume,** so a reboot doesn't empty the inbox before a demo. Dozzle's anonymous usage analytics are off.
9. **Bucket setup runs from the laptop** (`uv run python -m app.setup_bucket`), with the short-lived admin token in environment variables only. It needs no image and no file holding the token.
10. **DNS: an `A` record only** (changes the spec, §10 step 6). An `AAAA` record can come later. If it pointed at an IPv6 path that doesn't work, Let's Encrypt's check over IPv6 would fail and Caddy would get no certificate.
11. **Server commands run as `deploy`** (`sudo -iu deploy`), and the admin user isn't in the `docker` group. `deploy`'s `~/.profile` sets `IMAGE_TAG` to the checked-out commit, so a Compose command typed there uses the deployed images, not `:main`. That matters after a rollback, when `:main` is newer than what runs.
12. **The first real deploy is the first push of `main`** (Task 5), as spec §10 step 8 says. Images are built only on pushes to `main`, so none exist before then. Task 4 checks what it can without them: the inputs the script refuses, and `docker compose config` with the server's `.env`.

## Review Focus

1. **The server reboots** (a kernel update, or DataPasa maintenance): the site comes back by itself, with no deploy. Check: Task 5, Step 8.
2. **A deploy while a tech is mid-intake:** the draft survives the seconds the backend is down, and submit works afterwards. Check: Task 5, Step 10.
3. **A deploy that fails:**
   - Failing tests deploy nothing.
   - A backend that never gets healthy turns the workflow red and leaves the old images on the server, for a quick rollback by SHA.
   - Test: Task 4 (`test_a_failed_start_fails_the_deploy_and_keeps_the_old_images`). Checks: Task 5, Steps 9 and 11.
4. **Redeploys reuse Caddy's certificate** (the `caddy-data` volume), so frequent pushes never hit Let's Encrypt's weekly limit. Check: Task 5, Step 10.
5. **Two kinds of 401:** Caddy's asks for the site password; the app's (no session) leads to the role picker. The app's 401 carries no `WWW-Authenticate` header, so the browser never asks for the site password a second time. Checks: Task 1, Step 5; Task 5, Step 7 on the iPhone.
   - **Changed 2026-12-09 (found during the build):** the app's 401 never caused a second prompt, but Chrome's request for the app's font did (Task 5, Step 7, on the laptop). Chrome sends font requests without the saved password. `deploy/caddy/site-auth.caddy` now skips the password for `/assets/*` (spec §6, the owner's call). Check without the password: `/assets/<file>` → 200; `/`, `/favicon.svg` and `/api/health` → 401.

## Build order and review depth

The depths are the v1 plan's (Walk-through, Summary), plus one for work on live systems:

- **Hands-on:** the owner runs each command on the server or in a dashboard. Before it runs, I say what it does and what we expect to see. Afterwards we check the result together. The runbook records what we actually ran, so a lost server can be rebuilt from it.

| Task | Depth | Focus |
|---|---|---|
| 1. Production Compose file and the site password | Walk-through | Who can reach each container; how the password reaches Caddy on the server only. Checked on the laptop. |
| 2. Tests on every push | Summary | The two test jobs; how the backend tests get their database |
| 3. Server setup | Hands-on | Locking SSH down without locking ourselves out; UFW vs Docker's ports; R2's two kinds of keys |
| 4. Build and deploy | Walk-through, then Hands-on | `deploy.sh` and what the deploy key can and can't do; the build and deploy jobs; then the `deploy` user on the server |
| 5. Going live, and the demo checks | Hands-on | The pipeline end to end; spec §12's checks and the Review Focus; the docs |

Each task names a **suggested split** of who writes what. Confirm it when opening the task.

---

## File Structure

```
docker-compose.prod.yml              Task 1     the server's containers
deploy/caddy/site-auth.caddy         Task 1     the site password; only the prod Compose file mounts it
frontend/Caddyfile                   Task 1     + the import line
.env.example                         Task 1     + the server-only settings, commented out
.github/workflows/ci.yml             Task 2     test jobs; Task 4 adds build and deploy
deploy/deploy.sh                     Task 4     what the deploy key runs
backend/tests/test_deploy_script.py  Task 4     deploy.sh with fake git and docker
docs/deploy-runbook.md               Tasks 3–5  building and running the server by hand
README.md, CLAUDE.md                 Task 5     how deploying works
```

**On the server**

```
/srv/warranty-claims/                  a clone of the repo, owned by deploy; deploy.sh checks out each SHA here
/srv/warranty-claims/.env              the app's secrets (mode 600, owned by deploy)
/home/deploy/deploy.sh                 a copy of deploy/deploy.sh (owned by root, mode 755)
/home/deploy/.ssh/authorized_keys      restrict,command="/home/deploy/deploy.sh" ssh-ed25519 …
/etc/ssh/sshd_config.d/00-hardening.conf
/swapfile                              1 GB
```

---

### Task 1: Production Compose file and the site password

Carries out spec §5 (what runs on the server), §6 (the site password) and §7's `.env.example`. Nothing touches the server yet: the checks run the prod file on the laptop, with locally built images and made-up secrets.

**Suggested split:** the owner writes the services in `docker-compose.prod.yml`, as they did for the `app` profile in Task 17. I write the Caddy import, the snippet and `.env.example`, and we run the checks together.

**Files:**
- Create: `docker-compose.prod.yml`, `deploy/caddy/site-auth.caddy`
- Modify: `frontend/Caddyfile`, `.env.example`
- Test: Steps 3–7. This is configuration; the app behind it is already tested.

**Interfaces:**
- **Consumes:** Task 17's `backend/Dockerfile` and `frontend/Dockerfile`, the backend's production checks (`Settings._refuse_unsafe_production_settings`), and `GET /api/health`.
- **`frontend/Caddyfile`:** the first line inside the site block, with a comment saying why it's there:

  ```
  import /etc/caddy/site-auth*.caddy
  ```

- **`deploy/caddy/site-auth.caddy`:**

  ```
  basic_auth {
  	{$SITE_USER} {$SITE_PASSWORD_HASH}
  }
  ```

- **`docker-compose.prod.yml`:** `name: warranty-prod`. Every service has `restart: unless-stopped` and a shared logging anchor: `json-file`, `max-size: "10m"`, `max-file: "3"`. That's 5 services × 3 files × 10 MB = 150 MB at most, under 1% of the 16 GB disk.

  | Service | Image | Ports | Settings |
  |---|---|---|---|
  | `postgres` | `postgres:18` | none | `POSTGRES_USER=warranty`, `POSTGRES_DB=warranty`, `POSTGRES_PASSWORD=${POSTGRES_PASSWORD:?}`. Volume `postgres-data:/var/lib/postgresql`. The dev file's `pg_isready` healthcheck. |
  | `backend` | `ghcr.io/bingliscodes/warranty-claims-backend:${IMAGE_TAG:-main}` | none | The environment and healthcheck below. Waits for `postgres` to be `service_healthy`. |
  | `frontend` | `ghcr.io/bingliscodes/warranty-claims-frontend:${IMAGE_TAG:-main}` | `80:80`, `443:443`, `443:443/udp` (HTTP/3) | `SITE_ADDRESS`, `SITE_USER`, `SITE_PASSWORD_HASH`, all `:?`. Volumes `caddy-data:/data` and `./deploy/caddy/site-auth.caddy:/etc/caddy/site-auth.caddy:ro`. Depends on `backend`. |
  | `mailpit` | `axllent/mailpit:<current release>` | `127.0.0.1:8025:8025` | `MP_DATABASE=/data/mailpit.db`, volume `mailpit-data:/data`. SMTP (1025) stays unpublished: only containers send mail. |
  | `dozzle` | `amir20/dozzle:<current release>` | `127.0.0.1:8081:8080` | `/var/run/docker.sock:/var/run/docker.sock:ro`, `DOZZLE_NO_ANALYTICS=true` |

- **Backend environment:**
  - **Fixed:** `APP_ENV=production`, `SESSION_COOKIE_SECURE=true`, `S3_REGION=auto`, `S3_BUCKET=warranty-photos`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`.
  - **Built from `.env`:**
    - `DATABASE_URL=postgresql+psycopg://warranty:${POSTGRES_PASSWORD:?}@postgres:5432/warranty`
    - `APP_BASE_URL=https://${SITE_ADDRESS:?}`
    - `ALLOWED_ORIGINS=["https://${SITE_ADDRESS:?}"]`
    - `MAIL_FROM=warranty-app@${SITE_ADDRESS:?}`
  - **Passed through, each `:?`:** `S3_ENDPOINT_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
- **Backend healthcheck:** `["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"]`, with a 30-second `start_period` for the migrations. `urlopen` raises on the 503 that `/api/health` returns when the database is down, so the check fails then too.
- **`.env.example`:** a new "Server only" section with the eight names from Plan decision 2, commented out, with placeholders. The hash line shows the single quotes. A comment says why `COMPOSE_FILE` must never be set on the laptop: a plain `docker compose up -d` would then start production.
- **Produces:** services `postgres`, `backend`, `frontend`, `mailpit` and `dozzle`; the variable `IMAGE_TAG`, which `deploy.sh` sets (Task 4); volumes `postgres-data`, `caddy-data` and `mailpit-data`.

- [ ] **Step 1: Write the snippet and the import line, and add the "Server only" section to `.env.example`.**

- [ ] **Step 2: Write `docker-compose.prod.yml` per Interfaces.** Pin Mailpit and Dozzle to their current releases (look them up on Docker Hub).

- [ ] **Step 3: Start the prod file on the laptop**

  1. Build the images under their GHCR names, tagged `local`:
     `docker build -t ghcr.io/bingliscodes/warranty-claims-backend:local backend`, and the same for `frontend`.
  2. Write a throwaway env file outside the repo, `/tmp/prod-check.env`:
     - `SITE_ADDRESS=localhost`, `SITE_USER=demo`;
     - `SITE_PASSWORD_HASH='<hash>'`, where `<hash>` is the output of `docker run --rm caddy:2.11.9-alpine caddy hash-password --plaintext check-password`;
     - `POSTGRES_PASSWORD=` the output of `openssl rand -hex 32`;
     - made-up R2 values: `S3_ENDPOINT_URL=https://not-real.r2.cloudflarestorage.com`, and `not-real` for both keys.
  3. Free the ports it needs: `docker compose stop mailpit` (dev Mailpit holds 8025). If `docker ps` shows another project's container on 80 or 443, ask the owner before stopping it.
  4. Run: `IMAGE_TAG=local docker compose -f docker-compose.prod.yml --env-file /tmp/prod-check.env up -d --wait`

  Expected: exits 0, with all five services running and `backend` healthy. With `SITE_ADDRESS=localhost`, Caddy serves HTTPS from its own local certificate authority, so the checks below use `curl -k`.

- [ ] **Step 4: Check the password and the redirect**

  Run:
  - `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://localhost/` → `308 https://localhost/`
  - `curl -sk -o /dev/null -w '%{http_code}\n' https://localhost/api/health` → `401`
  - `curl -sk -u demo:wrong -o /dev/null -w '%{http_code}\n' https://localhost/` → `401`
  - `curl -sk -u demo:check-password https://localhost/api/health` → `{"status":"ok"}`
  - The same request five times, printing `%{time_total}` → after the first, each takes under 0.1 s. Caddy caches a password it has checked. Without that cache, every request (each API call and asset) would spend most of a second on bcrypt. If all five are slow, stop and ask.

- [ ] **Step 5: Check the two kinds of 401 (Review Focus 5)**

  Run: `curl -sk -u demo:check-password -D - -o /dev/null https://localhost/api/me`, then the same without `-u`.
  Expected: both are 401. The first (the app's own: no session) has no `WWW-Authenticate` header. The second (Caddy's) has `WWW-Authenticate: Basic`.

  Then, in the laptop's browser: open `https://localhost`, accept the certificate warning, enter `demo` / `check-password`, and pick Reviewer. The empty claims list loads, with no second password prompt.

- [ ] **Step 6: Check what's reachable**

  Run: `docker compose -f docker-compose.prod.yml --env-file /tmp/prod-check.env ps --format '{{.Service}}: {{.Ports}}'`
  Expected:
  - only `frontend` has `0.0.0.0` ports: 80, 443/tcp and 443/udp;
  - `mailpit` has `127.0.0.1:8025` and `dozzle` has `127.0.0.1:8081`;
  - `postgres` and `backend` have no host port.

  `http://127.0.0.1:8081` (Dozzle) lists the five containers, and `http://127.0.0.1:8025` opens Mailpit.

- [ ] **Step 7: Check the laptop's `app` profile stays password-free**

  Run: `docker compose --profile app up --build -d frontend`, then `curl -s http://localhost:8080/api/health`
  Expected: `{"status":"ok"}` with no password: the import matched no file. If Caddy refuses to start because of the import, stop and ask.

- [ ] **Step 8: Clean up**

  - `docker compose -f docker-compose.prod.yml --env-file /tmp/prod-check.env down -v`. On the laptop, `-v` removes only this throwaway project's volumes: `name: warranty-prod` keeps them apart from dev.
  - `rm /tmp/prod-check.env` and `docker image rm ghcr.io/bingliscodes/warranty-claims-{backend,frontend}:local`.
  - `docker compose start mailpit`.

- [ ] **Step 9: Commit, after the owner approves (message by the owner)**

  ```bash
  git add docker-compose.prod.yml deploy/caddy/site-auth.caddy frontend/Caddyfile .env.example
  git commit
  ```

---

### Task 2: Tests on every push

Carries out spec §8's first step: the tests run on GitHub's runners for every push and pull request.

**Suggested split:** the owner writes the backend job (its Postgres service is the new idea). I write the triggers and the frontend job.

**Files:**
- Create: `.github/workflows/ci.yml`
- Test: Steps 2 and 4.

**Interfaces:**
- **Workflow `CI`:** triggers `push` (every branch) and `pull_request`. Top-level `permissions: contents: read`. Each action is referenced by its current major version tag.
  - **Changed 2026-12-08 (owner's call):** `astral-sh/setup-uv` is pinned to a full version, `@v10.4.2`. Since v8 it publishes no major tags (no `@v10`), so the first run couldn't find it. Its releases are immutable, so that tag always means the same code. `actions/checkout` and `actions/setup-node` keep `@v7`.
- **Job `backend-tests`** (`ubuntu-24.04`, working directory `backend`):
  - **A `postgres:18` service:** `POSTGRES_USER=warranty`, `POSTGRES_PASSWORD=warranty`, `POSTGRES_DB=warranty_test`, port `5432:5432`, and a `pg_isready` health check. That matches `TEST_DATABASE_URL`'s default in `backend/tests/conftest.py`, so the tests need no extra setting. These are throwaway test credentials, not secrets.
  - **Steps:** `actions/checkout`; `astral-sh/setup-uv` with uv `0.12.19` (the Dockerfile's version); `uv sync --locked`; `uv run ruff check .`; `uv run ruff format --check .`; `uv run pytest`.
  - **Changed 2026-12-08 (owner's call):** `uv sync --locked`, not `--frozen`. `--locked` fails when `uv.lock` doesn't match `pyproject.toml`, so a package added without updating the lock turns CI red. With `--frozen` it would pass, and the Dockerfile's `--frozen` would then build an image without that package.
- **Job `frontend-tests`** (`ubuntu-24.04`, working directory `frontend`): `actions/checkout`; `actions/setup-node` with Node 24 and its npm cache keyed on `frontend/package-lock.json`; `npm ci`; `npx tsc -b`; `npm test`.
- **Produces:** the job ids `backend-tests` and `frontend-tests`. Task 4's `build` job needs both.

- [ ] **Step 1: Write `.github/workflows/ci.yml` per Interfaces.**

- [ ] **Step 2: Lint it**

  Run: `brew install actionlint` (with the owner's OK), then `actionlint` from the repo root.
  Expected: no output.

- [ ] **Step 3: Commit, after the owner approves (message by the owner)**

  ```bash
  git add .github/workflows/ci.yml
  git commit
  ```

- [ ] **Step 4: The owner pushes the branch and checks the run**

  Run (owner): `git push -u origin deploy`. This is the branch's first push, so it also publishes v1's unpushed commits.
  Expected: in the repo's Actions tab (or `gh run watch`), both jobs are green. The backend log reports as many passed tests as `uv run pytest` does on the laptop, and the frontend log as many as `npm test`: nothing was silently skipped. If a job fails, fix it in a follow-up commit and push again.

---

### Task 3: Server setup

Carries out spec §10 steps 1–4, 6 and 7. Step 5 (the `deploy` user) is in Task 4, and step 8 (the first push) in Task 5. Everything here is by hand. The deliverable is a working, locked-down server, plus `docs/deploy-runbook.md` §1–§6 recording exactly what we ran.

**Suggested split:** the owner runs every command and makes every dashboard choice. I explain each one first and write the runbook from the session.

**Files:**
- Create: `docs/deploy-runbook.md` (§1–§6; Task 4 adds §7–§8, Task 5 adds §9)

**Interfaces:**
- **Produces:**
  - the server's IPv4 address;
  - an admin user (the owner picks the name; `<admin>` in the runbook) with sudo and the owner's SSH key;
  - the server's ed25519 host-key fingerprint, recorded in the runbook;
  - Docker Engine with the Compose plugin;
  - `warranty.bingliscodes.fyi` pointing at the IPv4 address;
  - the R2 bucket `warranty-photos`, with its CORS rule and `uploads/` expiry, and its S3 endpoint `https://<account-id>.r2.cloudflarestorage.com`.
- The runbook uses placeholders for the address, the account id and the user names, and holds no secrets.

- [ ] **Step 1: Order the server (runbook §1)**

  - VPS-1 in London, with Ubuntu 24.04.
  - Before paying, check that the order page offers VPS-1 in London and that its summary shows no extra IPv4 charge. If it contradicts DataPasa's guide, stop and decide (spec §10 step 1).
  - Top up enough balance for a few months, and set a reminder before it runs out. At zero the server is suspended, and 24 hours later it's deleted with its disk.

  Expected: the panel shows the server running, with an IPv4 address and a root password.

- [ ] **Step 2: Admin user and SSH lock-down (runbook §2)**

  1. As root, with the panel's password:
     - update the packages;
     - create `<admin>` with a strong password (sudo asks for it; keep it in a password manager) and add it to the `sudo` group;
     - print the host key's fingerprint with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`, record it in the runbook, and check it matches what the laptop saw on first connect (`ssh-keygen -lF <ip>` on the laptop).
  2. From the laptop, `ssh-copy-id` the owner's key to `<admin>`.
  3. Write `/etc/ssh/sshd_config.d/00-hardening.conf` with `PermitRootLogin no`, `PasswordAuthentication no` and `KbdInteractiveAuthentication no`. The `00-` matters: sshd keeps the first value it reads, and Ubuntu cloud images may ship a `50-cloud-init.conf` with `PasswordAuthentication yes`. Then `sudo sshd -t && sudo systemctl restart ssh`.
  4. Keep the root session open until a second terminal proves the new setup works.

  Expected:
  - `sudo sshd -T | grep -E '^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication) '` prints all three as `no`.
  - From a second laptop terminal, `ssh <admin>@<ip>` works with the key, and so does `sudo -v`.
  - `ssh -o PubkeyAuthentication=no root@<ip>`, and the same for `<admin>`, fail with `Permission denied (publickey)`.

- [ ] **Step 3: Firewall, swap and security updates (runbook §3)**

  - **UFW:** allow `22/tcp`, `80/tcp` and `443` (TCP and UDP) before `ufw enable`.
  - **Swap:** a 1 GB `/swapfile` (mode 600), listed in `/etc/fstab` so it survives a reboot.
  - **Unattended security upgrades:** Ubuntu 24.04 usually has them on. If not, install `unattended-upgrades` and run `sudo dpkg-reconfigure -plow unattended-upgrades`. They never reboot the server by themselves.

  Expected:
  - `sudo ufw status verbose` shows `Default: deny (incoming)` and only those three rules (plus their IPv6 twins).
  - `swapon --show` lists `/swapfile` at 1G.
  - `/etc/apt/apt.conf.d/20auto-upgrades` sets both of its settings to `"1"`.
  - After `sudo reboot`, swap is still on and SSH still works.

- [ ] **Step 4: Docker (runbook §4)**

  Install Docker Engine and the Compose plugin from Docker's apt repository, following Docker's Ubuntu install guide (DataPasa's wiki follows it too). Don't add `<admin>` to the `docker` group (Plan decision 11).
  Expected: `sudo docker run --rm hello-world` prints its greeting, and `docker compose version` prints a version.

- [ ] **Step 5: DNS (runbook §5)**

  In Cloudflare, `bingliscodes.fyi` → DNS: add an `A` record named `warranty` with the server's IPv4 address, proxy status **DNS only**. No `AAAA` record (Plan decision 10).
  Expected: `dig +short warranty.bingliscodes.fyi @1.1.1.1` prints the IPv4 address.

- [ ] **Step 6: The R2 bucket (runbook §6)**

  1. Create the bucket `warranty-photos`, with the location hint Eastern North America.
  2. Create a short-lived R2 API token that can change bucket settings (expected: "Admin Read & Write", with a 1-day TTL). Record in the runbook which permission worked: spec §9 leaves that to the build.
  3. On the laptop, in `backend/`, read the token's two keys into shell variables without echoing them (zsh's `read -rs`). Then run bucket setup with environment variables only; they take precedence over `backend/.env`:

     ```sh
     S3_ENDPOINT_URL=https://<account-id>.r2.cloudflarestorage.com S3_REGION=auto \
     S3_BUCKET=warranty-photos ALLOWED_ORIGINS='["https://warranty.bingliscodes.fyi"]' \
     S3_ACCESS_KEY_ID="$key_id" S3_SECRET_ACCESS_KEY="$secret" \
     uv run python -m app.setup_bucket
     ```

     Expected: exits 0 with no output. In particular, there's no "doesn't support per-bucket CORS" warning.
  4. Check that both rules took effect (v1 design §17):
     - A preflight from our address: `curl -s -o /dev/null -w '%{http_code}\n' -X OPTIONS https://<account-id>.r2.cloudflarestorage.com/warranty-photos/uploads/probe.jpg -H 'Origin: https://warranty.bingliscodes.fyi' -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: content-type'` prints `200`. The same with `Origin: https://example.com` prints `403`.
     - The bucket's settings in the dashboard show the CORS policy and the lifecycle rule `expire-uploads` (prefix `uploads/`, 7 days). The call replaces all of the bucket's lifecycle rules, so a default multipart-abort rule, if R2 added one, is gone. The app doesn't use multipart uploads.
  5. Delete the admin token in the dashboard, and close that terminal.

  - **Changed 2026-12-08 (found during the build):** "Admin Read & Write" is enough for bucket setup on R2. R2 answers an allowed preflight with `204`, not `200`; browsers take any 2xx as a yes.

- [ ] **Step 7: Commit the runbook, after the owner approves (message by the owner)**

  ```bash
  git add docs/deploy-runbook.md
  git commit
  ```

---

### Task 4: Build and deploy

Carries out spec §8 (building, deploying, the `deploy` user and its key, the deploy script) and §10 step 5.

**Suggested split:** the owner writes `deploy.sh`: the SHA check, and the steps in order. I write its test and both workflow jobs. The server part is hands-on.

**Files:**
- Create: `deploy/deploy.sh` (executable), `backend/tests/test_deploy_script.py`
- Modify: `.github/workflows/ci.yml`, `docs/deploy-runbook.md` (§7: the `deploy` user, folder and `.env`; §8: the deploy key and GitHub's secrets)

**Interfaces:**
- **Consumes:** `docker-compose.prod.yml` and `IMAGE_TAG` (Task 1); the jobs `backend-tests` and `frontend-tests` (Task 2); the server and the R2 bucket (Task 3).
- **`deploy/deploy.sh`** (POSIX `sh`, `set -eu`):
  - **Input:** the SHA from `SSH_ORIGINAL_COMMAND`, or from `$1` when that's unset or empty (a hand run). A forced command gets no arguments, so over SSH only `SSH_ORIGINAL_COMMAND` counts.
  - **Refuses** anything but exactly 40 characters from `0-9a-f`. It prints `deploy: expected a 40-character commit SHA` to stderr and exits non-zero, before running anything.
  - **Folder:** `DEPLOY_DIR`, default `/srv/warranty-claims`. The test points it at a temporary folder. It can't be set over SSH: sshd passes the client's variables only for `LANG` and `LC_*`.
  - **Steps, in this order,** stopping at the first failure:
    1. `cd "$DEPLOY_DIR"`
    2. `git fetch --quiet origin`
    3. `git checkout --quiet --detach "$sha"`, so the Compose file matches the images
    4. `export IMAGE_TAG="$sha"`
    5. `docker compose pull --quiet backend frontend`
    6. `docker compose up -d --wait --wait-timeout 180`. The backend migrates as it starts, and `--wait` fails if it isn't healthy within 3 minutes.
    7. `docker image prune -af`. It runs only after a healthy start, so a failed deploy leaves the previous images in place for a fast rollback.
  - Prints a short line per stage for the workflow log, and never a `.env` value (Global Constraints).
  - **Changed 2026-12-09 (owner's call):** after step 1 (`cd`) and before anything else runs, it refuses unless `.env` holds exactly the line `COMPOSE_FILE=docker-compose.prod.yml`. It prints `deploy: .env must set COMPOSE_FILE=docker-compose.prod.yml` to stderr and exits non-zero. Without that line, Compose falls back to the dev file, whose defaults fill every value, so neither `up` nor Step 7's `config --quiet` would fail. The test file gains `test_refuses_a_server_env_without_the_prod_compose_file`, and `run_deploy` writes a `.env` that passes unless a test says otherwise.
- **Job `build`:**
  - `needs: [backend-tests, frontend-tests]`, and `if: github.event_name == 'push' && github.ref == 'refs/heads/main'`.
  - `permissions: contents: read, packages: write`, and a matrix over `image: [backend, frontend]`.
  - Steps: checkout; `docker login ghcr.io` with `GITHUB_TOKEN` through `--password-stdin`; `docker build ./<image>`, tagged `ghcr.io/${GITHUB_REPOSITORY}-<image>:${GITHUB_SHA}` and `:main`, with the label `org.opencontainers.image.source=https://github.com/${GITHUB_REPOSITORY}` (it links the package to the repo); `docker push --all-tags`.
  - **Changed 2026-12-09 (owner's call):** `actions/checkout` is pinned to a full commit SHA, with its version in a comment. This job's token can push the images the server runs, and a tag can be moved to other code. The test jobs keep `@v7`.
- **Job `deploy`:**
  - `needs: build`, the same `if`, and `concurrency: { group: deploy, cancel-in-progress: false }`.
  - One `run` step, with no checkout. It writes `DEPLOY_SSH_KEY` to a mode-600 file and `DEPLOY_KNOWN_HOSTS` to `~/.ssh/known_hosts`, then runs `ssh -i <key file> -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o BatchMode=yes "deploy@$DEPLOY_HOST" "$GITHUB_SHA"`.
  - The secrets reach the step only through `env:`. `ssh` exits with the script's status, so a failed deploy turns the job red.
- **GitHub secrets:** `DEPLOY_SSH_KEY` (the deploy key's private half), `DEPLOY_KNOWN_HOSTS` (the server's `ssh-keyscan -t ed25519 <ip>` line) and `DEPLOY_HOST` (the IPv4 address).

- [ ] **Step 1: Write the failing test**

  `backend/tests/test_deploy_script.py`:

  ```python
  """deploy/deploy.sh, the only thing the deploy key can run (deployment design §8).

  The script runs for real, with fake `git` and `docker` first on its PATH. The fakes only record
  their arguments, so each test can check what the script would have run, and in what order.
  """

  import subprocess
  from pathlib import Path

  import pytest

  DEPLOY_SH = Path(__file__).resolve().parents[2] / "deploy" / "deploy.sh"
  SHA = "0123456789abcdef0123456789abcdef01234567"

  FAKE_GIT = """#!/bin/sh
  echo "git $*" >> "$CALLS_LOG"
  """

  # Also records IMAGE_TAG, which picks the images Compose runs. Fails when its arguments include
  # $FAIL_ON, standing in for a deploy that goes wrong at that point.
  FAKE_DOCKER = """#!/bin/sh
  echo "docker $* (IMAGE_TAG=${IMAGE_TAG:-})" >> "$CALLS_LOG"
  case " $* " in *" $FAIL_ON "*) exit 1 ;; esac
  """


  def run_deploy(
      tmp_path: Path,
      *,
      ssh_command: str | None = None,
      args: tuple[str, ...] = (),
      fail_on: str = "no-such-argument",
  ) -> tuple[subprocess.CompletedProcess[str], list[str]]:
      bin_dir = tmp_path / "bin"
      bin_dir.mkdir()
      for name, script in (("git", FAKE_GIT), ("docker", FAKE_DOCKER)):
          tool = bin_dir / name
          tool.write_text(script)
          tool.chmod(0o755)

      calls_log = tmp_path / "calls.log"
      env = {
          "PATH": f"{bin_dir}:/usr/bin:/bin",
          "DEPLOY_DIR": str(tmp_path),
          "CALLS_LOG": str(calls_log),
          "FAIL_ON": fail_on,
      }
      if ssh_command is not None:
          env["SSH_ORIGINAL_COMMAND"] = ssh_command

      result = subprocess.run(
          [DEPLOY_SH, *args], check=False, env=env, capture_output=True, text=True
      )
      calls = calls_log.read_text().splitlines() if calls_log.exists() else []
      return result, calls


  def test_deploys_the_requested_commit(tmp_path):
      result, calls = run_deploy(tmp_path, ssh_command=SHA)

      assert result.returncode == 0, result.stderr
      assert calls == [
          "git fetch --quiet origin",
          f"git checkout --quiet --detach {SHA}",
          f"docker compose pull --quiet backend frontend (IMAGE_TAG={SHA})",
          f"docker compose up -d --wait --wait-timeout 180 (IMAGE_TAG={SHA})",
          f"docker image prune -af (IMAGE_TAG={SHA})",
      ]


  def test_a_hand_run_takes_the_sha_as_its_argument(tmp_path):
      result, calls = run_deploy(tmp_path, args=(SHA,))

      assert result.returncode == 0, result.stderr
      assert f"git checkout --quiet --detach {SHA}" in calls


  @pytest.mark.parametrize(
      "value",
      [
          "",  # `ssh deploy@server` with no command: someone asking for a shell
          "main",  # a branch name moves; a SHA doesn't
          SHA[:7],  # a short SHA
          SHA + "0",  # 41 characters
          SHA.upper(),  # git and GitHub write SHAs in lowercase
          f"{SHA}; reboot",  # a second command
          f"{SHA}\nreboot",  # passes a check that reads line by line, like grep
      ],
  )
  def test_refuses_anything_but_a_full_commit_sha(tmp_path, value):
      result, calls = run_deploy(tmp_path, ssh_command=value)

      assert result.returncode != 0
      assert "expected a 40-character commit SHA" in result.stderr
      assert calls == []


  def test_a_failed_start_fails_the_deploy_and_keeps_the_old_images(tmp_path):
      result, calls = run_deploy(tmp_path, ssh_command=SHA, fail_on="up")

      assert result.returncode != 0
      assert calls[-1].startswith("docker compose up")  # it never reached the prune
  ```

- [ ] **Step 2: Run it and watch it fail**

  Run: `cd backend && uv run pytest tests/test_deploy_script.py -v`
  Expected: every test fails with `FileNotFoundError`, because `deploy/deploy.sh` doesn't exist yet.

- [ ] **Step 3: Write `deploy/deploy.sh` per Interfaces, and make it executable**

  `chmod +x deploy/deploy.sh`. Git keeps the executable bit.

- [ ] **Step 4: Run the tests and see them pass**

  Run: `uv run pytest tests/test_deploy_script.py -v`, then the whole suite with `uv run pytest`.
  Expected: everything passes.
  Then run `brew install shellcheck` (with the owner's OK) and `shellcheck deploy/deploy.sh` from the repo root. Expected: no output.

- [ ] **Step 5: Add the `build` and `deploy` jobs to `ci.yml` per Interfaces**

  Run: `actionlint`
  Expected: no output. With shellcheck installed, actionlint also checks the `run` scripts.

- [ ] **Step 6: Stop for the owner's review of Steps 1–5 (Walk-through), before the server part.**

- [ ] **Step 7: The `deploy` user, its folder and the server's `.env` (Hands-on; runbook §7)**

  As `<admin>` on the server:
  1. Create `deploy`, with no password, not in `sudo`, in `docker`. Keep its login shell, `/bin/bash`: sshd runs the forced command through it.
  2. Create `/srv/warranty-claims`, owned by `deploy`. As `deploy`, clone `https://github.com/bingliscodes/warranty-claims.git` into it.
  3. End `deploy`'s `~/.profile` with `export IMAGE_TAG="$(git -C /srv/warranty-claims rev-parse HEAD)"` (Plan decision 11).
  4. Create the app's R2 token now, because R2 shows its secret only once: **Object Read & Write, on `warranty-photos` only**, with no expiry.
  5. As `deploy`, with `umask 077`, write `/srv/warranty-claims/.env` with the eight values from Plan decision 2:
     - `COMPOSE_FILE=docker-compose.prod.yml` and `SITE_ADDRESS=warranty.bingliscodes.fyi`;
     - the owner's choice of `SITE_USER`;
     - `SITE_PASSWORD_HASH`, single-quoted, from `docker run --rm -it caddy:2.11.9-alpine caddy hash-password`. It prompts for the password, so the password stays out of shell history;
     - `POSTGRES_PASSWORD` from `openssl rand -hex 32`. Hex is safe inside `DATABASE_URL`;
     - the R2 endpoint and the app token's two keys.

  Expected:
  - `ls -l /srv/warranty-claims/.env` shows `-rw-------` and `deploy deploy`.
  - As `deploy`, in the folder, `git checkout --quiet --detach origin/deploy && docker compose config --quiet` exits 0 with no output: every required value is set. `origin/deploy` has Task 1's Compose file since Task 2's push.

- [ ] **Step 8: The deploy key and GitHub's secrets (Hands-on; runbook §8)**

  1. On the laptop, in a temporary folder outside the repo: `ssh-keygen -t ed25519 -N "" -C github-actions-deploy -f deploy_key`.
  2. Copy `deploy/deploy.sh` and `deploy_key.pub` to `<admin>`'s home on the server (`scp`). Install the script owned by root: `sudo install -o root -g root -m 755 deploy.sh /home/deploy/deploy.sh`.
  3. Write `/home/deploy/.ssh/authorized_keys` (folder mode 700, file mode 600, both owned by `deploy`) with one line: `restrict,command="/home/deploy/deploy.sh" ` followed by the contents of `deploy_key.pub`.
  4. Get the host key line for GitHub: `ssh-keyscan -t ed25519 <ip> > known_hosts_line`. Check that `ssh-keygen -lf known_hosts_line` shows the fingerprint recorded in Task 3, Step 2.
  5. Check what the key can do, from the laptop:
     - `ssh -i deploy_key deploy@<ip> not-a-sha` prints `deploy: expected a 40-character commit SHA` and exits non-zero.
     - `ssh -i deploy_key deploy@<ip>`, with no command, gets the same refusal and no shell.
     - `ssh -i deploy_key -N -L 9999:127.0.0.1:8025 deploy@<ip>`, with `curl -s localhost:9999` in a second terminal: the curl fails, and ssh reports that the forwarding was refused (`administratively prohibited`).
  6. Store the secrets: `gh secret set DEPLOY_SSH_KEY < deploy_key`, `gh secret set DEPLOY_KNOWN_HOSTS < known_hosts_line`, `gh secret set DEPLOY_HOST --body <ip>`.
  7. Delete the temporary folder. The private key now lives only in GitHub.

  A deploy with a real SHA waits for Task 5: no images exist until `main` is pushed.

- [ ] **Step 9: Commit, after the owner approves the runbook sections (message by the owner)**

  ```bash
  git add deploy/deploy.sh backend/tests/test_deploy_script.py .github/workflows/ci.yml docs/deploy-runbook.md
  git commit
  ```

---

### Task 5: Going live, and the demo checks

Carries out spec §10 step 8, §11 and §12, and checks the Review Focus on the live server.

**Suggested split:** the owner pushes, watches the runs and does the checks. I explain each check and draft the docs, and the owner reviews them.

**Files:**
- Modify: `README.md` (a "Deploying" section), `CLAUDE.md` (Commands), `docs/deploy-runbook.md` (§9, day to day)

**Interfaces:**
- **Consumes:** everything above.
- **Runbook §9 (day to day):**
  - the tunnel command (spec §11);
  - a hand deploy or rollback: `sudo -iu deploy /home/deploy/deploy.sh <sha>`;
  - after changing `.env`, rerun the script with the current SHA instead of a bare `docker compose up`;
  - when `/var/run/reboot-required` exists, reboot: the site comes back by itself;
  - keep the DataPasa balance above zero;
  - never `docker compose down -v`;
  - `deploy.sh` is a copy, so reinstall it by hand after changing it (Task 4, Step 8.2).
- **README "Deploying":** a push to `main` tests, builds and deploys; where the runbook is; the tunnel for Dozzle and Mailpit; rollback by SHA, and fixing forward past a migration.
- **CLAUDE.md Commands:** one line: deploying is a push to `main` (the owner's call), and server work follows `docs/deploy-runbook.md`.

- [ ] **Step 1: The owner pushes `main`**

  Run (owner): `git switch main && git merge --ff-only deploy && git push origin main`
  Expected: the CI run shows `backend-tests` and `frontend-tests` green, then both `build` jobs, then `deploy`.

- [ ] **Step 2: If `deploy` fails at the pull with `denied` or `unauthorized`, make the images public**

  GitHub may have created the packages as private. Make both public (each package's settings → Change visibility → Public), then rerun the failed job: `gh run rerun <run-id> --failed`.
  Expected: logged out of `ghcr.io`, the laptop can run `docker buildx imagetools inspect ghcr.io/bingliscodes/warranty-claims-backend:main`, and the deploy job goes green.
  - **Changed 2026-12-09 (found during the build):** not needed. GitHub created both packages as public, probably because the build's `org.opencontainers.image.source` label links them to the public repo. The first deploy pulled them without a login, and an anonymous request for each image's manifest returned 200.

- [ ] **Step 3: Check the site from the laptop**

  - `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://warranty.bingliscodes.fyi/` → `308 https://warranty.bingliscodes.fyi/`
  - `curl -s -o /dev/null -w '%{http_code}\n' https://warranty.bingliscodes.fyi/` → `401`, with a trusted certificate (no `-k`)
  - `curl -s -u <site user> https://warranty.bingliscodes.fyi/api/health` → curl asks for the password, then prints `{"status":"ok"}`

- [ ] **Step 4: Check that only 22, 80 and 443 answer (spec §12; anti-goal 1)**

  Run from the laptop: `for p in 22 80 443 1025 5432 8000 8025 8081; do nc -z -w 3 <ip> $p && echo "$p open" || echo "$p closed"; done`
  Expected: 22, 80 and 443 open; the rest closed.
  - **Changed 2026-12-09 (found during the build):** on macOS, `nc -w` doesn't limit the connection attempt, so each closed port took about a minute. Use `nc -z -G 3`, and keep an open port such as 80 in the list as a control: if `nc` rejected a flag, every port would print "closed". Runbook §9 has the corrected loop.

- [ ] **Step 5: Check R2 with the app's own keys**

  On the server, as `deploy`, in `/srv/warranty-claims`:
  - **The app's keys can't change bucket settings:** `docker compose run --rm --no-deps --entrypoint python backend -m app.setup_bucket` fails with a 403 or `AccessDenied` error.
  - **R2 enforces the signed `Content-Type`** (left open since v1's Task 15b):
    1. Get a pre-signed upload URL (`-T`: without a terminal, nothing but the URL reaches `$url`):
       `url=$(docker compose run --rm --no-deps -T --entrypoint python backend -c "from app.config import Settings; from app.storage import build_storage; print(build_storage(Settings()).presign_upload('uploads/probe/probe.jpg', 'image/jpeg').url)")`
    2. `curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H 'Content-Type: image/png' --data-binary probe "$url"` → `403`
    3. The same with `image/jpeg` → `200`. The probe sits under `uploads/`, so the 7-day rule removes it.

- [ ] **Step 6: Check logs and email through the tunnel (spec §11)**

  Run: `ssh -L 8081:127.0.0.1:8081 -L 8025:127.0.0.1:8025 <admin>@<ip>`
  Expected: `http://localhost:8081` lists the five containers, and `http://localhost:8025` opens Mailpit.

- [ ] **Step 7: File the demo claims (spec §12)**

  1. On the iPhone: enter the site password and pick Tech. There's no second password prompt (Review Focus 5). File 3–4 claims with photos:
     - made-up customers, `example.com` emails, and the sample VIN `1M8GDM9AXKP042788` typed in;
     - photos of the owner's own car or anything else, never a customer's.
  2. In Mailpit, through the tunnel: a reviewer email for each claim. Its link opens the claim after the site password.
  3. On the laptop as Reviewer: edit a claim, chat with the tech (reply from the iPhone), and download the photo zip. The zip is complete and named per the convention.
  - **Changed 2026-12-09 (found during the build):**
    - **Sign in as a reviewer with an email first,** on the laptop (`reviewer@example.com`). Emails go only to reviewers with an address, and the live database starts empty.
    - **Chrome on the laptop asked for the site password twice.** It fetched the app's font without the saved password (Review Focus 5). After the fix, the iPhone and Chrome each asked once.
    - One claim was filed for the checks. The rest of the demo claims can be filed before the demo.

- [ ] **Step 8: Reboot the server (Review Focus 1)**

  Run: `sudo reboot`
  Expected: within a minute or so of SSH answering again, the site asks for the password. As `deploy`, `docker compose ps` shows all five services running and `backend` healthy. The demo claims and Mailpit's emails are still there.

- [ ] **Step 9: A failing test doesn't deploy (spec §12; Review Focus 3)**

  Commit a test that fails on purpose (for example `assert False` in a new `backend/tests/test_ci_blocks_deploy.py`) to `main`, and the owner pushes it.
  Expected: `backend-tests` is red, `build` and `deploy` are skipped, and the site still runs the previous commit.
  - **Changed 2026-12-09 (found during the build):** the committed file had a two-space indent, so `ruff format --check` turned `backend-tests` red before pytest ran. It's the same gate: any failed step fails the job. `build` and `deploy` were skipped, and the server stayed on the previous commit.

- [ ] **Step 10: Revert it, deploying while a tech is mid-intake (Review Focus 2 and 4)**

  1. On the iPhone, start a new claim and add a few photos. Don't submit.
  2. `git revert HEAD`, and the owner pushes. The run goes green and deploys.
  3. Expected: the draft is still on the phone, and submitting it works.
  4. As `deploy`: `docker compose ps frontend` shows the container started during this deploy, and `docker compose logs frontend | grep -c 'certificate obtained successfully'` prints `0`. The new Caddy container reused the certificate in `caddy-data`, without asking Let's Encrypt again.

- [ ] **Step 11: Roll back by SHA, then forward again (Review Focus 3)**

  Run: `sudo -iu deploy /home/deploy/deploy.sh <SHA of the commit before the failing test>`
  Expected: exits 0, `docker compose images` shows that SHA's tags, and the site works. Then deploy the current `main` the same way, or rerun the latest deploy job.
  - **Changed 2026-12-09 (found during the build):**
    - **Review Focus 2 moved here from Step 10:** the iPhone draft stayed open through this step's rollback, then submitted.
    - **Review Focus 4 was checked from the laptop** instead of the server's log. The certificate's serial number (`echo | openssl s_client -connect warranty.bingliscodes.fyi:443 -servername warranty.bingliscodes.fyi 2>/dev/null | openssl x509 -noout -serial`) stayed the same across four deploys and a reboot.
    - **Rolling forward** was a rerun of the last deploy job (`gh run rerun <run-id> --job <job-id>`).

- [ ] **Step 12: Write the docs per Interfaces, the owner reviews them, commit, and the owner pushes**

  ```bash
  git add README.md CLAUDE.md docs/deploy-runbook.md
  git commit
  ```

  Expected: the push deploys green. The owner gives Kim the site password in person or by text.

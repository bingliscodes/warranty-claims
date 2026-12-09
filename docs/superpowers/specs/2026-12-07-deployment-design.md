# Warranty Claims App — Demo Deployment Design

**Date:** 2026-12-07
**Status:** Approved by the owner on 2026-12-07. Amended on 2026-12-08 with two decisions from the implementation plan (`docs/superpowers/plans/2026-12-07-demo-deployment.md`): the server's `.env` (§7), and no `AAAA` record yet (§10 step 6). Amended on 2026-12-09 with two decisions from the build (§8): the deploy script checks that the `.env` picks the prod Compose file, and the build job pins `actions/checkout` to a commit SHA. Amended again on 2026-12-09 with two decisions from the live checks: `/assets/*` skips the site password (§6), and work reaches `main` by fast-forward from a branch, with no pull requests (§8).
**Builds on:** the v1 design (`2026-11-19-warranty-claims-design.md`), especially §4 (hosting decisions), §15 (next plan) and §17 (deployment readiness). v1 is merged into `main` (Task 17, `529ede9`).

**How to read this:** unmarked statements are the owner's decisions, made in conversation on 2026-12-07 or earlier in the v1 design. **[Proposal]** marks Claude's calls, which the owner can overrule while reviewing.

---

## 1. Why

The app has only ever run on the owner's laptop. The owner wants to show the concept to Kim (the reviewer) on a real web address, from her own phone or laptop, without the laptop being involved.

This first deployment is **a demo**. It stays in test mode with made-up data. Kim and some techs may try it afterwards, and the owner will explain that a sign-in solution (Entra ID) has to come first before real data goes in and before access to claims can be enforced.

The owner also wants the deployment to be cheap, and to work as a portfolio piece: pushing to `main` tests, builds and deploys the app automatically.

## 2. Goals, non-goals, anti-goals

**Goals**
- The app runs at `https://<domain>`, behind one shared site password, on a small VPS.
- Kim can open it on her phone and laptop: file a claim as a tech, review it, chat, and export the photos.
- Pushing to `main` runs the tests; if they pass, GitHub Actions builds the images and deploys them to the server.
- The owner can read the containers' logs (Dozzle) and the reviewer emails (Mailpit) through an SSH tunnel.
- It costs as little as possible.

**Non-goals (moved to a later "before real data" plan)**
- **Real customer data,** and so Entra ID sign-in. The app keeps its anonymous role picker and its "Test mode" banner (v1 design §6).
- **Database backups.** The v1 design planned nightly backups to a private R2 bucket (§17). With made-up data, a lost server is rebuilt and the demo claims refiled, so backups wait until real data is coming.
- **A real email service.** Emails land in Mailpit on the server (§7).

**Also not in this plan**
- Dozzle alerts (nobody is on call for a demo), a staging server, more than one backend instance, and deploys without a few seconds of downtime.

**Anti-goals [Proposal].** These would make the deployment a failure even if the app works:
- Anything other than Caddy on ports 80/443 (and SSH) is reachable from the internet: the database, Dozzle, Mailpit or the backend.
- A secret lands in git or in a public log. GitHub holds only what deploying needs (§8).
- A deploy goes out with failing tests.
- A stranger who finds the address can use the app.

## 3. Constraints

- **The VPS is DataPasa's** (owner's decision; datapasa.com, read 2026-12-07):
  - KVM servers, billed hourly in USD (excluding VAT) from a prepaid balance. **When the balance reaches zero the server is suspended, and 24 hours later it's deleted with its disk.**
  - Locations: Falkenstein (Germany) and London. São Paulo is "coming soon".
  - No built-in backups or snapshots, and no firewall in the control panel (their wiki uses UFW on the server).
  - A new server is reached as root with a password from the panel. SSH keys are added afterwards (`ssh-copy-id`).
  - **Outgoing email ports are closed on every plan.** Opening them takes a support ticket and may need ID, a deposit of a year's server price, or a $25 fee. The app's emails therefore stay on the server (§7).
  - Every server comes with an IPv4 address and a free IPv6 /64. Their "How to buy a VPS" guide lists the new server's "IP" as "the IPv4 address and the IPv6 address from the free /64 that comes with the server", and its order steps show no extra charge for IPv4. **This deployment needs that IPv4 address** (§10, step 1).
- **The app's address is `warranty.bingliscodes.fyi`** [Proposal]: a subdomain, so the main domain stays free for other hobby projects. `<domain>` below means this address.
- **The GitHub repo is public.** Anything in it, or in an image built from it, is public. Workflow logs are public too.
- **The laptop is an Apple Silicon Mac; the VPS is x86.** Images are built on GitHub's x86 runners, so no emulation is needed.
- **The app's production checks** (v1 design §17, `Settings._refuse_unsafe_production_settings`): with `APP_ENV=production` the backend refuses to start unless `SESSION_COOKIE_SECURE` is true, `APP_BASE_URL` and every `ALLOWED_ORIGINS` entry are `https://`, the S3 keys aren't the dev values and the database password isn't `warranty`. SMTP isn't checked, so Mailpit is allowed. `APP_ENV` changes nothing else: the role picker and the "Test mode" banner work the same in production.
- **Photos never pass through the server:** browsers upload and download straight to R2 through pre-signed URLs (v1 design §8). The zip export does pass through Caddy.
- **The images from Task 17 are reused as they are,** except for how the site password reaches Caddy (§6).
- **No real customer data,** in the demo claims either: made-up names, `example.com` emails and the sample VIN `1M8GDM9AXKP042788` (CLAUDE.md).

## 4. Approaches considered

**How the code gets onto the server and runs there**

| Option | Trade-offs |
|---|---|
| A: the server clones the public repo and builds the images itself; deploy with `git pull` and `docker compose up --build` | Simplest; reuses the Task 17 build. Each update takes a few minutes of the server's one CPU. Deploys are by hand. |
| B: build on the laptop for x86, push to GitHub's image registry, the server pulls | The server never builds, and old versions are kept for rollback. Building for x86 on an Apple Silicon Mac is emulated and slow; a registry and its login to manage. |
| **C: GitHub Actions tests, builds and deploys on every push to `main`** | **Chosen (owner, 2026-12-07).** Fully automatic, and it makes a good portfolio piece. Costs: the most setup, an SSH key held by GitHub, and every push to `main` goes live. |

**Other decisions (owner's, 2026-12-07)**

| Decision | Options weighed | Chosen, and why |
|---|---|---|
| Who can open the demo | A shared site password / open, like the laptop | **One shared password for the whole site,** with Caddy's `basic_auth`. Once Caddy gets a certificate, the domain appears in public certificate logs and bots arrive within minutes. With the role picker, any visitor could become a reviewer, see the demo claims and upload photos to the owner's R2 bucket. |
| Backups | Move to the "before real data" plan / keep in this plan | **Move them.** The data is made up; a lost server is rebuilt and the demo claims refiled. |
| Demo data | File 3–4 claims by hand before the demo / a seed command | **By hand, from the iPhone, on the live site.** The claims have real photos, it doubles as the final end-to-end check, and no new app code is needed. A seed command's claims would have no photos and look broken. |
| What GitHub's SSH key can do | A `deploy` user whose key runs only the deploy script / a Docker-group user with a normal key | **A `deploy` user, limited to one script.** A leaked key could only redeploy the owner's own public images. Docker-group access is effectively root on the server. |
| VPS plan | VPS-1 ($1.99/month: 1 vCPU, 1 GB RAM, 16 GB disk, 1 TB traffic) / VPS-2 ($3.54/month: 1 vCPU, 2 GB RAM, 32 GB disk, 32 TB traffic) | **VPS-1, with a 1 GB swap file** (owner, 2026-12-07). The cheapest. GitHub builds the images (approach C), so the server only runs them: Postgres, the backend, Caddy, Dozzle and Mailpit need roughly 500–650 MB together. Swap stops a memory spike from crashing the server. Photos never pass through the server, so 1 TB of traffic is plenty. |
| Domain | Cloudflare's registrar at cost / a $1-first-year domain elsewhere / a free DuckDNS name | **`bingliscodes.fyi`, bought through Cloudflare's registrar,** to reuse for other hobby projects. Renewals cost the same as the first year, and its DNS sits in the same Cloudflare account as R2. |
| Reaching Dozzle | SSH tunnel with a key / behind Caddy with Dozzle's login / Tailscale | **SSH tunnel with a key** (the owner's usual setup). Nothing new is exposed. It works only from a computer that holds the key. |

**[Proposal] Recommendations the owner hasn't overruled** (stated 2026-12-07; the owner can still change them):

| Decision | Proposal, and why |
|---|---|
| Location | **London.** It's closer to North America than Falkenstein. |
| Email | **Mailpit on the server.** No email leaves it, and the owner shows the reviewer email in Mailpit's inbox during the demo. Rejected for now: Brevo's free plan over port 2525 (no code change, but whether DataPasa blocks 2525 is unknown until the server exists), and asking DataPasa to open the ports. |

## 5. What runs on the server

```
Phone / laptop ──HTTPS──▶ Caddy (site password) ──▶ backend ──▶ Postgres
                                                                (no open port)
Phone / laptop ──pre-signed URLs──▶ R2 (photos)
Owner ──SSH tunnel──▶ Dozzle (logs) and Mailpit's inbox, both on 127.0.0.1
GitHub Actions ──SSH (deploy key, one script only)──▶ deploy script
```

**[Proposal] A new `docker-compose.prod.yml` in the repo root,** separate from the dev file. The dev file opens SeaweedFS to the network and uses the `warranty` password, and none of that should reach the server by accident. It holds:

| Service | Image | Reachable from |
|---|---|---|
| `postgres` | `postgres:18`, data in a named volume | Other containers only. No published port. |
| `backend` | `ghcr.io/<owner>/<repo>-backend:<tag>` | Caddy only, as in Task 17. Waits for Postgres to be healthy. |
| `frontend` (Caddy) | `ghcr.io/<owner>/<repo>-frontend:<tag>` | The internet, on ports 80 and 443. The `caddy-data` volume keeps the certificates. |
| `mailpit` | `axllent/mailpit` | SMTP from other containers only. The inbox page on `127.0.0.1:8025`. |
| `dozzle` | `amir20/dozzle`, with the Docker socket mounted | `127.0.0.1:8081` only. |

- **[Proposal] The server's `.env` sets `COMPOSE_FILE=docker-compose.prod.yml`.** The deploy folder is a clone of the whole repo, so the dev `docker-compose.yml` sits beside the prod file, and a bare `docker compose up -d` there would start the dev setup: SeaweedFS published on `0.0.0.0:9000`, with access keys that are public in the repo. With `COMPOSE_FILE` set, every Compose command in that folder uses the prod file.
- There's no SeaweedFS and no `setup-bucket` service: R2 replaces SeaweedFS, and the bucket is set up once by hand (§9).
- **[Proposal] Every service restarts by itself** (`restart: unless-stopped`), so the site comes back after the server reboots.
- **[Proposal] Container logs are capped** (Docker's `json-file` driver with a size limit and a few rotated files). Docker keeps logs forever by default, which on a 16 GB disk is a bigger risk than images.
- **Ports that Docker publishes skip UFW.** Docker writes its own firewall rules ahead of UFW's, so a port published as `8081:8080` is open to the internet whatever UFW says. Anything private is published on `127.0.0.1` or not at all.
- **[Proposal] Ubuntu 24.04 LTS,** which DataPasa offers and its Docker guide covers.

## 6. The site password

- Caddy's `basic_auth` guards the whole site, `/api/*` included, except `/assets/*`. The browser asks once and then sends the password with every request, including the app's own API calls.
- **Changed 2026-12-09 (owner's call, found on the live site):** `/assets/*`, Vite's build files (JS, CSS and fonts), skips the password.
  - **Why:** Chrome fetches web fonts without the saved password. The app's font got Caddy's 401, so Chrome asked for the password a second time. Safari didn't.
  - **Why it's safe:** those files are public anyway, in the repo and in the public frontend image. The pages and `/api/*` still need the password.
  - **Side effect:** a file that doesn't exist under `/assets/` falls back to `index.html`, like any unknown path, so the app's HTML shell can load without the password. That file is public too, and its API calls still need the password.
- Photo uploads and downloads go straight to R2, so they're unaffected. Opening the email link from Mailpit asks for the password like any other visit.
- **The laptop's `app` profile stays password-free,** so the password must not be baked into the Caddyfile that Task 17 copies into the image. [Proposal] The username and bcrypt hash come from the server's `.env` (made with `caddy hash-password`). How the Caddyfile picks them up only on the server, for example an `import` of a file that exists only there or a production Caddyfile mounted by `docker-compose.prod.yml`, is left to the builder. The constraints: the laptop stays password-free, and the routing and caching rules aren't copied into a second file.
- Bcrypt hashes contain `$`, which Compose treats as a variable in `.env`. Single-quote the value.
- [Proposal] The owner gives Kim the username and password in person or by text, never in git or a public log.

## 7. Settings and secrets

- **[Proposal] The app's secrets never go to GitHub.** They live in one `.env` file on the server, in the deploy folder (§8), readable only by the `deploy` user.
- **The server's `.env` holds only what's secret or specific to the server** (owner, 2026-12-08, from the plan's decision 2):
  - `COMPOSE_FILE=docker-compose.prod.yml` (§5);
  - `SITE_ADDRESS=<domain>`;
  - the site password's username and hash, `SITE_USER` and `SITE_PASSWORD_HASH` (§6);
  - `POSTGRES_PASSWORD`, a long random password;
  - `S3_ENDPOINT_URL=https://<account-id>.r2.cloudflarestorage.com` and the R2 keys (§9).
- **`docker-compose.prod.yml` sets the rest,** so no two values can disagree:
  - from `POSTGRES_PASSWORD`: `DATABASE_URL`;
  - from `SITE_ADDRESS`: `APP_BASE_URL=https://<domain>`, `ALLOWED_ORIGINS=["https://<domain>"]` and `MAIL_FROM=warranty-app@<domain>`;
  - fixed in the file: `APP_ENV=production`, `SESSION_COOKIE_SECURE=true`, `S3_REGION=auto`, `S3_BUCKET=warranty-photos`, `SMTP_HOST=mailpit` and `SMTP_PORT=1025`.

  Every `.env` value is required. A missing one stops Compose with the variable's name, never its value.
- `.env` is already gitignored, so a `git checkout` in the deploy folder leaves it alone.
- `.env.example` gains a "Server only" section with the `.env` names above, commented out, with placeholders. They stay commented out because `COMPOSE_FILE` must never be set on the laptop: a plain `docker compose up -d` there would then start production.

## 8. Deploying

**The workflow (GitHub Actions).** [Proposal] The tests run on every push and pull request, so branch work is checked too; building and deploying run only on pushes to `main`:
1. **Test.** Run the backend tests against a Postgres 18 service container, `ruff check` and `ruff format --check`, then the frontend tests and `tsc`. A failure stops the run.
2. **Build.** Build both images on GitHub's x86 runner and push them to GitHub's container registry (`ghcr.io`), tagged with the commit SHA (and `main` [Proposal]). The job gets `packages: write` and nothing more.
3. **Deploy.** SSH to the server as `deploy` and pass the commit SHA. The server's host key is stored as a GitHub secret, so the job refuses any other machine.

[Proposal] Supporting rules:
- **Only one deploy runs at a time** (a workflow `concurrency` group), even if `main` is pushed twice quickly.
- **The images are public.** They contain only code that's already public in the repo, and no secrets: all settings come from the server's `.env` at run time. The server then pulls without a registry login. GitHub may create the packages as private on first push; if so, make them public once in their settings.
- **The SSH step uses plain `ssh` in a `run` step,** so no third-party action ever handles the private key. The secrets are the deploy key, the server's host key, the server address, and nothing else.
- **Pull requests don't deploy.** Only pushes to `main` trigger the deploy job, and GitHub gives no secrets to workflows run from forks.
- **The build job pins `actions/checkout` to a full commit SHA** (owner's call, 2026-12-09). That job's token can push the images the server runs. A tag such as `v7` can be moved to other code, and a SHA can't. The test jobs keep `@v7`, because their token can only read.

**The `deploy` user and its key**
- `deploy` has no password and no sudo. It's in the `docker` group, which it needs to run Compose.
- Its `authorized_keys` line is `restrict,command="/home/deploy/deploy.sh" ssh-ed25519 …`: whatever command the client sends, this key runs only the deploy script. It can't open an interactive session, forward ports or get a terminal. The `deploy` account itself keeps a normal login shell: sshd runs the forced command through it, so setting it to `nologin` would make every deploy fail. The script reads the requested SHA from `SSH_ORIGINAL_COMMAND` and refuses anything that isn't 40 hex characters.
- The owner signs in with their own admin user and key (§10), never as `deploy`.

**The deploy script** (in the repo, copied to `/home/deploy/deploy.sh` during setup [Proposal]):
1. Check the SHA's shape. Then check that the deploy folder's `.env` holds the line `COMPOSE_FILE=docker-compose.prod.yml` (owner's call, 2026-12-09). Without it, Compose falls back to the dev file (§5), whose defaults fill every value, so nothing else would stop that deploy.
2. In the deploy folder (a clone of the public repo), `git fetch` and check out that SHA, so `docker-compose.prod.yml` matches the images.
3. `docker compose -f docker-compose.prod.yml pull`, then `up -d`. The backend runs any new migrations as it starts (Task 17's entrypoint).
4. Wait for the backend to report healthy, and fail (so the workflow fails) if it doesn't within a time limit. How it checks is left to the builder: the site password guards `/api/health` through Caddy.
5. Remove every image no container is using (`docker image prune -af`), so the 16 GB disk doesn't fill up. Without `-a`, prune removes only untagged images, and each deploy's images are tagged with their SHA, so they would pile up. Older versions stay in `ghcr.io` for rollback.

**Rollback:** run the script by hand with an older SHA, or re-run an older workflow run's deploy job. **A rollback doesn't undo migrations:** the migrations have no tested downgrade path, so rolling back past a migration needs care. For the demo, fix forward.

**How work reaches `main`** (owner's call, 2026-12-09). Work happens on a branch, one per plan. Once the owner approves it, `main` moves by fast-forward (`git merge --ff-only`) and the owner pushes it, which deploys. There are no pull requests for now: the owner reviews every diff locally, and the history stays a straight line. Pull requests, with branch protection on `main`, would fit once someone else reviews the code.

## 9. Photo storage on R2

- [Proposal] The owner creates the photo bucket in the Cloudflare dashboard, choosing Eastern North America as its location if Kim and the techs are in North America.
- **The app's R2 keys can read and write objects in the photo bucket only.** [Proposal] They can't change bucket settings and can't see other buckets.
- **Bucket setup runs once, by hand,** with `python -m app.setup_bucket` and a short-lived token allowed to change bucket settings. That token is deleted afterwards. It applies the 7-day expiry on `uploads/` and a CORS rule for `https://<domain>`. Per the v1 design (§17), the plan then checks that both rules took effect. Which R2 token permission the CORS and lifecycle calls need is checked during the build.
- `setup_bucket` creates the bucket only if it's missing, so running it against the dashboard-created bucket just applies the rules.
- Run it again (with a fresh token) only if the domain changes.

## 10. Server setup (once, by hand)

The owner does this with Claude's help. It's written up in the plan as a runbook, so a lost server can be rebuilt by following it.

1. Order VPS-1 in London with Ubuntu 24.04, after confirming on the order page that the plan is offered there and that the summary shows no extra IPv4 charge. IPv4 is required: GitHub's runners have no IPv6, so the deploy job couldn't reach an IPv6-only server; github.com and `ghcr.io` don't serve IPv6, so the server's `git fetch` and image pulls would fail; and many phone and home networks can't reach an IPv6-only server. Cloudflare's proxy would fix only the last of these. If the order page contradicts the guide, stop and decide before ordering. Keep the balance above zero (§3).
2. Sign in as root with the panel's password. Create the owner's admin user with sudo and add their SSH key. Turn off root login and password login. Check from a second terminal that the key still works before closing the first one.
3. UFW: allow 22, 80 and 443 only. Add a 1 GB swap file. [Proposal] Turn on unattended security upgrades.
4. Install Docker Engine and the Compose plugin (DataPasa's wiki has a guide).
5. Create the `deploy` user, the deploy folder (a clone of the public repo) and the server's `.env`. Generate the deploy key pair, install its public half with the forced command, and store its private half in GitHub's secrets with the host key and address.
6. In Cloudflare's DNS for `bingliscodes.fyi`, point an `A` record for `warranty` at the server's IPv4 address, [Proposal] with Cloudflare's proxy off ("DNS only"), so browsers reach Caddy directly and Caddy can get its certificate. **No `AAAA` record for now** (owner, 2026-12-08, from the plan's decision 10): if it pointed at an IPv6 path that doesn't work, Let's Encrypt's check over IPv6 would fail and Caddy would get no certificate.
7. Create the R2 bucket and keys, and run the bucket setup (§9).
8. Push `main`. `main` is 27 commits ahead of GitHub, so this first push is also the first deploy.

## 11. Logs and email

- The owner opens both pages through one tunnel: `ssh -L 8081:127.0.0.1:8081 -L 8025:127.0.0.1:8025 <admin>@<server>`, then `localhost:8081` (Dozzle) and `localhost:8025` (Mailpit) on the laptop.
- Dozzle shows every container's logs. Its container actions stay off (the default). No alerts in this plan.
- Phone numbers and addresses stay out of logs, as in v1, because Dozzle shows logs in a browser.

## 12. Ready for the demo

The plan's last check, on the live site, from the iPhone and the laptop:
- The site asks for the password, and HTTP redirects to HTTPS.
- File 3–4 made-up claims with photos as a tech. The reviewer email for each one appears in Mailpit, and its link opens the claim.
- As a reviewer: edit a claim, chat, and download the photo zip.
- From outside the server, only ports 22, 80 and 443 answer.
- A push to `main` with a deliberately failing test doesn't deploy. Revert it afterwards.

## 13. Deferred

- **The "before real data" plan:** Entra ID sign-in (v1 design §6), Postgres backups to a private R2 bucket with a tested restore (v1 design §17), and a real email service (check with IT; DataPasa's mail-port rules apply, or an HTTPS email API).
- **Later, if needed:** Dozzle alerts with a webhook destination, a staging server, and a password on the site that's more than one shared login.

## 14. Left to the builder

- How Caddy gets the password only on the server (§6), and how the deploy script checks health (§8).
- The workflow's file layout, job names, action versions and build caching.
- How the backend tests get their `warranty_test` database in CI.
- Where the deploy folder lives (for example `/srv/warranty-claims`), and the exact runbook commands.

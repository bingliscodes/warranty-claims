# Deploy runbook

How the demo server was built and how to run it, recorded as we actually did it. Follow it from the top to rebuild a lost server.

- **Placeholders:** `<ip>` is the server's IPv4 address, `<admin>` the admin user's name, and `<account-id>` the Cloudflare account id.
- **No secrets live here.** Passwords go in a password manager. The app's secrets live only in the server's `.env` (§7).
- "Terminal 1" and "Terminal 2" are two terminals on the laptop. Server commands run in them over SSH.

## 1. Order the server

Built on 2026-12-08.

1. In DataPasa, order **VPS-1** (1 vCPU, 1 GB RAM, 16 GB disk) in **London**, with **Ubuntu 24.04**.
2. Before paying, check that the order summary shows no extra charge for IPv4. The deploy needs IPv4, because GitHub's runners and `ghcr.io` don't use IPv6.
3. Top up the balance (we started with about two months: 2 × $1.99) and set a calendar reminder for before it runs out. **At $0 the server is suspended, and 24 hours later it's deleted with its disk.**
4. Wait until the panel shows the server running, with its IPv4 address (`<ip>`) and a root password.

## 2. Admin user and SSH lock-down

The goal is key logins only and no root login, without ever locking ourselves out. Keep one session open until a fresh login proves the new setup works.

**Terminal 1, as root with the panel's password:**

```sh
ssh root@<ip>                 # first connect: answer yes to save the host key
apt update && apt upgrade -y
adduser <admin>               # its password is the sudo password: keep it in a password manager
usermod -aG sudo <admin>
groups <admin>                # lists sudo
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
lsb_release -ds               # Ubuntu 24.04.x LTS
```

The host key's fingerprint must match the one the laptop saved on first connect: run `ssh-keygen -lF <ip>` on the laptop and compare the `ED25519` line. This server's is:

```
256 SHA256:nOaBAUrnDLi03tL32bGS2lfkf93aH2/TT1PvhHIcaq8 (ED25519)
```

Task 4 checks GitHub's copy of the host key against it.

**Terminal 2:** put the laptop's key on `<admin>` while password login still works.

```sh
ssh-copy-id -i ~/.ssh/id_ed25519.pub <admin>@<ip>   # "Number of key(s) added: 1"
ssh <admin>@<ip>                                    # no password asked
sudo -v                                             # asks <admin>'s password, prints nothing
exit
```

**Terminal 1 (still root):** turn off password and root logins.

```sh
grep -r . /etc/ssh/sshd_config.d/   # lists any existing drop-in files; this server had none
cat > /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sshd -t && systemctl restart ssh
sshd -T | grep -E '^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication) '
```

Expected: all three `no`.

- **Why `00-`:** `sshd_config` includes `sshd_config.d/*.conf` near its top, in alphabetical order, and sshd keeps the first value it reads for each setting. So `00-hardening.conf` wins over a later file, such as the `50-cloud-init.conf` that some cloud images ship with `PasswordAuthentication yes`.
- **Before this,** the server allowed root and password logins, and had already logged 91 failed password guesses from bots.

**Terminal 2:** prove it from fresh logins, then close Terminal 1.

```sh
ssh <admin>@<ip>                               # still logs in with the key
sudo whoami                                    # root
exit
ssh -o PubkeyAuthentication=no root@<ip>       # Permission denied (publickey).
ssh -o PubkeyAuthentication=no <admin>@<ip>    # Permission denied (publickey).
```

If a fresh login fails, undo it in Terminal 1 before closing anything: `rm /etc/ssh/sshd_config.d/00-hardening.conf && systemctl restart ssh`.

## 3. Firewall, swap and security updates

From here on, server commands run as `<admin>`, logged in with `ssh <admin>@<ip>`.

**Firewall (UFW):**

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443            # TCP and UDP: Caddy uses UDP for HTTP/3
sudo ufw enable               # answer y: 22 is already allowed
sudo ufw status verbose
```

Expected: `Status: active`, `Default: deny (incoming), allow (outgoing), disabled (routed)`, and the three rules, each with a `(v6)` twin. Before going on, prove port 22 is open with a fresh `ssh <admin>@<ip>` from another terminal.

UFW doesn't decide what's public for containers. Docker's published ports skip its rules, as Docker's install guide warns, so `docker-compose.prod.yml` decides: only Caddy's 80 and 443 are open to everyone.

**Swap (1 GB):**

```sh
swapon --show                 # nothing: no swap yet
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile      # swap can hold copies of memory, secrets included
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
swapon --show                 # /swapfile  file  1024M
```

**Security updates:** Ubuntu 24.04 already had them on.

```sh
cat /etc/apt/apt.conf.d/20auto-upgrades   # both settings "1"
```

If the file is missing or a value is `"0"`: `sudo apt install unattended-upgrades`, then `sudo dpkg-reconfigure -plow unattended-upgrades`. They never reboot the server. `/var/run/reboot-required` exists when an update is waiting for one (§9).

**Reboot, and check that everything comes back:**

```sh
sudo reboot
# about a minute later, from the laptop:
ssh <admin>@<ip>
swapon --show                 # /swapfile still on
sudo ufw status               # Status: active
ls /var/run/reboot-required*  # No such file or directory
```

## 4. Docker

Docker Engine and the Compose plugin come from Docker's apt repository, as in Docker's Ubuntu install guide (docs.docker.com/engine/install/ubuntu). `<admin>` stays out of the `docker` group, because membership is as good as root without a password. `<admin>` runs `sudo docker …` instead.

```sh
dpkg -l | grep -E 'docker|containerd|runc|podman'   # nothing: no old or conflicting packages

sudo apt update
sudo apt install ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
# tee prints it with Suites: noble and Architectures: amd64

sudo apt update
sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

Check:

```sh
sudo docker run --rm hello-world   # Hello from Docker!
docker compose version             # we got v5.8.1 on 2026-12-08
systemctl is-enabled docker        # enabled: Docker starts at boot, so the site comes back after a reboot
systemctl is-active docker         # active
```

## 5. DNS

In the Cloudflare dashboard, open `bingliscodes.fyi`, then **DNS**, **Records**, **Add record**:

- **Type:** `A`, **Name:** `warranty`, **IPv4 address:** `<ip>`, **TTL:** Auto
- **Proxy status: DNS only** (grey cloud). Browsers then reach Caddy directly, and Caddy gets its own certificate from Let's Encrypt.
- **No `AAAA` record.** If one pointed at an IPv6 path that doesn't work, Let's Encrypt's IPv6 check would fail and Caddy would get no certificate.

Check from the laptop:

```sh
dig +short warranty.bingliscodes.fyi @1.1.1.1        # <ip>: a Cloudflare address here would mean the proxy is on
dig +short AAAA warranty.bingliscodes.fyi @1.1.1.1   # nothing
```

## 6. The R2 bucket

Photos live in Cloudflare R2, and R2 has two kinds of keys:

- **An admin token** can change bucket settings, across the whole account. It's used once, here, with a 1-day lifetime, and deleted afterwards.
- **The app's object token** can only read and write files in `warranty-photos`. It's created in §7, when the server's `.env` is written.

**In the Cloudflare dashboard:**

1. **R2 Object Storage**, then **Create bucket**:
   - **Name:** `warranty-photos`
   - **Location:** Automatic, with the location hint Eastern North America (ENAM)
   - **Default storage class:** Standard
2. The bucket's **Settings** tab:
   - **S3 API:** shows the endpoint, `https://<account-id>.r2.cloudflarestorage.com`.
   - **Public access:** stays off. Photos are reached only through signed links.
   - **Object lifecycle rules:** a new bucket comes with a "Default Multipart Abort Rule". Bucket setup replaces it, which is fine: the app never uses multipart uploads.
3. **Manage API tokens**, then **Create API token**, with **Admin Read & Write** and a TTL of 1 day. That permission was enough for bucket setup (checked 2026-12-08). Leave the page open: the secret is shown only once.

**On the laptop, in a fresh terminal, in `backend/`:**

```sh
endpoint=https://<account-id>.r2.cloudflarestorage.com
read -rs "key_id?Access Key ID: "; echo         # zsh: paste it; nothing shows
read -rs "secret?Secret Access Key: "; echo
echo ${#key_id} ${#secret}                      # 32 64: both are filled

S3_ENDPOINT_URL="$endpoint" S3_REGION=auto \
S3_BUCKET=warranty-photos ALLOWED_ORIGINS='["https://warranty.bingliscodes.fyi"]' \
S3_ACCESS_KEY_ID="$key_id" S3_SECRET_ACCESS_KEY="$secret" \
uv run python -m app.setup_bucket
echo "exit: $?"                                 # no output above, then exit: 0
```

- The values set in front of the command apply to that command only, and they win over `backend/.env`.
- The keys never appear on a command line, so they stay out of the shell history.
- A "doesn't support per-bucket CORS" warning would mean the CORS rule wasn't set. R2 doesn't print it.

**Check both rules:**

```sh
curl -s -o /dev/null -w '%{http_code}\n' -X OPTIONS "$endpoint/warranty-photos/uploads/probe.jpg" \
  -H 'Origin: https://warranty.bingliscodes.fyi' -H 'Access-Control-Request-Method: PUT' \
  -H 'Access-Control-Request-Headers: content-type'   # 204
# the same with -H 'Origin: https://example.com'      # 403
```

- R2 says yes to an allowed preflight with `204`. Browsers take any 2xx as a yes.
- Refresh the bucket's **Settings** page; it doesn't show the new policy until then. Don't add a policy by hand. Expect:
  - **CORS policy:** origin `https://warranty.bingliscodes.fyi`, methods `GET` and `PUT`, max age 3000;
  - **Object lifecycle rules:** one rule, `expire-uploads` (prefix `uploads/`, 7 days).

**Clean up:** delete the admin token in the dashboard, and close the terminal. That throws away both variables.

Run this section again, with a new admin token, only if the domain changes.

## 7. The `deploy` user, its folder and the server's `.env`

`deploy` runs Compose on the server, and GitHub's deploy key logs in as it (§8). It has no password and no sudo. It's in the `docker` group, which is as good as root: that's why its key can run only the deploy script.

**As `<admin>`:**

```sh
id deploy                                  # no such user
sudo adduser --disabled-password deploy    # Enter through the name questions, then Y
sudo usermod -aG docker deploy
```

Check:

```sh
id deploy               # groups deploy, users and docker; not sudo (adduser adds users by itself)
getent passwd deploy    # ends in :/bin/bash. sshd runs the forced command through it: never nologin
sudo passwd -S deploy   # deploy L …: no password can log in
```

**The folder and the clone:**

```sh
sudo install -d -o deploy -g deploy -m 755 /srv/warranty-claims
sudo -iu deploy         # a login shell as deploy
git clone https://github.com/bingliscodes/warranty-claims.git /srv/warranty-claims
echo 'export IMAGE_TAG="$(git -C /srv/warranty-claims rev-parse HEAD)"' >> ~/.profile
exit
```

- The clone uses HTTPS with no login. The repo is public, so the server only ever reads from GitHub.
- The `~/.profile` line makes Compose commands typed as `deploy` use the checked-out commit's images, not `:main`. After a rollback, `:main` is newer than what runs. The single quotes store the `$( )` as text, so it runs at each login.

Check, in a new login (a shell reads `~/.profile` only when it starts):

```sh
sudo -iu deploy
echo "$IMAGE_TAG"                                 # a 40-character SHA…
git -C /srv/warranty-claims log -1 --format=%H    # …the same one
docker ps                                         # an empty table, no "permission denied"
exit
```

**The app's R2 token.** In the Cloudflare dashboard, **R2 Object Storage**, **Manage API tokens**, **Create API token**:

- **Name:** `warranty-claims-app`; **Permissions:** Object Read & Write; **Buckets:** `warranty-photos` only; **TTL:** Forever.
- **No client IP filter.** Phones upload with links signed by this key, so a filter on the server's IP would block them.
- Leave the page open: the secret is shown only once, and it goes straight into the `.env` below.

**The `.env`.** Choose the site password first and keep it in the password manager. Kim gets it in person or by text, never in git or a log.

```sh
sudo -iu deploy
docker run --rm -it caddy:2.11.9-alpine caddy hash-password   # asks twice, prints $2a$14$…
cd /srv/warranty-claims
umask 077                                                         # new files: owner-only
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env  # the password goes straight into the file
nano .env
```

Add the other seven lines (the eight are in `.env.example`'s "Server only" section):

```
COMPOSE_FILE=docker-compose.prod.yml
SITE_ADDRESS=warranty.bingliscodes.fyi
SITE_USER=<your choice>
SITE_PASSWORD_HASH='<the hash>'
S3_ENDPOINT_URL=https://<account-id>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=<from the token page>
S3_SECRET_ACCESS_KEY=<from the token page>
```

- Keep the single quotes around the hash: it contains `$`, which Compose would read as a variable.
- Secrets go in through the editor or a `>` redirect, never as a command argument, so they stay out of the shell history and `ps`.
- Never change `POSTGRES_PASSWORD` afterwards. Postgres reads it only when it first creates the database.

Check (nothing here prints a value):

```sh
ls -l .env                         # -rw------- 1 deploy deploy … .env
cut -d= -f1 .env                   # the eight names only
grep -qxF 'COMPOSE_FILE=docker-compose.prod.yml' .env && echo "guard: ok"   # deploy.sh's own check
git checkout --quiet --detach origin/deploy
docker compose config --quiet && echo "config: ok"   # a missing value stops it, naming the variable
docker compose config --services   # postgres, backend, frontend, mailpit, dozzle: the prod file
exit
```

We got a 474-byte `.env` on 2026-12-09: the eight lines add up to exactly that when every value has its full length.

## 8. The deploy key and GitHub's secrets

GitHub's deploy job logs in as `deploy` with a key of its own. The key's `authorized_keys` line runs the deploy script whatever the client asks for (`command=`), and turns off everything else (`restrict`: no terminal, no port forwarding). The script then refuses anything but a 40-character commit SHA.

**On the laptop, in a temp folder outside the repo:**

```sh
cd "$(mktemp -d)" && pwd          # note the path for the clean-up
ssh-keygen -t ed25519 -N "" -C github-actions-deploy -f deploy_key   # no passphrase: GitHub can't type one
scp <repo>/deploy/deploy.sh deploy_key.pub <admin>@<ip>:
```

**On the server, as `<admin>`, in its home folder:**

```sh
sudo install -o root -g root -m 755 deploy.sh /home/deploy/deploy.sh
sudo install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
printf 'restrict,command="/home/deploy/deploy.sh" %s\n' "$(cat deploy_key.pub)" | sudo tee /home/deploy/.ssh/authorized_keys
sudo chown deploy:deploy /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
rm deploy.sh deploy_key.pub
```

- **The script is a copy.** Deploys don't update it: when `deploy/deploy.sh` changes in the repo, copy it over and run the first `install` line again.
- Owned by root, it can't be edited in place. `deploy` owns the folder around it, so `deploy` could still swap the file, but that adds nothing: `docker` membership is as good as root anyway. What limits the key is that it can run nothing but this script.

Check (home folders are `750` on Ubuntu 24.04, so `<admin>` needs `sudo` to look inside):

```sh
sudo ls -l /home/deploy/deploy.sh   # -rwxr-xr-x 1 root root …
sudo ls -la /home/deploy/.ssh       # . is drwx------ and authorized_keys -rw-------, both deploy deploy
```

**What the key can and can't do,** from the laptop, in the temp folder (`-i deploy_key` is a path from there):

```sh
ssh-keyscan -t ed25519 <ip> > known_hosts_line
ssh-keygen -lf known_hosts_line     # the fingerprint in §2

ssh -i deploy_key -o IdentitiesOnly=yes deploy@<ip> not-a-sha; echo "exit: $?"
# deploy: expected a 40-character commit SHA, then exit: 1
ssh -i deploy_key -o IdentitiesOnly=yes deploy@<ip>; echo "exit: $?"
# PTY allocation request failed on channel 0, the same refusal, then exit: 1

ssh -i deploy_key -o IdentitiesOnly=yes -N -L 9999:127.0.0.1:8025 deploy@<ip>   # Terminal 1: waits silently
curl -s localhost:9999; echo "exit: $?"                                         # Terminal 2: exit: 56
# Terminal 1 then prints: channel 2: open failed: administratively prohibited: open failed
```

"Administratively prohibited" means the server refused the forward. "Connection refused" would mean it forwarded and nothing answered.

**GitHub's secrets,** then the clean-up:

```sh
gh secret set DEPLOY_SSH_KEY -R bingliscodes/warranty-claims < deploy_key
gh secret set DEPLOY_KNOWN_HOSTS -R bingliscodes/warranty-claims < known_hosts_line
gh secret set DEPLOY_HOST -R bingliscodes/warranty-claims --body <ip>
gh secret list -R bingliscodes/warranty-claims   # DEPLOY_HOST, DEPLOY_KNOWN_HOSTS, DEPLOY_SSH_KEY
cd ~ && rm -rf <the temp folder>
```

The private key now lives only in GitHub, which never shows a secret again. To replace it, run this section again with a new key: a new `authorized_keys` line and a new `DEPLOY_SSH_KEY`.

The first deploy with a real SHA is the first push of `main`: no images exist before then.

## 9. Day to day

The first deploy went out on 2026-12-09. These are the jobs that come up afterwards.

**Deploying is a push to `main`.** GitHub Actions runs the tests, builds both images, pushes them to `ghcr.io`, and runs `deploy.sh` on the server: about 3 minutes in all. A failed test stops the run, and nothing deploys. Work happens on a branch, and `main` moves by fast-forward once the owner approves:

```sh
git switch main && git merge --ff-only <branch> && git push origin main && git switch <branch>
gh run watch                       # or the repo's Actions tab
```

**Redeploying without a push,** for example after a deploy job failed on something outside the code. Rerun only the deploy job. It uses the images that run already built:

```sh
gh run view <run-id> --json jobs --jq '.jobs[] | select(.name=="deploy") | .databaseId'   # the job id
gh run rerun <run-id> --job <job-id>
```

**A hand deploy or a rollback,** as `<admin>` on the server:

```sh
sudo -iu deploy /home/deploy/deploy.sh <40-character commit SHA>
```

- A rollback pulls that commit's images from `ghcr.io` again, because each deploy prunes the old ones. It takes about a minute.
- **A rollback doesn't undo migrations.** Rolling back past a migration isn't supported: fix forward with a new commit instead.
- To come back to the latest version, run it again with `main`'s SHA (`git rev-parse origin/main` on the laptop), or rerun the latest deploy job.

**Compose commands on the server** run as `deploy`, in its folder:

```sh
sudo -iu deploy
cd /srv/warranty-claims
docker compose ps                        # five services; backend (healthy)
docker compose logs backend --since 10m
```

- `IMAGE_TAG` is set when you log in (§7). After a deploy or a rollback, log in again before running Compose.
- **Never paste `docker compose config` output anywhere.** It prints every `.env` value.

**After changing `.env`,** rerun the script with the current SHA instead of a bare `docker compose up`. The script checks `COMPOSE_FILE`, starts the right images and waits until the backend is healthy:

```sh
sudo -iu deploy
cd /srv/warranty-claims
/home/deploy/deploy.sh "$(git rev-parse HEAD)"
```

**Logs and email go through an SSH tunnel.** Dozzle and Mailpit listen only on the server's `127.0.0.1`:

```sh
ssh -L 8081:127.0.0.1:8081 -L 8025:127.0.0.1:8025 <admin>@<ip>
```

Then open http://localhost:8081 (Dozzle: every container's logs) and http://localhost:8025 (Mailpit: the reviewer emails). If ssh prints `Address already in use`, something on the laptop already has that port, for example the dev Mailpit. Stop it first, or the page you see is the laptop's own.

**Reboot when the server asks.** Security updates install by themselves but never reboot (§3). When `/var/run/reboot-required` exists (the login message says "System restart required"), run `sudo reboot`. The site comes back by itself within about a minute: Docker starts at boot, and every service has `restart: unless-stopped`. Check with `docker compose ps` as `deploy`.

**Never run `docker compose down -v`.** It deletes the database, Mailpit's inbox and Caddy's certificate, and Let's Encrypt issues at most 5 certificates for the same name per week. A plain `docker compose down` keeps the data, but the site stays down until the next deploy.

**Keep the DataPasa balance above zero** (§1). At $0 the server is suspended, and 24 hours later it's deleted with its disk. Top it up before the calendar reminder runs out.

**`deploy.sh` is a copy.** After changing `deploy/deploy.sh` in the repo, install it again by hand. The push that changes it still runs the old copy.

```sh
scp deploy/deploy.sh <admin>@<ip>:                                     # on the laptop, from the repo root
sudo install -o root -g root -m 755 deploy.sh /home/deploy/deploy.sh   # on the server, as <admin>
rm deploy.sh
```

**Checking the site from the laptop,** for example after a change to Caddy or the firewall:

```sh
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://warranty.bingliscodes.fyi/   # 308 https://…
curl -s -o /dev/null -w '%{http_code}\n' https://warranty.bingliscodes.fyi/                  # 401
curl -s -u <site user> https://warranty.bingliscodes.fyi/api/health                          # asks, then {"status":"ok"}
for p in 80 22 443 5432 8000 8025 8081; do nc -z -G 3 <ip> $p && echo "$p open" || echo "$p closed"; done
```

- The loop should print only 22, 80 and 443 as open.
- On macOS, `-G` limits how long `nc` waits to connect, and `-w` doesn't. Port 80 comes first as a control: if `nc` rejected a flag, every port would print "closed".

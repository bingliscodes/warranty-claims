#!/bin/sh
# The only thing the deploy key can run (deployment design §8). GitHub's deploy job sends a commit
# SHA over SSH; this checks out that commit, starts that commit's images and waits until they're
# healthy. A hand run on the server takes the SHA as its argument: deploy.sh <sha>
#
# The workflow log is public, so nothing here may print a .env value: no `set -x`, `env` or
# `docker compose config`.

# -e: stop at the first command that fails. -u: using a variable that isn't set is an error.
set -eu

fail() {
  echo "deploy: $*" >&2
  exit 1
}

# --- Assert valid commit SHA -------------------------------------------------
sha="${SSH_ORIGINAL_COMMAND:-${1:-}}"

case "$sha" in
  (*[!0123456789abcdef]*) fail "expected a 40-character commit SHA" ;;
esac
[ "${#sha}" -eq 40 ] || fail "expected a 40-character commit SHA"

# --- Move into the deploy folder ---------------------------------------------
cd "${DEPLOY_DIR:-/srv/warranty-claims}"
grep -qxF 'COMPOSE_FILE=docker-compose.prod.yml' .env || fail ".env must set COMPOSE_FILE=docker-compose.prod.yml"

# --- The deploy --------------------------------------------------------------
echo "deploy: fetching from git..."
git fetch --quiet origin

echo "deploy: checking out sha ${sha}..."
git checkout --quiet --detach "$sha"

echo "deploy: exporting image tag..."
export IMAGE_TAG="$sha"

echo "deploy: retrieving images with docker compose pull..."
docker compose pull --quiet backend frontend

echo "deploy: starting containers with docker compose up..."
docker compose up -d --wait --wait-timeout 180

echo "deploy: pruning old images..."
docker image prune -af

echo "deploy: done ($sha)"

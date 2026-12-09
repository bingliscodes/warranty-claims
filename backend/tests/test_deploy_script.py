"""deploy/deploy.sh, the only thing the deploy key can run (deployment design §8).

The script runs for real, with fake `git` and `docker` first on its PATH. The fakes only record
their arguments, so each test can check what the script would have run, and in what order.
"""

import subprocess
from pathlib import Path

import pytest

DEPLOY_SH = Path(__file__).resolve().parents[2] / "deploy" / "deploy.sh"
SHA = "0123456789abcdef0123456789abcdef01234567"

# A server .env that passes the script's check. The real one holds eight values (design §7).
SERVER_ENV = "COMPOSE_FILE=docker-compose.prod.yml\nSITE_ADDRESS=warranty.example.com\n"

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
    env_file: str | None = SERVER_ENV,
) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, script in (("git", FAKE_GIT), ("docker", FAKE_DOCKER)):
        tool = bin_dir / name
        tool.write_text(script)
        tool.chmod(0o755)

    if env_file is not None:
        (tmp_path / ".env").write_text(env_file)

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


@pytest.mark.parametrize(
    "env_file",
    [
        None,  # no .env at all
        "SITE_ADDRESS=warranty.example.com\n",  # the line left out
        "# COMPOSE_FILE=docker-compose.prod.yml\n",  # copied from .env.example, still commented out
    ],
)
def test_refuses_a_server_env_without_the_prod_compose_file(tmp_path, env_file):
    # Without the line, Compose would quietly use the dev file (design §5): SeaweedFS and the app
    # published to the internet, with no site password.
    result, calls = run_deploy(tmp_path, ssh_command=SHA, env_file=env_file)

    assert result.returncode != 0
    assert "COMPOSE_FILE=docker-compose.prod.yml" in result.stderr
    assert calls == []


def test_a_failed_start_fails_the_deploy_and_keeps_the_old_images(tmp_path):
    result, calls = run_deploy(tmp_path, ssh_command=SHA, fail_on="up")

    assert result.returncode != 0
    assert calls[-1].startswith("docker compose up")  # it never reached the prune

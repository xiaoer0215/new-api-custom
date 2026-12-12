"""Host updater for a New API deployment. Only the Unix socket is shared."""
import hashlib
import json
import logging
import os
import re
import socketserver
import subprocess
import threading
import time
from functools import lru_cache
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(os.environ.get("CUSTOM_UPDATE_PROJECT_DIR", "/opt/new-api")).resolve()
STATE = ROOT / ".custom-update"
PIN = STATE / "image.json"
HISTORY = Path(os.environ.get("CUSTOM_UPDATE_STATE_FILE", str(STATE / "history.json")))
SOCKET = Path(os.environ.get("CUSTOM_UPDATE_SOCKET_PATH", "/run/new-api-update/worker.sock"))
REPO = os.environ.get("CUSTOM_UPDATE_REPOSITORY", "").lower()
ENGINE = os.environ.get("CUSTOM_UPDATE_ENGINE", "docker")
DRIVER = os.environ.get("CUSTOM_UPDATE_DRIVER", "")
SERVICE = os.environ.get("CUSTOM_UPDATE_SERVICE", "new-api")
LOCK = threading.Lock()
TAG = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+(?:\.[0-9]+)?(?:-[A-Za-z0-9.-]+)?")
FILES = ["-f", str(ROOT / "docker-compose.yml"), "-f", str(ROOT / "deploy/custom-update.compose.yml")]

def ubuntu_docker_host():
    if DRIVER or ENGINE != "docker":
        return False
    try:
        lines = Path("/etc/os-release").read_text().splitlines()
    except OSError:
        return False
    return any(line.partition("=")[0] == "ID" and
               line.partition("=")[2].strip('"\'') == "ubuntu" for line in lines)


# Give each deployment its own image tags so its cleanup cannot drop another
# updater's rollback reference on the same Docker host.
MANAGED_REPO = "new-api-local-" + hashlib.sha256(
    f"{ROOT}\n{SERVICE}\n{REPO}".encode()).hexdigest()[:20] if ubuntu_docker_host() else ""


def save(path, data):
    tmp = path.with_suffix(".tmp")
    with tmp.open("w") as file:
        json.dump(data, file)
        file.flush()
        os.fsync(file.fileno())
    tmp.replace(path)


def history():
    return json.loads(HISTORY.read_text()) if HISTORY.exists() else {"phase": "ready"}


def docker(*args, timeout=900):
    return subprocess.check_output([ENGINE, *args], cwd=ROOT, timeout=timeout, text=True).strip()


def driver(*args):
    return subprocess.check_output([DRIVER, *args], cwd=ROOT, timeout=900, text=True).strip()


def compose(*args):
    files = FILES + (["-f", str(PIN)] if PIN.exists() else [])
    return docker("compose", *files, *args)


def pin(image):
    if DRIVER:
        driver("deploy", image)
        return
    save(PIN, {"services": {SERVICE: {"image": image, "pull_policy": "never"}}})
    compose("up", "-d", "--no-deps", "--force-recreate", "--wait", "--wait-timeout", "240", SERVICE)


def keep(image_id):
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", image_id):
        raise ValueError("unexpected Docker image ID")
    local = (MANAGED_REPO or "new-api-local") + ":keep-" + image_id[7:]
    docker("image", "tag", image_id, local)
    return local


def clean_superseded_images(current, previous):
    if not MANAGED_REPO:
        return
    protected = {docker("image", "inspect", "-f", "{{.Id}}", ref) for ref in (current, previous)}
    prefix = MANAGED_REPO + ":keep-"
    for digest in docker("image", "ls", "--format", "{{.Tag}}", MANAGED_REPO).splitlines():
        if not re.fullmatch(r"keep-[a-f0-9]{64}", digest):
            continue
        image_id = "sha256:" + digest[5:]
        if image_id in protected or docker("ps", "-aq", "--filter", "ancestor=" + image_id):
            continue
        ref = prefix + digest[5:]
        info = json.loads(docker("image", "inspect", ref))[0]
        if info["Id"] != image_id:
            continue
        version = (info["Config"].get("Labels") or {}).get("org.opencontainers.image.version", "")
        release = "ghcr.io/" + REPO + ":" + version
        if TAG.fullmatch(version) and release in (info.get("RepoTags") or []):
            docker("image", "rm", release)
        docker("image", "rm", ref)


def rollout(action, target, state):
    try:
        save(HISTORY, {**state, "phase": "running", "stage": "preparing"})
        if DRIVER:
            current = json.loads(driver("current"))
            old, old_version = current["artifact"], current["version"]
            if not isinstance(old, str) or not old or not isinstance(old_version, str) or not old_version:
                raise ValueError("driver must report current artifact and version")
        else:
            container = compose("ps", "-q", SERVICE)
            old_id = docker("inspect", "-f", "{{.Image}}", container)
            old = keep(old_id)
            label = docker("image", "inspect", "-f", '{{ index .Config.Labels "org.opencontainers.image.version" }}', old)
            old_version = label if TAG.fullmatch(label) else old_id[7:19]
        if action == "/apply":
            save(HISTORY, {**state, "phase": "running", "stage": "downloading"})
            ref = "ghcr.io/" + REPO + ":" + target
            if DRIVER:
                new = driver("prepare", target)
            else:
                docker("pull", ref)
                new_id = docker("image", "inspect", "-f", "{{.Id}}", ref)
                label = docker("image", "inspect", "-f", '{{ index .Config.Labels "org.opencontainers.image.version" }}', new_id)
                if label != target:
                    raise ValueError("release label does not match requested version")
                new = keep(new_id)
        else:
            new = state["previous_image"]
        if not new or new == old:
            raise ValueError("no replacement artifact or selected the running version")
        # Persist the recovery image before touching the running container.
        save(HISTORY, {**state, "phase": "running", "stage": "switching", "recover": old})
        pin(new)
        save(HISTORY, {"phase": "completed", "previous": old_version,
                       "previous_image": old})
        if not DRIVER and MANAGED_REPO:
            try:
                clean_superseded_images(new, old)
            except (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError):
                logging.exception("image cleanup deferred until the next successful rollout")
    except Exception:
        logging.exception("update or rollback failed")
        saved = history()
        if saved.get("recover") and saved.get("phase") == "running":
            try:
                save(HISTORY, {**saved, "stage": "recovering"})
                pin(saved["recover"])
            except Exception:
                logging.exception("recovery failed")
                save(HISTORY, {**saved, "phase": "recovery_failed"})
                return
        save(HISTORY, {**state, "phase": "failed"})
    finally:
        LOCK.release()


@lru_cache(maxsize=1)
def rollback_storage(previous_image, minute):
    # Keep status polling within the API's four-second deadline.
    result = {}
    try:
        result["path"] = docker("info", "--format", "{{.DockerRootDir}}", timeout=1)
        image = previous_image
        if not image:
            files = FILES + (["-f", str(PIN)] if PIN.exists() else [])
            image = docker("compose", *files, "images", "-q", SERVICE, timeout=1).splitlines()[0]
        result["image"] = image
        result["bytes"] = int(docker("image", "inspect", "-f", "{{.Size}}", image, timeout=1))
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        pass
    return result


class Worker(BaseHTTPRequestHandler):
    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/status":
            return self.reply(404, {})
        state = history()
        running = LOCK.locked()
        phase = "running" if running else state["phase"]
        self.reply(200, {"repository": REPO, "phase": phase,
                         "stage": state.get("stage", "preparing") if state["phase"] == "running"
                         else "preparing" if running else "",
                         "previous": state.get("previous", ""),
                         "backup_storage": rollback_storage(state.get("previous_image", ""), int(time.monotonic() // 60))
                         if not DRIVER and ENGINE == "docker" and not running else None})

    def do_POST(self):
        if self.path not in ("/apply", "/rollback"):
            return self.reply(404, {})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 1024:
                return self.reply(400, {})
            req = json.loads(self.rfile.read(length))
            target = req["version"]
            if not isinstance(target, str) or req["repository"].lower() != REPO:
                return self.reply(400, {})
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.reply(400, {})
        if not LOCK.acquire(blocking=False):
            return self.reply(409, {})
        try:
            state = history()
        except (OSError, ValueError):
            LOCK.release()
            return self.reply(503, {})
        if (state["phase"] == "recovery_failed" or
                (self.path == "/apply" and (len(target) > 128 or not TAG.fullmatch(target))) or
                (self.path == "/rollback" and (not target or target != state.get("previous")))):
            LOCK.release()
            return self.reply(409, {})
        try:
            threading.Thread(target=rollout, args=(self.path, target, state)).start()
        except RuntimeError:
            LOCK.release()
            return self.reply(503, {})
        self.reply(202, {})

    def log_message(self, fmt, *args):
        logging.info(fmt, *args)


if __name__ == "__main__":
    import fcntl

    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9_.-]*", REPO):
        raise SystemExit("Set CUSTOM_UPDATE_REPOSITORY to the fork owner/repository")
    if DRIVER and (not Path(DRIVER).is_absolute() or not os.access(DRIVER, os.X_OK)):
        raise SystemExit("CUSTOM_UPDATE_DRIVER must be an absolute executable path")
    if not SOCKET.is_absolute():
        raise SystemExit("CUSTOM_UPDATE_SOCKET_PATH must be absolute")
    if not DRIVER and ENGINE not in ("docker", "podman"):
        raise SystemExit("CUSTOM_UPDATE_ENGINE must be docker or podman")
    STATE.mkdir(mode=0o700, exist_ok=True)
    guard = (STATE / "lock").open("a")
    fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    state = history()
    if state.get("recover"):
        save(HISTORY, {**state, "phase": "running", "stage": "recovering"})
        pin(state.pop("recover"))
        save(HISTORY, {**state, "phase": "failed"})
    elif state["phase"] == "running":
        save(HISTORY, {**state, "phase": "failed"})
    SOCKET.parent.mkdir(parents=True, exist_ok=True)
    SOCKET.unlink(missing_ok=True)
    with socketserver.UnixStreamServer(str(SOCKET), Worker) as server:
        SOCKET.chmod(0o600)
        server.serve_forever()

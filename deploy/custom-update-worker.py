"""Ubuntu host service for one Compose new-api instance. Only the Unix socket is shared."""
import json
import logging
import os
import re
import socketserver
import subprocess
import threading
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(os.environ.get("CUSTOM_UPDATE_PROJECT_DIR", "/opt/new-api")).resolve()
STATE = ROOT / ".custom-update"
PIN = STATE / "image.json"
HISTORY = Path(os.environ.get("CUSTOM_UPDATE_STATE_FILE", str(STATE / "history.json")))
SOCKET = Path("/run/new-api-update/worker.sock")
REPO = os.environ.get("CUSTOM_UPDATE_REPOSITORY", "").lower()
LOCK = threading.Lock()
TAG = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?")
FILES = ["-f", str(ROOT / "docker-compose.yml"), "-f", str(ROOT / "deploy/custom-update.compose.yml")]


def save(path, data):
    tmp = path.with_suffix(".tmp")
    with tmp.open("w") as file:
        json.dump(data, file)
        file.flush()
        os.fsync(file.fileno())
    tmp.replace(path)


def history():
    return json.loads(HISTORY.read_text()) if HISTORY.exists() else {"phase": "ready"}


def docker(*args):
    return subprocess.check_output(["docker", *args], cwd=ROOT, timeout=900, text=True).strip()


def compose(*args):
    files = FILES + (["-f", str(PIN)] if PIN.exists() else [])
    return docker("compose", *files, *args)


def pin(image):
    save(PIN, {"services": {"new-api": {"image": image, "pull_policy": "never"}}})
    compose("up", "-d", "--no-deps", "--force-recreate", "--wait", "--wait-timeout", "240", "new-api")


def keep(image_id):
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", image_id):
        raise ValueError("unexpected Docker image ID")
    local = "new-api-local:keep-" + image_id[7:]
    docker("image", "tag", image_id, local)
    return local


def rollout(action, target, state):
    try:
        container = compose("ps", "-q", "new-api")
        old_id = docker("inspect", "-f", "{{.Image}}", container)
        old = keep(old_id)
        label = docker("image", "inspect", "-f", '{{ index .Config.Labels "org.opencontainers.image.version" }}', old)
        old_version = label if TAG.fullmatch(label) else old_id[7:19]
        if action == "/apply":
            ref = "ghcr.io/" + REPO + ":" + target
            docker("pull", ref)
            new_id = docker("image", "inspect", "-f", "{{.Id}}", ref)
            label = docker("image", "inspect", "-f", '{{ index .Config.Labels "org.opencontainers.image.version" }}', new_id)
            if label != target:
                raise ValueError("release label does not match requested version")
            if new_id == old_id:
                raise ValueError("requested image is already running")
            new = keep(new_id)
        else:
            new = state["previous_image"]
        # Persist the recovery image before touching the running container.
        save(HISTORY, {**state, "phase": "running", "recover": old})
        pin(new)
        save(HISTORY, {"phase": "completed", "previous": old_version,
                       "previous_image": old})
    except Exception:
        logging.exception("update or rollback failed")
        saved = history()
        if saved.get("recover") and saved.get("phase") == "running":
            try:
                pin(saved["recover"])
            except Exception:
                logging.exception("recovery failed")
                save(HISTORY, {**saved, "phase": "recovery_failed"})
                return
        save(HISTORY, {**state, "phase": "failed"})
    finally:
        LOCK.release()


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
        self.reply(200, {"repository": REPO, "phase": "running" if LOCK.locked() else state["phase"],
                         "previous": state.get("previous", "")})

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
                (self.path == "/apply" and not TAG.fullmatch(target)) or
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
    STATE.mkdir(mode=0o700, exist_ok=True)
    guard = (STATE / "lock").open("a")
    fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    state = history()
    if state.get("recover"):
        pin(state.pop("recover"))
        save(HISTORY, {**state, "phase": "failed"})
    SOCKET.parent.mkdir(exist_ok=True)
    SOCKET.unlink(missing_ok=True)
    with socketserver.UnixStreamServer(str(SOCKET), Worker) as server:
        SOCKET.chmod(0o600)
        server.serve_forever()

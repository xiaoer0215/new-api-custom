#!/usr/bin/env python3
"""Deploy a registry release to a configured Kubernetes Deployment."""
import json
import os
import re
import subprocess
import sys


def kubectl(*args):
    namespace = os.environ["CUSTOM_UPDATE_KUBE_NAMESPACE"]
    return subprocess.check_output(
        ["kubectl", "--namespace", namespace, *args], timeout=300, text=True
    ).strip()


def main():
    deployment = "deployment/" + os.environ["CUSTOM_UPDATE_KUBE_DEPLOYMENT"]
    container = os.environ["CUSTOM_UPDATE_KUBE_CONTAINER"]
    operation = sys.argv[1]
    if operation == "current":
        spec = json.loads(kubectl("get", deployment, "-o", "json"))
        containers = spec["spec"]["template"]["spec"]["containers"]
        image = next(entry["image"] for entry in containers if entry["name"] == container)
        version = image.split("@", 1)[0].rsplit("/", 1)[-1].partition(":")[2]
        digest = re.search(r"@sha256:([0-9a-f]{64})$", image)
        if not digest and (not version or version == "latest"):
            raise ValueError("pin the current deployment to a version tag or digest before enabling updates")
        if not version:
            version = digest[1][:12]
        print(json.dumps({"artifact": image, "version": version}))
    elif operation == "prepare":
        version = sys.argv[2]
        repo = os.environ["CUSTOM_UPDATE_REPOSITORY"].lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9_.-]*", repo):
            raise ValueError("invalid release repository")
        if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+(?:\.[0-9]+)?(?:-[A-Za-z0-9.-]+)?", version):
            raise ValueError("invalid release version")
        print("ghcr.io/" + repo + ":" + version)
    elif operation == "deploy":
        kubectl("set", "image", deployment, container + "=" + sys.argv[2])
        kubectl("rollout", "status", deployment, "--timeout=240s")
    else:
        raise ValueError("unknown driver operation")


if __name__ == "__main__":
    main()

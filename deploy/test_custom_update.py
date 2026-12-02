import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("worker", Path(__file__).with_name("custom-update-worker.py"))
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class RolloutTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.enterContext(patch.object(worker, "HISTORY", Path(directory.name) / "state.json"))
        self.enterContext(patch.object(worker, "compose", return_value="old-container"))
        self.docker = self.enterContext(patch.object(worker, "docker"))
        self.deploy = worker.pin
        self.pin = self.enterContext(patch.object(worker, "pin"))
        self.old = "sha256:" + "a" * 64
        self.new = "sha256:" + "b" * 64
        self.old_ref = "new-api-local:keep-" + "a" * 64
        self.new_ref = "new-api-local:keep-" + "b" * 64

    def apply_release(self):
        self.docker.side_effect = [self.old, "", "v1.0.0", "", self.new, "v1.1.0", ""]
        worker.LOCK.acquire()
        worker.rollout("/apply", "v1.1.0", worker.history())

    def test_apply_then_rollback_uses_saved_image(self):
        self.apply_release()
        self.pin.assert_called_once_with(self.new_ref)
        state = worker.history()
        self.assertEqual(state["previous"], "v1.0.0")
        self.docker.side_effect = [self.new, "", "v1.1.0"]
        worker.LOCK.acquire()
        worker.rollout("/rollback", state["previous"], state)
        self.pin.assert_called_with(self.old_ref)
        self.assertEqual(worker.history()["previous_image"], self.new_ref)
        self.assertEqual(worker.history()["phase"], "completed")

    def test_failed_health_check_restores_original(self):
        observed_stages = []

        def deploy(image):
            state = worker.history()
            self.assertEqual(state["phase"], "running")
            observed_stages.append(state["stage"])
            if image == self.new_ref:
                raise RuntimeError("health check")

        self.pin.side_effect = deploy
        with self.assertLogs(level="ERROR"):
            self.apply_release()
        self.assertEqual([c.args[0] for c in self.pin.call_args_list], [self.new_ref, self.old_ref])
        self.assertEqual(observed_stages, ["switching", "recovering"])
        self.assertEqual(worker.history(), {"phase": "failed"})
        self.assertFalse(worker.LOCK.locked())

    def test_failed_recovery_retains_original_for_host_retry(self):
        self.pin.side_effect = RuntimeError("compose unavailable")
        with self.assertLogs(level="ERROR"):
            self.apply_release()
        self.assertEqual(worker.history()["recover"], self.old_ref)
        self.assertEqual(worker.history()["phase"], "recovery_failed")

    def test_driver_preserves_artifact_for_rollback(self):
        self.pin.side_effect = self.deploy
        with patch.object(worker, "DRIVER", "/opt/new-api/driver"), patch.object(worker, "driver") as run:
            run.side_effect = ['{"artifact":"old","version":"v1.0.0"}', "new", "",
                               '{"artifact":"new","version":"v1.1.0"}', ""]
            worker.LOCK.acquire()
            worker.rollout("/apply", "v1.1.0", worker.history())
            self.assertEqual(worker.history()["previous"], "v1.0.0")
            worker.LOCK.acquire()
            worker.rollout("/rollback", "v1.0.0", worker.history())
            self.assertEqual([call.args for call in run.call_args_list],
                             [("current",), ("prepare", "v1.1.0"), ("deploy", "new"),
                              ("current",), ("deploy", "old")])
            self.assertEqual(worker.history()["previous"], "v1.1.0")

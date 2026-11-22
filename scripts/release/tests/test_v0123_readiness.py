"""The v0.12.3 gate inherits v0.12.2 and requires identity-isolation evidence."""
import importlib.util
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "scripts/release/v011-readiness.py"
spec = importlib.util.spec_from_file_location("ramuvi_readiness_v0123", SOURCE)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
SHA = "c" * 40
TEMPLATE = ROOT / "docs/v0.12.3/RELEASE_ACCEPTANCE_TEMPLATE.json"
EXTRA = {
    "verified_account_live_session_isolation_shared_browser",
    "no_implicit_device_fallback_revocation_and_guest_choice",
    "v0123_architectural_audit_regression_and_release_ci",
}


class ReleaseV0123ReadinessTests(unittest.TestCase):
    def complete(self):
        doc = json.loads(TEMPLATE.read_text(encoding="utf-8"))
        doc.update(candidateSha=SHA, decision="GO", approvedBy="synthetic owner", approvedAt="2026-11-22")
        for gate in doc["gates"]:
            gate.update(status="PASS", evidenceRef="synthetic-only", verifiedBy="synthetic", verifiedAt="2026-11-22")
        return doc

    def test_template_is_no_go_and_inherits_all_previous_gates(self):
        doc = json.loads(TEMPLATE.read_text(encoding="utf-8"))
        self.assertEqual(doc["version"], "0.12.3")
        self.assertEqual(doc["decision"], "NO-GO")
        self.assertTrue(set(checker.V0122_REQUIRED) < set(checker.V0123_REQUIRED))
        self.assertEqual(set(checker.V0123_REQUIRED) - set(checker.V0122_REQUIRED), EXTRA)
        self.assertEqual({g["id"] for g in doc["gates"]}, set(checker.V0123_REQUIRED))
        self.assertTrue(all(g["status"] == "PENDING" for g in doc["gates"]))

    def test_missing_or_pending_gate_never_approves(self):
        self.assertEqual(checker.decide(self.complete(), SHA, "0.12.3"), [])
        for gate_id in EXTRA:
            doc = self.complete()
            doc["gates"] = [g for g in doc["gates"] if g["id"] != gate_id]
            self.assertTrue(checker.decide(doc, SHA, "0.12.3"), gate_id)
            doc = self.complete()
            next(g for g in doc["gates"] if g["id"] == gate_id)["status"] = "PENDING"
            self.assertTrue(checker.decide(doc, SHA, "0.12.3"), gate_id)

    def test_prior_attestation_cannot_approve_this_release(self):
        doc = self.complete()
        doc["version"] = "0.12.2"
        self.assertTrue(checker.decide(doc, SHA, "0.12.3"))

    def test_v0123_requires_four_ci_jobs_not_three(self):
        jobs = [{"name": name, "status": "completed", "conclusion": "success"}
                for name in checker.CI_JOBS]
        run = {"headSha": SHA, "status": "completed", "conclusion": "success", "jobs": jobs}
        with patch.object(checker.subprocess, "check_output", side_effect=lambda *args, **kwargs: json.dumps(run)):
            self.assertTrue(checker.gh_verify("Verit-lab/ramuvi", SHA, "123", "0.12.3"))
            self.assertEqual(checker.gh_verify("Verit-lab/ramuvi", SHA, "123", "0.12.2"), [])
            run["jobs"].append({"name": "v0.12.2 — isolated Compose, Chromium and WebKit",
                                "status": "completed", "conclusion": "success"})
            self.assertEqual(checker.gh_verify("Verit-lab/ramuvi", SHA, "123", "0.12.3"), [])

    def test_check_template_cli(self):
        result = subprocess.run(["python3", str(SOURCE), "--attestation", str(TEMPLATE),
                                 "--expected-version", "0.12.3", "--check-template"],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()

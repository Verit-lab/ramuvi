"""The v0.13.1 gate inherits every v0.13.0 gate and adds reuse/explorer evidence (ADR-0079)."""
import importlib.util
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "scripts/release/v011-readiness.py"
spec = importlib.util.spec_from_file_location("ramuvi_readiness_v0131", SOURCE)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
SHA = "e" * 40
TEMPLATE = ROOT / "docs/v0.13.1/RELEASE_ACCEPTANCE_TEMPLATE.json"
EXTRA = {
    "mind_map_explorer_side_reading_keyboard_mobile_and_zoom_200",
    "library_to_journey_whole_and_structured_draft_review_and_publish",
    "library_reuse_revision_isolation_media_preservation_and_no_silent_update",
    "notion_with_media_into_journey_and_external_image_feedback",
    "media_capacity_signal_and_integrated_db_media_recovery_rehearsal",
    "v0131_cross_surface_pilot_and_independent_review_release_ci",
}


class ReleaseV0131ReadinessTests(unittest.TestCase):
    def complete(self):
        doc = json.loads(TEMPLATE.read_text(encoding="utf-8"))
        doc.update(candidateSha=SHA, decision="GO", approvedBy="synthetic owner", approvedAt="2026-11-25")
        for gate in doc["gates"]:
            gate.update(status="PASS", evidenceRef="synthetic-only", verifiedBy="synthetic", verifiedAt="2026-11-25")
        return doc

    def test_template_is_no_go_and_inherits_all_previous_gates(self):
        doc = json.loads(TEMPLATE.read_text(encoding="utf-8"))
        self.assertEqual(doc["version"], "0.13.1")
        self.assertEqual(doc["decision"], "NO-GO")
        self.assertTrue(set(checker.V0130_REQUIRED) < set(checker.V0131_REQUIRED))
        self.assertEqual(set(checker.V0131_REQUIRED) - set(checker.V0130_REQUIRED), EXTRA)
        self.assertEqual({g["id"] for g in doc["gates"]}, set(checker.V0131_REQUIRED))
        self.assertTrue(all(g["status"] == "PENDING" for g in doc["gates"]))
        self.assertFalse(doc["approvedBy"] or doc["candidateSha"])

    def test_missing_or_pending_media_gate_never_approves(self):
        self.assertEqual(checker.decide(self.complete(), SHA, "0.13.1"), [])
        for gate_id in EXTRA:
            doc = self.complete()
            doc["gates"] = [g for g in doc["gates"] if g["id"] != gate_id]
            self.assertTrue(checker.decide(doc, SHA, "0.13.1"), gate_id)
            doc = self.complete()
            next(g for g in doc["gates"] if g["id"] == gate_id)["status"] = "PENDING"
            self.assertTrue(checker.decide(doc, SHA, "0.13.1"), gate_id)

    def test_v0130_attestation_cannot_approve_v0131(self):
        doc = self.complete()
        doc["version"] = "0.13.0"
        self.assertTrue(checker.decide(doc, SHA, "0.13.1"))
        doc = self.complete()
        doc["gates"] = [g for g in doc["gates"] if g["id"] in checker.V0130_REQUIRED]
        self.assertTrue(checker.decide(doc, SHA, "0.13.1"))

    def test_v0131_requires_the_four_ci_jobs(self):
        jobs = [{"name": name, "status": "completed", "conclusion": "success"} for name in checker.CI_JOBS]
        run = {"headSha": SHA, "status": "completed", "conclusion": "success", "jobs": jobs}
        with patch.object(checker.subprocess, "check_output", side_effect=lambda *a, **k: json.dumps(run)):
            self.assertTrue(checker.gh_verify("Verit-lab/ramuvi", SHA, "123", "0.13.1"))
            run["jobs"].append({"name": "v0.12.2 — isolated Compose, Chromium and WebKit",
                                "status": "completed", "conclusion": "success"})
            self.assertEqual(checker.gh_verify("Verit-lab/ramuvi", SHA, "123", "0.13.1"), [])

    def test_check_template_cli(self):
        result = subprocess.run(["python3", str(SOURCE), "--attestation", str(TEMPLATE),
                                 "--expected-version", "0.13.1", "--check-template"],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()

"""The v0.13.0 gate inherits every v0.12.7 gate and adds media/content evidence (ADR-0081)."""
import importlib.util
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "scripts/release/v011-readiness.py"
spec = importlib.util.spec_from_file_location("ramuvi_readiness_v0130", SOURCE)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
SHA = "e" * 40
TEMPLATE = ROOT / "docs/v0.13.0/RELEASE_ACCEPTANCE_TEMPLATE.json"
EXTRA = {
    "v76_database_and_media_backup_restore_with_hash_verification",
    "media_contextual_authorization_cross_class_revocation_projector",
    "media_upload_validation_polyglot_bomb_svg_active_content",
    "notion_import_ssrf_controls_and_temporary_url_internalization",
    "mermaid_and_static_html_without_csp_relaxation",
    "offline_package_v2_media_account_isolation_quota",
    "media_retention_lgpd_policy_human_decision",
    "production_media_volume_persistence_permissions_and_disk_monitoring",
    "v0130_cross_surface_pilot_and_independent_review_release_ci",
}


class ReleaseV0130ReadinessTests(unittest.TestCase):
    def complete(self):
        doc = json.loads(TEMPLATE.read_text(encoding="utf-8"))
        doc.update(candidateSha=SHA, decision="GO", approvedBy="synthetic owner", approvedAt="2026-11-25")
        for gate in doc["gates"]:
            gate.update(status="PASS", evidenceRef="synthetic-only", verifiedBy="synthetic", verifiedAt="2026-11-25")
        return doc

    def test_template_is_no_go_and_inherits_all_previous_gates(self):
        doc = json.loads(TEMPLATE.read_text(encoding="utf-8"))
        self.assertEqual(doc["version"], "0.13.0")
        self.assertEqual(doc["decision"], "NO-GO")
        self.assertTrue(set(checker.V0127_REQUIRED) < set(checker.V0130_REQUIRED))
        self.assertEqual(set(checker.V0130_REQUIRED) - set(checker.V0127_REQUIRED), EXTRA)
        self.assertEqual({g["id"] for g in doc["gates"]}, set(checker.V0130_REQUIRED))
        self.assertTrue(all(g["status"] == "PENDING" for g in doc["gates"]))
        self.assertFalse(doc["approvedBy"] or doc["candidateSha"])

    def test_missing_or_pending_media_gate_never_approves(self):
        self.assertEqual(checker.decide(self.complete(), SHA, "0.13.0"), [])
        for gate_id in EXTRA:
            doc = self.complete()
            doc["gates"] = [g for g in doc["gates"] if g["id"] != gate_id]
            self.assertTrue(checker.decide(doc, SHA, "0.13.0"), gate_id)
            doc = self.complete()
            next(g for g in doc["gates"] if g["id"] == gate_id)["status"] = "PENDING"
            self.assertTrue(checker.decide(doc, SHA, "0.13.0"), gate_id)

    def test_v0127_attestation_cannot_approve_v0130(self):
        doc = self.complete()
        doc["version"] = "0.12.7"
        self.assertTrue(checker.decide(doc, SHA, "0.13.0"))
        doc = self.complete()
        doc["gates"] = [g for g in doc["gates"] if g["id"] in checker.V0127_REQUIRED]
        self.assertTrue(checker.decide(doc, SHA, "0.13.0"))

    def test_v0130_requires_the_four_ci_jobs(self):
        jobs = [{"name": name, "status": "completed", "conclusion": "success"} for name in checker.CI_JOBS]
        run = {"headSha": SHA, "status": "completed", "conclusion": "success", "jobs": jobs}
        with patch.object(checker.subprocess, "check_output", side_effect=lambda *a, **k: json.dumps(run)):
            self.assertTrue(checker.gh_verify("Verit-lab/ramuvi", SHA, "123", "0.13.0"))
            run["jobs"].append({"name": "v0.12.2 — isolated Compose, Chromium and WebKit",
                                "status": "completed", "conclusion": "success"})
            self.assertEqual(checker.gh_verify("Verit-lab/ramuvi", SHA, "123", "0.13.0"), [])

    def test_check_template_cli(self):
        result = subprocess.run(["python3", str(SOURCE), "--attestation", str(TEMPLATE),
                                 "--expected-version", "0.13.0", "--check-template"],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()

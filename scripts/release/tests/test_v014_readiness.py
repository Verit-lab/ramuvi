"""v0.14 promotion must not reuse an older operational attestation."""
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("ramuvi_readiness_v014", ROOT / "scripts/release/v011-readiness.py")
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
SHA = "e" * 40
TEMPLATE = ROOT / "docs/v0.14/RELEASE_ACCEPTANCE_TEMPLATE.json"


class V014ReadinessTests(unittest.TestCase):
    def test_template_preserves_old_and_new_gates_pending(self):
        doc = json.loads(TEMPLATE.read_text())
        self.assertEqual(doc["decision"], "NO-GO")
        self.assertTrue(set(checker.V0137_REQUIRED) < set(checker.V0140_REQUIRED))
        self.assertEqual(set(checker.V0140_REQUIRED), {g["id"] for g in doc["gates"]})
        self.assertTrue(all(g["status"] == "PENDING" for g in doc["gates"]))
        self.assertTrue(checker.decide(doc, SHA, "0.14.0"))

    def test_each_v014_specific_gate_is_mandatory(self):
        doc = json.loads(TEMPLATE.read_text())
        doc.update(candidateSha=SHA, decision="GO", approvedBy="synthetic", approvedAt="2026-12-09")
        for gate in doc["gates"]:
            gate.update(status="PASS", evidenceRef="synthetic-only", verifiedBy="synthetic", verifiedAt="2026-12-09")
        self.assertEqual(checker.decide(doc, SHA, "0.14.0"), [])
        for gate in doc["gates"]:
            if gate["id"] not in checker.V0137_REQUIRED:
                gate["status"] = "PENDING"
                self.assertTrue(checker.decide(doc, SHA, "0.14.0"), gate["id"])
                gate["status"] = "PASS"
        doc["gates"] = [gate for gate in doc["gates"] if gate["id"] in checker.V0137_REQUIRED]
        self.assertTrue(checker.decide(doc, SHA, "0.14.0"))

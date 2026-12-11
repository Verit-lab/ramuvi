"""Tests for the NON-NORMATIVE ADR-0106 shadow evaluator (never a release signal)."""
import copy
import hashlib
import tempfile
import importlib.util
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "scripts" / "release" / "shadow-gate.py"
spec = importlib.util.spec_from_file_location("shadow_gate", SOURCE)
sg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sg)

SHA = "2798e311df4d7f0e55bae92941c73653b7dfb9b9"
NOW = datetime(2026, 12, 10, 18, 0, tzinfo=timezone.utc)
CTX = {"candidate": SHA, "version": "0.14.0", "now": NOW, "fingerprint": "fp-ok",
       "intendedFlags": {"APP_SESSION_TEAMS_ENABLED": False, "APP_STUDENT_OIDC_ENABLED": True}}
FIXTURE = tempfile.TemporaryDirectory()
EVIDENCE_ROOT = Path(FIXTURE.name)
(EVIDENCE_ROOT / "log").write_text("synthetic test evidence")
CTX.update(evidenceRoot=EVIDENCE_ROOT, ancestor=lambda old, new: True)
GOOD = {"gateId": "g", "result": "PASS", "sha": SHA, "evidenceRef": "log", "evidenceSha256": hashlib.sha256(b"synthetic test evidence").hexdigest(), "verifiedBy": "QA",
        "verifiedAt": "2026-12-10T12:00:00Z", "skipped": 0, "dependencyFingerprint": "fp-ok",
        "flags": {"APP_SESSION_TEAMS_ENABLED": False, "APP_STUDENT_OIDC_ENABLED": True}}


def ev(**kw):
    e = copy.deepcopy(GOOD)
    e.update(kw)
    return e


class FakeCurrent:
    def __init__(self, problems):
        self.problems = problems

    def decide(self, *_a, **_k):
        return list(self.problems)


class GateRules(unittest.TestCase):
    def check(self, mode, e, expected, reason=None):
        r = sg.evaluate_gate({"id": "g", "mode": mode}, e, CTX)
        self.assertEqual(r["effective"], expected, r)
        if reason:
            self.assertTrue(any(reason in x for x in r["reasons"]), r)

    def test_positive_exact(self):
        self.check("A", ev(), "PASS")

    def test_missing_evidence(self):
        self.check("A", None, "PENDING", "ausente")

    def test_sha_mismatch_recurrent(self):
        self.check("A", ev(sha="0" * 40), "PARTIAL", "SHA incompatível")

    def test_sha_mismatch_impact_without_reuse(self):
        self.check("I", ev(sha="0" * 40), "PARTIAL", "sem justificativa")

    def test_reuse_without_pass(self):
        self.check("I", ev(sha="0" * 40, reuseOf={"originalResult": "PARTIAL", "diffReviewedBy": "x", "impactFree": True}),
                   "PARTIAL", "sem PASS comprovado")

    def test_reuse_without_diff_review(self):
        self.check("I", ev(sha="0" * 40, reuseOf={"originalResult": "PASS"}), "PARTIAL", "revisão do diff")

    def test_reuse_valid_impact_gate(self):
        self.check("I", ev(sha="0" * 40, reuseOf={"originalResult": "PASS", "diffReviewedBy": "x", "impactFree": True, "originalEvidence": {**GOOD, "sha": "0"*40}}), "PASS")

    def test_expired(self):
        self.check("A", ev(verifiedAt="2026-11-01T00:00:00Z"), "PARTIAL", "expirada")

    def test_skipped_tests(self):
        self.check("A", ev(skipped=3), "PARTIAL", "ignorado")

    def test_skips_justified(self):
        self.check("A", ev(skipped=3, skipsJustified="flag OFF em produção"), "PASS")

    def test_dependency_change(self):
        self.check("A", ev(dependencyFingerprint="other"), "PARTIAL", "dependências")

    def test_divergent_flags(self):
        self.check("A", ev(flags={"APP_SESSION_TEAMS_ENABLED": True}), "PARTIAL", "APP_SESSION_TEAMS_ENABLED")

    def test_incomplete_approval(self):
        self.check("A", ev(verifiedBy=""), "PARTIAL", "aprovação incompleta")

    def test_declared_fail_stays_fail(self):
        self.check("A", ev(result="FAIL"), "FAIL")

    def test_historical_route_needs_named_decision(self):
        self.check("H", ev(result="PENDING", routeDecision="UNSUPPORTED"), "PENDING", "decisão nomeada")

    def test_historical_route_with_decision(self):
        self.check("H", ev(result="PENDING", routeDecision="UNSUPPORTED", decidedBy="owner", decidedAt="2026-12-10"),
                   "NOT_APPLICABLE_BY_DECISION")


class GapRules(unittest.TestCase):
    """Gaps found in the 10/12 review of the shadow evaluator."""

    def check(self, mode, e, expected, reason=None, ctx=CTX):
        r = sg.evaluate_gate({"id": "g", "mode": mode}, e, ctx)
        self.assertEqual(r["effective"], expected, r)
        if reason:
            self.assertTrue(any(reason in x for x in r["reasons"]), r)

    def test_malformed_verified_at_does_not_bypass_expiry(self):
        self.check("A", ev(verifiedAt="ontem"), "PARTIAL", "verifiedAt inválido")

    def test_future_verified_at_rejected(self):
        self.check("A", ev(verifiedAt="2027-01-01T00:00:00Z"), "PARTIAL", "futuro")

    def test_missing_fingerprint_rejected_for_recurrent_and_impact(self):
        e = ev()
        del e["dependencyFingerprint"]
        self.check("A", e, "PARTIAL", "impressão digital")
        self.check("I", e, "PARTIAL", "impressão digital")

    def test_missing_intended_flag_is_divergence(self):
        self.check("A", ev(flags={"APP_SESSION_TEAMS_ENABLED": False}), "PARTIAL", "APP_STUDENT_OIDC_ENABLED")

    def test_non_numeric_skipped_does_not_crash(self):
        self.check("A", ev(skipped="muitos"), "PARTIAL", "inválida")

    def test_impact_free_must_be_true_boolean(self):
        self.check("I", ev(sha="0" * 40, reuseOf={"originalResult": "PASS", "diffReviewedBy": "x", "impactFree": "sim"}),
                   "PARTIAL", "revisão do diff")

    def test_reuse_requires_full_sha(self):
        self.check("I", ev(sha="abc", reuseOf={"originalResult": "PASS", "diffReviewedBy": "x", "impactFree": True}),
                   "PARTIAL", "SHA de origem")

    def test_reuse_requires_ancestor(self):
        ctx = dict(CTX, ancestor=lambda old, new: False)
        self.check("I", ev(sha="0" * 40, reuseOf={"originalResult": "PASS", "diffReviewedBy": "x", "impactFree": True}),
                   "PARTIAL", "ancestral", ctx=ctx)

    def test_unsupported_route_with_pass_is_contradictory(self):
        self.check("H", ev(routeDecision="UNSUPPORTED", decidedBy="owner", decidedAt="2026-12-10"),
                   "PARTIAL", "contraditório")

    def test_unsupported_route_needs_valid_decision_date(self):
        self.check("H", ev(result="PENDING", routeDecision="UNSUPPORTED", decidedBy="owner", decidedAt="amanhã"),
                   "PENDING", "decisão nomeada")

    def test_invalid_mode_fails_closed(self):
        self.check("X", ev(), "FAIL", "modo inválido")


class IndependentAudit(unittest.TestCase):
    def test_absent_flags(self):
        e = ev()
        del e["flags"]
        self.assertNotEqual(sg.evaluate_gate({"id":"g","mode":"I"},e,CTX)["effective"],"PASS")

    def test_nonexistent_evidence(self):
        self.assertNotEqual(sg.evaluate_gate({"id":"g","mode":"I"},ev(evidenceRef="missing"),CTX)["effective"],"PASS")

    def test_hash_mismatch(self):
        self.assertNotEqual(sg.evaluate_gate({"id":"g","mode":"A"},ev(evidenceSha256="0"*64),CTX)["effective"],"PASS")

    def test_absolute_and_traversal_refs(self):
        for ref in (str(EVIDENCE_ROOT/"log"), "../log"):
            self.assertFalse(sg.evidence_verified(ev(evidenceRef=ref),CTX))

    def test_fractional_or_boolean_skip(self):
        for skipped in (0.5, True, "0", None):
            self.assertNotEqual(sg.evaluate_gate({"id":"g","mode":"I"},ev(skipped=skipped),CTX)["effective"],"PASS")

    def test_reuse_without_original_evidence(self):
        self.assertNotEqual(sg.evaluate_gate({"id":"g","mode":"I"},ev(sha="0"*40,reuseOf={"originalResult":"PASS","diffReviewedBy":"QA","impactFree":True}),CTX)["effective"],"PASS")

    def test_failed_route_not_exempted(self):
        e=ev(result="FAIL",routeDecision="UNSUPPORTED",decidedBy="owner",decidedAt="2026-12-10")
        self.assertEqual(sg.evaluate_gate({"id":"g","mode":"H"},e,CTX)["effective"],"FAIL")

    def test_future_route_decision(self):
        e=ev(result="PENDING",routeDecision="UNSUPPORTED",decidedBy="owner",decidedAt="2027-01-01")
        self.assertNotEqual(sg.evaluate_gate({"id":"g","mode":"H"},e,CTX)["effective"],"NOT_APPLICABLE_BY_DECISION")


class CatalogIntegrity(unittest.TestCase):
    def test_real_catalog_preserves_66_ids_and_12_families(self):
        path = ROOT / "docs" / "release" / "GATE_CATALOG_PROPOSAL.json"
        catalog = json.loads(path.read_text(encoding="utf-8"))
        gates = catalog["gates"]
        self.assertEqual(len(gates), 66)
        self.assertEqual(len({g["id"] for g in gates}), 66)
        self.assertEqual({g["control"] for g in gates}, sg.CONTROLS)
        self.assertEqual(sorted(g["mode"] for g in gates).count("A"), 21)
        self.assertEqual(sorted(g["mode"] for g in gates).count("I"), 41)
        self.assertEqual(sorted(g["mode"] for g in gates).count("H"), 4)

    def test_real_catalog_matches_normative_v014_set(self):
        gate = importlib.util.spec_from_file_location("v011", ROOT / "scripts" / "release" / "v011-readiness.py")
        mod = importlib.util.module_from_spec(gate)
        gate.loader.exec_module(mod)
        catalog = json.loads((ROOT / "docs" / "release" / "GATE_CATALOG_PROPOSAL.json").read_text(encoding="utf-8"))
        self.assertEqual(sg.validate_catalog(catalog, tuple(mod.required_for_version("0.14.0"))), [])

    def test_dropped_or_renamed_gate_detected(self):
        catalog = {"gates": [{"id": "a", "mode": "A", "control": "G01"}, {"id": "zz", "mode": "I", "control": "G02"}]}
        problems = sg.validate_catalog(catalog, ("a", "b"))
        self.assertTrue(any("ausentes" in p and "b" in p for p in problems))
        self.assertTrue(any("fora do conjunto" in p and "zz" in p for p in problems))

    def test_duplicate_and_invalid_control_detected(self):
        catalog = {"gates": [{"id": "a", "mode": "A", "control": "G01"}, {"id": "a", "mode": "A", "control": "G13"}]}
        problems = sg.validate_catalog(catalog)
        self.assertTrue(any("duplicados" in p for p in problems))
        self.assertTrue(any("controle inválido" in p for p in problems))


class Aggregate(unittest.TestCase):
    catalog = {"gates": [{"id": "a", "mode": "A", "control": "G01"}, {"id": "b", "mode": "I", "control": "G02"}]}

    def test_never_authorizes(self):
        evidence = {"records": [ev(gateId="a"), ev(gateId="b")]}
        out = sg.evaluate(self.catalog, evidence, {"decision": "GO", "gates": []}, CTX, FakeCurrent([]))
        self.assertTrue(out["shadowEligible"])
        self.assertIs(out["authorizes"], False)

    def test_publish_before_checks_blocked(self):
        evidence = {"records": [ev(gateId="a")]}
        out = sg.evaluate(self.catalog, evidence, {"decision": "GO", "gates": []}, CTX, FakeCurrent([]))
        self.assertTrue(any("BLOQUEIO" in f for f in out["findings"]))

    def test_shadow_more_permissive_is_flagged(self):
        evidence = {"records": [ev(gateId="a"), ev(gateId="b")]}
        out = sg.evaluate(self.catalog, evidence, {"decision": "NO-GO", "gates": []}, CTX, FakeCurrent(["x"]))
        self.assertTrue(any("DIVERGÊNCIA" in f for f in out["findings"]))

    def test_current_pass_not_sustained(self):
        evidence = {"records": [ev(gateId="a", sha="0" * 40), ev(gateId="b")]}
        att = {"decision": "NO-GO", "gates": [{"id": "a", "status": "PASS"}]}
        out = sg.evaluate(self.catalog, evidence, att, CTX, FakeCurrent(["x"]))
        self.assertTrue(any(f.startswith("a:") for f in out["findings"]))

    def test_duplicate_evidence_blocks(self):
        evidence = {"records": [ev(gateId="a"), ev(gateId="a"), ev(gateId="b")]}
        out = sg.evaluate(self.catalog, evidence, {"decision": "NO-GO", "gates": []}, CTX, FakeCurrent([]))
        self.assertFalse(out["shadowEligible"])
        self.assertEqual(next(r for r in out["rows"] if r["id"] == "a")["effective"], "FAIL")

    def test_unknown_evidence_blocks(self):
        evidence = {"records": [ev(gateId="a"), ev(gateId="b"), ev(gateId="fantasma")]}
        out = sg.evaluate(self.catalog, evidence, {"decision": "NO-GO", "gates": []}, CTX, FakeCurrent([]))
        self.assertFalse(out["shadowEligible"])
        self.assertTrue(any("fantasma" in f for f in out["findings"]))

    def test_catalog_diverging_from_normative_set_blocks(self):
        class Current(FakeCurrent):
            def required_for_version(self, _v):
                return ("a", "b", "c")
        evidence = {"records": [ev(gateId="a"), ev(gateId="b")]}
        out = sg.evaluate(self.catalog, evidence, {"decision": "NO-GO", "gates": []}, CTX, Current([]))
        self.assertFalse(out["shadowEligible"])

    def test_current_gate_crash_is_not_eligible(self):
        class Broken:
            def decide(self, *_a, **_k):
                raise RuntimeError("boom")
        evidence = {"records": [ev(gateId="a"), ev(gateId="b")]}
        out = sg.evaluate(self.catalog, evidence, {"decision": "NO-GO", "gates": []}, CTX, Broken())
        self.assertFalse(out["currentGateEligible"])
        self.assertIs(out["authorizes"], False)


if __name__ == "__main__":
    unittest.main()

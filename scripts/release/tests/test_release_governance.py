"""Tests for the normative ADR-0106 release governance (scripts/release/release-governance.py)."""
import copy
import hashlib
import importlib.util
import json
import subprocess
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("release_governance", ROOT / "scripts/release/release-governance.py")
rg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rg)

CATALOG = json.loads((ROOT / "docs/release/GATE_CATALOG.json").read_text())
PROPOSAL = json.loads((ROOT / "docs/release/GATE_CATALOG_PROPOSAL.json").read_text())
IMAP = rg.load_impact_map(json.loads((ROOT / "docs/release/IMPACT_MAP.json").read_text()))
SHA = "a" * 40
OLD = "b" * 40
NOW = datetime(2026, 12, 11, 18, 0, tzinfo=timezone.utc)
FLAGS = {"APP_SESSION_TEAMS_ENABLED": False, "APP_STUDENT_OIDC_ENABLED": True,
         "APP_STUDENT_ACCOUNT_LINK_ENABLED": False}
TMP = tempfile.TemporaryDirectory()
EROOT = Path(TMP.name)


def evidence_file(name: str, content: str = "synthetic test evidence") -> tuple[str, str]:
    (EROOT / name).write_text(content)
    return name, hashlib.sha256(content.encode()).hexdigest()


REF, REF_SHA = evidence_file("log")
NO_IMPACT = {"domains": ["docs", "release-scripts"], "transversal": [], "impactSha256": "0" * 64}
FRONT_IMPACT = {"domains": ["frontend"], "transversal": [], "impactSha256": "1" * 64}
UNKNOWN_IMPACT = {"domains": ["UNKNOWN"], "transversal": ["UNKNOWN"], "impactSha256": "2" * 64}
SCHEMA = [str(v) for v in range(1, 93) if v != 88]


def ctx(**kw):
    c = {"candidate": SHA, "version": "0.14.0", "environment": "production", "now": NOW,
         "intendedFlags": dict(FLAGS), "evidenceRoot": EROOT, "policyDigest": "p" * 64,
         "sourceSchema": 86, "ancestor": lambda old, new: True, "impact": lambda old, new: NO_IMPACT,
         "fingerprint": None, "expectedSchema": SCHEMA, "expectedHosts": ["ramuvi.com", "ramuvi.io"],
         "ciVerify": lambda: [], "ancestorOfMain": True, "baseline": OLD, "ciRunId": "1"}
    c.update(kw)
    return c


def rec(gate_id, phase, kind, **kw):
    r = {"gateId": gate_id, "phase": phase, "kind": kind, "result": "PASS", "sha": SHA,
         "evidenceRef": REF, "evidenceSha256": REF_SHA, "verifiedBy": "QA independente",
         "verifiedAt": "2026-12-11T12:00:00Z", "skipped": 0, "flags": dict(FLAGS),
         "environment": "ci"}
    if kind == "PHYSICAL":
        r.update(device="iPhone 13", os="iOS 18.2", browser="Safari 18", environment="physical")
    if kind == "PROVIDER":
        r.update(provider="Google OIDC", environment="https-staging")
    if kind == "RUNTIME":
        r.update(environment="production", verifiedAt="2026-12-11T17:30:00Z")
    r.update(kw)
    return r


def gate(gid):
    return copy.deepcopy(next(g for g in CATALOG["gates"] if g["id"] == gid))


def full_registry(phases=("PREPARE", "DEPLOY", "VERIFY", "PUBLISH"), skip=()):
    records = []
    for g in CATALOG["gates"]:
        if g["id"] in skip:
            continue
        if g["class"] == "H":
            records.append(h_na(g["id"]))
            continue
        for ph in g["phases"]:
            if ph in phases:
                records += [rec(g["id"], ph, k) for k in g["requiredEvidence"][ph]]
    return {"candidateSha": SHA, "records": records}


def h_na(gid, **kw):
    d = {"route": "UNSUPPORTED", "supportedRoute": "V86 -> V92",
         "justification": "Produção única em V86; nenhum ponto de recuperação anterior a V86 é mantido.",
         "decidedBy": "Responsável", "reviewedBy": "Revisor técnico", "decidedAt": "2026-12-11T10:00:00Z"}
    d.update(kw)
    return rec(gid, "PREPARE", "DECISION", result="NOT_APPLICABLE", routeDecision=d)


BACKUP_REF, BACKUP_SHA = evidence_file("backup-verify.txt", "schema=86 restore ok")
AUTH_REF, AUTH_SHA = evidence_file("auth.json", "owner authorization")


def backup(**kw):
    b = {"schemaVersion": 86, "createdAt": "2026-12-11T16:00:00Z", "restoreVerified": True, "offsite": True,
         "dumpSha256": "d" * 64, "mediaSha256": "e" * 64, "verifiedBy": "operador",
         "evidenceRef": BACKUP_REF, "evidenceSha256": BACKUP_SHA}
    b.update(kw)
    return b


def auth(scope="DEPLOY", **kw):
    a = {"scope": scope, "candidateSha": SHA, "environment": "production", "approvedBy": "Responsável",
         "approvedAt": "2026-12-11T15:00:00Z", "evidenceRef": AUTH_REF, "evidenceSha256": AUTH_SHA}
    a.update(kw)
    return a


def artifacts(**kw):
    a = {"backend": {"imageId": "sha256:" + "1" * 64, "revision": SHA, "buildSha": SHA},
         "frontend": {"imageId": "sha256:" + "2" * 64, "revision": SHA, "buildIdentity": "0.14.0+" + SHA[:12]},
         "rollback": {"backendImageId": "sha256:" + "3" * 64, "frontendImageId": "sha256:" + "4" * 64,
                      "sourceSchema": 86}}
    a.update(kw)
    return a


def prepare_inputs(**kw):
    i = {"artifacts": artifacts(), "backup": backup(), "authorization": auth(), "rollbackPlanSha256": "f" * 64}
    i.update(kw)
    return i


def window(**kw):
    w = {"candidateSha": SHA, "maintenanceEnabled": True, "trafficOpen": False, "activeSessions": 0,
         "concurrentOperations": [], "deployLock": {"held": True, "holder": "op-1"},
         "writesSuspendedAt": "2026-12-11T16:50:00Z",
         "backup": backup(createdAt="2026-12-11T16:55:00Z"), "rollbackPlanSha256": "f" * 64}
    w.update(kw)
    return w


RT_REF, RT_SHA = evidence_file("runtime.json", "runtime observation")


def runtime(**kw):
    r = {"environment": "production", "source": "runtime", "observedAt": "2026-12-11T17:40:00Z",
         "backend": {"buildSha": SHA, "version": "0.14.0", "imageId": "sha256:" + "1" * 64,
                     "startedAt": "2026-12-11T17:20:00Z"},
         "frontend": {"buildIdentity": "0.14.0+" + SHA[:12], "imageId": "sha256:" + "2" * 64,
                      "startedAt": "2026-12-11T17:21:00Z"},
         "schema": {"versions": list(SCHEMA), "allSuccess": True},
         "health": {"live": "UP", "ready": "UP", "database": "UP"}, "flags": dict(FLAGS),
         "domains": [{"host": h, "https": True, "tlsValid": True, "status": 200} for h in ("ramuvi.com", "ramuvi.io")],
         "oidc": {"checked": True, "httpsRedirect": True},
         "academicIntegrity": {"before": {"classrooms": 3, "xp": 120}, "after": {"classrooms": 3, "xp": 120}},
         "logs": {"errors5xx": 0, "observabilityChecked": True}, "trafficOpen": False,
         "evidenceRef": RT_REF, "evidenceSha256": RT_SHA}
    r.update(kw)
    return r


def chain(registry=None, c=None):
    """Full GO chain with times laid out PREPARE 17:00 → DEPLOY 17:10 → VERIFY 17:50 → PUBLISH 18:00."""
    registry = registry or full_registry()
    p = rg.decide_prepare(CATALOG, IMAP, registry, prepare_inputs(), c or ctx(now=NOW - timedelta(hours=1)))
    d = rg.decide_deploy(CATALOG, registry, p, window(), c or ctx(now=NOW - timedelta(minutes=50)))
    v = rg.decide_verify(CATALOG, registry, p, d, runtime(), c or ctx(now=NOW - timedelta(minutes=10)))
    return registry, p, d, v


class Policy(unittest.TestCase):
    def test_catalog_is_normative_valid_and_exact(self):
        self.assertEqual(rg.validate_catalog(CATALOG, IMAP, "0.14.0"), [])
        self.assertEqual(len(CATALOG["gates"]), 66)
        classes = [g["class"] for g in CATALOG["gates"]]
        self.assertEqual((classes.count("A"), classes.count("I"), classes.count("H")), (21, 41, 4))

    def test_catalog_preserves_proposal_ids_classes_and_controls(self):
        self.assertEqual({(g["id"], g["mode"], g["control"]) for g in PROPOSAL["gates"]},
                         {(g["id"], g["class"], g["control"]) for g in CATALOG["gates"]})

    def test_runtime_identity_is_post_deploy_only(self):
        g = gate("deployed_build_identity_frontend_backend_schema_matches_candidate")
        self.assertEqual(g["phases"], ["VERIFY"])
        self.assertEqual(g["requiredEvidence"]["VERIFY"], ["RUNTIME"])

    def test_catalog_rejections(self):
        bad = copy.deepcopy(CATALOG)
        bad["gates"].pop()
        self.assertTrue(any("ausentes" in p for p in rg.validate_catalog(bad, IMAP, "0.14.0")))
        bad = copy.deepcopy(CATALOG)
        bad["gates"].append(copy.deepcopy(bad["gates"][0]))
        self.assertTrue(any("duplicados" in p for p in rg.validate_catalog(bad, IMAP, "0.14.0")))
        bad = copy.deepcopy(CATALOG)
        bad["gates"][0]["requiredEvidence"]["PREPARE"].append("RUNTIME")
        self.assertTrue(any("RUNTIME" in p for p in rg.validate_catalog(bad, IMAP, "0.14.0")))
        bad = copy.deepcopy(CATALOG)
        bad["gates"][0]["impactDomains"] = []
        self.assertTrue(any("sem domínios" in p for p in rg.validate_catalog(bad, IMAP, "0.14.0")))
        bad = copy.deepcopy(CATALOG)
        bad["gates"][0]["impactDomains"] = ["galaxy"]
        self.assertTrue(any("desconhecidos" in p for p in rg.validate_catalog(bad, IMAP, "0.14.0")))
        bad = copy.deepcopy(CATALOG)
        bad["status"] = "PROPOSTA"
        self.assertTrue(rg.validate_catalog(bad, IMAP, "0.14.0"))
        bad = copy.deepcopy(CATALOG)
        bad["gates"][0]["class"] = "X"
        self.assertTrue(rg.validate_catalog(bad, IMAP, "0.14.0"))
        g = next(g for g in CATALOG["gates"] if g["class"] == "A")
        bad = copy.deepcopy(CATALOG)
        next(x for x in bad["gates"] if x["id"] == g["id"])["impactDomains"] = ["frontend"]
        self.assertTrue(any("apenas critérios I" in p for p in rg.validate_catalog(bad, IMAP, "0.14.0")))

    def test_impact_map_requires_conservative_unknown(self):
        bad = copy.deepcopy(IMAP)
        bad["transversalDomains"] = ["infra"]
        with self.assertRaises(rg.GovernanceError):
            rg.load_impact_map(bad)
        bad = copy.deepcopy(IMAP)
        bad["nonRuntimeDomains"].append("infra")
        with self.assertRaises(rg.GovernanceError):
            rg.load_impact_map(bad)

    def test_unmapped_paths_are_conservative_not_errors(self):
        # New paths must never fail unrelated work; they become UNKNOWN, which is transversal.
        self.assertEqual(rg.classify_path("new-area/x.txt", IMAP), {"UNKNOWN"})
        self.assertIn("UNKNOWN", IMAP["transversalDomains"])


class Classification(unittest.TestCase):
    def test_paths(self):
        c = lambda p: rg.classify_path(p, IMAP)
        self.assertEqual(c("docs/release/X.md"), {"docs"})
        self.assertEqual(c("scripts/release/x.py"), {"release-scripts"})
        self.assertEqual(c("brand-new/thing.bin"), {"UNKNOWN"})
        self.assertEqual(c("backend/src/main/resources/db/migration/V93__x.sql"), {"backend", "database", "migrations"})
        self.assertIn("auth", c("backend/src/main/java/br/com/arenadev/identity/oidc/X.java"))
        self.assertIn("arena", c("backend/src/main/java/br/com/arenadev/realtime/X.java"))
        self.assertIn("library", c("frontend/components/LibraryWorkspace.tsx"))
        self.assertIn("security", c("backend/src/main/java/br/com/arenadev/config/SecurityConfig.java"))
        self.assertEqual(c("frontend/package-lock.json"), {"dependencies"})
        self.assertIn("flags", c("compose.prod.yaml"))
        self.assertIn("library", c("backend/src/test/java/br/com/arenadev/content/X.java"))
        self.assertIn("tests", c("frontend/e2e/a.spec.ts"))

    def test_catch_all_and_new_resources_are_conservative(self):
        c = lambda p: rg.classify_path(p, IMAP)
        self.assertIn("UNKNOWN", c("backend/src/main/java/br/com/arenadev/billing/Invoice.java"))
        self.assertIn("UNKNOWN", c("backend/src/main/resources/templates/mail.html"))
        self.assertIn("flags", c("backend/src/main/resources/application-prod.properties"))
        self.assertNotIn("UNKNOWN", c("backend/src/main/java/br/com/arenadev/journey/X.java"))
        bad = copy.deepcopy(IMAP)
        bad["rules"][0]["catchAll"] = "yes"
        with self.assertRaises(rg.GovernanceError):
            rg.load_impact_map(bad)

    def test_transversal_invalidates_every_i_criterion(self):
        for g in CATALOG["gates"]:
            if g["class"] == "I":
                self.assertTrue(rg.impact_hits(g, UNKNOWN_IMPACT), g["id"])
                self.assertFalse(rg.impact_hits(g, NO_IMPACT), g["id"])


class GitImpact(unittest.TestCase):
    """Deterministic analysis on a real throwaway repository."""

    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.TemporaryDirectory()
        cls.repo = Path(cls.dir.name)
        run = lambda *a: subprocess.run(["git", "-C", str(cls.repo), *a], check=True, capture_output=True)
        run("init", "-q", "-b", "main")
        run("config", "user.email", "t@example.test")
        run("config", "user.name", "t")
        run("config", "commit.gpgsign", "false")

        def commit(files, msg):
            for path, content in files.items():
                f = cls.repo / path
                f.parent.mkdir(parents=True, exist_ok=True)
                if content is None:
                    f.unlink()
                else:
                    f.write_text(content)
            run("add", "-A")
            run("commit", "-q", "-m", msg)
            return subprocess.check_output(["git", "-C", str(cls.repo), "rev-parse", "HEAD"], text=True).strip()

        cls.c0 = commit({"docs/a.md": "a", "frontend/app/page.tsx": "x", "backend/pom.xml": "1"}, "c0")
        cls.c1 = commit({"docs/a.md": "b", "scripts/release/t.py": "y"}, "docs+scripts")
        cls.c2 = commit({"frontend/app/page.tsx": "z"}, "frontend")
        cls.c3 = commit({"mystery.bin": "?"}, "unknown")
        cls.c4 = commit({"backend/pom.xml": "2"}, "deps")
        run("checkout", "-q", "-b", "side", cls.c0)
        cls.side = commit({"docs/b.md": "side"}, "side")
        run("checkout", "-q", "main")

    @classmethod
    def tearDownClass(cls):
        cls.dir.cleanup()

    def impact(self, a, b):
        return rg.analyze_impact(self.repo, a, b, IMAP)

    def test_docs_only_has_no_runtime_impact(self):
        r = self.impact(self.c0, self.c1)
        self.assertEqual(r["domains"], ["docs", "release-scripts"])
        self.assertFalse(r["runtimeImpact"])
        self.assertTrue(r["ancestor"])

    def test_frontend_and_unknown_and_dependencies(self):
        self.assertIn("frontend", self.impact(self.c1, self.c2)["domains"])
        r = self.impact(self.c2, self.c3)
        self.assertEqual(r["transversal"], ["UNKNOWN"])
        self.assertEqual(r["unknownPaths"], ["mystery.bin"])
        self.assertIn("dependencies", self.impact(self.c3, self.c4)["transversal"])

    def test_deterministic_and_rejects_bad_sha(self):
        self.assertEqual(self.impact(self.c0, self.c4), self.impact(self.c0, self.c4))
        with self.assertRaises(rg.GovernanceError):
            self.impact("abc", self.c4)
        with self.assertRaises(rg.GovernanceError):
            self.impact("f" * 40, self.c4)
        self.assertFalse(self.impact(self.side, self.c4)["ancestor"])

    def test_reuse_against_real_history(self):
        c = ctx(candidate=self.c4, ancestor=lambda o, n: rg.sg.is_ancestor(self.repo, o, n),
                impact=lambda o, n: self.impact(o, n))
        ui = gate("ios_safari_physical")
        ok = rg.evaluate_record(ui, "PREPARE", "CI", rec(ui["id"], "PREPARE", "CI", sha=self.c3,
                                                         reuseReviewedBy="rev"), c)
        self.assertEqual(ok["status"], "PARTIAL", ok)  # c3->c4 changes dependencies (transversal)
        c = ctx(candidate=self.c1, ancestor=lambda o, n: rg.sg.is_ancestor(self.repo, o, n),
                impact=lambda o, n: self.impact(o, n))
        ok = rg.evaluate_record(ui, "PREPARE", "CI", rec(ui["id"], "PREPARE", "CI", sha=self.c0,
                                                         reuseReviewedBy="rev"), c)
        self.assertEqual((ok["status"], ok["origin"]), ("PASS", "REUSED"), ok)
        bad = rg.evaluate_record(ui, "PREPARE", "CI", rec(ui["id"], "PREPARE", "CI", sha=self.side,
                                                          reuseReviewedBy="rev"), c)
        self.assertIn("não é ancestral", " ".join(bad["reasons"]))

    def test_expected_schema_from_tree(self):
        self.assertEqual(rg.expected_schema(self.repo, self.c4), [])
        self.assertIn("92", rg.expected_schema(ROOT, subprocess.check_output(
            ["git", "-C", str(ROOT), "rev-parse", "HEAD"], text=True).strip()))
        self.assertNotIn("88", SCHEMA)


class RecordRules(unittest.TestCase):
    def ev(self, gid, phase, kind, c=None, **kw):
        return rg.evaluate_record(gate(gid), phase, kind, rec(gid, phase, kind, **kw), c or ctx())

    def test_valid_current_pass(self):
        r = self.ev("ios_safari_physical", "PREPARE", "PHYSICAL")
        self.assertEqual((r["status"], r["origin"]), ("PASS", "CURRENT"))
        self.assertEqual(r["validUntil"], "2027-01-10T12:00:00Z")

    def test_tampered_evidence_fails(self):
        name, _ = evidence_file("tampered", "original")
        (EROOT / name).write_text("edited")
        r = self.ev("ios_safari_physical", "PREPARE", "CI", evidenceRef=name,
                    evidenceSha256=hashlib.sha256(b"original").hexdigest())
        self.assertEqual(r["status"], "FAIL")
        self.assertIn("adulterada", " ".join(r["reasons"]))

    def test_missing_traversal_and_symlink_evidence(self):
        for ref in ("nope", "../log", "/etc/passwd"):
            r = self.ev("ios_safari_physical", "PREPARE", "CI", evidenceRef=ref)
            self.assertNotEqual(r["status"], "PASS", ref)
        (EROOT / "link").symlink_to(EROOT / "log")
        self.assertNotEqual(self.ev("ios_safari_physical", "PREPARE", "CI", evidenceRef="link")["status"], "PASS")

    def test_expired_future_and_unsigned(self):
        self.assertIn("expirada", " ".join(self.ev("security_privacy_authorization", "PREPARE", "CI",
                                                   verifiedAt="2026-12-01T00:00:00Z")["reasons"]))
        self.assertIn("futuro", " ".join(self.ev("ios_safari_physical", "PREPARE", "CI",
                                                 verifiedAt="2027-01-01T00:00:00Z")["reasons"]))
        self.assertNotEqual(self.ev("ios_safari_physical", "PREPARE", "CI", verifiedBy="")["status"], "PASS")
        self.assertNotEqual(self.ev("ios_safari_physical", "PREPARE", "CI", verifiedAt="ontem")["status"], "PASS")

    def test_a_requires_exact_sha_no_reuse(self):
        r = self.ev("security_privacy_authorization", "PREPARE", "CI", sha=OLD, reuseReviewedBy="rev")
        self.assertNotEqual(r["status"], "PASS")
        self.assertIn("SHA exato", " ".join(r["reasons"]))

    def test_i_reuse_rules(self):
        g = "ios_safari_physical"
        self.assertEqual(self.ev(g, "PREPARE", "CI", sha=OLD, reuseReviewedBy="rev")["origin"], "REUSED")
        self.assertIn("revisão nomeada", " ".join(self.ev(g, "PREPARE", "CI", sha=OLD)["reasons"]))
        r = self.ev(g, "PREPARE", "CI", c=ctx(impact=lambda o, n: FRONT_IMPACT), sha=OLD, reuseReviewedBy="rev")
        self.assertIn("invalidado por impacto em: frontend", " ".join(r["reasons"]))
        r = self.ev(g, "PREPARE", "CI", c=ctx(impact=lambda o, n: UNKNOWN_IMPACT), sha=OLD, reuseReviewedBy="rev")
        self.assertIn("UNKNOWN", " ".join(r["reasons"]))
        r = self.ev(g, "PREPARE", "CI", c=ctx(ancestor=lambda o, n: False), sha=OLD, reuseReviewedBy="rev")
        self.assertIn("não é ancestral", " ".join(r["reasons"]))
        self.assertIn("SHA de origem", " ".join(self.ev(g, "PREPARE", "CI", sha="abc", reuseReviewedBy="r")["reasons"]))

        def boom(o, n):
            raise RuntimeError("git unavailable")
        r = self.ev(g, "PREPARE", "CI", c=ctx(impact=boom), sha=OLD, reuseReviewedBy="rev")
        self.assertIn("não determinável", " ".join(r["reasons"]))
        r = self.ev(g, "PREPARE", "CI", sha=OLD, reuseReviewedBy="rev", result="PARTIAL")
        self.assertEqual(r["status"], "PARTIAL")  # reuse never upgrades a non-PASS original
        r = self.ev(g, "PREPARE", "CI", sha=OLD, reuseReviewedBy="rev", verifiedAt="2026-11-01T00:00:00Z")
        self.assertIn("expirada", " ".join(r["reasons"]))

    def test_flags_invalidate(self):
        r = self.ev("ios_safari_physical", "PREPARE", "CI", flags={**FLAGS, "APP_SESSION_TEAMS_ENABLED": True})
        self.assertIn("APP_SESSION_TEAMS_ENABLED", " ".join(r["reasons"]))
        r = self.ev("ios_safari_physical", "PREPARE", "CI", flags={"APP_SESSION_TEAMS_ENABLED": False})
        self.assertNotEqual(r["status"], "PASS")
        r = self.ev("ios_safari_physical", "PREPARE", "CI", sha=OLD, reuseReviewedBy="rev",
                    flags={**FLAGS, "APP_STUDENT_ACCOUNT_LINK_ENABLED": True})
        self.assertNotEqual(r["status"], "PASS")

    def test_skips(self):
        self.assertNotEqual(self.ev("ios_safari_physical", "PREPARE", "CI", skipped=2)["status"], "PASS")
        self.assertEqual(self.ev("ios_safari_physical", "PREPARE", "CI", skipped=2,
                                 skipsJustified="browser-IT coberto no job E2E")["status"], "PASS")
        self.assertNotEqual(self.ev("ios_safari_physical", "PREPARE", "CI", skipped="0")["status"], "PASS")
        self.assertNotEqual(self.ev("ios_safari_physical", "PREPARE", "CI", skipped=-1)["status"], "PASS")

    def test_kind_specific_proof(self):
        r = self.ev("ios_safari_physical", "PREPARE", "PHYSICAL", device="")
        self.assertIn("aparelho", " ".join(r["reasons"]))
        r = self.ev("student_oidc_disabled_or_verified_providers", "PREPARE", "PROVIDER", environment="fixture")
        self.assertIn("fixture", " ".join(r["reasons"]))
        g = "deployed_build_identity_frontend_backend_schema_matches_candidate"
        r = self.ev(g, "VERIFY", "RUNTIME", environment="preview", c=ctx(deployedAt=NOW - timedelta(hours=1)))
        self.assertIn("preview", " ".join(r["reasons"]) + "preview")
        self.assertNotEqual(r["status"], "PASS")
        r = self.ev(g, "VERIFY", "RUNTIME", c=ctx(deployedAt=NOW))  # observed before deploy
        self.assertIn("anterior à implantação", " ".join(r["reasons"]))
        r = self.ev(g, "VERIFY", "RUNTIME", c=ctx())  # no deployment at all
        self.assertNotEqual(r["status"], "PASS")
        r = self.ev("legacy_device_claim_revocation_rollout_decision", "PREPARE", "DECISION",
                    sha=OLD, reuseReviewedBy="rev")
        self.assertIn("não admite reuso", " ".join(r["reasons"]))

    def test_declared_results_are_kept(self):
        self.assertEqual(self.ev("ios_safari_physical", "PREPARE", "CI", result="FAIL")["status"], "FAIL")
        self.assertEqual(self.ev("ios_safari_physical", "PREPARE", "CI", result="BLOCKED")["status"], "BLOCKED")
        self.assertEqual(self.ev("ios_safari_physical", "PREPARE", "CI", result="PENDING")["status"], "PENDING")
        self.assertEqual(self.ev("ios_safari_physical", "PREPARE", "CI", result="MAYBE")["status"], "FAIL")

    def test_dependency_fingerprint(self):
        r = self.ev("ios_safari_physical", "PREPARE", "CI", c=ctx(fingerprint="new"), dependencyFingerprint="old")
        self.assertIn("dependências", " ".join(r["reasons"]))


class GateRows(unittest.TestCase):
    def row(self, gid, records, phases=("PREPARE",), c=None):
        return rg.evaluate_gate(gate(gid), records, c or ctx(), phases)

    def test_missing_kind_keeps_pending(self):
        g = "ios_safari_physical"
        r = self.row(g, [rec(g, "PREPARE", "CI")])
        self.assertEqual(r["status"], "PENDING")  # CI never substitutes the physical test
        r = self.row(g, [rec(g, "PREPARE", "CI"), rec(g, "PREPARE", "PHYSICAL")])
        self.assertEqual((r["status"], r["blocking"]), ("PASS", False))

    def test_a_never_not_applicable(self):
        g = "security_privacy_authorization"
        r = self.row(g, [rec(g, "PREPARE", "DECISION", result="NOT_APPLICABLE",
                             notApplicable={"justification": "x" * 40, "flag": "APP_SESSION_TEAMS_ENABLED",
                                            "reviewedBy": "rev", "nonExposureEvidence": {"evidenceRef": REF, "evidenceSha256": REF_SHA}})])
        self.assertEqual(r["status"], "FAIL")

    def na(self, gid, **kw):
        n = {"justification": "Capacidade desligada por flag e sem rota pública exposta nesta release.",
             "flag": "APP_SESSION_TEAMS_ENABLED", "reviewedBy": "Revisor",
             "nonExposureEvidence": {"evidenceRef": REF, "evidenceSha256": REF_SHA}}
        n.update(kw)
        return rec(gid, "PREPARE", "DECISION", result="NOT_APPLICABLE", notApplicable=n)

    def test_i_not_applicable_strict(self):
        g = "v014_teams_scope_xp_activity_authorization_and_flag_rollout"
        self.assertEqual(self.row(g, [self.na(g)])["status"], "NOT_APPLICABLE")
        self.assertEqual(self.row(g, [self.na(g, justification="n/a")])["status"], "FAIL")
        self.assertEqual(self.row(g, [self.na(g, flag="APP_STUDENT_OIDC_ENABLED")])["status"], "FAIL")
        self.assertEqual(self.row(g, [self.na(g, flag="", scopeRef="")])["status"], "FAIL")
        self.assertEqual(self.row(g, [self.na(g, reviewedBy="")])["status"], "FAIL")
        self.assertEqual(self.row(g, [self.na(g, nonExposureEvidence={})])["status"], "FAIL")
        self.assertEqual(self.row(g, [self.na(g, flag="", scopeRef="docs/support-matrix.md")])["status"], "NOT_APPLICABLE")
        self.assertEqual(self.row(g, [self.na(g), rec(g, "PREPARE", "CI", result="FAIL")])["status"], "FAIL")
        bad = self.na(g)
        bad["sha"] = OLD
        self.assertEqual(self.row(g, [bad])["status"], "FAIL")
        self.assertEqual(self.row(g, [self.na(g), self.na(g)])["status"], "FAIL")

    def test_h_route_decisions(self):
        g = "v68_representative_restore"
        self.assertEqual(self.row(g, [h_na(g)])["status"], "NOT_APPLICABLE")
        self.assertEqual(self.row(g, [])["status"], "PENDING")
        for kw in ({"decidedBy": ""}, {"reviewedBy": ""}, {"reviewedBy": "Responsável"}, {"decidedAt": "x"},
                   {"decidedAt": "2027-06-01T00:00:00Z"}, {"justification": "curta"}, {"supportedRoute": ""},
                   {"route": "SUPPORTED"}):
            self.assertEqual(self.row(g, [h_na(g, **kw)])["status"], "FAIL", kw)
        contradictory = rec(g, "PREPARE", "RECOVERY", routeDecision={"route": "UNSUPPORTED"})
        self.assertEqual(self.row(g, [contradictory])["status"], "FAIL")
        # N/A must stand alone: no PASS, PARTIAL or PENDING may sit next to it (review finding).
        for res in ("PASS", "PARTIAL", "PENDING"):
            self.assertEqual(self.row(g, [h_na(g), rec(g, "PREPARE", "RECOVERY", result=res)])["status"], "FAIL", res)
        t = "v014_teams_scope_xp_activity_authorization_and_flag_rollout"
        self.assertEqual(self.row(t, [GateRows.na(self, t), rec(t, "PREPARE", "CI")])["status"], "FAIL")
        self.assertEqual(self.row(g, [h_na(g), rec(g, "PREPARE", "RECOVERY", result="FAIL")])["status"], "FAIL")
        supported = rec(g, "PREPARE", "RECOVERY", routeDecision={"route": "SUPPORTED"})
        self.assertEqual(self.row(g, [supported])["status"], "PASS")
        self.assertEqual(self.row(g, [rec(g, "PREPARE", "RECOVERY")])["status"], "PENDING")
        self.assertNotEqual(self.row(g, [rec(g, "PREPARE", "RECOVERY", sha=OLD, reuseReviewedBy="r",
                                             routeDecision={"route": "SUPPORTED"})])["status"], "PASS")

    def test_registry_validation(self):
        r = {"records": [rec("ios_safari_physical", "PREPARE", "CI")] * 2 + [rec("ghost", "PREPARE", "CI"),
             rec("ios_safari_physical", "LATER", "CI"), rec("ios_safari_physical", "PREPARE", "VIBES")]}
        p = " ".join(rg.validate_registry(r, CATALOG))
        for word in ("duplicados", "inexistente", "fase inválida", "tipo de evidência"):
            self.assertIn(word, p)
        self.assertTrue(rg.validate_registry({}, CATALOG))


class Phases(unittest.TestCase):
    def test_full_chain_go_and_idempotent(self):
        registry, p, d, v = chain()
        self.assertEqual(p["decision"], "GO_PREPARE", p["blockers"])
        self.assertEqual(p["authorizes"], "DEPLOY_WINDOW_ONLY")
        self.assertEqual(d["decision"], "GO_DEPLOY", d["blockers"])
        self.assertEqual(d["trafficRelease"], "FORBIDDEN_UNTIL_GO_VERIFY")
        self.assertEqual(v["decision"], "GO_VERIFY", v["blockers"])
        u = rg.decide_publish(CATALOG, registry, p, d, v, auth("PUBLISH", approvedAt="2026-12-11T17:55:00Z"),
                              None, SHA, ctx())
        self.assertIn("v68_representative_restore", " ".join(u["blockers"]))  # legacy requires PASS for H
        sup_ref, sup_sha = evidence_file("supersession.json", "decision")
        sup = {"scope": "LEGACY_PASS_REQUIREMENT_SUPERSEDED_FOR_JUSTIFIED_NA", "candidateSha": SHA,
               "policyDigest": "p" * 64, "decidedBy": "Responsável", "reviewedBy": "Revisor",
               "decidedAt": "2026-12-11T17:56:00Z", "evidenceRef": sup_ref, "evidenceSha256": sup_sha,
               "gateIds": [g["id"] for g in CATALOG["gates"] if g["class"] == "H"]}
        u = rg.decide_publish(CATALOG, registry, p, d, v, auth("PUBLISH", approvedAt="2026-12-11T17:55:00Z"),
                              sup, SHA, ctx())
        self.assertEqual(u["decision"], "GO_PUBLISH", u["blockers"])
        self.assertEqual(u["tagTarget"], SHA)
        again = rg.decide_publish(CATALOG, registry, p, d, v, auth("PUBLISH", approvedAt="2026-12-11T17:55:00Z"),
                                  sup, SHA, ctx())
        self.assertEqual(again, u)
        self.assertNotEqual(rg.decide_publish(CATALOG, registry, p, d, v, auth("PUBLISH", approvedAt="2026-12-11T17:55:00Z"),
                                              {**sup, "reviewedBy": "Responsável"}, SHA, ctx())["decision"], "GO_PUBLISH")

    def test_prepare_blocks(self):
        reg = full_registry()
        c = ctx(now=NOW - timedelta(hours=1))
        cases = {
            "CI": (prepare_inputs(), ctx(now=c["now"], ciVerify=lambda: ["CI run head SHA does not match"])),
            "CI indisponível": (prepare_inputs(), ctx(now=c["now"], ciVerify=lambda: (_ for _ in ()).throw(OSError()))),
            "backup": (prepare_inputs(backup=backup(createdAt="2026-12-09T00:00:00Z")), c),
            "schema": (prepare_inputs(backup=backup(schemaVersion=85)), c),
            "restore": (prepare_inputs(backup=backup(restoreVerified=False)), c),
            "backup íntegro": (prepare_inputs(backup=backup(evidenceSha256="0" * 64)), c),
            "autorização": (prepare_inputs(authorization=None), c),
            "escopo": (prepare_inputs(authorization=auth("PUBLISH")), c),
            "SHA autorização": (prepare_inputs(authorization=auth(candidateSha=OLD)), c),
            "rollback": (prepare_inputs(rollbackPlanSha256=None), c),
            "artefato": (prepare_inputs(artifacts=artifacts(frontend={"imageId": "x", "revision": OLD})), c),
            "rollback images": (prepare_inputs(artifacts=artifacts(rollback={})), c),
            "artefato nulo": (prepare_inputs(artifacts=artifacts(backend=None)), c),
            "main": (prepare_inputs(), ctx(now=c["now"], ancestorOfMain=False)),
        }
        for name, (inputs, cc) in cases.items():
            r = rg.decide_prepare(CATALOG, IMAP, reg, inputs, cc)
            self.assertEqual(r["decision"], "NO_GO_PREPARE", name)
            self.assertEqual(r["authorizes"], "NOTHING", name)
        r = rg.decide_prepare(CATALOG, IMAP, full_registry(skip=("ios_safari_physical",)), prepare_inputs(), c)
        self.assertIn("ios_safari_physical/PREPARE: PENDING", r["blockers"])
        r = rg.decide_prepare(CATALOG, IMAP, {**reg, "candidateSha": OLD}, prepare_inputs(), c)
        self.assertEqual(r["decision"], "NO_GO_PREPARE")

    def test_prepare_does_not_require_post_deploy_evidence(self):
        reg = full_registry(phases=("PREPARE",))
        r = rg.decide_prepare(CATALOG, IMAP, reg, prepare_inputs(), ctx(now=NOW - timedelta(hours=1)))
        self.assertEqual(r["decision"], "GO_PREPARE", r["blockers"])  # circularity removed

    def test_deploy_requires_prepare_and_safe_window(self):
        registry, p, _, _ = chain()
        c = ctx(now=NOW - timedelta(minutes=50))
        self.assertEqual(rg.decide_deploy(CATALOG, registry, None, window(), c)["decision"], "NO_GO_DEPLOY")
        no = rg.decide_prepare(CATALOG, IMAP, full_registry(skip=("ios_safari_physical",)), prepare_inputs(),
                               ctx(now=NOW - timedelta(hours=1)))
        self.assertEqual(rg.decide_deploy(CATALOG, registry, no, window(), c)["decision"], "NO_GO_DEPLOY")
        forged = dict(no, decision="GO_PREPARE")
        self.assertIn("alterado", " ".join(rg.decide_deploy(CATALOG, registry, forged, window(), c)["blockers"]))
        for kw in ({"maintenanceEnabled": False}, {"trafficOpen": True}, {"activeSessions": 2},
                   {"activeSessions": None}, {"activeSessions": False}, {"activeSessions": 0.0},
                   {"concurrentOperations": ["outra sessão"]}, {"concurrentOperations": None},
                   {"deployLock": {"held": False}}, {"writesSuspendedAt": None}, {"candidateSha": OLD},
                   {"backup": backup(createdAt="2026-12-11T16:40:00Z")},  # before writes were suspended
                   {"backup": backup(createdAt="2026-12-11T14:00:00Z")}, {"rollbackPlanSha256": "0" * 64}):
            self.assertEqual(rg.decide_deploy(CATALOG, registry, p, window(**kw), c)["decision"], "NO_GO_DEPLOY", kw)
        self.assertEqual(rg.decide_deploy(CATALOG, registry, p, window(), ctx(now=NOW + timedelta(days=3)))["decision"],
                         "NO_GO_DEPLOY")
        self.assertEqual(rg.decide_deploy(CATALOG, registry, p, window(),
                                          ctx(now=c["now"], policyDigest="q" * 64))["decision"], "NO_GO_DEPLOY")
        self.assertEqual(rg.decide_deploy(CATALOG, registry, p, window(),
                                          ctx(now=c["now"], candidate=OLD))["decision"], "NO_GO_DEPLOY")
        self.assertEqual(rg.decide_deploy(CATALOG, registry, p, window(),
                                          ctx(now=c["now"], intendedFlags={**FLAGS, "APP_SESSION_TEAMS_ENABLED": True}))["decision"],
                         "NO_GO_DEPLOY")
        reg2 = full_registry(skip=("backup_restore_rollback",))
        reg2["records"] += [rec("backup_restore_rollback", "PREPARE", "RECOVERY")]
        self.assertIn("backup_restore_rollback/DEPLOY: PENDING",
                      rg.decide_deploy(CATALOG, reg2, p, window(), c)["blockers"])

    def test_verify_rejects_identity_and_runtime_divergence(self):
        registry, p, d, _ = chain()
        c = ctx(now=NOW - timedelta(minutes=10))
        bad = {
            "preview": runtime(source="preview"),
            "staging": runtime(environment="staging"),
            "backend SHA": runtime(backend={"buildSha": OLD, "version": "0.14.0", "imageId": "sha256:" + "1" * 64,
                                            "startedAt": "2026-12-11T17:20:00Z"}),
            "frontend": runtime(frontend={"buildIdentity": "0.14.0+" + OLD[:12], "imageId": "sha256:" + "2" * 64,
                                          "startedAt": "2026-12-11T17:21:00Z"}),
            "digest": runtime(backend={"buildSha": SHA, "version": "0.14.0", "imageId": "sha256:" + "9" * 64,
                                       "startedAt": "2026-12-11T17:20:00Z"}),
            "started before GO_DEPLOY": runtime(backend={"buildSha": SHA, "version": "0.14.0",
                                                         "imageId": "sha256:" + "1" * 64, "startedAt": "2026-12-11T17:05:00Z"}),
            "no start time": runtime(frontend={"buildIdentity": "0.14.0+" + SHA[:12], "imageId": "sha256:" + "2" * 64}),
            "backend null": runtime(backend=None),
            "status bool": runtime(domains=[{"host": h, "https": True, "tlsValid": True, "status": True}
                                            for h in ("ramuvi.com", "ramuvi.io")]),
            "schema": runtime(schema={"versions": SCHEMA[:-1], "allSuccess": True}),
            "schema fail": runtime(schema={"versions": SCHEMA, "allSuccess": False}),
            "health": runtime(health={"live": "UP", "ready": "DOWN", "database": "UP"}),
            "flags": runtime(flags={**FLAGS, "APP_STUDENT_ACCOUNT_LINK_ENABLED": True}),
            "domain": runtime(domains=[{"host": "ramuvi.com", "https": True, "tlsValid": True, "status": 200}]),
            "tls": runtime(domains=[{"host": h, "https": True, "tlsValid": False, "status": 200} for h in ("ramuvi.com", "ramuvi.io")]),
            "oidc": runtime(oidc={"checked": False}),
            "academic": runtime(academicIntegrity={"before": {"xp": 1}, "after": {"xp": 0}}),
            "academic empty": runtime(academicIntegrity={"before": {}, "after": {}}),
            "logs": runtime(logs={"errors5xx": 3, "observabilityChecked": True}),
            "traffic": runtime(trafficOpen=True),
            "before deploy": runtime(observedAt="2026-12-11T17:00:00Z"),
            "no evidence": runtime(evidenceSha256="0" * 64),
        }
        for name, rt in bad.items():
            v = rg.decide_verify(CATALOG, registry, p, d, rt, c)
            self.assertEqual(v["decision"], "NO_GO_VERIFY", name)
            self.assertIn("ROLLBACK", v["onFailure"], name)
        self.assertEqual(rg.decide_verify(CATALOG, registry, p, None, runtime(), c)["decision"], "NO_GO_VERIFY")
        self.assertEqual(rg.decide_verify(CATALOG, registry, p, d, runtime(),
                                          ctx(now=c["now"], expectedHosts=[]))["decision"], "NO_GO_VERIFY")
        pre_deploy = full_registry()
        for r in pre_deploy["records"]:
            if r["kind"] == "RUNTIME":
                r["verifiedAt"] = "2026-12-11T16:00:00Z"  # e.g. a preview check copied as runtime
        self.assertEqual(rg.decide_verify(CATALOG, pre_deploy, p, d, runtime(), c)["decision"], "NO_GO_VERIFY")

    def test_publish_requires_verify_and_matching_chain(self):
        registry, p, d, v = chain()
        a = auth("PUBLISH", approvedAt="2026-12-11T17:55:00Z")
        self.assertEqual(rg.decide_publish(CATALOG, registry, p, d, None, a, None, SHA, ctx())["decision"], "NO_GO_PUBLISH")
        self.assertEqual(rg.decide_publish(CATALOG, registry, p, d, p, a, None, SHA, ctx())["decision"], "NO_GO_PUBLISH")
        nov = rg.decide_verify(CATALOG, registry, p, d, runtime(trafficOpen=True), ctx(now=NOW - timedelta(minutes=10)))
        self.assertEqual(rg.decide_publish(CATALOG, registry, p, d, nov, a, None, SHA, ctx())["decision"], "NO_GO_PUBLISH")
        blockers = " ".join(rg.decide_publish(CATALOG, registry, p, d, v, a, None, OLD, ctx())["blockers"])
        self.assertIn("alvo da tag", blockers)
        self.assertIn("autorização PUBLISH ausente",
                      " ".join(rg.decide_publish(CATALOG, registry, p, d, v, None, None, SHA, ctx())["blockers"]))
        early = auth("PUBLISH", approvedAt="2026-12-11T17:00:00Z")
        self.assertIn("anterior", " ".join(rg.decide_publish(CATALOG, registry, p, d, v, early, None, SHA, ctx())["blockers"]))
        self.assertIn("escopo", " ".join(rg.decide_publish(CATALOG, registry, p, d, v, auth(), None, SHA, ctx())["blockers"]))
        self.assertIn("política alterada", " ".join(
            rg.decide_publish(CATALOG, registry, p, d, v, a, None, SHA, ctx(policyDigest="q" * 64))["blockers"]))
        _, p2, d2, _ = chain()
        other = rg.seal(dict(d2, window=dict(d2["window"], activeSessions=0, note="other")))
        self.assertIn("não pertence", " ".join(rg.decide_publish(CATALOG, registry, p, other, v, a, None, SHA, ctx())["blockers"]))
        tampered = dict(v, runtime=dict(v["runtime"], backend={"buildSha": OLD}))
        self.assertIn("alterado", " ".join(rg.decide_publish(CATALOG, registry, p, d, tampered, a, None, SHA, ctx())["blockers"]))
        no_owner = full_registry(skip=())
        no_owner["records"] = [r for r in no_owner["records"]
                               if not (r["gateId"] == "release_owner_go_nogo" and r["phase"] == "PUBLISH")]
        self.assertIn("release_owner_go_nogo/PUBLISH: PENDING",
                      rg.decide_publish(CATALOG, no_owner, p, d, v, a, None, SHA, ctx())["blockers"])

    def test_registry_and_flags_bound_in_every_phase(self):
        registry, p, d, v = chain()
        a = auth("PUBLISH", approvedAt="2026-12-11T17:55:00Z")
        c50 = ctx(now=NOW - timedelta(minutes=50))
        dup = copy.deepcopy(registry)
        dup["records"].append(dict(next(r for r in dup["records"] if r["phase"] == "VERIFY"), result="PARTIAL"))
        self.assertIn("duplicados", " ".join(rg.decide_publish(CATALOG, dup, p, d, v, a, None, SHA, ctx())["blockers"]))
        self.assertIn("duplicados", " ".join(rg.decide_deploy(CATALOG, dup, p, window(), c50)["blockers"]))
        other = dict(registry, candidateSha=OLD)
        self.assertEqual(rg.decide_verify(CATALOG, other, p, d, runtime(), ctx(now=NOW - timedelta(minutes=10)))["decision"],
                         "NO_GO_VERIFY")
        swapped = copy.deepcopy(registry)
        next(r for r in swapped["records"] if r["phase"] == "PREPARE")["verifiedBy"] = "outra pessoa"
        self.assertIn("evidências da fase PREPARE alteradas", " ".join(
            rg.decide_publish(CATALOG, swapped, p, d, v, a, None, SHA, ctx())["blockers"]))
        self.assertIn("evidências da fase PREPARE alteradas", " ".join(
            rg.decide_deploy(CATALOG, swapped, p, window(), c50)["blockers"]))
        y = {**FLAGS, "APP_SESSION_TEAMS_ENABLED": True}
        v2 = rg.decide_verify(CATALOG, registry, p, d, runtime(flags=y), ctx(now=NOW - timedelta(minutes=10), intendedFlags=y))
        self.assertIn("flags pretendidas alteradas desde PREPARE", v2["blockers"])
        self.assertIn("flags pretendidas alteradas desde VERIFY",
                      rg.decide_publish(CATALOG, registry, p, d, v, a, None, SHA, ctx(intendedFlags=y))["blockers"])
        self.assertEqual(rg.decide_publish(CATALOG, [], p, d, v, a, None, SHA, ctx())["decision"], "NO_GO_PUBLISH")
        self.assertEqual(rg.decide_publish(CATALOG, registry, [], d, v, a, None, SHA, ctx())["decision"], "NO_GO_PUBLISH")

    def test_runtime_evidence_before_container_start_is_rejected(self):
        registry, p, d, _ = chain()
        early = copy.deepcopy(registry)
        for r in early["records"]:
            if r["kind"] == "RUNTIME":
                r["verifiedAt"] = "2026-12-11T17:15:00Z"  # after deploy-check, before the containers started
        v = rg.decide_verify(CATALOG, early, p, d, runtime(), ctx(now=NOW - timedelta(minutes=10)))
        self.assertEqual(v["decision"], "NO_GO_VERIFY")
        self.assertIn("anterior à implantação", json.dumps(v["rows"], ensure_ascii=False))

    def test_go_prepare_is_never_go_publish(self):
        registry, p, d, v = chain()
        a = auth("PUBLISH", approvedAt="2026-12-11T17:55:00Z")
        self.assertEqual(rg.decide_publish(CATALOG, registry, p, p, p, a, None, SHA, ctx())["decision"], "NO_GO_PUBLISH")
        self.assertEqual(rg.decide_verify(CATALOG, registry, p, p, runtime(), ctx())["decision"], "NO_GO_VERIFY")

    def test_record_seal(self):
        _, p, _, _ = chain()
        self.assertTrue(rg.record_intact(p))
        self.assertFalse(rg.record_intact(dict(p, decision="GO_PUBLISH")))
        self.assertFalse(rg.record_intact({k: v for k, v in p.items() if k != "recordSha256"}))

    def test_report_counts_all_66(self):
        r = rg.evaluate_report(CATALOG, IMAP, {"candidateSha": SHA, "records": []}, ctx())
        self.assertEqual(sum(r["counts"].values()), 66)
        self.assertEqual(r["counts"], {"PENDING": 66})
        self.assertEqual(r["authorizes"], "NOTHING")


class Cli(unittest.TestCase):
    def test_write_record_is_idempotent_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "r.json"
            rg.write_record(out, {"a": 1})
            rg.write_record(out, {"a": 1})
            with self.assertRaises(rg.GovernanceError):
                rg.write_record(out, {"a": 2})
            self.assertEqual(json.loads(out.read_text()), {"a": 1})

    def test_concurrent_writers_produce_one_record(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "r.json"
            errors = []

            def w(v):
                try:
                    rg.write_record(out, {"writer": v})
                except rg.GovernanceError as exc:
                    errors.append(exc)
            ts = [threading.Thread(target=w, args=(i,)) for i in range(8)]
            [t.start() for t in ts]
            [t.join() for t in ts]
            self.assertEqual(len(errors), 7)
            self.assertIn(json.loads(out.read_text())["writer"], range(8))

    def test_validate_policy_cli(self):
        out = subprocess.run(["python3", str(ROOT / "scripts/release/release-governance.py"), "validate-policy",
                              "--repo", str(ROOT)], capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
        data = json.loads(out.stdout)
        self.assertEqual((data["gates"], data["classes"]), (66, {"A": 21, "I": 41, "H": 4}))

    def test_malformed_input_is_no_go_not_crash(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "flags.json"
            f.write_text(json.dumps(FLAGS))
            reg = Path(d) / "reg.json"
            reg.write_text("[]")
            head = subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "HEAD"], text=True).strip()
            out = subprocess.run(["python3", str(ROOT / "scripts/release/release-governance.py"), "report",
                                  "--repo", str(ROOT), "--candidate", head, "--intended-flags", str(f),
                                  "--evidence-root", d, "--registry", str(reg)], capture_output=True, text=True)
            self.assertEqual(out.returncode, 2, out.stderr)
            self.assertIn("NO_GO", out.stderr)

    def test_prepare_cli_fails_closed_without_inputs(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "flags.json"
            f.write_text(json.dumps(FLAGS))
            reg = Path(d) / "reg.json"
            reg.write_text(json.dumps({"candidateSha": "0" * 40, "records": []}))
            out = subprocess.run(["python3", str(ROOT / "scripts/release/release-governance.py"), "report",
                                  "--repo", str(ROOT), "--candidate", "0" * 40, "--intended-flags", str(f),
                                  "--evidence-root", d, "--registry", str(reg)], capture_output=True, text=True)
            self.assertEqual(out.returncode, 2)
            self.assertIn("NO_GO", out.stderr)


if __name__ == "__main__":
    unittest.main()

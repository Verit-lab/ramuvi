#!/usr/bin/env python3
"""Normative ADR-0106 release governance (impact, PREPARE, DEPLOY, VERIFY, PUBLISH).

This tool decides; it never deploys, opens traffic, creates tags or publishes.
Every decision is fail-closed and written as a JSON record bound to the candidate
SHA, the policy digest, the environment and the artifact digests. A later phase
only accepts an intact record of the previous phase with the same bindings, so
GO_PREPARE can never be read as GO_PUBLISH and runtime identity can only be
proven after the deployment (VERIFY), which removes the pre/post circularity.

Exit codes: 0 = GO for the requested phase, 2 = NO_GO, 1 = usage/internal error.
Record integrity (recordSha256) detects edits; it is not a signature and does
not prove who produced a record. Evidence files are verified by SHA-256 under
an authorized root; that proves integrity, not the truth of their content.
"""
from __future__ import annotations

import argparse
import fnmatch
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _load(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


sg = _load("shadow_gate", "shadow-gate.py")          # evidence integrity, ancestry, parsing
legacy = _load("v011_readiness", "v011-readiness.py")  # normative ID set and exact-SHA CI check

STATUSES = ("PASS", "FAIL", "PARTIAL", "PENDING", "BLOCKED", "NOT_APPLICABLE")
RESOLVED = ("PASS", "NOT_APPLICABLE")
SEVERITY = ("FAIL", "BLOCKED", "PENDING", "PARTIAL", "PASS", "NOT_APPLICABLE")
CLASSES = ("A", "I", "H")
PHASES = ("PREPARE", "DEPLOY", "VERIFY", "PUBLISH")
KINDS = ("CI", "SYNTHETIC", "PHYSICAL", "PROVIDER", "RECOVERY", "REVIEW", "DECISION",
         "SCAN", "ARTIFACT", "OPERATIONS", "RUNTIME")
SHA_RE = re.compile(r"^[0-9a-f]{40}$")
HEX64 = re.compile(r"^[0-9a-f]{64}$")
IMAGE_RE = re.compile(r"^sha256:[0-9a-f]{64}$")
MAX_AGE = sg.MAX_AGE            # A 7d, I 30d, H 90d
CLOCK_SKEW = sg.CLOCK_SKEW
PREPARE_BACKUP_MAX_AGE = timedelta(hours=24)
DEPLOY_BACKUP_MAX_AGE = timedelta(hours=2)
PREPARE_RECORD_MAX_AGE = timedelta(hours=48)
AUTHORIZATION_MAX_AGE = timedelta(days=7)
MIN_JUSTIFICATION = 30
POLICY_FILES = ("docs/release/GATE_CATALOG.json", "docs/release/IMPACT_MAP.json",
                "scripts/release/release-governance.py", "scripts/release/shadow-gate.py",
                "scripts/release/v011-readiness.py")


class GovernanceError(Exception):
    """Input that cannot be evaluated; always results in NO_GO."""


# --------------------------------------------------------------------------- utils

def parse_time(value) -> datetime | None:
    return sg._parse(value) if value not in (None, "") else None


def iso(d: datetime) -> str:
    return d.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def canonical(obj) -> bytes:
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def digest(obj) -> str:
    return hashlib.sha256(canonical(obj)).hexdigest()


def seal(record: dict) -> dict:
    body = {k: v for k, v in record.items() if k != "recordSha256"}
    return {**body, "recordSha256": digest(body)}


def record_intact(record: dict) -> bool:
    body = {k: v for k, v in record.items() if k != "recordSha256"}
    return isinstance(record.get("recordSha256"), str) and record["recordSha256"] == digest(body)


def text(value) -> str:
    return str(value or "").strip()


def git(repo: Path, *args: str) -> str:
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True,
                                   stderr=subprocess.DEVNULL)


def commit_exists(repo: Path, sha: str) -> bool:
    return bool(SHA_RE.match(sha or "")) and subprocess.run(
        ["git", "-C", str(repo), "cat-file", "-e", f"{sha}^{{commit}}"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def policy_digest(repo: Path) -> str:
    h = hashlib.sha256()
    for rel in POLICY_FILES:
        h.update(rel.encode() + b"\0" + hashlib.sha256((repo / rel).read_bytes()).digest())
    return h.hexdigest()


def file_integrity(ref, expected, root) -> str:
    """'ok' | 'mismatch' (file present, different hash) | 'missing' | 'invalid' (unsafe/malformed)."""
    if not (root and isinstance(ref, str) and ref and isinstance(expected, str) and HEX64.match(expected)):
        return "invalid"
    if sg.evidence_verified({"evidenceRef": ref, "evidenceSha256": expected}, {"evidenceRoot": root}):
        return "ok"
    try:
        rootp = Path(root).resolve(strict=True)
        rel = Path(ref)
        if rel.is_absolute() or ".." in rel.parts:
            return "invalid"
        if any(rootp.joinpath(*rel.parts[:i]).is_symlink() for i in range(1, len(rel.parts) + 1)):
            return "invalid"
        path = (rootp / rel).resolve(strict=True)
        return "mismatch" if path.is_file() and path.is_relative_to(rootp) else "invalid"
    except (OSError, ValueError, RuntimeError):
        return "missing"


# ------------------------------------------------------------------ policy loading

def load_impact_map(data: dict) -> dict:
    rules = data.get("rules")
    if not isinstance(rules, list) or not rules:
        raise GovernanceError("mapa de impacto sem regras")
    for r in rules:
        if not (isinstance(r, dict) and text(r.get("pattern")) and isinstance(r.get("domains"), list)
                and r["domains"] and all(isinstance(d, str) and d for d in r["domains"])):
            raise GovernanceError(f"regra de impacto inválida: {r!r}")
        if "catchAll" in r and type(r["catchAll"]) is not bool:
            raise GovernanceError(f"catchAll deve ser booleano: {r!r}")
    for key in ("transversalDomains", "nonRuntimeDomains"):
        if not isinstance(data.get(key), list):
            raise GovernanceError(f"mapa de impacto sem {key}")
    if "UNKNOWN" not in data["transversalDomains"]:
        raise GovernanceError("UNKNOWN deve ser transversal (tratamento conservador)")
    if set(data["transversalDomains"]) & set(data["nonRuntimeDomains"]):
        raise GovernanceError("domínio não pode ser transversal e não-runtime")
    return data


def known_domains(imap: dict) -> set[str]:
    out = {"UNKNOWN", *imap["transversalDomains"], *imap["nonRuntimeDomains"]}
    for r in imap["rules"]:
        out.update(r["domains"])
    return out


def validate_catalog(catalog: dict, imap: dict, version: str) -> list[str]:
    problems: list[str] = []
    if catalog.get("status") != "NORMATIVE":
        problems.append("catálogo não está marcado como NORMATIVE")
    if catalog.get("version") != version:
        problems.append(f"catálogo é da versão {catalog.get('version')!r}, esperado {version}")
    gates = catalog.get("gates")
    if not isinstance(gates, list) or not gates:
        return problems + ["catálogo sem gates"]
    # Structural rules shared with the shadow evaluator (ids, controls, exact normative set).
    shadow_view = {"gates": [{**g, "mode": g.get("class")} for g in gates if isinstance(g, dict)]}
    problems += sg.validate_catalog(shadow_view, tuple(legacy.required_for_version(version)))
    domains = known_domains(imap)
    for g in gates:
        gid, cls = g.get("id"), g.get("class")
        phases, req = g.get("phases"), g.get("requiredEvidence")
        if cls not in CLASSES:
            problems.append(f"{gid}: classe inválida {cls!r}")
        if not (isinstance(phases, list) and phases and all(p in PHASES for p in phases)
                and len(set(phases)) == len(phases)):
            problems.append(f"{gid}: fases inválidas {phases!r}")
            continue
        if not isinstance(req, dict) or set(req) != set(phases):
            problems.append(f"{gid}: requiredEvidence deve cobrir exatamente as fases")
            continue
        for phase, kinds in req.items():
            if not (isinstance(kinds, list) and kinds and all(k in KINDS for k in kinds)
                    and len(set(kinds)) == len(kinds)):
                problems.append(f"{gid}/{phase}: tipos de evidência inválidos {kinds!r}")
            elif ("RUNTIME" in kinds) != (phase == "VERIFY"):
                problems.append(f"{gid}/{phase}: RUNTIME só existe, e é obrigatório, em VERIFY")
        dom = g.get("impactDomains")
        if cls == "I":
            if not (isinstance(dom, list) and dom):
                problems.append(f"{gid}: critério I sem domínios de impacto")
            elif set(dom) - domains:
                problems.append(f"{gid}: domínios desconhecidos {sorted(set(dom) - domains)}")
        elif dom:
            problems.append(f"{gid}: apenas critérios I declaram domínios de impacto")
    return problems


# ------------------------------------------------------------------ impact analysis

def classify_path(path: str, imap: dict) -> set[str]:
    out: set[str] = set()
    specific = False
    for r in imap["rules"]:
        if fnmatch.fnmatchcase(path, r["pattern"]):
            out.update(r["domains"])
            specific = specific or not r.get("catchAll", False)
    if not specific:
        out.add("UNKNOWN")  # no rule, or only a broad catch-all: treat as transversal
    return out


def analyze_impact(repo: Path, base: str, head: str, imap: dict) -> dict:
    """Deterministic impact between two commits. Renames count as delete + add (both paths)."""
    for sha in (base, head):
        if not commit_exists(repo, sha):
            raise GovernanceError(f"commit inexistente ou SHA incompleto: {sha!r}")
    raw = subprocess.check_output(["git", "-C", str(repo), "diff", "--no-renames", "--name-only",
                                   "-z", base, head], stderr=subprocess.DEVNULL)
    paths = sorted({p.decode("utf-8", "surrogateescape") for p in raw.split(b"\0") if p})
    files = [{"path": p, "domains": sorted(classify_path(p, imap))} for p in paths]
    domains = sorted({d for f in files for d in f["domains"]})
    transversal = sorted(set(domains) & set(imap["transversalDomains"]))
    report = {"base": base, "head": head, "ancestor": sg.is_ancestor(repo, base, head),
              "fileCount": len(files), "files": files, "domains": domains,
              "transversal": transversal,
              "unknownPaths": [f["path"] for f in files if "UNKNOWN" in f["domains"]],
              "runtimeImpact": bool(set(domains) - set(imap["nonRuntimeDomains"]))}
    report["impactSha256"] = digest(report)
    return report


def impact_hits(gate: dict, impact: dict) -> list[str]:
    """Domains that invalidate reuse for this criterion (transversal hits everything)."""
    hits = set(impact["transversal"]) | (set(gate.get("impactDomains") or []) & set(impact["domains"]))
    return sorted(hits)


# ---------------------------------------------------------------- evidence rules

def validate_registry(registry: dict, catalog: dict) -> list[str]:
    problems: list[str] = []
    records = registry.get("records")
    if not isinstance(records, list):
        return ["registro de evidências sem lista 'records'"]
    known = {g["id"] for g in catalog["gates"]}
    seen: dict[tuple, int] = {}
    for r in records:
        if not isinstance(r, dict):
            problems.append("registro de evidência não é objeto")
            continue
        key = (r.get("gateId"), r.get("phase"), r.get("kind"))
        seen[key] = seen.get(key, 0) + 1
        if r.get("gateId") not in known:
            problems.append(f"evidência para critério inexistente: {r.get('gateId')!r}")
        if r.get("phase") not in PHASES:
            problems.append(f"{r.get('gateId')}: fase inválida {r.get('phase')!r}")
        if r.get("kind") not in KINDS:
            problems.append(f"{r.get('gateId')}: tipo de evidência inválido {r.get('kind')!r}")
        if r.get("result") not in STATUSES:
            problems.append(f"{r.get('gateId')}: resultado inválido {r.get('result')!r}")
    for key, n in seen.items():
        if n > 1:
            problems.append(f"registros duplicados para {key[0]}/{key[1]}/{key[2]}")
    return problems


def _common_checks(ev: dict, gate: dict, ctx: dict, reasons: list[str]) -> str | None:
    """Checks shared by PASS and N/A decisions. Returns 'mismatch' when tampering is detected."""
    integrity = file_integrity(ev.get("evidenceRef"), ev.get("evidenceSha256"), ctx["evidenceRoot"])
    if integrity == "mismatch":
        reasons.append("evidência adulterada: SHA-256 divergente")
    elif integrity != "ok":
        reasons.append(f"evidência sem arquivo íntegro sob a raiz autorizada ({integrity})")
    if not text(ev.get("verifiedBy")):
        reasons.append("verificador ausente (verifiedBy)")
    when = parse_time(ev.get("verifiedAt"))
    if when is None:
        reasons.append("verifiedAt ausente ou inválido")
    elif when - ctx["now"] > CLOCK_SKEW:
        reasons.append("verifiedAt no futuro")
    elif ctx["now"] - when > MAX_AGE[gate["class"]]:
        reasons.append(f"evidência expirada ({(ctx['now'] - when).days}d > {MAX_AGE[gate['class']].days}d)")
    flags = ev.get("flags")
    if not isinstance(flags, dict):
        reasons.append("flags ausentes")
    else:
        bad = sorted(k for k, v in ctx["intendedFlags"].items()
                     if type(flags.get(k)) is not bool or flags.get(k) is not v)
        if bad:
            reasons.append("flags divergentes da configuração pretendida: " + ",".join(bad))
    return integrity


def evaluate_not_applicable(gate: dict, ev: dict, ctx: dict) -> dict:
    reasons: list[str] = []
    cls = gate["class"]
    if cls == "A":
        return {"status": "FAIL", "reasons": ["critério recorrente (A) não admite NOT_APPLICABLE"]}
    _common_checks(ev, gate, ctx, reasons)
    if ev.get("sha") != ctx["candidate"]:
        reasons.append("decisão de não aplicabilidade não vinculada ao SHA da candidata")
    if cls == "H":
        rd = ev.get("routeDecision")
        if not isinstance(rd, dict) or rd.get("route") != "UNSUPPORTED":
            reasons.append("H não aplicável exige routeDecision.route=UNSUPPORTED")
            rd = rd if isinstance(rd, dict) else {}
        decider, reviewer = text(rd.get("decidedBy")), text(rd.get("reviewedBy"))
        if not decider or not reviewer:
            reasons.append("decisão de rota sem responsável e revisor nomeados")
        elif decider == reviewer:
            reasons.append("decisão de rota exige revisor distinto do responsável")
        decided = parse_time(rd.get("decidedAt"))
        if decided is None or decided - ctx["now"] > CLOCK_SKEW:
            reasons.append("decisão de rota sem data válida")
        if len(text(rd.get("justification"))) < MIN_JUSTIFICATION:
            reasons.append("decisão de rota sem fundamentação objetiva")
        if not text(rd.get("supportedRoute")):
            reasons.append("decisão de rota não declara a rota suportada")
    else:
        na = ev.get("notApplicable")
        na = na if isinstance(na, dict) else {}
        if len(text(na.get("justification"))) < MIN_JUSTIFICATION:
            reasons.append("N/A sem justificativa objetiva")
        flag, scope = text(na.get("flag")), text(na.get("scopeRef"))
        if flag:
            if ctx["intendedFlags"].get(flag) is not False:
                reasons.append(f"N/A por flag exige {flag}=false na configuração pretendida")
        elif not scope:
            reasons.append("N/A sem referência a flag ou matriz de suporte")
        nx = na.get("nonExposureEvidence")
        nx = nx if isinstance(nx, dict) else {}
        if file_integrity(nx.get("evidenceRef"), nx.get("evidenceSha256"), ctx["evidenceRoot"]) != "ok":
            reasons.append("N/A sem verificação íntegra de não exposição")
        if not text(na.get("reviewedBy")):
            reasons.append("N/A sem revisor nomeado")
    status = "NOT_APPLICABLE" if not reasons else "FAIL"
    return {"status": status, "reasons": reasons}


def evaluate_record(gate: dict, phase: str, kind: str, ev: dict | None, ctx: dict) -> dict:
    base = {"kind": kind, "origin": None, "sha": None, "evidenceRef": None, "verifiedAt": None}
    if not ev:
        return {**base, "status": "PENDING", "reasons": [f"evidência {kind} ausente"]}
    base.update(sha=ev.get("sha"), evidenceRef=ev.get("evidenceRef"), verifiedAt=ev.get("verifiedAt"),
                evidenceSha256=ev.get("evidenceSha256"), verifiedBy=ev.get("verifiedBy"))
    declared = ev.get("result")
    reasons: list[str] = []
    if declared not in STATUSES or declared == "NOT_APPLICABLE":
        return {**base, "status": "FAIL", "reasons": [f"resultado inválido para {kind}: {declared!r}"]}
    integrity = _common_checks(ev, gate, ctx, reasons)
    if declared != "PASS":
        reasons.insert(0, f"resultado declarado {declared}")
    skipped = ev.get("skipped", 0)
    if type(skipped) is not int or skipped < 0:
        reasons.append("contagem de testes ignorados inválida")
    elif skipped and not text(ev.get("skipsJustified")):
        reasons.append(f"{skipped} teste(s) ignorado(s) sem justificativa")
    env = text(ev.get("environment"))
    if kind == "RUNTIME":
        if env != ctx["environment"]:
            reasons.append(f"RUNTIME observado em {env or '?'}, não em {ctx['environment']}")
        when = parse_time(ev.get("verifiedAt"))
        deployed = ctx.get("deployedAt")
        if deployed is None or when is None or when < deployed:
            reasons.append("RUNTIME anterior à implantação (preview ou pré-deploy não comprova runtime)")
    if kind == "PHYSICAL" and not (text(ev.get("device")) and text(ev.get("os")) and text(ev.get("browser"))):
        reasons.append("teste físico sem aparelho, SO e navegador identificados")
    if kind == "PROVIDER" and (not text(ev.get("provider")) or env in ("fixture", "mock", "ci")):
        reasons.append("provedor real não identificado (fixture não comprova provedor)")
    origin = "CURRENT"
    sha = ev.get("sha")
    if sha != ctx["candidate"]:
        if gate["class"] != "I":
            reasons.append(f"critério {gate['class']} exige evidência no SHA exato da candidata")
        elif kind in ("RUNTIME", "DECISION"):
            reasons.append(f"{kind} não admite reuso entre SHAs")
        elif not (isinstance(sha, str) and SHA_RE.match(sha)):
            reasons.append("reuso sem SHA de origem completo")
        elif not ctx["ancestor"](sha, ctx["candidate"]):
            reasons.append("reuso de SHA que não é ancestral da candidata")
        elif not text(ev.get("reuseReviewedBy")):
            reasons.append("reuso sem revisão nomeada")
        else:
            try:
                impact = ctx["impact"](sha, ctx["candidate"])
            except Exception as exc:  # fail closed
                reasons.append(f"impacto não determinável ({type(exc).__name__})")
            else:
                hits = impact_hits(gate, impact)
                base["reuse"] = {"fromSha": sha, "impactSha256": impact["impactSha256"],
                                 "changedDomains": impact["domains"], "invalidatingDomains": hits}
                if hits:
                    reasons.append("reuso invalidado por impacto em: " + ",".join(hits))
                else:
                    origin = "REUSED"
    fp = ev.get("dependencyFingerprint")
    if fp and ctx.get("fingerprint") and fp != ctx["fingerprint"]:
        reasons.append("dependências alteradas desde a evidência")
    if not reasons:
        when = parse_time(ev.get("verifiedAt"))
        return {**base, "status": "PASS", "origin": origin, "reasons": [],
                "validUntil": iso(when + MAX_AGE[gate["class"]])}
    if declared in ("FAIL", "BLOCKED") or integrity == "mismatch":
        status = "FAIL" if declared != "BLOCKED" or integrity == "mismatch" else "BLOCKED"
    elif declared == "PENDING":
        status = "PENDING"
    else:
        status = "PARTIAL"
    return {**base, "status": status, "origin": None, "reasons": reasons}


def worst(statuses) -> str:
    statuses = list(statuses)
    for s in SEVERITY:
        if s in statuses:
            return s
    return "PENDING"


def evaluate_gate(gate: dict, records: list[dict], ctx: dict, phases) -> dict:
    """Row for one criterion over the requested phases."""
    mine = [r for r in records if r.get("gateId") == gate["id"]]
    row = {"id": gate["id"], "class": gate["class"], "control": gate["control"],
           "phases": gate["phases"], "applicability": "APPLICABLE", "byPhase": {}, "reasons": []}
    # Any declared FAIL/BLOCKED is never hidden by N/A, reuse or route decisions.
    hard = [r for r in mine if r.get("result") in ("FAIL", "BLOCKED")]
    na = [r for r in mine if r.get("result") == "NOT_APPLICABLE"]
    if na and not hard:
        res = evaluate_not_applicable(gate, na[0], ctx)
        if len(na) > 1:
            res = {"status": "FAIL", "reasons": ["mais de uma decisão de não aplicabilidade"]}
        elif len(mine) > 1:
            res = {"status": "FAIL", "reasons": ["registro contraditório: N/A acompanhado de outros resultados"]}
        if res["status"] == "NOT_APPLICABLE":
            rd = na[0].get("routeDecision") or {}
            nd = na[0].get("notApplicable") or {}
            row.update(applicability="NOT_APPLICABLE", status="NOT_APPLICABLE",
                       justification=text(rd.get("justification") or nd.get("justification")),
                       decision={"evidenceRef": na[0].get("evidenceRef"),
                                 "evidenceSha256": na[0].get("evidenceSha256"),
                                 "decidedBy": rd.get("decidedBy") or na[0].get("verifiedBy"),
                                 "reviewedBy": rd.get("reviewedBy") or nd.get("reviewedBy")})
            row["blocking"] = False
            return row
        row["reasons"] += res["reasons"]
    if gate["class"] == "H":
        decision = next((r.get("routeDecision") for r in mine if isinstance(r.get("routeDecision"), dict)), None)
        if decision is None:
            row["reasons"].append("rota histórica sem decisão explícita (SUPPORTED/UNSUPPORTED)")
        elif decision.get("route") == "UNSUPPORTED" and any(r.get("result") == "PASS" for r in mine):
            hard = hard or [{"result": "FAIL"}]
            row["reasons"].append("registro contraditório: rota não suportada com resultado PASS")
        elif decision.get("route") == "UNSUPPORTED" and not na:
            row["reasons"].append("rota não suportada exige registro NOT_APPLICABLE, nunca PASS")
        elif decision.get("route") not in ("SUPPORTED", "UNSUPPORTED"):
            row["reasons"].append("decisão de rota inválida")
    for phase in phases:
        if phase not in gate["phases"]:
            continue
        ev_rows = []
        for kind in gate["requiredEvidence"][phase]:
            ev = next((r for r in mine if r.get("phase") == phase and r.get("kind") == kind
                       and r.get("result") != "NOT_APPLICABLE"), None)
            ev_rows.append(evaluate_record(gate, phase, kind, ev, ctx))
        row["byPhase"][phase] = {"status": worst(e["status"] for e in ev_rows), "evidence": ev_rows}
    statuses = [p["status"] for p in row["byPhase"].values()]
    if hard:
        statuses.append("FAIL" if any(r.get("result") == "FAIL" for r in hard) else "BLOCKED")
    if row["reasons"]:
        statuses.append("FAIL" if na else "PENDING")
    row["status"] = worst(statuses) if statuses else "PASS"
    row["blocking"] = row["status"] not in RESOLVED
    origins = {e.get("origin") for p in row["byPhase"].values() for e in p["evidence"] if e.get("origin")}
    row["origin"] = "REUSED" if "REUSED" in origins else ("CURRENT" if origins else None)
    return row


# --------------------------------------------------------------- phase decisions

def _check_ci(ctx: dict) -> list[str]:
    try:
        return list(ctx["ciVerify"]())
    except Exception as exc:  # external unavailability is never success
        return [f"verificação da CI indisponível ({type(exc).__name__})"]


def _check_artifacts(art: dict, ctx: dict) -> list[str]:
    problems = []
    if not isinstance(art, dict):
        return ["manifesto de artefatos ausente"]
    for svc in ("backend", "frontend"):
        a = art.get(svc)
        if not isinstance(a, dict):
            problems.append(f"artefato {svc} ausente")
            continue
        if not IMAGE_RE.match(str(a.get("imageId") or "")):
            problems.append(f"{svc}: imageId inválido (sha256:<64 hex>)")
        if a.get("revision") != ctx["candidate"]:
            problems.append(f"{svc}: revisão do artefato difere da candidata")
    be = art.get("backend") if isinstance(art.get("backend"), dict) else {}
    fe = art.get("frontend") if isinstance(art.get("frontend"), dict) else {}
    if be.get("buildSha") != ctx["candidate"]:
        problems.append("backend: buildSha difere da candidata")
    expected_fe = f"{ctx['version']}+{ctx['candidate'][:12]}"
    if fe.get("buildIdentity") != expected_fe:
        problems.append(f"frontend: identidade de build difere de {expected_fe}")
    rb = art.get("rollback")
    if not (isinstance(rb, dict) and all(IMAGE_RE.match(str(rb.get(k) or "")) for k in ("backendImageId", "frontendImageId"))
            and rb.get("sourceSchema") == ctx["sourceSchema"]):
        problems.append(f"artefatos de rollback ausentes ou não vinculados ao schema V{ctx['sourceSchema']}")
    return problems


def _check_backup(b: dict, ctx: dict, max_age: timedelta, not_before: datetime | None = None) -> list[str]:
    if not isinstance(b, dict):
        return ["evidência de backup ausente"]
    problems = []
    if b.get("schemaVersion") != ctx["sourceSchema"]:
        problems.append(f"backup no schema {b.get('schemaVersion')!r}, esperado V{ctx['sourceSchema']}")
    created = parse_time(b.get("createdAt"))
    if created is None or created - ctx["now"] > CLOCK_SKEW:
        problems.append("backup sem data de criação válida")
    elif ctx["now"] - created > max_age:
        problems.append("backup não é fresco para esta fase")
    elif not_before is not None and created < not_before:
        problems.append("backup anterior à suspensão de escritas da janela")
    if b.get("restoreVerified") is not True or b.get("offsite") is not True:
        problems.append("backup sem restauração verificada e cópia externa")
    for k in ("dumpSha256", "mediaSha256"):
        if not HEX64.match(str(b.get(k) or "")):
            problems.append(f"backup sem {k}")
    if not text(b.get("verifiedBy")):
        problems.append("backup sem verificador nomeado")
    if file_integrity(b.get("evidenceRef"), b.get("evidenceSha256"), ctx["evidenceRoot"]) != "ok":
        problems.append("verificação do backup sem arquivo íntegro")
    return problems


def _check_authorization(auth: dict, ctx: dict, scope: str, not_before: datetime | None = None) -> list[str]:
    if not isinstance(auth, dict):
        return [f"autorização {scope} ausente"]
    problems = []
    if auth.get("scope") != scope:
        problems.append(f"autorização com escopo {auth.get('scope')!r}, esperado {scope}")
    if auth.get("candidateSha") != ctx["candidate"]:
        problems.append("autorização não vinculada ao SHA da candidata")
    if auth.get("environment") != ctx["environment"]:
        problems.append("autorização não vinculada ao ambiente")
    if not text(auth.get("approvedBy")):
        problems.append("autorização sem responsável nomeado")
    when = parse_time(auth.get("approvedAt"))
    if when is None or when - ctx["now"] > CLOCK_SKEW:
        problems.append("autorização sem data válida")
    elif ctx["now"] - when > AUTHORIZATION_MAX_AGE:
        problems.append("autorização expirada")
    elif not_before is not None and when < not_before:
        problems.append("autorização anterior à fase que deveria considerar")
    if file_integrity(auth.get("evidenceRef"), auth.get("evidenceSha256"), ctx["evidenceRoot"]) != "ok":
        problems.append("autorização sem registro íntegro")
    return problems


def _chain(prev: dict | None, phase: str, expected_decision: str, ctx: dict) -> list[str]:
    if not isinstance(prev, dict):
        return [f"registro {phase} ausente"]
    problems = []
    if not record_intact(prev):
        problems.append(f"registro {phase} alterado (recordSha256 não confere)")
    if prev.get("phase") != phase or prev.get("decision") != expected_decision:
        problems.append(f"{phase} não autorizou ({prev.get('decision')!r}); {expected_decision} exigido")
    if prev.get("candidateSha") != ctx["candidate"]:
        problems.append(f"SHA alterado entre fases ({phase})")
    if prev.get("policyDigest") != ctx["policyDigest"]:
        problems.append(f"política alterada entre fases ({phase})")
    if prev.get("environment") != ctx["environment"]:
        problems.append(f"ambiente alterado entre fases ({phase})")
    if prev.get("version") != ctx["version"]:
        problems.append(f"versão alterada entre fases ({phase})")
    if prev.get("intendedFlagsSha256") != digest(ctx["intendedFlags"]):
        problems.append(f"flags pretendidas alteradas desde {phase}")
    when = parse_time(prev.get("generatedAt"))
    if when is None or when - ctx["now"] > CLOCK_SKEW:
        problems.append(f"registro {phase} com data inválida")
    return problems


def phase_evidence_digest(registry: dict, phase: str) -> str:
    recs = [r for r in registry.get("records", []) if isinstance(r, dict) and r.get("phase") == phase]
    return digest(sorted(recs, key=lambda r: (str(r.get("gateId")), str(r.get("kind")))))


def _registry_checks(catalog: dict, registry, ctx: dict, sealed: list[tuple[dict, str]]) -> list[str]:
    """Registry must be valid and bound to the candidate in every phase, and evidence of
    already-decided phases must be exactly what those phases evaluated."""
    if not isinstance(registry, dict):
        return ["registro de evidências inválido"]
    problems = validate_registry(registry, catalog)
    if registry.get("candidateSha") != ctx["candidate"]:
        problems.append("registro de evidências não vinculado à candidata")
    for record, phase in sealed:
        if isinstance(record, dict) and record.get("phaseEvidenceSha256") != phase_evidence_digest(registry, phase):
            problems.append(f"evidências da fase {phase} alteradas depois da decisão")
    return problems


def _rows(catalog: dict, registry: dict, ctx: dict, phases) -> list[dict]:
    return [evaluate_gate(g, registry.get("records", []), ctx, phases) for g in catalog["gates"]
            if set(g["phases"]) & set(phases)]


def _blockers_for(rows: list[dict], phases) -> list[str]:
    out = []
    for r in rows:
        if r["status"] in ("FAIL", "BLOCKED"):
            out.append(f"{r['id']}: {r['status']}")
            continue
        if r["applicability"] == "NOT_APPLICABLE":
            continue
        for ph in phases:
            p = r["byPhase"].get(ph)
            if p and p["status"] not in RESOLVED:
                out.append(f"{r['id']}/{ph}: {p['status']}")
        if r["reasons"] and r["status"] not in RESOLVED:
            out.append(f"{r['id']}: " + "; ".join(r["reasons"]))
    return out


def _base_record(phase: str, ctx: dict) -> dict:
    return {"tool": "release-governance", "phase": phase, "version": ctx["version"],
            "candidateSha": ctx["candidate"], "environment": ctx["environment"],
            "policy": "ADR-0106", "policyDigest": ctx["policyDigest"],
            "intendedFlagsSha256": digest(ctx["intendedFlags"]), "generatedAt": iso(ctx["now"])}


def _counts(rows: list[dict]) -> dict:
    c: dict[str, int] = {}
    for r in rows:
        c[r["status"]] = c.get(r["status"], 0) + 1
    return dict(sorted(c.items()))


def decide_prepare(catalog, imap, registry, inputs: dict, ctx: dict) -> dict:
    catalog_problems = validate_catalog(catalog, imap, ctx["version"])
    blockers = catalog_problems + (_registry_checks(catalog, registry, ctx, []) if not catalog_problems else [])
    if not isinstance(registry, dict):
        registry, catalog_problems = {}, catalog_problems or ["registro inválido"]
    blockers += _check_ci(ctx)
    blockers += _check_artifacts(inputs.get("artifacts"), ctx)
    blockers += _check_backup(inputs.get("backup"), ctx, PREPARE_BACKUP_MAX_AGE)
    blockers += _check_authorization(inputs.get("authorization"), ctx, "DEPLOY")
    if not HEX64.match(str(inputs.get("rollbackPlanSha256") or "")):
        blockers.append("plano de rollback ausente")
    if not ctx.get("ancestorOfMain", False):
        blockers.append("candidata não está contida na main")
    rows = _rows(catalog, registry, ctx, ("PREPARE",)) if not catalog_problems else []
    blockers += _blockers_for(rows, ("PREPARE",))
    rec = {**_base_record("PREPARE", ctx), "baselineSha": ctx.get("baseline"),
           "ciRunId": ctx.get("ciRunId"), "artifacts": inputs.get("artifacts"),
           "artifactsSha256": digest(inputs.get("artifacts")), "intendedFlags": ctx["intendedFlags"],
           "intendedFlagsSha256": digest(ctx["intendedFlags"]), "backup": inputs.get("backup"),
           "authorization": inputs.get("authorization"), "rollbackPlanSha256": inputs.get("rollbackPlanSha256"),
           "evidenceRegistrySha256": digest(registry), "impactFromBaseline": ctx.get("baselineImpact"),
           "expectedSchema": ctx.get("expectedSchema"), "rows": rows, "counts": _counts(rows),
           "phaseEvidenceSha256": phase_evidence_digest(registry, "PREPARE"),
           "blockers": blockers}
    rec["decision"] = "GO_PREPARE" if not blockers else "NO_GO_PREPARE"
    rec["authorizes"] = "DEPLOY_WINDOW_ONLY" if not blockers else "NOTHING"
    return seal(rec)


def decide_deploy(catalog, registry, prepare: dict, window: dict, ctx: dict) -> dict:
    blockers = _chain(prepare, "PREPARE", "GO_PREPARE", ctx)
    blockers += _registry_checks(catalog, registry, ctx, [(prepare, "PREPARE")])
    registry = registry if isinstance(registry, dict) else {}
    if isinstance(prepare, dict) and not blockers:
        when = parse_time(prepare.get("generatedAt"))
        if ctx["now"] - when > PREPARE_RECORD_MAX_AGE:
            blockers.append("GO_PREPARE expirado; repetir PREPARE")
    w = window if isinstance(window, dict) else {}
    if w.get("candidateSha") != ctx["candidate"]:
        blockers.append("janela não vinculada à candidata")
    if w.get("maintenanceEnabled") is not True:
        blockers.append("manutenção não ativada")
    if w.get("trafficOpen") is not False:
        blockers.append("tráfego público não está fechado")
    if type(w.get("activeSessions")) is not int or w["activeSessions"] != 0:
        blockers.append("há sessões ativas ou contagem ausente")
    if w.get("concurrentOperations") != []:
        blockers.append("operação concorrente declarada ou não verificada")
    lock = w.get("deployLock")
    if not (isinstance(lock, dict) and lock.get("held") is True and text(lock.get("holder"))):
        blockers.append("trava de implantação não obtida por esta operação")
    suspended = parse_time(w.get("writesSuspendedAt"))
    if suspended is None or suspended - ctx["now"] > CLOCK_SKEW:
        blockers.append("suspensão de escritas não comprovada")
    blockers += _check_backup(w.get("backup"), ctx, DEPLOY_BACKUP_MAX_AGE, suspended)
    if isinstance(prepare, dict) and w.get("rollbackPlanSha256") != prepare.get("rollbackPlanSha256"):
        blockers.append("plano de rollback difere do aprovado em PREPARE")
    rows = _rows(catalog, registry, ctx, ("DEPLOY",))
    blockers += _blockers_for(rows, ("DEPLOY",))
    rec = {**_base_record("DEPLOY", ctx), "prepareRecordSha256": (prepare or {}).get("recordSha256"),
           "artifactsSha256": (prepare or {}).get("artifactsSha256"), "window": w,
           "rows": [r for r in rows if "DEPLOY" in r["phases"]], "blockers": blockers,
           "phaseEvidenceSha256": phase_evidence_digest(registry, "DEPLOY"),
           "trafficRelease": "FORBIDDEN_UNTIL_GO_VERIFY"}
    rec["decision"] = "GO_DEPLOY" if not blockers else "NO_GO_DEPLOY"
    rec["authorizes"] = "RESTRICTED_DEPLOYMENT_WITHOUT_TRAFFIC" if not blockers else "NOTHING"
    return seal(rec)


def deployment_time(runtime, deploy) -> datetime | None:
    """Observed completion of the deployment: latest container start, after GO_DEPLOY."""
    rt = runtime if isinstance(runtime, dict) else {}
    starts = [parse_time((rt.get(s) or {}).get("startedAt")) if isinstance(rt.get(s), dict) else None
              for s in ("backend", "frontend")]
    go = parse_time((deploy or {}).get("generatedAt")) if isinstance(deploy, dict) else None
    if go is None or any(t is None for t in starts) or min(starts) < go:
        return None
    return max(starts)


def decide_verify(catalog, registry, prepare: dict, deploy: dict, runtime: dict, ctx: dict) -> dict:
    blockers = _chain(prepare, "PREPARE", "GO_PREPARE", ctx) + _chain(deploy, "DEPLOY", "GO_DEPLOY", ctx)
    blockers += _registry_checks(catalog, registry, ctx, [(prepare, "PREPARE"), (deploy, "DEPLOY")])
    registry = registry if isinstance(registry, dict) else {}
    prepare = prepare if isinstance(prepare, dict) else None
    if isinstance(deploy, dict) and isinstance(prepare, dict) and deploy.get("prepareRecordSha256") != prepare.get("recordSha256"):
        blockers.append("DEPLOY não pertence a este PREPARE")
    rt = runtime if isinstance(runtime, dict) else {}
    art = (prepare or {}).get("artifacts")
    art = art if isinstance(art, dict) else {}
    deployed_at = deployment_time(rt, deploy)
    if deployed_at is None:
        blockers.append("contêineres sem início comprovado posterior ao GO_DEPLOY")
    observed = parse_time(rt.get("observedAt"))
    if rt.get("environment") != ctx["environment"] or rt.get("source") != "runtime":
        blockers.append("observação não provém do runtime do ambiente alvo (preview não comprova)")
    if observed is None or deployed_at is None or observed < deployed_at or observed - ctx["now"] > CLOCK_SKEW:
        blockers.append("observação de runtime anterior à implantação ou sem data válida")
    be, fe = (rt.get(k) if isinstance(rt.get(k), dict) else {} for k in ("backend", "frontend"))
    if be.get("buildSha") != ctx["candidate"] or be.get("version") != ctx["version"]:
        blockers.append("identidade do backend em execução difere da candidata")
    if fe.get("buildIdentity") != f"{ctx['version']}+{ctx['candidate'][:12]}":
        blockers.append("identidade do frontend em execução difere da candidata")
    abe, afe = (art.get(k) if isinstance(art.get(k), dict) else {} for k in ("backend", "frontend"))
    if not abe.get("imageId") or be.get("imageId") != abe.get("imageId"):
        blockers.append("digest do backend em execução difere do aprovado")
    if not afe.get("imageId") or fe.get("imageId") != afe.get("imageId"):
        blockers.append("digest do frontend em execução difere do aprovado")
    schema = rt.get("schema") or {}
    if schema.get("versions") != ctx.get("expectedSchema") or schema.get("allSuccess") is not True:
        blockers.append("histórico Flyway em execução difere do esperado para a candidata")
    health = rt.get("health") or {}
    if not (health.get("live") == "UP" and health.get("ready") == "UP" and health.get("database") == "UP"):
        blockers.append("health live/ready/database não está UP")
    if rt.get("flags") != ctx["intendedFlags"]:
        blockers.append("flags efetivas diferem das pretendidas")
    hosts = {h.get("host"): h for h in rt.get("domains") or [] if isinstance(h, dict)}
    for host in ctx["expectedHosts"]:
        h = hosts.get(host)
        if not (h and h.get("https") is True and h.get("tlsValid") is True
                and type(h.get("status")) is int and 200 <= h["status"] < 400):
            blockers.append(f"domínio {host} sem HTTPS válido")
    if not ctx["expectedHosts"]:
        blockers.append("nenhum domínio esperado declarado")
    oidc = rt.get("oidc") or {}
    if oidc.get("checked") is not True or oidc.get("httpsRedirect") is not True:
        blockers.append("OIDC/HTTPS não verificado no runtime")
    acad = rt.get("academicIntegrity") or {}
    before, after = acad.get("before"), acad.get("after")
    if not (isinstance(before, dict) and before and before == after):
        blockers.append("integridade acadêmica não comprovada (contagens antes/depois)")
    logs = rt.get("logs") or {}
    if type(logs.get("errors5xx")) is not int or logs["errors5xx"] != 0 or logs.get("observabilityChecked") is not True:
        blockers.append("logs/observabilidade com erros ou não verificados")
    if rt.get("trafficOpen") is not False:
        blockers.append("tráfego aberto antes de GO_VERIFY")
    if file_integrity(rt.get("evidenceRef"), rt.get("evidenceSha256"), ctx["evidenceRoot"]) != "ok":
        blockers.append("observação de runtime sem arquivo íntegro")
    vctx = {**ctx, "deployedAt": deployed_at}
    rows = _rows(catalog, registry, vctx, ("VERIFY",))
    blockers += _blockers_for(rows, ("VERIFY",))
    rec = {**_base_record("VERIFY", ctx), "prepareRecordSha256": (prepare or {}).get("recordSha256"),
           "deployRecordSha256": (deploy or {}).get("recordSha256"), "runtime": rt,
           "deployedAt": iso(deployed_at) if deployed_at else None,
           "phaseEvidenceSha256": phase_evidence_digest(registry, "VERIFY"),
           "rows": [r for r in rows if "VERIFY" in r["phases"]], "blockers": blockers}
    ok = not blockers
    rec["decision"] = "GO_VERIFY" if ok else "NO_GO_VERIFY"
    rec["authorizes"] = "CONTROLLED_TRAFFIC_RELEASE" if ok else "NOTHING"
    rec["onFailure"] = None if ok else ("KEEP_MAINTENANCE_AND_APPLY_AUTHORIZED_ROLLBACK_PLAN"
                                        " (never run the previous binary on the new schema)")
    return seal(rec)


def decide_publish(catalog, registry, prepare, deploy, verify, auth, supersession, tag_target, ctx) -> dict:
    blockers = (_chain(prepare, "PREPARE", "GO_PREPARE", ctx) + _chain(deploy, "DEPLOY", "GO_DEPLOY", ctx)
                + _chain(verify, "VERIFY", "GO_VERIFY", ctx))
    blockers += _registry_checks(catalog, registry, ctx,
                                 [(prepare, "PREPARE"), (deploy, "DEPLOY"), (verify, "VERIFY")])
    registry = registry if isinstance(registry, dict) else {}
    prepare, deploy = (x if isinstance(x, dict) else None for x in (prepare, deploy))
    verify = verify if isinstance(verify, dict) else None
    if isinstance(verify, dict):
        if verify.get("deployRecordSha256") != (deploy or {}).get("recordSha256") or \
                verify.get("prepareRecordSha256") != (prepare or {}).get("recordSha256"):
            blockers.append("VERIFY não pertence a esta cadeia PREPARE/DEPLOY")
    if tag_target != ctx["candidate"]:
        blockers.append("alvo da tag difere do SHA implantado e verificado")
    rt = (verify or {}).get("runtime") if isinstance((verify or {}).get("runtime"), dict) else {}
    deployed_sha = rt.get("backend").get("buildSha") if isinstance(rt.get("backend"), dict) else None
    if deployed_sha != tag_target:
        blockers.append("SHA em execução não comprova o alvo da tag")
    blockers += _check_authorization(auth, ctx, "PUBLISH", parse_time((verify or {}).get("generatedAt")))
    vctx = {**ctx, "deployedAt": deployment_time((verify or {}).get("runtime"), deploy)}
    rows = _rows(catalog, registry, vctx, PHASES)
    blockers += _blockers_for(rows, PHASES)
    # Legacy compatibility: v011-readiness requires PASS for all 66 IDs. A justified
    # NOT_APPLICABLE is accepted only with an explicit, reviewed supersession decision.
    na_ids = sorted(r["id"] for r in rows if r["status"] == "NOT_APPLICABLE")
    if na_ids:
        s = supersession if isinstance(supersession, dict) else {}
        covered = set(s.get("gateIds") or [])
        ok = (s.get("scope") == "LEGACY_PASS_REQUIREMENT_SUPERSEDED_FOR_JUSTIFIED_NA"
              and s.get("candidateSha") == ctx["candidate"] and s.get("policyDigest") == ctx["policyDigest"]
              and text(s.get("decidedBy")) and text(s.get("reviewedBy"))
              and text(s.get("decidedBy")) != text(s.get("reviewedBy"))
              and parse_time(s.get("decidedAt")) is not None
              and file_integrity(s.get("evidenceRef"), s.get("evidenceSha256"), ctx["evidenceRoot"]) == "ok"
              and set(na_ids) <= covered)
        if not ok:
            blockers.append("gate legado exige PASS para " + ",".join(na_ids)
                            + "; falta decisão revisada de substituição para N/A justificado")
    rec = {**_base_record("PUBLISH", ctx), "prepareRecordSha256": (prepare or {}).get("recordSha256"),
           "deployRecordSha256": (deploy or {}).get("recordSha256"),
           "verifyRecordSha256": (verify or {}).get("recordSha256"), "tagTarget": tag_target,
           "authorization": auth, "rows": rows, "counts": _counts(rows), "blockers": blockers}
    rec["decision"] = "GO_PUBLISH" if not blockers else "NO_GO_PUBLISH"
    rec["authorizes"] = "TAG_AND_RELEASE_AT_TAG_TARGET" if not blockers else "NOTHING"
    return seal(rec)


def evaluate_report(catalog, imap, registry, ctx) -> dict:
    """Non-deciding reconciliation over all phases (for matrices)."""
    rows = _rows(catalog, registry, ctx, PHASES)
    rec = {**_base_record("REPORT", ctx), "decision": "REPORT_ONLY", "authorizes": "NOTHING",
           "catalogProblems": validate_catalog(catalog, imap, ctx["version"]),
           "registryProblems": validate_registry(registry, catalog),
           "impactFromBaseline": ctx.get("baselineImpact"), "rows": rows, "counts": _counts(rows)}
    return seal(rec)


# ------------------------------------------------------------------------- CLI

def expected_schema(repo: Path, sha: str) -> list[str]:
    names = git(repo, "ls-tree", "--name-only", sha, "backend/src/main/resources/db/migration/").split()
    versions = sorted({int(m.group(1)) for n in names if (m := re.search(r"/V(\d+)__[^/]+\.sql$", n))})
    return [str(v) for v in versions]


def read_json(path: Path | None):
    if path is None:
        return None
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_record(path: Path | None, record: dict) -> None:
    data = json.dumps(record, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    if path is None:
        sys.stdout.write(data)
        return
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        if Path(path).read_text(encoding="utf-8") != data:
            raise GovernanceError(f"registro já existe com conteúdo diferente: {path} (não sobrescrevo)")
        return  # idempotent re-run with identical inputs
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(data)


def build_ctx(a, repo: Path) -> dict:
    candidate = a.candidate
    if not commit_exists(repo, candidate):
        raise GovernanceError("candidata deve ser SHA completo existente")
    now = parse_time(a.now) if getattr(a, "now", None) else datetime.now(timezone.utc)
    if now is None:
        raise GovernanceError("--now inválido")
    imap = load_impact_map(read_json(repo / "docs/release/IMPACT_MAP.json"))
    flags = read_json(a.intended_flags)
    if not (isinstance(flags, dict) and flags and all(type(v) is bool for v in flags.values())):
        raise GovernanceError("flags pretendidas devem ser objeto não vazio de booleanos")
    ctx = {"candidate": candidate, "version": a.version, "environment": a.environment, "now": now,
           "intendedFlags": flags, "evidenceRoot": a.evidence_root,
           "policyDigest": policy_digest(repo), "sourceSchema": a.source_schema,
           "ancestor": lambda old, new: sg.is_ancestor(repo, old, new),
           "impact": lambda old, new: analyze_impact(repo, old, new, imap),
           "fingerprint": sg.dependency_fingerprint(repo, candidate),
           "expectedSchema": expected_schema(repo, candidate),
           "expectedHosts": list(a.expected_host or []), "imap": imap}
    if getattr(a, "baseline", None):
        ctx["baseline"] = a.baseline
        ctx["baselineImpact"] = {k: v for k, v in analyze_impact(repo, a.baseline, candidate, imap).items()
                                 if k != "files"}
    main_ref = getattr(a, "main_ref", None) or "origin/main"
    try:
        main_sha = git(repo, "rev-parse", "--verify", main_ref).strip()
        ctx["ancestorOfMain"] = sg.is_ancestor(repo, candidate, main_sha)
    except subprocess.CalledProcessError:
        ctx["ancestorOfMain"] = False
    run_id = getattr(a, "ci_run_id", None)
    ctx["ciRunId"] = run_id
    ctx["ciVerify"] = (lambda: legacy.gh_verify(a.github_repo, candidate, run_id, a.version)) if run_id \
        else (lambda: ["CI run ID ausente"])
    return ctx


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    v = sub.add_parser("validate-policy", help="valida catálogo normativo e mapa de impacto")
    v.add_argument("--repo", type=Path, default=Path("."))
    v.add_argument("--version", default="0.14.0")

    im = sub.add_parser("impact", help="análise determinística de impacto entre commits")
    im.add_argument("--repo", type=Path, default=Path("."))
    im.add_argument("--base", required=True)
    im.add_argument("--head", required=True)

    def common(sp, registry=True):
        sp.add_argument("--repo", type=Path, default=Path("."))
        sp.add_argument("--candidate", required=True)
        sp.add_argument("--version", default="0.14.0")
        sp.add_argument("--environment", default="production")
        sp.add_argument("--intended-flags", type=Path, required=True)
        sp.add_argument("--evidence-root", type=Path, required=True)
        sp.add_argument("--source-schema", type=int, default=86)
        sp.add_argument("--github-repo", default="Verit-lab/ramuvi")
        sp.add_argument("--main-ref", default="origin/main")
        sp.add_argument("--expected-host", action="append")
        sp.add_argument("--now")
        sp.add_argument("--output", type=Path)
        if registry:
            sp.add_argument("--registry", type=Path, required=True)

    rp = sub.add_parser("report", help="reconciliação sem decisão (todas as fases)")
    common(rp)
    rp.add_argument("--baseline")
    pp = sub.add_parser("prepare", help="decide GO_PREPARE/NO_GO_PREPARE")
    common(pp)
    pp.add_argument("--baseline", required=True)
    pp.add_argument("--ci-run-id", required=True)
    pp.add_argument("--artifacts", type=Path, required=True)
    pp.add_argument("--backup", type=Path, required=True)
    pp.add_argument("--authorization", type=Path, required=True)
    pp.add_argument("--rollback-plan", type=Path, required=True)
    dp = sub.add_parser("deploy-check", help="decide GO_DEPLOY/NO_GO_DEPLOY (não implanta)")
    common(dp)
    dp.add_argument("--prepare-record", type=Path, required=True)
    dp.add_argument("--window", type=Path, required=True)
    vp = sub.add_parser("verify", help="decide GO_VERIFY/NO_GO_VERIFY a partir do runtime real")
    common(vp)
    vp.add_argument("--prepare-record", type=Path, required=True)
    vp.add_argument("--deploy-record", type=Path, required=True)
    vp.add_argument("--runtime", type=Path, required=True)
    up = sub.add_parser("publish", help="decide GO_PUBLISH/NO_GO_PUBLISH (não cria tag)")
    common(up)
    up.add_argument("--prepare-record", type=Path, required=True)
    up.add_argument("--deploy-record", type=Path, required=True)
    up.add_argument("--verify-record", type=Path, required=True)
    up.add_argument("--authorization", type=Path, required=True)
    up.add_argument("--tag-target", required=True)
    up.add_argument("--legacy-supersession", type=Path)
    a = p.parse_args(argv)
    repo = a.repo.resolve()
    try:
        if a.cmd == "validate-policy":
            imap = load_impact_map(read_json(repo / "docs/release/IMPACT_MAP.json"))
            catalog = read_json(repo / "docs/release/GATE_CATALOG.json")
            problems = validate_catalog(catalog, imap, a.version)
            tracked = git(repo, "ls-files").splitlines()
            unknown = [f for f in tracked if "UNKNOWN" in classify_path(f, imap)]
            print(json.dumps({"valid": not problems, "problems": problems, "gates": len(catalog.get("gates", [])),
                              "classes": {c: sum(1 for g in catalog.get("gates", []) if g.get("class") == c) for c in CLASSES},
                              "policyDigest": policy_digest(repo), "trackedFiles": len(tracked),
                              "unmappedTrackedFiles": unknown}, ensure_ascii=False, indent=1))
            return 0 if not problems else 2
        if a.cmd == "impact":
            imap = load_impact_map(read_json(repo / "docs/release/IMPACT_MAP.json"))
            print(json.dumps(analyze_impact(repo, a.base, a.head, imap), ensure_ascii=False, indent=1))
            return 0
        ctx = build_ctx(a, repo)
        catalog = read_json(repo / "docs/release/GATE_CATALOG.json")
        registry = read_json(a.registry)
        if a.cmd == "report":
            rec = evaluate_report(catalog, ctx["imap"], registry, ctx)
        elif a.cmd == "prepare":
            inputs = {"artifacts": read_json(a.artifacts), "backup": read_json(a.backup),
                      "authorization": read_json(a.authorization),
                      "rollbackPlanSha256": hashlib.sha256(a.rollback_plan.read_bytes()).hexdigest()
                      if a.rollback_plan.is_file() and a.rollback_plan.stat().st_size else None}
            rec = decide_prepare(catalog, ctx["imap"], registry, inputs, ctx)
        elif a.cmd == "deploy-check":
            rec = decide_deploy(catalog, registry, read_json(a.prepare_record), read_json(a.window), ctx)
        elif a.cmd == "verify":
            rec = decide_verify(catalog, registry, read_json(a.prepare_record), read_json(a.deploy_record),
                                read_json(a.runtime), ctx)
        else:
            rec = decide_publish(catalog, registry, read_json(a.prepare_record), read_json(a.deploy_record),
                                 read_json(a.verify_record), read_json(a.authorization),
                                 read_json(a.legacy_supersession), a.tag_target, ctx)
        write_record(a.output, rec)
        decision = rec["decision"]
        print(f"{rec['phase']}: {decision} ({len(rec.get('blockers', []))} bloqueio(s))", file=sys.stderr)
        return 0 if decision.startswith("GO_") or decision == "REPORT_ONLY" else 2
    except (GovernanceError, OSError, ValueError, TypeError, AttributeError, KeyError,
            subprocess.CalledProcessError) as exc:  # malformed input is NO_GO, never a crash
        print(f"NO_GO: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())

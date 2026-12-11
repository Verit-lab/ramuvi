#!/usr/bin/env python3
"""Shadow evaluator for the ADR-0106 proposal (NON-NORMATIVE).

It never authorizes a release: `authorizes` is always False and the exit code is
informational. It evaluates per-gate evidence records against the exact candidate
and compares the outcome with the current gate (scripts/release/v011-readiness.py).
A divergence where the shadow would be MORE permissive than the current gate is
reported as a governance defect of the proposal, never used to release.

It is not wired into release-gate.sh and must not be until the policy is approved.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

RESULTS = {"PASS", "PARTIAL", "FAIL", "BLOCKED", "PENDING"}
MODES = {"A", "I", "H"}
CONTROLS = {f"G{i:02d}" for i in range(1, 13)}
SHA_RE = re.compile(r"^[0-9a-f]{40}$")
# Freshness by applicability mode (proposal parameters, not policy).
MAX_AGE = {"A": timedelta(days=7), "I": timedelta(days=30), "H": timedelta(days=90)}
CLOCK_SKEW = timedelta(minutes=5)
FINGERPRINT_FILES = ("frontend/package-lock.json", "backend/pom.xml",
                     "backend/Dockerfile", "frontend/Dockerfile", "compose.yaml")


def dependency_fingerprint(repo: Path, sha: str) -> str:
    h = hashlib.sha256()
    for f in FINGERPRINT_FILES:
        try:
            blob = subprocess.check_output(["git", "-C", str(repo), "show", f"{sha}:{f}"],
                                           stderr=subprocess.DEVNULL)
        except subprocess.CalledProcessError:
            blob = b"<absent>"
        h.update(f.encode() + b"\0" + hashlib.sha256(blob).digest())
    return h.hexdigest()


def is_ancestor(repo: Path, older: str, newer: str) -> bool:
    return subprocess.run(["git", "-C", str(repo), "merge-base", "--is-ancestor", older, newer],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def _parse(ts) -> datetime | None:
    try:
        d = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except (ValueError, AttributeError, TypeError):
        return None


def validate_catalog(catalog: dict, required: tuple[str, ...] | None = None) -> list[str]:
    """Structural integrity: unique ids, valid modes/controls and, when given, the exact
    normative id set (no gate may be added, dropped or renamed by the proposal)."""
    problems: list[str] = []
    gates = catalog.get("gates")
    if not isinstance(gates, list) or not gates:
        return ["catálogo sem gates"]
    ids = [g.get("id") for g in gates]
    dup = sorted({str(i) for i in ids if ids.count(i) > 1})
    if dup:
        problems.append("IDs duplicados no catálogo: " + ",".join(dup))
    for g in gates:
        if g.get("mode") not in MODES:
            problems.append(f"{g.get('id')}: modo inválido {g.get('mode')!r}")
        if g.get("control") not in CONTROLS:
            problems.append(f"{g.get('id')}: controle inválido {g.get('control')!r}")
    if required is not None:
        missing = sorted(set(required) - set(ids))
        extra = sorted(str(i) for i in set(ids) - set(required))
        if missing:
            problems.append("critérios normativos ausentes do catálogo: " + ",".join(missing))
        if extra:
            problems.append("critérios fora do conjunto normativo: " + ",".join(extra))
    return problems


def evidence_verified(record: dict, ctx: dict) -> bool:
    """Check a local, bounded, immutable evidence file; a reference string is not proof."""
    ref, expected = record.get("evidenceRef"), record.get("evidenceSha256")
    root = ctx.get("evidenceRoot")
    if not (root and isinstance(ref, str) and isinstance(expected, str)
            and re.fullmatch(r"[0-9a-f]{64}", expected)):
        return False
    try:
        root = Path(root).resolve(strict=True)
        rel = Path(ref)
        if rel.is_absolute() or ".." in rel.parts:
            return False
        candidate = root / rel
        if any((root.joinpath(*rel.parts[:i])).is_symlink() for i in range(1, len(rel.parts)+1)):
            return False
        path = candidate.resolve(strict=True)
        if not path.is_relative_to(root) or not path.is_file():
            return False
        with path.open("rb") as f:
            return hashlib.file_digest(f, "sha256").hexdigest() == expected
    except (OSError, ValueError, RuntimeError):
        return False


def evaluate_gate(gate: dict, ev: dict | None, ctx: dict) -> dict:
    """Returns {'id','mode','effective','reasons'}; effective PASS only if every rule holds."""
    gid, mode = gate["id"], gate["mode"]
    reasons: list[str] = []
    if mode not in MODES:
        return {"id": gid, "mode": mode, "effective": "FAIL", "reasons": [f"modo inválido: {mode}"]}
    if not ev:
        return {"id": gid, "mode": mode, "effective": "PENDING", "reasons": ["evidência ausente"]}
    declared = ev.get("result", "PENDING")
    if mode == "H" and declared == "NOT_APPLICABLE":
        declared = "PENDING"
    if declared not in RESULTS:
        return {"id": gid, "mode": mode, "effective": "FAIL", "reasons": [f"resultado inválido: {declared}"]}
    if mode == "H" and ev.get("routeDecision") == "UNSUPPORTED":
        if not (str(ev.get("decidedBy") or "").strip() and _parse(ev.get("decidedAt"))):
            reasons.append("rota histórica declarada sem decisão nomeada")
        elif declared != "PENDING":
            # A route decision must not hide a failed or partially verified control.
            reasons.append("registro contraditório: rota não suportada com resultado PASS")
        elif not evidence_verified(ev, ctx) or _parse(ev.get("decidedAt")) > ctx["now"] + CLOCK_SKEW:
            reasons.append("decisão histórica sem evidência íntegra ou data futura")
        elif ev.get("sha") != ctx["candidate"] or ev.get("flags") != ctx["intendedFlags"]:
            reasons.append("decisão histórica não vinculada à candidata e configuração")
        else:
            return {"id": gid, "mode": mode, "effective": "NOT_APPLICABLE_BY_DECISION", "reasons": []}
    if declared != "PASS":
        reasons.append(f"resultado declarado {declared}")
    if not evidence_verified(ev, ctx):
        reasons.append("evidência ausente, inacessível ou SHA-256 divergente")
    if not (str(ev.get("verifiedBy") or "").strip() and str(ev.get("verifiedAt") or "").strip()):
        reasons.append("aprovação incompleta (verifiedBy/verifiedAt)")
    sha = ev.get("sha")
    reuse = ev.get("reuseOf")
    if sha != ctx["candidate"]:
        if mode == "A":
            reasons.append("SHA incompatível (critério recorrente exige SHA exato)")
        elif not reuse:
            reasons.append("SHA incompatível sem justificativa de reuso")
        elif reuse.get("originalResult") != "PASS":
            reasons.append("reuso sem PASS comprovado na evidência original")
        elif not reuse.get("diffReviewedBy") or reuse.get("impactFree") is not True:
            reasons.append("reuso sem revisão do diff que demonstre ausência de impacto")
        elif not (isinstance(sha, str) and SHA_RE.match(sha)):
            reasons.append("reuso sem SHA de origem completo")
        elif not ctx.get("ancestor") or not ctx["ancestor"](sha, ctx["candidate"]):
            reasons.append("reuso de SHA sem ancestralidade comprovada")
        elif not isinstance(reuse.get("originalEvidence"), dict) or not evidence_verified(reuse["originalEvidence"], ctx):
            reasons.append("reuso sem evidência original íntegra")
        elif reuse["originalEvidence"].get("sha") != sha or reuse["originalEvidence"].get("result") != "PASS":
            reasons.append("evidência original não vinculada ao SHA e PASS")
    when = _parse(ev.get("verifiedAt"))
    if str(ev.get("verifiedAt") or "").strip() and when is None:
        reasons.append("verifiedAt inválido")
    elif when and when - ctx["now"] > CLOCK_SKEW:
        reasons.append("verifiedAt no futuro")
    elif when and ctx["now"] - when > MAX_AGE[mode]:
        reasons.append(f"evidência expirada ({(ctx['now'] - when).days}d > {MAX_AGE[mode].days}d)")
    skipped = ev.get("skipped")
    if type(skipped) is not int or skipped < 0:
        reasons.append("contagem de testes ignorados inválida")
    elif skipped > 0 and not str(ev.get("skipsJustified") or "").strip():
        reasons.append(f"{skipped} teste(s) ignorado(s) sem justificativa aceita")
    fp = ev.get("dependencyFingerprint")
    if mode in ("A", "I") and not fp:
        reasons.append("impressão digital de dependências ausente")
    elif fp and fp != ctx["fingerprint"]:
        reasons.append("dependências alteradas desde a evidência")
    flags = ev.get("flags")
    if not isinstance(flags, dict):
        reasons.append("flags ausentes ou inválidas")
    else:
        diverge = sorted(k for k, v in ctx["intendedFlags"].items()
                         if k not in flags or type(flags[k]) is not bool or flags[k] is not v)
        if diverge:
            reasons.append("flags ausentes ou divergentes da configuração pretendida: " + ",".join(diverge))
    effective = "PASS" if not reasons else ("FAIL" if declared == "FAIL" else
                                             "PENDING" if declared == "PENDING" else "PARTIAL")
    return {"id": gid, "mode": mode, "effective": effective, "reasons": reasons}


def load_current_gate(repo: Path):
    spec = importlib.util.spec_from_file_location("v011", repo / "scripts/release/v011-readiness.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def evaluate(catalog: dict, evidence: dict, attestation: dict, ctx: dict, current) -> dict:
    required = None
    if hasattr(current, "required_for_version"):
        required = tuple(current.required_for_version(ctx["version"]))
    catalog_problems = validate_catalog(catalog, required)
    records = evidence.get("records", [])
    rec_ids = [e.get("gateId") for e in records]
    evidence_problems = []
    dup = sorted({str(i) for i in rec_ids if rec_ids.count(i) > 1})
    if dup:
        evidence_problems.append("registros de evidência duplicados: " + ",".join(dup))
    known = {g.get("id") for g in catalog.get("gates", [])}
    unknown = sorted({str(i) for i in rec_ids if i not in known})
    if unknown:
        evidence_problems.append("evidência para critério inexistente: " + ",".join(unknown))
    by_id = {e.get("gateId"): e for e in records if rec_ids.count(e.get("gateId")) == 1}
    rows = [evaluate_gate(g, by_id.get(g["id"]), ctx) for g in catalog.get("gates", [])]
    for r in rows:
        if str(r["id"]) in dup:
            r["effective"], r["reasons"] = "FAIL", ["registros de evidência duplicados"]
    shadow_ok = (not catalog_problems and not evidence_problems
                 and all(r["effective"] in ("PASS", "NOT_APPLICABLE_BY_DECISION") for r in rows))
    try:
        current_problems = list(current.decide(attestation, ctx["candidate"], expected_version=ctx["version"]))
    except Exception as exc:  # fail closed: an unreadable current gate is never "eligible"
        current_problems = [f"gate vigente falhou: {type(exc).__name__}"]
    current_ok = not current_problems
    publish_requested = attestation.get("decision") == "GO"
    findings = [*catalog_problems, *evidence_problems]
    if shadow_ok and not current_ok:
        findings.append("DIVERGÊNCIA: sombra mais permissiva que o gate vigente — defeito da proposta")
    if publish_requested and not shadow_ok:
        findings.append("BLOQUEIO: tentativa de GO antes das verificações obrigatórias")
    current_by_id = {g.get("id"): g for g in attestation.get("gates", [])}
    for r in rows:
        if current_by_id.get(r["id"], {}).get("status") == "PASS" and r["effective"] != "PASS":
            findings.append(f"{r['id']}: PASS no atestado vigente não se sustenta na sombra ({'; '.join(r['reasons'])})")
    counts: dict[str, int] = {}
    for r in rows:
        counts[r["effective"]] = counts.get(r["effective"], 0) + 1
    return {"mode": "SHADOW_NON_NORMATIVE", "authorizes": False, "candidate": ctx["candidate"],
            "shadowEligible": shadow_ok, "currentGateEligible": current_ok,
            "currentGateProblemCount": len(current_problems), "counts": counts,
            "findings": findings, "rows": rows}


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo", type=Path, required=True)
    p.add_argument("--catalog", type=Path, required=True)
    p.add_argument("--evidence", type=Path, required=True)
    p.add_argument("--attestation", type=Path, required=True)
    p.add_argument("--candidate", required=True)
    p.add_argument("--version", default="0.14.0")
    p.add_argument("--intended-flags", type=Path, required=True)
    p.add_argument("--evidence-root", type=Path, required=True)
    p.add_argument("--now")
    a = p.parse_args()
    ctx = {"candidate": a.candidate, "version": a.version,
           "now": _parse(a.now) if a.now else datetime.now(timezone.utc),
           "fingerprint": dependency_fingerprint(a.repo, a.candidate),
           "ancestor": lambda old, new: is_ancestor(a.repo, old, new),
           "intendedFlags": json.loads(a.intended_flags.read_text()), "evidenceRoot": a.evidence_root}
    out = evaluate(json.loads(a.catalog.read_text()), json.loads(a.evidence.read_text()),
                   json.loads(a.attestation.read_text()), ctx, load_current_gate(a.repo))
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0  # informational only; never a release signal


if __name__ == "__main__":
    sys.exit(main())

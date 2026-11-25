"""ADR-0079: historical contracts accept a foreign artifact version only for the registered heir."""
import os
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RELEASE = ROOT / "scripts/release"


def run(script, heir=None):
    env = {k: v for k, v in os.environ.items() if k != "RAMUVI_CONTRACT_HEIR"}
    if heir is not None:
        env["RAMUVI_CONTRACT_HEIR"] = heir
    return subprocess.run([str(RELEASE / script)], cwd=ROOT, env=env, capture_output=True, text=True)


def inherited_ok(version, heir):
    script = f'source "{RELEASE}/release-lineage.sh"; ramuvi_inherited_version_ok "{version}"'
    env = {k: v for k, v in os.environ.items() if k != "RAMUVI_CONTRACT_HEIR"}
    if heir is not None:
        env["RAMUVI_CONTRACT_HEIR"] = heir
    return subprocess.run(["bash", "-c", script], env=env).returncode == 0


class ReleaseLineageTests(unittest.TestCase):
    def test_only_the_exact_registered_heir_is_accepted(self):
        self.assertTrue(inherited_ok("0.12.7", "0.12.7"))
        self.assertFalse(inherited_ok("0.12.7", None), "no heir context")
        self.assertFalse(inherited_ok("0.12.6", "0.12.7"), "artifact must equal the heir")
        self.assertFalse(inherited_ok("0.12.8", "0.12.8"), "unregistered version")
        self.assertFalse(inherited_ok("0.12.7", "0.12.8"), "heir mismatch")

    def test_historical_pins_still_fail_closed_without_the_heir(self):
        result = run("verify-v0.10-contract.sh")
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn("artefatos incompatíveis", result.stderr)
        self.assertNotEqual(run("verify-v0.10-contract.sh", heir="0.12.8").returncode, 0)

    def test_head_contract_runs_the_full_chain_and_passes(self):
        result = run("verify-v0.12.7-contract.sh")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Contrato v0.12.7", result.stdout)

    def test_every_registered_heir_has_an_executable_contract(self):
        script = f'source "{RELEASE}/release-lineage.sh"; printf "%s\\n" "${{RAMUVI_RELEASE_HEIRS[@]}}"'
        entries = subprocess.run(["bash", "-c", script], capture_output=True, text=True).stdout.split()
        self.assertTrue(entries)
        for entry in entries:
            version, head, contract = entry.split("|")
            self.assertRegex(version, r"^\d+\.\d+\.\d+$")
            self.assertTrue(head.isdigit())
            self.assertTrue(os.access(RELEASE / contract, os.X_OK), contract)


if __name__ == "__main__":
    unittest.main()

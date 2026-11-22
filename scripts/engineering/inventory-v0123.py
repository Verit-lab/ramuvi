#!/usr/bin/env python3
"""Read-only, reproducible v0.12.3 inventory, not an automated quality verdict."""
from __future__ import annotations

import collections
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE_SHA = "87faaa516d5677fa151b103ab148313cc19040ca"
FRONTEND = ROOT / "frontend"
BACKEND = ROOT / "backend" / "src" / "main" / "java"


def files(base: pathlib.Path, extension: str) -> list[pathlib.Path]:
    return sorted(p for p in base.rglob(f"*{extension}")
                  if not any(x in p.parts for x in ("node_modules", ".next", ".test-dist", "target")))


def top_lines(paths: list[pathlib.Path], limit: int = 8) -> list[tuple[int, str]]:
    counts = []
    for path in paths:
        try:
            count = sum(1 for _ in path.open(encoding="utf-8"))
        except (OSError, UnicodeError):
            continue
        counts.append((count, path.relative_to(ROOT).as_posix()))
    return sorted(counts, reverse=True)[:limit]


def cochanges(paths: list[str], count: int = 100) -> list[tuple[int, str]]:
    result = subprocess.run(["git", "log", f"-{count}", BASE_SHA, "--format=", "--name-only", "--", *paths],
                            cwd=ROOT, capture_output=True, text=True, check=True)
    changes = collections.Counter(line.strip() for line in result.stdout.splitlines() if line.strip())
    return changes.most_common()


def main() -> None:
    tsx = files(FRONTEND, ".tsx")
    java = files(BACKEND, ".java")
    css = files(FRONTEND, ".css")
    print("# Inventário reproduzível — v0.12.3")
    print(f"\nReferência histórica para co-change: `{BASE_SHA}`. LOC da worktree atual; LOC não constitui defeito de arquitetura.")
    print(f"\n- React/TSX: **{len(tsx)}** arquivos")
    print(f"- Java (produção): **{len(java)}** arquivos")
    print(f"- CSS: **{len(css)}** arquivos")
    print("\n## Maiores superfícies TSX/CSS")
    for count, path in top_lines(tsx + css):
        print(f"- `{path}`: {count} linhas")
    print("\n## Maiores superfícies Java")
    for count, path in top_lines(java):
        print(f"- `{path}`: {count} linhas")
    print("\n## Histórico de alteração (100 commits, recorte Learn)")
    tracked = ["frontend/app/learn/page.tsx", "frontend/app/learn/live/page.tsx",
               "frontend/lib/study-api.ts", "frontend/components/study/MemberLiveClasses.tsx"]
    for path, count in cochanges(tracked):
        print(f"- `{path}`: {count} {'alterações registradas' if count != 1 else 'alteração registrada'}")
    print("\n## Gate de interpretação")
    print("Candidatos exigem teste de comportamento, revisão de dependências e risco antes de refatorar.")


if __name__ == "__main__":
    main()

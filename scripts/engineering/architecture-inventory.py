#!/usr/bin/env python3
"""Read-only source inventory for architectural review, not an automated quality verdict."""
from __future__ import annotations

import collections
import json
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
JAVA = pathlib.PurePosixPath("backend/src/main/java/br/com/arenadev")
IMPORT = re.compile(r"^\s*import\s+(?:static\s+)?br\.com\.arenadev\.([a-z][a-z0-9]*)\.", re.M)


def main() -> None:
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    sources = [pathlib.PurePosixPath(p) for p in tracked if p]
    java = [p for p in sources if p.is_relative_to(JAVA) and p.suffix == ".java"]
    graph: dict[str, set[str]] = collections.defaultdict(set)
    weights: collections.Counter[tuple[str, str]] = collections.Counter()
    for path in java:
        relative = path.relative_to(JAVA)
        if len(relative.parts) < 2:
            continue
        module = relative.parts[0]
        graph[module]
        text = (ROOT / path).read_text(encoding="utf-8")
        for target in set(IMPORT.findall(text)) - {module}:
            graph[module].add(target)
            weights[module, target] += 1
    reach: dict[str, set[str]] = {}
    for module in sorted(graph):
        seen: set[str] = set()
        pending = list(graph[module])
        while pending:
            target = pending.pop()
            if target in seen:
                continue
            seen.add(target)
            pending.extend(graph.get(target, ()))
        reach[module] = seen
    assigned: set[str] = set()
    cycles: list[list[str]] = []
    for module in sorted(reach):
        if module in assigned:
            continue
        component = [m for m in sorted(reach) if m == module or (m in reach[module] and module in reach[m])]
        assigned.update(component)
        if len(component) > 1:
            cycles.append(component)

    def largest(paths: list[pathlib.PurePosixPath]) -> list[dict[str, object]]:
        pairs = [(len((ROOT / p).read_text(encoding="utf-8").splitlines()), str(p)) for p in paths]
        return [{"path": p, "lines": n} for n, p in sorted(pairs, reverse=True)[:8]]

    frontend = [p for p in sources if p.is_relative_to("frontend/components") and p.suffix == ".tsx"]
    print(json.dumps({
        "sha": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "dirty": bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT)),
        "method": "Tracked source; explicit Java imports grouped by first package segment; no inference of DI/runtime cycles. LOC is not a quality score.",
        "java_files": len(java),
        "packages": len(graph),
        "direct_package_edges": sum(map(len, graph.values())),
        "strongly_connected_packages": cycles,
        "imports_by_package": {m: sorted(graph[m]) for m in sorted(graph)},
        "most_shared_import_edges": [{"from": a, "to": b, "files": n} for (a, b), n in sorted(weights.items(), key=lambda x: (-x[1], x[0]))[:12]],
        "largest_java": largest(java),
        "largest_tsx_components": largest(frontend),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

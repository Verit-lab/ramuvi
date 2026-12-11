#!/usr/bin/env python3
"""Dry-run only. Plan retention from verified, paired recovery markers.

Requires a local complete inventory of ciphertext. Never delete files or
accept filenames/timestamp proximity alone as proof of a complete point.
"""
import argparse
import importlib.util
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

spec = importlib.util.spec_from_file_location("recovery_point", Path(__file__).with_name("recovery-point.py"))
rp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rp)


def plan(directory: Path, recent=28, weekly=4, pins=()):
    if type(recent) is not int or recent < 1 or type(weekly) is not int or weekly < 0:
        raise ValueError("invalid retention counts")
    directory = directory.resolve(strict=True)
    markers = sorted(directory.glob("ramuvi-*.dump.age.recovery.json"))
    points, seen = [], set()
    for marker in markers:
        names = set(rp.read_marker(marker, directory, require_media=True))
        if names & seen:
            raise ValueError("shared files between recovery points")
        seen.update(names)
        dump = marker.name.removesuffix(rp.SUFFIX)
        stamp = re.search(r"-(\d{8}T\d{6}Z)-\d+\.dump\.age$", dump)
        when = datetime.strptime(stamp[1], "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
        points.append((when, marker.name, names))
    # An incomplete or unclassified recovery artifact prevents even a candidate list.
    inventory = {p.name for p in directory.iterdir() if p.name.startswith("ramuvi-")}
    if inventory != seen:
        raise ValueError("incomplete or unclassified recovery artifacts")
    if not points:
        raise ValueError("no verified complete points")
    if set(pins) - {p[1] for p in points}:
        raise ValueError("unknown pinned marker")
    points.sort(reverse=True, key=lambda p:(p[0],p[1]))
    kept = {p[1] for p in points[:recent]} | set(pins)
    weeks = defaultdict(list)
    # Weekly anchors must precede the ISO week of the oldest recent point.
    cutoff = points[min(recent,len(points))-1][0].isocalendar()[:2]
    for p in points[recent:]:
        key = p[0].isocalendar()[:2]
        if key < cutoff:
            weeks[key].append(p)
    for key in sorted(weeks,reverse=True)[:weekly]:
        kept.add(weeks[key][0][1])
    return {"mode":"DRY_RUN_ONLY","verifiedPoints":len(points),
            "keep":[p[1] for p in points if p[1] in kept],
            "candidates":[p[1] for p in points if p[1] not in kept]}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--recent",type=int,default=28)
    p.add_argument("--weekly",type=int,default=4)
    p.add_argument("--pin",action="append",default=[])
    a=p.parse_args()
    try:
        print(json.dumps(plan(a.directory,a.recent,a.weekly,a.pin),indent=2))
    except (OSError,ValueError,TypeError,KeyError) as exc:
        p.exit(2,f"NO PLAN: {exc}\n")


if __name__=="__main__":
    main()

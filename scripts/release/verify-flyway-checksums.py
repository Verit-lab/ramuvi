#!/usr/bin/env python3
"""Validate Flyway's signed CRC32 over the registered SQL migration lines.

Uses the same UTF-8/BOM and newline convention as Flyway SQL checksums.
This verifies migration provenance, not arbitrary schema changes after migration.
"""
import pathlib
import re
import sys
import zlib


def checksum(path):
    crc = 0
    with path.open(encoding="utf-8-sig", newline=None) as stream:
        for line in stream:
            crc = zlib.crc32(line.rstrip("\n").encode("utf-8"), crc)
    return crc if crc < 2**31 else crc - 2**32


def verify(directory, head, records):
    expected = {}
    for path in directory.glob("V*__*.sql"):
        match = re.fullmatch(r"V([1-9][0-9]*)__.*\.sql", path.name)
        if not match:
            continue
        version = int(match[1])
        if version > head:
            continue
        if version in expected:
            raise ValueError("versão SQL duplicada")
        expected[version] = checksum(path)
    if head not in expected:
        raise ValueError("versão SQL esperada ausente")
    actual = {}
    for line in records:
        match = re.fullmatch(r"([1-9][0-9]*)\|(-?[0-9]+)\n?", line)
        if not match:
            raise ValueError("checksum Flyway ausente ou inválido")
        version, crc = map(int, match.groups())
        if version in actual or not -(2**31) <= crc < 2**31:
            raise ValueError("histórico de checksums Flyway inválido")
        actual[version] = crc
    if actual.keys() != expected.keys():
        raise ValueError("versões dos checksums Flyway divergentes")
    for version in sorted(expected):
        if actual[version] != expected[version]:
            raise ValueError(f"checksum Flyway divergente em V{version}")
    print(f"FLYWAY_CHECKSUMS_OK count={len(actual)} head={head}")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            raise ValueError("informe diretório de migrations e versão esperada")
        verify(pathlib.Path(sys.argv[1]), int(sys.argv[2]), sys.stdin)
    except (OSError, ValueError) as error:
        print(f"ERRO: {error}", file=sys.stderr)
        sys.exit(1)

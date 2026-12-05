#!/usr/bin/env python3
"""Validate and forward a canonical, uncompressed media TAR; never extract files.

The producer is the trusted backend volume tar command. Only the objects/ tree,
ordinary directories and content-addressed regular files are accepted. A caller
must use pipefail and publish ciphertext only after every pipeline stage succeeds.
The manifest contains hashes/sizes (metadata), not plaintext object contents.
"""
import argparse
import datetime
import hashlib
import os
import pathlib
import re
import sys
import tarfile

BLOCK = 512
CHUNK = 64 * 1024
MAX_ENTRIES = 200_000
DIRECTORY = re.compile(r"objects(?:/[0-9a-f]{2}){0,2}")
OBJECT = re.compile(r"objects/([0-9a-f]{2})/([0-9a-f]{2})/([0-9a-f]{64})")


def validate(source, sink, max_bytes):
    total = 0
    paths = set()
    objects = {}

    def read_exact(size):
        nonlocal total
        if total + size > max_bytes:
            raise ValueError("limite de bytes do TAR excedido")
        data = source.read(size)
        if len(data) != size:
            raise ValueError("TAR truncado")
        total += size
        sink.write(data)
        return data

    while True:
        header = read_exact(BLOCK)
        if not any(header):
            if any(read_exact(BLOCK)):
                raise ValueError("fim do TAR inválido")
            break
        item = tarfile.TarInfo.frombuf(header, "utf-8", "strict")
        name = item.name.rstrip("/") if item.isdir() else item.name
        if name in paths or len(paths) >= MAX_ENTRIES:
            raise ValueError("entrada duplicada ou limite de entradas excedido")
        paths.add(name)
        if item.isdir() and DIRECTORY.fullmatch(name) and item.size == 0:
            continue
        match = OBJECT.fullmatch(name)
        if item.type not in (tarfile.REGTYPE, tarfile.AREGTYPE) or not match:
            raise ValueError("entrada de mídia não canônica")
        a, b, digest = match.groups()
        if digest[:2] != a or digest[2:4] != b or item.size <= 0 or digest in objects:
            raise ValueError("objeto de mídia inválido")
        if item.size > max_bytes - total:
            raise ValueError("limite de bytes do TAR excedido")
        checksum = hashlib.sha256()
        remaining = item.size
        while remaining:
            data = read_exact(min(CHUNK, remaining))
            checksum.update(data)
            remaining -= len(data)
        if checksum.hexdigest() != digest:
            raise ValueError("objeto corrompido (hash difere do nome)")
        objects[digest] = item.size
        padding = (-item.size) % BLOCK
        if padding and any(read_exact(padding)):
            raise ValueError("padding do TAR inválido")
    if "objects" not in paths:
        raise ValueError("TAR não contém objects/")
    # GNU/BusyBox may pad the end to a record boundary. Reject concatenated TARs
    # or hidden data after the end marker, and count every forwarded byte.
    while data := source.read(CHUNK):
        total += len(data)
        if total > max_bytes or any(data):
            raise ValueError("dados após o fim do TAR ou limite excedido")
        sink.write(data)
    if total % BLOCK:
        raise ValueError("TAR desalinhado")
    sink.flush()
    return objects


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=pathlib.Path)
    parser.add_argument("--paired-dump")
    parser.add_argument("--inspect", action="store_true",
                        help="validate without forwarding or extracting; emit object inventory")
    parser.add_argument("--max-bytes", type=int, required=True)
    args = parser.parse_args()
    if not 1024 <= args.max_bytes <= 1024**4:
        parser.error("limite deve estar entre 1 KiB e 1 TiB")
    if args.inspect:
        if args.manifest is not None or args.paired_dump is not None:
            parser.error("--inspect não cria manifesto")
        try:
            with open(os.devnull, "wb") as sink:
                objects = validate(sys.stdin.buffer, sink, args.max_bytes)
            for digest, size in sorted(objects.items()):
                print(f"{digest}\t{size}")
            return 0
        except (OSError, ValueError, tarfile.TarError) as exc:
            print(f"ERRO: fluxo de mídia inválido: {exc}", file=sys.stderr)
            return 1
    if args.manifest is None or args.paired_dump is None or not re.fullmatch(r"ramuvi-[A-Za-z0-9_.-]+\.dump\.age", args.paired_dump):
        parser.error("nome de dump cifrado inválido")
    try:
        objects = validate(sys.stdin.buffer, sys.stdout.buffer, args.max_bytes)
        created = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        with args.manifest.open("x", encoding="ascii") as manifest:
            manifest.write(f"# ramuvi-media-manifest v1\n# created={created}\n# paired-dump={args.paired_dump}\n")
            for digest, size in sorted(objects.items()):
                manifest.write(f"{digest}\t{size}\n")
        print(f"MEDIA_STREAM_OK objects={len(objects)}", file=sys.stderr)
    except (OSError, ValueError, tarfile.TarError) as exc:
        print(f"ERRO: fluxo de mídia inválido: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

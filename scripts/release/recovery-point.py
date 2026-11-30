#!/usr/bin/env python3
"""Local ciphertext recovery-point contract; no decryption or database access.

A marker binds a dump and its media bundle by exact names, lengths and hashes.
It is a completeness/integrity record, not an authenticity signature or proof
that the decrypted dump references every media object. Verify those after
decryption on the recovery station. No legacy artifacts are rotated implicitly.
"""
import argparse
import hashlib
import json
import os
import pathlib
import re
import stat
import sys

DUMP = re.compile(r"ramuvi-[A-Za-z0-9_.-]+-\d{8}T\d{6}Z-\d+\.dump\.age")
MEDIA = re.compile(r"ramuvi-media-\d{8}T\d{6}Z-\d+\.tar\.age")
HASH = re.compile(r"[0-9a-f]{64}")
SUFFIX = ".recovery.json"
MAX_MARKER = 16384


def fail(message):
    raise ValueError(message)


def regular(directory, name):
    if pathlib.PurePath(name).name != name or name in ("", ".", ".."):
        fail("nome de arquivo inválido")
    path = directory / name
    if not stat.S_ISREG(path.lstat().st_mode):
        fail("arquivo não regular")
    return path


def digest_file(directory, name):
    path = regular(directory, name)
    with path.open("rb") as stream:
        digest = hashlib.sha256()
        size = 0
        while data := stream.read(128 * 1024):
            digest.update(data)
            size += len(data)
    if not size:
        fail("arquivo vazio")
    return {"name": name, "size": size, "sha256": digest.hexdigest()}


def layout(dump, media):
    if not isinstance(dump, str) or not DUMP.fullmatch(dump):
        fail("nome de dump inválido")
    names = [dump, dump + ".sha256"]
    if media is not None:
        if not isinstance(media, str) or not MEDIA.fullmatch(media):
            fail("nome de mídia inválido")
        names += [media, media + ".sha256", media.removesuffix(".tar.age") + ".manifest"]
    return names


def contract(directory, dump, media):
    names = layout(dump, media)
    files = [digest_file(directory, name) for name in names]
    for index in ([0, 2] if media else [0]):
        target, checksum = files[index:index+2]
        if checksum["size"] > 1024:
            fail("checksum inválido")
        expected = f'{target["sha256"]}  {target["name"]}\n'
        if regular(directory, checksum["name"]).read_text(encoding="ascii") != expected:
            fail("checksum não corresponde ao ciphertext")
    if media:
        with regular(directory, names[-1]).open("r", encoding="ascii") as manifest:
            if manifest.readline().rstrip("\n") != "# ramuvi-media-manifest v1":
                fail("manifesto de mídia inválido")
            if not re.fullmatch(r"# created=\d{8}T\d{6}Z\n", manifest.readline()):
                fail("data do manifesto inválida")
            if manifest.readline() != f"# paired-dump={dump}\n":
                fail("mídia pertence a outro dump")
            previous = ""
            for line in manifest:
                match = re.fullmatch(r"([0-9a-f]{64})\t([1-9][0-9]*)\n", line)
                if not match or match[1] <= previous:
                    fail("manifesto de mídia inválido ou duplicado")
                previous = match[1]
    return {"version": 1, "dump": dump, "media": media, "files": files}


def read_marker(marker, directory, require_media=False):
    marker = regular(marker.parent, marker.name)
    if marker.stat().st_size > MAX_MARKER:
        fail("marcador excede limite")
    data = json.loads(marker.read_text(encoding="ascii"))
    if not isinstance(data, dict) or type(data.get("version")) is not int or data["version"] != 1:
        fail("versão do marcador inválida")
    dump, media = data.get("dump"), data.get("media")
    layout(dump, media)
    if marker.name != dump + SUFFIX or (require_media and media is None):
        fail("marcador incompatível com o ponto de recuperação")
    if data != contract(directory, dump, media):
        fail("arquivos não correspondem ao ponto de recuperação")
    return [entry["name"] for entry in data["files"]] + [marker.name]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    create = actions.add_parser("create")
    create.add_argument("directory", type=pathlib.Path)
    create.add_argument("dump")
    create.add_argument("media")
    create.add_argument("marker", type=pathlib.Path)
    verify = actions.add_parser("verify")
    verify.add_argument("marker", type=pathlib.Path)
    verify.add_argument("--require-media", action="store_true")
    verify.add_argument("--list-files", action="store_true")
    candidates = actions.add_parser("rotation-candidates")
    candidates.add_argument("directory", type=pathlib.Path)
    candidates.add_argument("keep", type=int)
    candidates.add_argument("--require-media", action="store_true")
    args = parser.parse_args()
    try:
        if args.action == "create":
            if args.marker.name != args.dump + SUFFIX:
                fail("nome do marcador inválido")
            record = contract(args.directory, args.dump, args.media or None)
            with args.marker.open("x", encoding="ascii") as stream:
                json.dump(record, stream, sort_keys=True, indent=2)
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
        elif args.action == "verify":
            files = read_marker(args.marker, args.marker.parent, args.require_media)
            print("\n".join(files) if args.list_files else "RECOVERY_POINT_CIPHERTEXT_OK")
        else:
            if args.keep < 1:
                fail("retenção deve ser positiva")
            markers = sorted(args.directory.glob("ramuvi-*.dump.age" + SUFFIX),
                             key=lambda p: (p.lstat().st_mtime_ns, p.name), reverse=True)
            seen = set()
            for marker in markers:
                files = set(read_marker(marker, args.directory, args.require_media))
                if seen.intersection(files):
                    fail("arquivo compartilhado entre pontos de recuperação")
                seen.update(files)
            for marker in markers[args.keep:]:
                print(marker.name)
    except (OSError, ValueError, TypeError) as exc:
        print(f"ERRO: ponto de recuperação inválido: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

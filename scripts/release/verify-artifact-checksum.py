#!/usr/bin/env python3
"""Verify one exact artifact, never a path supplied by an untrusted sidecar."""
import hashlib
import os
import pathlib
import re
import stat
import sys


def verify(path):
    # Open only the selected artifact and its adjacent sidecar. O_NOFOLLOW
    # also rejects a symlink substituted for either final path component.
    name = os.fsencode(path.name)
    if not name or any(c in name for c in (b"\\", b"\n", b"\r")):
        raise ValueError("nome de artefato não canônico")

    def open_regular(file):
        fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                raise ValueError("arquivo não regular")
            return os.fdopen(fd, "rb")
        except BaseException:
            os.close(fd)
            raise

    with open_regular(str(path) + ".sha256") as sidecar:
        record = sidecar.read(8193)
    if len(record) > 8192:
        raise ValueError("sidecar excede limite")
    match = re.fullmatch(rb"([0-9a-f]{64}) [ *]" + re.escape(name) + rb"\n", record)
    if not match:
        raise ValueError("sidecar deve conter um único checksum do artefato selecionado")
    with open_regular(path) as artifact:
        digest = hashlib.file_digest(artifact, "sha256").hexdigest().encode("ascii")
    if digest != match[1]:
        raise ValueError("hash do artefato não confere")
    print(f"{path.name}: OK")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 2:
            raise ValueError("informe exatamente um artefato")
        verify(pathlib.Path(sys.argv[1]))
    except (OSError, ValueError) as error:
        print(f"ERRO: checksum SHA-256 inválido: {error}", file=sys.stderr)
        sys.exit(1)

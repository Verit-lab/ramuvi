"""Streaming contract tests: exact original TAR bytes, no extracted files."""
import hashlib
import importlib.util
import io
import pathlib
import tarfile
import unittest

MODULE = pathlib.Path(__file__).resolve().parents[1] / "validate-media-stream.py"
spec = importlib.util.spec_from_file_location("media_stream", MODULE)
media = importlib.util.module_from_spec(spec)
spec.loader.exec_module(media)


def archive(items):
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        for name, kind, data in items:
            entry = tarfile.TarInfo(name)
            entry.type = kind
            entry.size = len(data)
            if kind == tarfile.SYMTYPE:
                entry.linkname = "outside"
            tar.addfile(entry, io.BytesIO(data))
    return out.getvalue()


def file(data):
    digest = hashlib.sha256(data).hexdigest()
    return f"objects/{digest[:2]}/{digest[2:4]}/{digest}", tarfile.REGTYPE, data


ROOT = ("objects/", tarfile.DIRTYPE, b"")


class MediaStreamTests(unittest.TestCase):
    def check(self, data, max_bytes=64*1024*1024):
        sink = io.BytesIO()
        objects = media.validate(io.BytesIO(data), sink, max_bytes)
        self.assertEqual(sink.getvalue(), data)
        return objects

    def test_empty_and_populated_archive_exact_bytes(self):
        self.assertEqual(self.check(archive([ROOT])), {})
        data = b"x" * (8 * 1024 * 1024)
        self.assertEqual(self.check(archive([ROOT, file(data)])), {hashlib.sha256(data).hexdigest(): len(data)})

    def test_invalid_object_types_paths_hashes_and_duplicates(self):
        name, kind, data = file(b"original")
        cases = [
            [ROOT, ("objects/../outside", kind, data)],
            [ROOT, ("objects/aa/bb/" + hashlib.sha256(data).hexdigest(), kind, data)],
            [ROOT, (name, kind, b"modified")],
            [ROOT, (name, tarfile.SYMTYPE, b"")],
            [ROOT, file(data), file(data)],
            [file(data)],
        ]
        for items in cases:
            with self.subTest(items=items):
                with self.assertRaises((ValueError, tarfile.TarError)):
                    self.check(archive(items))

    def test_truncation_and_nonzero_trailer_and_limit(self):
        tar = archive([ROOT, file(b"data")])
        for invalid in (tar[:513], tar[:2048], tar + b"x" * 512, tar[:-1]):
            with self.assertRaises((ValueError, tarfile.TarError)):
                self.check(invalid)
        with self.assertRaises(ValueError):
            self.check(tar, max_bytes=1024)

    def test_stream_accepts_only_bounded_reads(self):
        class Bounded(io.BytesIO):
            def read(self, size=-1):
                if not 0 <= size <= media.CHUNK:
                    raise AssertionError(f"unbounded read {size}")
                return super().read(size)
        data = b"x" * (3 * 1024 * 1024)
        result = media.validate(Bounded(archive([ROOT, file(data)])), io.BytesIO(), 4*1024*1024)
        self.assertEqual(result[hashlib.sha256(data).hexdigest()], len(data))

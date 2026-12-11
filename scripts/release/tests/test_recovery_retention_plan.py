import importlib.util
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location("planner",Path(__file__).resolve().parents[1]/"plan-recovery-retention.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


class Retention(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)

    def point(self,t,serial):
        d=f"ramuvi-ramuvi-{t}-{serial}.dump.age"
        a=f"ramuvi-media-{t}-{serial}.tar.age"
        for name in (d,a):
            data=name.encode()
            (self.root/name).write_bytes(data)
            (self.root/(name+".sha256")).write_text(hashlib.sha256(data).hexdigest()+"  "+name+"\n")
        (self.root/(a.removesuffix(".tar.age")+".manifest")).write_text(
            f"# ramuvi-media-manifest v1\n# created={t}\n# paired-dump={d}\n")
        marker=d+m.rp.SUFFIX
        (self.root/marker).write_text(json.dumps(m.rp.contract(self.root,d,a)))
        return marker,a

    def test_close_points_keep_exact_pair(self):
        old,a=self.point("20261210T000000Z",1)
        new,b=self.point("20261210T000300Z",2)
        out=m.plan(self.root,1,0)
        self.assertEqual(out["keep"],[new])
        self.assertEqual(out["candidates"],[old])
        self.assertNotEqual(a,b)

    def test_missing_or_modified_media_blocks(self):
        _,a=self.point("20261210T000000Z",1)
        (self.root/a).write_text("tampered")
        with self.assertRaises(ValueError):m.plan(self.root)

    def test_orphan_blocks(self):
        self.point("20261210T000000Z",1)
        (self.root/"ramuvi-orphan.dump.age").write_text("x")
        with self.assertRaises(ValueError):m.plan(self.root)

    def test_pin_preserved(self):
        old,_=self.point("20261201T000000Z",1)
        new,_=self.point("20261210T000300Z",2)
        self.assertEqual(set(m.plan(self.root,1,0,[old])["keep"]),{old,new})

    def test_invalid_pin_blocks(self):
        self.point("20261210T000000Z",1)
        with self.assertRaises(ValueError):m.plan(self.root,pins=["absent"])

    def test_empty_inventory_blocks(self):
        with self.assertRaises(ValueError):m.plan(self.root)

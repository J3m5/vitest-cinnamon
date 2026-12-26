import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "packages/vitest-cinnamon/src"))
from session import validate, unpack


class Driver(unittest.TestCase):
    def test_default_and_mixed_displays(self):
        validate({})
        validate(
            {
                "monitors": [
                    {"width": 2560, "height": 1600, "scale": 1.25},
                    {"width": 3840, "height": 2160, "scale": 1},
                ]
            }
        )

    def test_refuse_invalid_requests(self):
        for config in (
            {"environment": {}},
            {"files": {"session.py": "bad"}},
            {"files": {"../other": "bad"}},
            {"monitors": []},
            {"monitors": [{"width": 0, "height": 1, "scale": 1}]},
            {"monitors": [{"width": 1, "height": 1, "scale": 0}]},
            {"archive": {"uuid": "../test", "assets": []}},
            {"archive": {"uuid": "demo", "assets": ["../../bad"]}},
        ):
            with self.subTest(config=config), self.assertRaises(ValueError):
                validate(config)

    def test_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = {"uuid": "demo", "assets": ["settings-schema.json"]}
            path = Path(tmp) / "demo.zip"
            with ZipFile(path, "w") as bundle:
                bundle.writestr("demo/metadata.json", json.dumps({"uuid": "demo"}))
                bundle.writestr("demo/extension.js", "sample")
                bundle.writestr("demo/settings-schema.json", "{}")
            unpack(path, archive, tmp)
            self.assertEqual((Path(tmp) / "demo/extension.js").read_text(), "sample")
            with self.assertRaisesRegex(ValueError, "contents"):
                unpack(path, {"uuid": "demo", "assets": []}, tmp)
            with ZipFile(path, "a") as bundle:
                bundle.writestr("../outside", "bad")
            with self.assertRaisesRegex(ValueError, "contents"):
                unpack(path, archive, tmp)

    def test_mismatched_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "demo.zip"
            with ZipFile(path, "w") as bundle:
                bundle.writestr("demo/metadata.json", json.dumps({"uuid": "other"}))
                bundle.writestr("demo/extension.js", "")
            with self.assertRaisesRegex(ValueError, "UUID mismatch"):
                unpack(path, {"uuid": "demo", "assets": []}, tmp)
            self.assertFalse((Path(tmp) / "demo").exists())

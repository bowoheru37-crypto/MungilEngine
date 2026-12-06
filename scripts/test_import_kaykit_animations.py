import json
import struct
import tempfile
import unittest
import zipfile
from pathlib import Path
from importlib.util import module_from_spec, spec_from_file_location

SPEC = spec_from_file_location("kaykit_import", Path(__file__).with_name("import_kaykit_animations.py"))
MODULE = module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)

def glb(doc):
    raw = json.dumps(doc, separators=(",", ":")).encode()
    raw += b" " * ((4 - len(raw) % 4) % 4)
    return struct.pack("<4sII", b"glTF", 2, 20 + len(raw)) + struct.pack("<II", len(raw), 0x4E4F534A) + raw

class KayKitImportTests(unittest.TestCase):
    def test_glb2_metadata(self):
        data = glb({"asset": {"version": "2.0"}, "animations": [{"name": "Idle"}, {"name": "Walk"}],
                    "meshes": [{}], "nodes": [{}, {}], "skins": [{"joints": [0, 1]}]})
        meta = MODULE.inspect_glb(data)
        self.assertEqual(meta["animationCount"], 2)
        self.assertEqual(meta["skinCount"], 1)
        self.assertEqual(meta["animations"], ["Idle", "Walk"])

    def test_rejects_bad_header_length_and_external_buffer(self):
        valid = glb({"asset": {"version": "2.0"}})
        for bad in (b"nope" + valid[4:], valid[:-1],
                    glb({"asset": {"version": "2.0"}, "buffers": [{"uri": "https://invalid.test/a.bin"}]})):
            with self.subTest(size=len(bad)), self.assertRaises(ValueError):
                MODULE.inspect_glb(bad)

    def test_rejects_zip_slip_paths(self):
        for name in ("../escape.glb", "/absolute.glb", "a/../../escape.glb", r"a\escape.glb"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                MODULE.safe_name(name)

    def test_imports_expected_assets_and_writes_manifest(self):
        anim = glb({"asset": {"version": "2.0"}, "animations": [{"name": "Idle"}],
                    "meshes": [{}], "nodes": [{}], "skins": [{"joints": [0]}]})
        character = glb({"asset": {"version": "2.0"}, "meshes": [{}], "nodes": [{}],
                         "skins": [{"joints": [0]}]})
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            archive = root / "pack.zip"
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr(MODULE.LICENSE_PATH, "Creative Commons Zero (CC0)")
                for rig in ("Rig_Large", "Rig_Medium"):
                    for group in ("CombatMelee", "General", "MovementAdvanced", "MovementBasic", "Simulation", "Special"):
                        zf.writestr(f"{MODULE.ANIM_PREFIX}{rig}/{rig}_{group}.glb", anim)
                for group in ("CombatRanged", "Tools"):
                    zf.writestr(f"{MODULE.ANIM_PREFIX}Rig_Medium/Rig_Medium_{group}.glb", anim)
                zf.writestr(f"{MODULE.CHAR_PREFIX}Mannequin_Large.glb", character)
                zf.writestr(f"{MODULE.CHAR_PREFIX}Mannequin_Medium.glb", character)
                zf.writestr("unrelated/readme.txt", "ignored")
            out = root / "out"
            result = MODULE.import_pack(archive, out)
            self.assertEqual((result["fileCount"], result["animationSetCount"], result["characterCount"]), (16, 14, 2))
            self.assertEqual(len(result["files"][0]["sha256"]), 64)
            self.assertTrue((out / "manifest.json").is_file())
            self.assertTrue((out / "LICENSE.txt").is_file())
            with self.assertRaises(ValueError):
                MODULE.import_pack(archive, out)

if __name__ == "__main__":
    unittest.main()

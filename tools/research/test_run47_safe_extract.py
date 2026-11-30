import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace

SCRIPT = Path(__file__).with_name("run47_clone_and_safe_extract.py")
SPEC = importlib.util.spec_from_file_location("run47_acquire", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class SafeZipTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.args = SimpleNamespace(
            max_entries=100, max_file_mib=4, max_archive_mib=8,
            max_ratio=100.0, max_zips_per_repo=10,
        )

    def tearDown(self):
        self.temp.cleanup()

    def make_zip(self, name, entries):
        path = self.root / name
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            for entry, value in entries:
                archive.writestr(entry, value)
        return path

    def test_rejects_parent_traversal(self):
        with self.assertRaises(ValueError):
            MODULE.safe_member("../escape.txt")

    def test_rejects_absolute_path(self):
        with self.assertRaises(ValueError):
            MODULE.safe_member("/tmp/escape.txt")

    def test_extracts_valid_archive_and_writes_marker(self):
        archive = self.make_zip("valid.zip", [("assets/data.txt", "safe")])
        output = self.root / "out"
        output.mkdir()
        result = MODULE.extract_zip(archive, output, self.args)
        self.assertEqual(result["status"], "extracted")
        extracted = Path(result["output"])
        self.assertEqual((extracted / "assets" / "data.txt").read_text(), "safe")
        self.assertTrue((extracted / ".run47-complete.json").is_file())

    def test_repeat_is_idempotent_for_same_archive(self):
        archive = self.make_zip("repeat.zip", [("a.txt", "x")])
        output = self.root / "out"
        output.mkdir()
        first = MODULE.extract_zip(archive, output, self.args)
        second = MODULE.extract_zip(archive, output, self.args)
        self.assertEqual(first["status"], "extracted")
        self.assertEqual(second["status"], "already-extracted")

    def test_rejects_symlink_entries(self):
        archive = self.root / "symlink.zip"
        info = zipfile.ZipInfo("link")
        info.create_system = 3
        info.external_attr = (0o120777 << 16)
        with zipfile.ZipFile(archive, "w") as zf:
            zf.writestr(info, "target")
        output = self.root / "out"
        output.mkdir()
        result = MODULE.extract_zip(archive, output, self.args)
        self.assertEqual(result["status"], "rejected-or-failed")

    def test_rejects_duplicate_casefolded_names(self):
        archive = self.make_zip("dupe.zip", [("A.txt", "1"), ("a.TXT", "2")])
        output = self.root / "out"
        output.mkdir()
        result = MODULE.extract_zip(archive, output, self.args)
        self.assertEqual(result["status"], "rejected-or-failed")


if __name__ == "__main__":
    unittest.main()

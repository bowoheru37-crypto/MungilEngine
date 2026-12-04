import json
from pathlib import Path
import tempfile
import unittest

from validate_archive_manifest import audit, has_errors
from extract_archives import account_file_entry
import zipfile


class ArchiveManifestAuditTest(unittest.TestCase):
    def write_fixture(self, root: Path, content: bytes = b"asset") -> None:
        import hashlib
        output = root / "archive-import" / "demo"
        output.mkdir(parents=True)
        (output / "asset.bin").write_bytes(content)
        entry = {
            "path": "asset.bin",
            "size": len(content),
            "sha256": hashlib.sha256(content).hexdigest(),
        }
        manifest = {
            "archives": [{
                "archive": "demo.zip",
                "output_dir": "archive-import/demo",
                "files": 1,
                "uncompressed_bytes": len(content),
                "entries": [entry],
            }],
            "total_files": 1,
            "total_uncompressed_bytes": len(content),
        }
        (root / "archive-import" / "MANIFEST.json").write_text(
            json.dumps(manifest), encoding="utf-8"
        )

    def test_archive_directory_entries_do_not_consume_file_budget(self):
        directory = zipfile.ZipInfo("folder/")
        file_entry = zipfile.ZipInfo("folder/data.bin")
        file_entry.file_size = 17
        self.assertEqual(account_file_entry(directory, 100, 5), (100, 5))
        self.assertEqual(account_file_entry(file_entry, 100, 5), (117, 6))

    def test_valid_manifest_matches_checkout(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            report = audit(root)
            self.assertFalse(has_errors(report))
            self.assertEqual(report["unique_expected_paths"], 1)
            self.assertEqual(report["checkout_file_count"], 1)

    def test_missing_file_is_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            (root / "archive-import/demo/asset.bin").unlink()
            report = audit(root)
            self.assertTrue(has_errors(report))
            self.assertEqual(report["missing"][0]["path"], "archive-import/demo/asset.bin")

    def test_declared_count_mismatch_is_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            manifest_path = root / "archive-import/MANIFEST.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["total_files"] = 2
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            report = audit(root)
            self.assertTrue(has_errors(report))

    def test_symlink_is_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            target = root / "outside.bin"
            target.write_bytes(b"outside")
            link = root / "archive-import/demo/linked.bin"
            link.symlink_to(target)
            report = audit(root)
            self.assertTrue(has_errors(report))
            self.assertIn("archive-import/demo/linked.bin", report["symlink_paths"])

    def test_archive_file_count_mismatch_is_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            manifest_path = root / "archive-import/MANIFEST.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["archives"][0]["files"] = 2
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            report = audit(root)
            self.assertTrue(has_errors(report))
            self.assertEqual(report["archive_file_count_mismatches"][0]["declared"], 2)

    def test_missing_nested_archive_is_accepted_only_with_matching_child_record(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            manifest_path = root / "archive-import/MANIFEST.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            (root / "archive-import/demo/asset.bin").unlink()
            manifest["archives"][0]["entries"][0].update({
                "kind": "nested_archive",
                "path": "nested.zip",
                "sha256": "a" * 64,
            })
            manifest["archives"].append({
                "archive": "archive-import/demo/nested.zip",
                "archive_sha256": "a" * 64,
                "output_dir": "archive-import/demo/nested",
                "files": 0,
                "uncompressed_bytes": 0,
                "entries": [],
            })
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            report = audit(root)
            self.assertNotIn("archive-import/demo/nested.zip", [x["path"] for x in report["missing"]])
            self.assertEqual(report["intentional_omissions"][0]["kind"], "nested_archive")

    def test_ignored_log_requires_explicit_reason(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            manifest_path = root / "archive-import/MANIFEST.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            (root / "archive-import/demo/asset.bin").unlink()
            manifest["archives"][0]["entries"][0].update({
                "kind": "ignored_artifact",
                "omission_reason": "repository .gitignore (*.log)",
                "path": "build.log",
            })
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            report = audit(root)
            self.assertFalse(report["missing"])
            self.assertEqual(report["intentional_omissions"][0]["kind"], "ignored_artifact")

    def test_non_log_cannot_use_ignored_artifact_exception(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            manifest_path = root / "archive-import/MANIFEST.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            (root / "archive-import/demo/asset.bin").unlink()
            manifest["archives"][0]["entries"][0].update({
                "kind": "ignored_artifact",
                "omission_reason": "repository .gitignore (*.log)",
                "path": "source.py",
            })
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            report = audit(root)
            self.assertTrue(has_errors(report))
            self.assertEqual(report["missing"][0]["path"], "archive-import/demo/source.py")
            self.assertFalse(report["intentional_omissions"])

    def test_symlink_cannot_use_ignored_artifact_exception(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            manifest_path = root / "archive-import/MANIFEST.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            (root / "archive-import/demo/asset.bin").unlink()
            target = root / "outside.log"
            target.write_text("outside", encoding="utf-8")
            link = root / "archive-import/demo/missing.log"
            link.symlink_to(target)
            manifest["archives"][0]["entries"][0].update({
                "kind": "ignored_artifact",
                "omission_reason": "repository .gitignore (*.log)",
                "path": "missing.log",
            })
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            report = audit(root)
            self.assertTrue(has_errors(report))
            self.assertTrue(report["symlink_paths"])
            self.assertFalse(report["intentional_omissions"])

    def test_archive_uncompressed_byte_count_mismatch_is_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            manifest_path = root / "archive-import/MANIFEST.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["archives"][0]["uncompressed_bytes"] += 1
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            report = audit(root)
            self.assertTrue(has_errors(report))
            self.assertEqual(report["sum_archive_bytes"], report["sum_entry_bytes"] + 1)

    def test_hash_mismatch_is_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.write_fixture(root)
            (root / "archive-import/demo/asset.bin").write_bytes(b"tampered")
            report = audit(root)
            self.assertTrue(has_errors(report))
            self.assertEqual(len(report["hash_mismatches"]), 1)


if __name__ == "__main__":
    unittest.main()

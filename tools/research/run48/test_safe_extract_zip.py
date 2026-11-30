"""Adversarial regression tests for the RUN47/48 ZIP extractor."""
from __future__ import annotations

import sys
import tempfile
import unittest
import warnings
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "run47"))
from safe_extract_zip import extract  # noqa: E402


class SafeZipExtractionTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self) -> None:
        self.temp.cleanup()

    def make_zip(self, name: str, entries: list[tuple[str, bytes]]) -> Path:
        archive = self.root / name
        with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for entry_name, payload in entries:
                zf.writestr(entry_name, payload)
        return archive

    def test_valid_archive_extracts_and_preserves_content(self) -> None:
        archive = self.make_zip("ok.zip", [("assets/sprite.txt", b"sprite-data")])
        destination = self.root / "out"
        result = extract(archive, destination)
        self.assertEqual("extracted", result["status"])
        self.assertEqual(b"sprite-data", (destination / "assets/sprite.txt").read_bytes())

    def test_parent_traversal_is_rejected_and_rolled_back(self) -> None:
        archive = self.make_zip("traversal.zip", [("../escape.txt", b"bad")])
        destination = self.root / "out"
        result = extract(archive, destination)
        self.assertEqual("rejected", result["status"])
        self.assertFalse(destination.exists())
        self.assertFalse((self.root / "escape.txt").exists())

    def test_absolute_and_drive_paths_are_rejected(self) -> None:
        for index, entry in enumerate(("/absolute.txt", "C:/drive.txt", r"..\escape.txt")):
            with self.subTest(entry=entry):
                archive = self.make_zip(f"unsafe-{index}.zip", [(entry, b"bad")])
                destination = self.root / f"out-{index}"
                result = extract(archive, destination)
                self.assertEqual("rejected", result["status"])
                self.assertFalse(destination.exists())

    def test_duplicate_archive_paths_are_rejected_and_rolled_back(self) -> None:
        archive = self.root / "duplicate.zip"
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr("same.txt", b"one")
                zf.writestr("same.txt", b"two")
        destination = self.root / "duplicate-out"
        result = extract(archive, destination)
        self.assertEqual("rejected", result["status"])
        self.assertFalse(destination.exists())

    def test_symlink_entries_are_rejected_and_rolled_back(self) -> None:
        archive = self.root / "symlink.zip"
        info = zipfile.ZipInfo("link")
        info.create_system = 3
        info.external_attr = (0o120777 << 16)
        with zipfile.ZipFile(archive, "w") as zf:
            zf.writestr(info, b"target")
        destination = self.root / "symlink-out"
        result = extract(archive, destination)
        self.assertEqual("rejected", result["status"])
        self.assertFalse(destination.exists())

    def test_preexisting_destination_is_not_overwritten(self) -> None:
        archive = self.make_zip("existing.zip", [("file.txt", b"new")])
        destination = self.root / "existing-out"
        destination.mkdir()
        marker = destination / "keep.txt"
        marker.write_text("keep", encoding="utf-8")
        result = extract(archive, destination)
        self.assertEqual("rejected", result["status"])
        self.assertEqual("keep", marker.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()

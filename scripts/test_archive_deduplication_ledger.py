import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from validate_archive_deduplication_ledger import audit, has_errors


def git_blob_sha1(data: bytes) -> str:
    return hashlib.sha1(f"blob {len(data)}\\0".encode("ascii") + data).hexdigest()


class ArchiveDeduplicationLedgerTest(unittest.TestCase):
    def write_fixture(self, root: Path, *, keep_deleted_absent=True, canonical=b"canonical", declared_count=1, declared_bytes=None):
        archive = root / "archive-import"
        archive.mkdir(parents=True, exist_ok=True)
        retained = archive / "canonical.md"
        retained.write_bytes(canonical)
        deleted = archive / "duplicate.md"
        if not keep_deleted_absent:
            deleted.write_bytes(canonical)
        size = len(canonical)
        ledger = {
            "format": 2,
            "audit": "RUN64",
            "deleted_count": declared_count,
            "deleted_bytes": size if declared_bytes is None else declared_bytes,
            "entries": [{
                "path": "archive-import/duplicate.md",
                "retained_path": "archive-import/canonical.md",
                "size": size,
                "sha256": hashlib.sha256(canonical).hexdigest(),
                "git_blob_sha": git_blob_sha1(canonical)
            }],
            "pending_review": []
        }
        path = root / "docs/REPOSITORY_DEDUPLICATION_RUN64.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(ledger), encoding="utf-8")
        return path

    def test_valid_ledger_verifies_deleted_path_and_canonical_hashes(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            ledger = self.write_fixture(root)
            report = audit(root, ledger)
            self.assertFalse(has_errors(report), report["errors"])
            self.assertEqual(1, report["verified_canonical_files"])
            self.assertEqual(1, report["deleted_count"])

    def test_deleted_path_must_be_absent(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            ledger = self.write_fixture(root, keep_deleted_absent=False)
            report = audit(root, ledger)
            self.assertTrue(has_errors(report))
            self.assertTrue(any("still exists" in error for error in report["errors"]))

    def test_canonical_hash_mismatch_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            ledger = self.write_fixture(root, canonical=b"changed")
            data = json.loads(ledger.read_text())
            data["entries"][0]["sha256"] = hashlib.sha256(b"original").hexdigest()
            ledger.write_text(json.dumps(data), encoding="utf-8")
            report = audit(root, ledger)
            self.assertTrue(has_errors(report))
            self.assertTrue(any("SHA-256 mismatch" in error for error in report["errors"]))

    def test_count_and_byte_totals_must_match(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            ledger = self.write_fixture(root, declared_count=2, declared_bytes=99)
            report = audit(root, ledger)
            self.assertTrue(has_errors(report))
            self.assertTrue(any("deleted_count" in error for error in report["errors"]))
            self.assertTrue(any("deleted_bytes" in error for error in report["errors"]))

    def test_pending_binary_must_remain_present_until_verified(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            ledger = self.write_fixture(root)
            archive = root / "archive-import"
            (archive / "pending.apk").write_bytes(b"apk!")
            (archive / "app-release.apk").write_bytes(b"apk!")
            data = json.loads(ledger.read_text())
            data["pending_review"] = [{
                "path": "archive-import/pending.apk",
                "retained_path": "archive-import/app-release.apk",
                "size": 4,
                "verification_status": "retained_pending_independent_binary_revalidation"
            }]
            ledger.write_text(json.dumps(data), encoding="utf-8")
            report = audit(root, ledger)
            self.assertFalse(has_errors(report), report["errors"])
            self.assertEqual(1, report["pending_binary_review"])


if __name__ == "__main__":
    unittest.main()

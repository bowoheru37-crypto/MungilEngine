#!/usr/bin/env python3
"""Create deterministic seed corpora for MUNGIL's libFuzzer targets."""
from __future__ import annotations

import argparse
from pathlib import Path
import struct
import zlib


def save_seed(active: bool = False, tombstone: bool = False) -> bytes:
    records = bytearray()
    for index in range(128):
        generation = 2 if tombstone and index == 0 else 1
        is_active = active and index == (1 if tombstone else 0)
        x, y, vx, vy = (120, -80, 3, -2) if is_active else (0, 0, 0, 0)
        records.extend(struct.pack("<HHiiiii", index, generation, x, y, vx, vy, int(is_active)))
    header = struct.pack(
        "<4sHHIII",
        b"MNG1",
        2,
        128,
        len(records),
        42,
        zlib.crc32(records) & 0xFFFFFFFF,
    )
    return header + records


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)

    empty = save_seed()
    active = save_seed(active=True, tombstone=True)
    (args.directory / "save_v2_empty.bin").write_bytes(empty)
    (args.directory / "save_v2_active_tombstone.bin").write_bytes(active)
    corrupted = bytearray(active)
    corrupted[-1] ^= 0x80
    (args.directory / "save_v2_bad_crc.bin").write_bytes(corrupted)

    (args.directory / "rle_valid.bin").write_bytes(bytes([3, 0x41, 2, 0x42]))
    (args.directory / "rle_zero_run.bin").write_bytes(bytes([0, 0x41]))
    (args.directory / "rle_odd_length.bin").write_bytes(bytes([1, 0x41, 2]))


if __name__ == "__main__":
    main()

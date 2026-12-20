"""Private ctypes declarations for the stable Mungil C ABI v1."""
import ctypes as ct
import os
import sys
from pathlib import Path

from .errors import AbiVersionError, NativeLibraryError

ABI_VERSION = 1
MAX_SERIALIZED_BYTES = 65_536

class NativeEntity(ct.Structure):
    _fields_ = [("x", ct.c_int32), ("y", ct.c_int32), ("vx", ct.c_int32), ("vy", ct.c_int32)]

def _candidate_names():
    if sys.platform == "win32":
        return ("mungil_abi.dll", "libmungil_abi.dll")
    if sys.platform == "darwin":
        return ("libmungil_abi.dylib", "mungil_abi.dylib")
    return ("libmungil_abi.so", "mungil_abi.so")

def _load_library():
    explicit = os.environ.get("MUNGIL_CORE_LIBRARY")
    if explicit:
        candidate = Path(explicit).expanduser()
        try:
            return ct.CDLL(str(candidate))
        except OSError as exc:
            raise NativeLibraryError(f"Unable to load explicitly configured MUNGIL_CORE_LIBRARY={candidate}: {exc}") from exc

    candidates = []
    for name in _candidate_names():
        candidates.extend([Path(name), Path("build") / name, Path("build") / "portable-core" / name, Path("portable-core") / "build" / name])
    errors = []
    seen = set()
    for candidate in candidates:
        key = str(candidate)
        if key in seen:
            continue
        seen.add(key)
        try:
            if candidate.is_file():
                return ct.CDLL(str(candidate))
        except OSError as exc:
            errors.append(f"{candidate}: {exc}")
    for name in _candidate_names():
        try:
            return ct.CDLL(name)
        except OSError as exc:
            errors.append(f"{name}: {exc}")
    detail = "; ".join(errors[-3:])
    raise NativeLibraryError("Unable to load Mungil C ABI v1. Set MUNGIL_CORE_LIBRARY to the absolute library path. " + detail)

def _configure(lib):
    void_pp = ct.POINTER(ct.c_void_p)
    signatures = {
        "mungil_abi_version": ([], ct.c_uint32),
        "mungil_abi_max_entities": ([], ct.c_uint32),
        "mungil_abi_max_serialized_bytes": ([], ct.c_uint32),
        "mungil_abi_world_create": ([void_pp], ct.c_int),
        "mungil_abi_world_destroy": ([void_pp], None),
        "mungil_abi_entity_spawn": ([ct.c_void_p, ct.c_int32, ct.c_int32, ct.POINTER(ct.c_uint32)], ct.c_int),
        "mungil_abi_entity_destroy": ([ct.c_void_p, ct.c_uint32], ct.c_int),
        "mungil_abi_entity_set_velocity": ([ct.c_void_p, ct.c_uint32, ct.c_int32, ct.c_int32], ct.c_int),
        "mungil_abi_entity_read": ([ct.c_void_p, ct.c_uint32, ct.POINTER(NativeEntity)], ct.c_int),
        "mungil_abi_world_step": ([ct.c_void_p], ct.c_int),
        "mungil_abi_world_get_tick": ([ct.c_void_p, ct.POINTER(ct.c_uint32)], ct.c_int),
        "mungil_abi_world_get_active_count": ([ct.c_void_p, ct.POINTER(ct.c_uint32)], ct.c_int),
        "mungil_abi_world_serialized_size": ([ct.POINTER(ct.c_size_t)], ct.c_int),
        "mungil_abi_world_serialize": ([ct.c_void_p, ct.POINTER(ct.c_uint8), ct.c_size_t, ct.POINTER(ct.c_size_t)], ct.c_int),
        "mungil_abi_world_deserialize": ([ct.c_void_p, ct.POINTER(ct.c_uint8), ct.c_size_t], ct.c_int),
    }
    for name, (args, result) in signatures.items():
        function = getattr(lib, name)
        function.argtypes = args
        function.restype = result
    return lib

LIB = _configure(_load_library())
_actual_version = LIB.mungil_abi_version()
if _actual_version != ABI_VERSION:
    raise AbiVersionError("ABI version check", _actual_version)

def serialized_capacity() -> int:
    from .errors import check_status
    size = ct.c_size_t(0)
    check_status("world serialized size", LIB.mungil_abi_world_serialized_size(ct.byref(size)))
    if size.value > MAX_SERIALIZED_BYTES:
        raise RuntimeError("native ABI reported a serialized size above its v1 bound")
    return size.value

"""Small wrappers around Mungil ABI v1 world operations."""
import ctypes as ct
from dataclasses import dataclass
from typing import Optional

_I32_MIN = -(2 ** 31)
_I32_MAX = (2 ** 31) - 1
_U32_MAX = (2 ** 32) - 1

def _checked_i32(value, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(f"{name} must be an integer")
    if value < _I32_MIN or value > _I32_MAX:
        raise ValueError(f"{name} is outside the signed 32-bit range")
    return value

def _checked_handle(value) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError("entity handle must be an integer")
    if value <= 0 or value > _U32_MAX:
        raise ValueError("entity handle is outside the unsigned 32-bit range")
    return value

from . import _native
from .errors import check_status

@dataclass(frozen=True)
class Entity:
    x: int
    y: int
    vx: int
    vy: int

class World:
    """Owns one native Mungil world; use a context manager or close()."""
    __slots__ = ("_handle",)

    def __init__(self):
        handle = ct.c_void_p()
        check_status("world create", _native.LIB.mungil_abi_world_create(ct.byref(handle)))
        if not handle.value:
            raise RuntimeError("world create returned a null native handle")
        self._handle: Optional[ct.c_void_p] = handle

    def _require_open(self):
        if self._handle is None or not self._handle.value:
            raise RuntimeError("Mungil World is closed")
        return self._handle

    def close(self):
        if self._handle is not None:
            _native.LIB.mungil_abi_world_destroy(ct.byref(self._handle))
            self._handle = None

    def __enter__(self):
        self._require_open()
        return self

    def __exit__(self, exc_type, exc, traceback):
        self.close()
        return False

    def __del__(self):
        try:
            self.close()
        except Exception:
            pass

    def spawn(self, x=0, y=0) -> int:
        x = _checked_i32(x, "x")
        y = _checked_i32(y, "y")
        handle = ct.c_uint32(0)
        check_status("entity spawn", _native.LIB.mungil_abi_entity_spawn(self._require_open(), x, y, ct.byref(handle)))
        return handle.value

    def destroy_entity(self, handle: int):
        handle = _checked_handle(handle)
        check_status("entity destroy", _native.LIB.mungil_abi_entity_destroy(self._require_open(), handle))

    def set_velocity(self, handle: int, vx: int, vy: int):
        handle = _checked_handle(handle)
        vx = _checked_i32(vx, "vx")
        vy = _checked_i32(vy, "vy")
        check_status("entity set velocity", _native.LIB.mungil_abi_entity_set_velocity(self._require_open(), handle, vx, vy))

    def read(self, handle: int) -> Entity:
        handle = _checked_handle(handle)
        native = _native.NativeEntity()
        check_status("entity read", _native.LIB.mungil_abi_entity_read(self._require_open(), handle, ct.byref(native)))
        return Entity(native.x, native.y, native.vx, native.vy)

    def step(self):
        check_status("world step", _native.LIB.mungil_abi_world_step(self._require_open()))

    @property
    def tick(self) -> int:
        value = ct.c_uint32(0)
        check_status("world get tick", _native.LIB.mungil_abi_world_get_tick(self._require_open(), ct.byref(value)))
        return value.value

    @property
    def active_count(self) -> int:
        value = ct.c_uint32(0)
        check_status("world get active count", _native.LIB.mungil_abi_world_get_active_count(self._require_open(), ct.byref(value)))
        return value.value

    def serialize(self) -> bytes:
        capacity = _native.serialized_capacity()
        if capacity <= 0:
            raise RuntimeError("native ABI returned an empty serialized capacity")
        buffer = (ct.c_uint8 * capacity)()
        written = ct.c_size_t(0)
        check_status("world serialize", _native.LIB.mungil_abi_world_serialize(self._require_open(), buffer, capacity, ct.byref(written)))
        if written.value > capacity:
            raise RuntimeError("native ABI returned an invalid serialized length")
        return bytes(buffer[:written.value])

    def deserialize(self, data: bytes):
        if not isinstance(data, bytes):
            raise TypeError("deserialize expects immutable bytes")
        if not data or len(data) > _native.MAX_SERIALIZED_BYTES:
            raise ValueError("serialized data length is outside ABI v1 bounds")
        buffer = (ct.c_uint8 * len(data)).from_buffer_copy(data)
        check_status("world deserialize", _native.LIB.mungil_abi_world_deserialize(self._require_open(), buffer, len(data)))

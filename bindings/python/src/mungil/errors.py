"""Typed errors for the Mungil Native C ABI."""
from enum import IntEnum

class Status(IntEnum):
    OK = 0
    ARGUMENT = 1
    RANGE = 2
    CAPACITY = 3
    NOT_FOUND = 4
    FORMAT = 5
    BUFFER_TOO_SMALL = 6
    CHECKSUM = 7
    OUT_OF_MEMORY = 8

class MungilError(RuntimeError):
    """Base exception raised by the Mungil SDK."""
    def __init__(self, operation: str, status: int):
        self.operation = operation
        try:
            self.status = Status(status)
            detail = self.status.name.lower().replace("_", " ")
        except ValueError:
            self.status = status
            detail = f"unknown native status {status}"
        super().__init__(f"{operation} failed: {detail} (status={status})")

class AbiVersionError(MungilError):
    """Unsupported native ABI version."""

class NativeLibraryError(ImportError):
    """Native ABI library could not be loaded."""

def check_status(operation: str, status: int) -> None:
    if status != Status.OK:
        raise MungilError(operation, status)

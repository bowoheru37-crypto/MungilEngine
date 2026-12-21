// Package mungil is a small Go adapter over Mungil Portable Core Native C ABI v1.
// It deliberately does not implement a second compiler, VM, parser, or runtime.
package mungil

/*
#cgo CFLAGS: -I${SRCDIR}/../../../portable-core/include
#cgo LDFLAGS: -lmungil_abi
#include <mungil/abi.h>
*/
import "C"

import (
	"errors"
	"fmt"
	"sync"
	"unsafe"
)

const (
	ABIVersion        = uint32(1)
	MaxSerializedSize = 65536
)

var (
	ErrClosed = errors.New("mungil world is closed")
	ErrABI    = errors.New("unsupported Mungil native ABI version")
)

type Entity struct {
	X, Y, VX, VY int32
}

type World struct {
	mu                 sync.Mutex
	ptr                *C.MungilAbiWorld
	maxSerializedBytes uint32
}

func statusError(operation string, status C.MungilAbiStatus) error {
	if status == C.MUNGIL_ABI_OK {
		return nil
	}
	return fmt.Errorf("%s failed: native ABI status %d", operation, int(status))
}

func nativeABIMetadata() (version uint32, maxSerializedBytes uint32) {
	return uint32(C.mungil_abi_version()), uint32(C.mungil_abi_max_serialized_bytes())
}

func validateABIMetadata(version, maxSerializedBytes uint32) error {
	if version != ABIVersion {
		return fmt.Errorf("%w: got version %d, want %d", ErrABI, version, ABIVersion)
	}
	if maxSerializedBytes == 0 || maxSerializedBytes > uint32(MaxSerializedSize) {
		return fmt.Errorf("%w: native maximum serialization size %d bytes is outside Go SDK limit 1..%d", ErrABI, maxSerializedBytes, MaxSerializedSize)
	}
	return nil
}

func NewWorld() (*World, error) {
	version, maxSerializedBytes := nativeABIMetadata()
	if err := validateABIMetadata(version, maxSerializedBytes); err != nil {
		return nil, err
	}
	var ptr *C.MungilAbiWorld
	if err := statusError("world create", C.mungil_abi_world_create(&ptr)); err != nil {
		return nil, err
	}
	if ptr == nil {
		return nil, errors.New("world create returned a null handle")
	}
	return &World{ptr: ptr, maxSerializedBytes: maxSerializedBytes}, nil
}

func (w *World) requireOpen() error {
	if w == nil || w.ptr == nil {
		return ErrClosed
	}
	return nil
}

func (w *World) Close() error {
	if w == nil {
		return nil
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.ptr != nil {
		C.mungil_abi_world_destroy(&w.ptr)
	}
	return nil
}

func (w *World) Spawn(x, y int32) (uint32, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return 0, err
	}
	var handle C.MungilAbiEntityHandle
	if err := statusError("entity spawn", C.mungil_abi_entity_spawn(w.ptr, C.int32_t(x), C.int32_t(y), &handle)); err != nil {
		return 0, err
	}
	return uint32(handle), nil
}

func (w *World) DestroyEntity(handle uint32) error {
	if handle == 0 {
		return errors.New("entity handle must be non-zero")
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return err
	}
	return statusError("entity destroy", C.mungil_abi_entity_destroy(w.ptr, C.MungilAbiEntityHandle(handle)))
}

func (w *World) SetVelocity(handle uint32, vx, vy int32) error {
	if handle == 0 {
		return errors.New("entity handle must be non-zero")
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return err
	}
	return statusError("entity set velocity", C.mungil_abi_entity_set_velocity(w.ptr, C.MungilAbiEntityHandle(handle), C.int32_t(vx), C.int32_t(vy)))
}

func (w *World) Read(handle uint32) (Entity, error) {
	if handle == 0 {
		return Entity{}, errors.New("entity handle must be non-zero")
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return Entity{}, err
	}
	var native C.MungilAbiEntity
	if err := statusError("entity read", C.mungil_abi_entity_read(w.ptr, C.MungilAbiEntityHandle(handle), &native)); err != nil {
		return Entity{}, err
	}
	return Entity{X: int32(native.x), Y: int32(native.y), VX: int32(native.vx), VY: int32(native.vy)}, nil
}

func (w *World) Step() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return err
	}
	return statusError("world step", C.mungil_abi_world_step(w.ptr))
}

func (w *World) Tick() (uint32, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return 0, err
	}
	var value C.uint32_t
	if err := statusError("world get tick", C.mungil_abi_world_get_tick(w.ptr, &value)); err != nil {
		return 0, err
	}
	return uint32(value), nil
}

func (w *World) ActiveCount() (uint32, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return 0, err
	}
	var value C.uint32_t
	if err := statusError("world get active count", C.mungil_abi_world_get_active_count(w.ptr, &value)); err != nil {
		return 0, err
	}
	return uint32(value), nil
}

func (w *World) Serialize() ([]byte, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return nil, err
	}
	var capacity C.size_t
	if err := statusError("world serialized size", C.mungil_abi_world_serialized_size(&capacity)); err != nil {
		return nil, err
	}
	size := uint64(capacity)
	if size == 0 || size > uint64(w.maxSerializedBytes) || size > MaxSerializedSize {
		return nil, fmt.Errorf("native ABI returned invalid serialization capacity %d (advertised maximum %d)", size, w.maxSerializedBytes)
	}
	buffer := make([]byte, int(size))
	var written C.size_t
	if err := statusError("world serialize", C.mungil_abi_world_serialize(w.ptr, (*C.uint8_t)(unsafe.Pointer(&buffer[0])), capacity, &written)); err != nil {
		return nil, err
	}
	length := uint64(written)
	if length > size {
		return nil, errors.New("native ABI returned an invalid serialized length")
	}
	return buffer[:int(length)], nil
}

func (w *World) Deserialize(data []byte) error {
	if len(data) == 0 || len(data) > MaxSerializedSize {
		return fmt.Errorf("serialized data length must be within 1..%d bytes", MaxSerializedSize)
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.requireOpen(); err != nil {
		return err
	}
	if uint64(len(data)) > uint64(w.maxSerializedBytes) {
		return fmt.Errorf("serialized data length %d exceeds native ABI maximum %d bytes", len(data), w.maxSerializedBytes)
	}
	return statusError("world deserialize", C.mungil_abi_world_deserialize(w.ptr, (*C.uint8_t)(unsafe.Pointer(&data[0])), C.size_t(len(data))))
}

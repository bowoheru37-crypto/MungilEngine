package mungil

import (
	"bytes"
	"errors"
	"testing"
)

func TestWorldLifecycleAndSerialization(t *testing.T) {
	world, err := NewWorld()
	if err != nil { t.Fatal(err) }
	defer world.Close()

	handle, err := world.Spawn(10, -4)
	if err != nil { t.Fatal(err) }
	if err := world.SetVelocity(handle, 3, 2); err != nil { t.Fatal(err) }
	if err := world.Step(); err != nil { t.Fatal(err) }
	entity, err := world.Read(handle)
	if err != nil { t.Fatal(err) }
	if entity != (Entity{X: 13, Y: -2, VX: 3, VY: 2}) { t.Fatalf("unexpected entity: %+v", entity) }

	tick, err := world.Tick()
	if err != nil || tick != 1 { t.Fatalf("tick=%d err=%v", tick, err) }
	count, err := world.ActiveCount()
	if err != nil || count != 1 { t.Fatalf("active count=%d err=%v", count, err) }

	snapshot, err := world.Serialize()
	if err != nil { t.Fatal(err) }
	restored, err := NewWorld()
	if err != nil { t.Fatal(err) }
	defer restored.Close()
	if err := restored.Deserialize(snapshot); err != nil { t.Fatal(err) }
	copy, err := restored.Read(handle)
	if err != nil || copy != entity { t.Fatalf("restored=%+v err=%v", copy, err) }
}

func TestCorruptRestoreFailsWithoutMutatingWorld(t *testing.T) {
	world, err := NewWorld()
	if err != nil { t.Fatal(err) }
	defer world.Close()
	handle, err := world.Spawn(7, 9)
	if err != nil { t.Fatal(err) }
	snapshot, err := world.Serialize()
	if err != nil { t.Fatal(err) }
	corrupt := append([]byte(nil), snapshot...)
	corrupt[len(corrupt)-1] ^= 0xff
	if err := world.Deserialize(corrupt); err == nil { t.Fatal("expected corrupt snapshot rejection") }
	entity, err := world.Read(handle)
	if err != nil || entity != (Entity{X: 7, Y: 9}) { t.Fatalf("state changed after failed restore: %+v err=%v", entity, err) }
	if bytes.Equal(snapshot, corrupt) { t.Fatal("test corruption did not change input") }
}

func TestCloseIsIdempotentAndRejectsOperations(t *testing.T) {
	world, err := NewWorld()
	if err != nil { t.Fatal(err) }
	if err := world.Close(); err != nil { t.Fatal(err) }
	if err := world.Close(); err != nil { t.Fatal(err) }
	if _, err := world.Spawn(0, 0); !errors.Is(err, ErrClosed) { t.Fatalf("expected ErrClosed, got %v", err) }
}

func TestRejectsZeroEntityHandle(t *testing.T) {
	world, err := NewWorld()
	if err != nil { t.Fatal(err) }
	defer world.Close()
	if _, err := world.Read(0); err == nil { t.Fatal("expected zero handle rejection") }
	if err := world.SetVelocity(0, 1, 1); err == nil { t.Fatal("expected zero handle rejection") }
	if err := world.DestroyEntity(0); err == nil { t.Fatal("expected zero handle rejection") }
}

"""Behavioral checks against a language-neutral, versioned fixture."""
import json
import unittest
from pathlib import Path

from mungil import Entity, World

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "world_conformance_v1.json").read_text(encoding="utf-8"))

class PortableWorldConformanceTests(unittest.TestCase):
    def test_world_step_and_serialization_roundtrip(self):
        self.assertEqual(FIXTURE["abiVersion"], 1)
        initial = FIXTURE["initial"]
        with World() as world:
            handle = world.spawn(initial["x"], initial["y"])
            world.set_velocity(handle, initial["vx"], initial["vy"])
            world.step()
            self.assertEqual(world.read(handle), Entity(**FIXTURE["afterOneStep"]))
            self.assertEqual(world.tick, FIXTURE["tickAfterOneStep"])
            self.assertEqual(world.active_count, FIXTURE["activeCount"])
            snapshot = world.serialize()
            with World() as restored:
                restored.deserialize(snapshot)
                self.assertEqual(restored.read(handle), world.read(handle))
                self.assertEqual(restored.tick, world.tick)
                self.assertEqual(restored.active_count, world.active_count)

if __name__ == "__main__":
    unittest.main()

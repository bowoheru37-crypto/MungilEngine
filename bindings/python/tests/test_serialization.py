import unittest
from mungil import MungilError, World

class SerializationSafetyTests(unittest.TestCase):
    def test_checksum_failure_does_not_replace_live_world(self):
        with World() as world:
            handle = world.spawn(7, -9)
            world.set_velocity(handle, 2, 5)
            world.step()
            before = world.read(handle)
            corrupt = bytearray(world.serialize())
            corrupt[-1] ^= 0x01
            with self.assertRaises(MungilError):
                world.deserialize(bytes(corrupt))
            self.assertEqual(world.read(handle), before)

    def test_rejects_empty_or_oversized_input_before_ffi(self):
        with World() as world:
            with self.assertRaises(ValueError):
                world.deserialize(b"")
            with self.assertRaises(ValueError):
                world.deserialize(b"x" * (65_536 + 1))

if __name__ == "__main__":
    unittest.main()

import unittest
from mungil import MungilError, World

class LifecycleTests(unittest.TestCase):
    def test_context_manager_closes_world(self):
        with World() as world:
            handle = world.spawn()
            self.assertGreater(handle, 0)
        with self.assertRaises(RuntimeError):
            _ = world.tick

    def test_stale_handle_is_rejected(self):
        with World() as world:
            handle = world.spawn()
            world.destroy_entity(handle)
            with self.assertRaises(MungilError):
                world.read(handle)

    def test_rejects_integer_overflow_before_ffi(self):
        with World() as world:
            for value in (-(2 ** 31) - 1, 2 ** 31):
                with self.subTest(value=value), self.assertRaises(ValueError):
                    world.spawn(value, 0)
                with self.subTest(value=value), self.assertRaises(ValueError):
                    world.set_velocity(world.spawn(), value, 0)
            with self.assertRaises(TypeError):
                world.spawn(True, 0)
            with self.assertRaises(TypeError):
                world.set_velocity(1, 1.5, 0)
            with self.assertRaises(ValueError):
                world.read(2 ** 32)
            with self.assertRaises(TypeError):
                world.destroy_entity(False)

    def test_close_is_idempotent(self):
        world = World()
        world.close()
        world.close()
        with self.assertRaises(RuntimeError):
            world.step()

if __name__ == "__main__":
    unittest.main()

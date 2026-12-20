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

    def test_close_is_idempotent(self):
        world = World()
        world.close()
        world.close()
        with self.assertRaises(RuntimeError):
            world.step()

if __name__ == "__main__":
    unittest.main()

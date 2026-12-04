# RUN77 — NPC World Integration

## Scope
RUN77 adds a bounded integration boundary from deterministic NPC intents to authoritative game-world systems. It does not claim that navigation, collision, animation, combat, inventory, trading, or quest implementations already exist.

## Architecture
- `NpcIntentWorldBridge3D` maps the existing `NpcIntent3D` action enum to a typed world command.
- Target-required actions are rejected when no target entity is supplied.
- `NpcWorldCommandQueue3D` is a fixed-capacity FIFO for one simulation thread. It rejects newest commands on overflow and never overwrites queued work.
- `NpcWorldCommandDispatcher3D` drains a bounded number of commands per simulation update into a non-blocking consumer adapter.
- `NpcWorldMemoryBridge3D` accepts validated world events into the existing bounded NPC memory ring.
- The owning engine systems remain responsible for entity existence, permissions, collision, line of sight, combat authority, inventory transactions, quest state, and animation transitions.

## Threading and performance
- Enqueue and dispatch belong to the fixed simulation/update thread, not the render loop.
- No inference, network access, file I/O, GPU calls, or blocking operations are performed.
- Queue capacity defaults to 128 and is capped at 1,024.
- Dispatch defaults to 8 command attempts per update and is capped at 64 attempts, including commands rejected by the consumer.
- Queue overflow rejects the newest command and increments a counter for diagnostics.
- The dispatcher does not retry failed consumer commands; the owning system can report a later world event or schedule a new intent.

## Security and authority
NPC commands are requests, not authority. Consumers must revalidate the NPC, target, distance, visibility, faction permissions, cooldowns, collision state, inventory ownership, and quest preconditions before applying effects. In particular, ATTACK must never directly mutate health through this bridge, and TRADE must never directly change inventory or currency.

## Not implemented by RUN77
- Concrete navigation/pathfinding or navmesh.
- Physics/collision solver or character controller.
- Animation graph/state machine.
- Combat resolution, inventory, economy, quest system.
- Persistent relationship or long-term memory storage.
- Local LLM inference, tokenizer, model weights, or voice synthesis.

## Validation
JVM tests cover action mapping, target validation, FIFO overflow behavior, bounded dispatch, invalid input rejection, and world-event memory feedback. Android JVM tests and APK builds must pass on the RUN77 commit before acceptance.

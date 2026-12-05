/**
 * Mungil Engine V7 — Deterministic FNV-1a Checksum & Zero-GC Event Bus API
 */

export function computeChecksum(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export type EngineEventHandler = (payload: unknown) => void;

export class MungilEngineApi {
  private readonly listeners = new Map<string, Set<EngineEventHandler>>();

  on(event: string, handler: EngineEventHandler): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set<EngineEventHandler>();
      this.listeners.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) {
        this.listeners.delete(event);
      }
    };
  }

  emit(event: string, payload?: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch {
        // Error boundary: never allow a plugin/listener failure to crash the main loop (NO FC)
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

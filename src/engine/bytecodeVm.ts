export const BytecodeOpcodes = {
  NOP: 0x0,
  SET: 0x1,
  ADD: 0x2,
  SUB: 0x3,
  SAY: 0x4,
  SPAWN: 0x5,
  END: 0xf,
} as const;

export interface CompiledBytecode {
  instructions: number[];
  errors: string[];
}

export interface BytecodeVmResult {
  halted: boolean;
  steps: number;
  registers: number[];
  log: string[];
}

export interface SeedWorldTile {
  x: number;
  y: number;
  kind: string;
}

export interface SeedWorldResult {
  seed: number;
  biome: string;
  difficulty: number;
  tiles: SeedWorldTile[];
}

export interface RlePackResult {
  header: string;
  originalBytes: number;
  packedBytes: number;
  ratioPct: number;
  bytes: Uint8Array;
}

export function compileBytecode(source: string): CompiledBytecode {
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));
  const words: number[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    const parts = line.split(/\s+/);
    const opName = parts[0].toUpperCase();
    const arg = parts[1] !== undefined ? parseInt(parts[1], 10) : 0;
    if (Number.isNaN(arg) || arg < 0 || arg > 0x0fff) {
      errors.push(`Line ${idx + 1}: operand ${parts[1] ?? ''} out of 12-bit range (0..4095)`);
      return;
    }
    let opCode: number;
    switch (opName) {
      case 'NOP': opCode = BytecodeOpcodes.NOP; break;
      case 'SET': opCode = BytecodeOpcodes.SET; break;
      case 'ADD': opCode = BytecodeOpcodes.ADD; break;
      case 'SUB': opCode = BytecodeOpcodes.SUB; break;
      case 'SAY': opCode = BytecodeOpcodes.SAY; break;
      case 'SPAWN': opCode = BytecodeOpcodes.SPAWN; break;
      case 'END':
      case 'HALT':
        opCode = BytecodeOpcodes.END;
        break;
      default:
        errors.push(`Line ${idx + 1}: unknown opcode ${opName}`);
        return;
    }
    words.push(((opCode & 0xf) << 12) | (arg & 0x0fff));
  });

  return { instructions: words, errors };
}

export function runBytecodeVm(instructions: number[], maxSteps = 256): BytecodeVmResult {
  const regs = new Array<number>(16).fill(0);
  const log: string[] = [];
  let pc = 0;
  let steps = 0;
  let halted = false;

  while (pc < instructions.length && steps < maxSteps) {
    const word = instructions[pc++];
    const op = (word >>> 12) & 0xf;
    const arg = word & 0x0fff;
    steps += 1;
    switch (op) {
      case BytecodeOpcodes.NOP:
        break;
      case BytecodeOpcodes.SET:
        regs[0] = arg;
        break;
      case BytecodeOpcodes.ADD:
        regs[0] += arg;
        break;
      case BytecodeOpcodes.SUB:
        regs[0] -= arg;
        break;
      case BytecodeOpcodes.SAY:
        regs[1] = arg;
        log.push(`SAY #${arg} (R0=${regs[0]})`);
        break;
      case BytecodeOpcodes.SPAWN:
        regs[2] += arg;
        log.push(`SPAWN entity x${arg} (total R2=${regs[2]})`);
        break;
      case BytecodeOpcodes.END:
        halted = true;
        pc = instructions.length;
        break;
    }
  }

  return { halted, steps, registers: regs, log };
}

export function createSeedRng(seed: number): () => number {
  let state = (seed | 0) === 0 ? 0x6d2b79f5 : seed | 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function generateSeedWorld(seed: number): SeedWorldResult {
  const rng = createSeedRng(seed);
  const biomes = ['Desa Fajar', 'Jembatan Badai', 'Menara Kala'];
  const biome = biomes[Math.min(2, Math.floor(rng() * biomes.length))];
  const difficulty = 1 + Math.floor(rng() * 5);
  const tiles: SeedWorldTile[] = [];
  for (let i = 0; i < 12; i += 1) {
    const kind =
      i === 0 ? 'spawn' :
      i === 11 ? 'gate' :
      rng() < 0.28 ? 'shard' :
      rng() < 0.55 ? 'enemy' : 'platform';
    tiles.push({ x: i * 64, y: 180 + Math.floor(rng() * 90), kind });
  }
  return { seed, biome, difficulty, tiles };
}

export function computeChecksum(text: string): string {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function packRleBytes(input: string): RlePackResult {
  const raw = new TextEncoder().encode(input);
  const out: number[] = Array.from(new TextEncoder().encode('MPAK7'));
  let i = 0;
  while (i < raw.length) {
    const b = raw[i];
    let run = 1;
    while (i + run < raw.length && raw[i + run] === b && run < 255) {
      run += 1;
    }
    out.push(run, b);
    i += run;
  }
  const bytes = new Uint8Array(out);
  const ratioPct = raw.length === 0 ? 100 : Math.floor((bytes.length * 100) / raw.length);
  return {
    header: 'MPAK7',
    originalBytes: raw.length,
    packedBytes: bytes.length,
    ratioPct,
    bytes,
  };
}

export function unpackRleBytes(packed: Uint8Array): string {
  if (packed.length < 5) return '';
  const magic = new TextDecoder().decode(packed.slice(0, 5));
  if (magic !== 'MPAK7') return '';
  const out: number[] = [];
  for (let i = 5; i + 1 < packed.length; i += 2) {
    const count = packed[i] & 0xff;
    const value = packed[i + 1];
    for (let k = 0; k < count; k += 1) out.push(value);
  }
  return new TextDecoder().decode(new Uint8Array(out));
}

export function runMungilApiSummary(command: string): string {
  const trimmed = command.trim();
  if (trimmed.startsWith('E.create')) return `Spawned entity via ${trimmed}`;
  if (trimmed.startsWith('E.move')) return `Displaced actor via ${trimmed}`;
  if (trimmed.startsWith('E.on')) return `Bound No-Code event rule via ${trimmed}`;
  if (trimmed.startsWith('E.playSound')) return `Triggered AudioPool16 SFX via ${trimmed}`;
  if (trimmed.startsWith('E.setMode')) return `Switched render pipeline via ${trimmed}`;
  if (trimmed.startsWith('E.setPhysics')) return `Applied physics profile via ${trimmed}`;
  if (trimmed.startsWith('E.cameraShake')) return `Queued camera impulse via ${trimmed}`;
  return `Executed MungilE command: ${trimmed}`;
}

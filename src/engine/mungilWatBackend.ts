/**
 * Mungil Language (.mg) Typed IR -> WebAssembly Text (WAT) Compiler Backend & Runtime (Issue #114).
 *
 * Lowers verified Typed IR (`mungil-ir-v1`) directly into capability-isolated,
 * deterministic-gas-metered WebAssembly Text (WAT), supporting all Typed IR constructs
 * including full signed 32-bit comparisons (`<`, `<=`, `>`, `>=`), runtime multiplication (`*`),
 * `min`/`max`/`clamp`, `q8` fixed-point math, embedded `SIN_Q8_LUT` linear memory,
 * and structured `$pc` + `br_table` control-flow dispatch.
 */

import { ASM_SANDBOX_MEM_WORDS } from './bytecode.ts';
import {
  MAX_MUNGIL_HOST_COMMANDS_PER_BATCH,
  type MungilHostCommand,
  type MungilHostCommandSink,
} from './mungilEngineHost.ts';
import {
  ALL_MUNGIL_CAPABILITIES,
  MAX_MUNGIL_IR_STEPS,
  checkAndLowerAstToIr,
  optimizeTypedIr,
  parseMungilSource,
  verifyTypedIr,
  type IrInstr,
  type MungilAstModule,
  type MungilCapability,
  type MungilCompileOptions,
  type MungilDiagnostic,
  type MungilIrExecutionResult,
  type TypedIrFunction,
  type TypedIrProgram,
} from './mungilLang.ts';

export const MUNGIL_WASM_HOST_ABI_VERSION = 1 as const;
export const MUNGIL_WASM_HOST_ABI_MODULE = 'mungil.v1' as const;
export type MungilWasmHostAbiVersion = 0 | 1;
export const MAX_MUNGIL_WASM_BINARY_BYTES = 2 * 1024 * 1024;

export const MUNGIL_WAT_SANDBOX_BASE_BYTES = 0;
export const MUNGIL_WAT_SANDBOX_BYTES = ASM_SANDBOX_MEM_WORDS * 4; // 256 bytes (64 x i32 slots)
export const MUNGIL_WAT_SIN_LUT_OFFSET = 256; // 64 x i16 entries (128 bytes: 256..383)

const SIN_Q8_LUT_I16 = new Int16Array(64);
for (let i = 0; i < 64; i += 1) {
  SIN_Q8_LUT_I16[i] = Math.round(Math.sin((i / 64) * Math.PI * 2) * 256);
}

export interface MungilWatLowerResult {
  ok: boolean;
  watSource: string;
  diagnostics: MungilDiagnostic[];
}

export interface MungilWatCompileResult {
  ok: boolean;
  diagnostics: MungilDiagnostic[];
  ast: MungilAstModule | null;
  ir: TypedIrProgram | null;
  watSource: string;
}

interface BasicBlock {
  index: number;
  labelIds: string[];
  body: IrInstr[];
}

function diag(
  code: string,
  severity: 'error' | 'warning',
  message: string,
  line = 1,
  col = 1,
  offset = 0
): MungilDiagnostic {
  return { code, severity, message, span: { line, col, offset } };
}

function sanitizeWatIdent(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9_]/g, '_');
  return cleaned.length > 0 ? cleaned : 'fn';
}

function encodeI16LutAsWatData(lut: Int16Array): string {
  let out = '';
  for (let i = 0; i < lut.length; i += 1) {
    const u16 = lut[i]! & 0xffff;
    const lo = (u16 & 0xff).toString(16).padStart(2, '0');
    const hi = ((u16 >> 8) & 0xff).toString(16).padStart(2, '0');
    out += `\\${lo}\\${hi}`;
  }
  return out;
}

function splitFunctionIntoBasicBlocks(fn: TypedIrFunction): BasicBlock[] {
  const blocks: BasicBlock[] = [];
  let pendingLabels: string[] = [];
  let curBody: IrInstr[] = [];

  const flush = () => {
    blocks.push({
      index: blocks.length,
      labelIds: pendingLabels,
      body: curBody,
    });
    pendingLabels = [];
    curBody = [];
  };

  for (const ins of fn.instrs) {
    if (ins.op === 'label') {
      if (curBody.length > 0) {
        flush();
      }
      pendingLabels.push(ins.id);
      continue;
    }
    curBody.push(ins);
    if (ins.op === 'jmp' || ins.op === 'jz' || ins.op === 'jnz' || ins.op === 'ret') {
      flush();
    }
  }

  if (curBody.length > 0 || pendingLabels.length > 0) {
    flush();
  }
  return blocks;
}

function computeMaxRegIndex(fn: TypedIrFunction): number {
  let maxReg = fn.tempCount - 1;
  for (const p of fn.params) {
    if (p.reg > maxReg) maxReg = p.reg;
  }
  for (const ins of fn.instrs) {
    if (ins.op === 'const') maxReg = Math.max(maxReg, ins.dst);
    else if (ins.op === 'copy' || ins.op === 'unary') maxReg = Math.max(maxReg, ins.dst, ins.src);
    else if (ins.op === 'binop') maxReg = Math.max(maxReg, ins.dst, ins.left, ins.right);
    else if (ins.op === 'intrinsic') {
      if (ins.dst !== null) maxReg = Math.max(maxReg, ins.dst);
      for (const a of ins.args) maxReg = Math.max(maxReg, a);
    } else if (ins.op === 'call') {
      if (ins.dst !== null) maxReg = Math.max(maxReg, ins.dst);
      for (const a of ins.args) maxReg = Math.max(maxReg, a);
    } else if (ins.op === 'jz' || ins.op === 'jnz') {
      maxReg = Math.max(maxReg, ins.cond);
    } else if (ins.op === 'ret' && ins.value !== null) {
      maxReg = Math.max(maxReg, ins.value);
    }
  }
  return maxReg;
}

/**
 * Lowers verified Typed IR (`mungil-ir-v1`) into deterministic, gas-metered WAT source.
 */
export function lowerTypedIrToWat(
  program: TypedIrProgram,
  options: {
    allowedCapabilities?: readonly MungilCapability[];
    hostAbiVersion?: MungilWasmHostAbiVersion;
  } = {}
): MungilWatLowerResult {
  const diagnostics: MungilDiagnostic[] = [];
  const hostAbiVersion = options.hostAbiVersion ?? MUNGIL_WASM_HOST_ABI_VERSION;
  if (hostAbiVersion !== 0 && hostAbiVersion !== 1) {
    diagnostics.push(diag('MGL071', 'error', 'Unsupported Mungil WASM host ABI version.'));
    return { ok: false, watSource: '', diagnostics };
  }
  const hostModule = hostAbiVersion === 1 ? MUNGIL_WASM_HOST_ABI_MODULE : 'env';

  // Validate externally supplied IR before reading any of its nested fields.
  // The verifier owns all structural checks and its call-graph walk is iterative.
  const verified = verifyTypedIr(program, {
    allowedCapabilities: options.allowedCapabilities,
    requireMain: false,
  });
  if (!verified.valid) {
    for (const err of verified.errors) {
      diagnostics.push(diag(err.includes('Capability') ? 'MGL042' : 'MGL071', 'error', err));
    }
    return { ok: false, watSource: '', diagnostics };
  }

  const fnMap = new Map<string, TypedIrFunction>();
  for (const fn of program.functions) {
    fnMap.set(fn.name, fn);
  }
  const mainFn = fnMap.get('main');
  if (!mainFn) {
    diagnostics.push(diag('MGL045', 'error', 'Cannot lower module to WAT without fn main().'));
    return { ok: false, watSource: '', diagnostics };
  }
  if (mainFn.params.length > 0) {
    diagnostics.push(diag('MGL046', 'error', '"fn main()" must take zero parameters for WAT target.'));
    return { ok: false, watSource: '', diagnostics };
  }

  const caps = new Set<MungilCapability>(program.capabilitiesUsed);
  const safeModName = program.moduleName.replace(/[\r\n]/g, ' ');
  const lines: string[] = [
    `(module ;; MUNGIL-WAT (${program.irVersion}) host_abi=${hostAbiVersion} module="${safeModName}"`,
  ];

  // Minimal capability-scoped host imports
  if (caps.has('emit')) {
    lines.push(`  (import "${hostModule}" "emit" (func $host_emit (param i32)))`);
  }
  if (caps.has('spawn3d')) {
    lines.push(`  (import "${hostModule}" "spawn3d" (func $host_spawn3d (param i32 i32 i32)))`);
  }
  if (caps.has('roty')) {
    lines.push(`  (import "${hostModule}" "roty" (func $host_roty (param i32) (result i32)))`);
  }

  // One fixed 64 KiB page bounds the sandbox memory and embedded lookup table.
  lines.push('  (memory (export "mem") 1 1)');
  lines.push(`  (data (i32.const ${MUNGIL_WAT_SIN_LUT_OFFSET}) "${encodeI16LutAsWatData(SIN_Q8_LUT_I16)}")`);
  lines.push('');
  lines.push('  (global $max_steps (mut i32) (i32.const 512))');
  lines.push('  (global $steps_used (mut i32) (i32.const 0))');
  lines.push('  (global $trap_code (mut i32) (i32.const 0)) ;; 0=OK 1=GAS_LIMIT 2=TRAP_MEM_OOB 3=RUNTIME_ERROR 4=TRAP_DIV_ZERO');
  lines.push('  (global $has_return (mut i32) (i32.const 0))');
  lines.push('  (global $return_value (mut i32) (i32.const 0))');
  lines.push('');
  lines.push('  (func $consume_step (result i32)');
  lines.push('    (if (i32.ge_s (global.get $steps_used) (global.get $max_steps))');
  lines.push('      (then');
  lines.push('        (global.set $trap_code (i32.const 1))');
  lines.push('        (return (i32.const 1))');
  lines.push('      )');
  lines.push('    )');
  lines.push('    (global.set $steps_used (i32.add (global.get $steps_used) (i32.const 1)))');
  lines.push('    (i32.const 0)');
  lines.push('  )');
  lines.push('');

  const emitFunction = (fn: TypedIrFunction): boolean => {
    const fnIdent = `$fn_${sanitizeWatIdent(fn.name)}`;
    const isVoid = fn.returnType === 'void';
    const paramRegSet = new Set<number>();
    const paramSig = fn.params
      .map((p) => {
        paramRegSet.add(p.reg);
        return `(param $r${p.reg} i32)`;
      })
      .join(' ');
    const retSig = isVoid ? '' : ' (result i32)';
    const earlyTrapRet = isVoid ? '(return)' : '(return (i32.const 0))';

    lines.push(`  (func ${fnIdent}${paramSig ? ` ${paramSig}` : ''}${retSig}`);
    lines.push('    (local $pc i32)');
    lines.push('    (local $tmp0 i32)');
    lines.push('    (local $tmp1 i32)');
    lines.push('    (local $tmp2 i32)');

    const maxReg = computeMaxRegIndex(fn);
    for (let r = 0; r <= maxReg; r += 1) {
      if (!paramRegSet.has(r)) {
        lines.push(`    (local $r${r} i32)`);
      }
    }

    const blocks = splitFunctionIntoBasicBlocks(fn);
    if (blocks.length === 0) {
      if (!isVoid) lines.push('    (i32.const 0)');
      lines.push('  )');
      lines.push('');
      return true;
    }

    const labelToBlock = new Map<string, number>();
    for (const blk of blocks) {
      for (const lbl of blk.labelIds) {
        labelToBlock.set(lbl, blk.index);
      }
    }

    lines.push('    (local.set $pc (i32.const 0))');
    lines.push('    (block $fn_done');
    lines.push('      (loop $dispatch');

    const baseIndent = '        ';
    // Open nested blocks from B-1 down to 0 so (br $B_k) breaks directly into block k's body
    for (let b = blocks.length - 1; b >= 0; b -= 1) {
      const pad = baseIndent + '  '.repeat(blocks.length - 1 - b);
      lines.push(`${pad}(block $B_${b}`);
    }

    const innerPad = baseIndent + '  '.repeat(blocks.length);
    const brTargets = blocks.map((b) => `$B_${b.index}`).join(' ');
    lines.push(`${innerPad}(br_table ${brTargets} $fn_done (local.get $pc))`);

    for (let b = 0; b < blocks.length; b += 1) {
      const blk = blocks[b]!;
      const closePad = baseIndent + '  '.repeat(blocks.length - 1 - b);
      lines.push(`${closePad}) ;; end $B_${b}`);
      const stmtPad = closePad;

      let terminated = false;
      for (const ins of blk.body) {
        if (ins.op === 'label') continue;
        lines.push(`${stmtPad}(if (call $consume_step) (then ${earlyTrapRet}))`);

        switch (ins.op) {
          case 'const':
            lines.push(`${stmtPad}(local.set $r${ins.dst} (i32.const ${ins.value | 0}))`);
            break;

          case 'copy':
            lines.push(`${stmtPad}(local.set $r${ins.dst} (local.get $r${ins.src}))`);
            break;

          case 'unary':
            if (ins.unaryOp === '-') {
              lines.push(`${stmtPad}(local.set $r${ins.dst} (i32.sub (i32.const 0) (local.get $r${ins.src})))`);
            } else if (ins.unaryOp === '~') {
              lines.push(`${stmtPad}(local.set $r${ins.dst} (i32.xor (local.get $r${ins.src}) (i32.const -1)))`);
            } else {
              lines.push(`${stmtPad}(local.set $r${ins.dst} (i32.eqz (local.get $r${ins.src})))`);
            }
            break;

          case 'binop': {
            const l = `(local.get $r${ins.left})`;
            const r = `(local.get $r${ins.right})`;
            if (ins.binop === '/' || ins.binop === '%') {
              lines.push(`${stmtPad}(local.set $tmp0 ${l})`);
              lines.push(`${stmtPad}(local.set $tmp1 ${r})`);
              lines.push(`${stmtPad}(if (i32.eqz (local.get $tmp1))`);
              lines.push(`${stmtPad}  (then`);
              lines.push(`${stmtPad}    (global.set $trap_code (i32.const 4))`);
              lines.push(`${stmtPad}    ${earlyTrapRet}`);
              lines.push(`${stmtPad}  )`);
              lines.push(`${stmtPad})`);
              lines.push(
                `${stmtPad}(if (i32.and (i32.eq (local.get $tmp0) (i32.const -2147483648)) (i32.eq (local.get $tmp1) (i32.const -1)))`
              );
              lines.push(
                `${stmtPad}  (then (local.set $r${ins.dst} (i32.const ${ins.binop === '/' ? '-2147483648' : '0'})))`
              );
              lines.push(
                `${stmtPad}  (else (local.set $r${ins.dst} (${ins.binop === '/' ? 'i32.div_s' : 'i32.rem_s'} (local.get $tmp0) (local.get $tmp1))))`
              );
              lines.push(`${stmtPad})`);
              break;
            }
            let expr = '';
            switch (ins.binop) {
              case '+': expr = `(i32.add ${l} ${r})`; break;
              case '-': expr = `(i32.sub ${l} ${r})`; break;
              case '*': expr = `(i32.mul ${l} ${r})`; break;
              case '*q': expr = `(i32.shr_s (i32.mul ${l} ${r}) (i32.const 8))`; break;
              case '&': expr = `(i32.and ${l} ${r})`; break;
              case '|': expr = `(i32.or ${l} ${r})`; break;
              case '^': expr = `(i32.xor ${l} ${r})`; break;
              case '<<': expr = `(i32.shl ${l} ${r})`; break;
              case '>>': expr = `(i32.shr_s ${l} ${r})`; break;
              case '==': expr = `(i32.eq ${l} ${r})`; break;
              case '!=': expr = `(i32.ne ${l} ${r})`; break;
              case '<': expr = `(i32.lt_s ${l} ${r})`; break;
              case '<=': expr = `(i32.le_s ${l} ${r})`; break;
              case '>': expr = `(i32.gt_s ${l} ${r})`; break;
              case '>=': expr = `(i32.ge_s ${l} ${r})`; break;
              case '&&': expr = `(i32.and (i32.ne ${l} (i32.const 0)) (i32.ne ${r} (i32.const 0)))`; break;
              case '||': expr = `(i32.or (i32.ne ${l} (i32.const 0)) (i32.ne ${r} (i32.const 0)))`; break;
            }
            lines.push(`${stmtPad}(local.set $r${ins.dst} ${expr})`);
            break;
          }

          case 'intrinsic': {
            const a0 = ins.args.length > 0 ? `(local.get $r${ins.args[0]!})` : '(i32.const 0)';
            const a1 = ins.args.length > 1 ? `(local.get $r${ins.args[1]!})` : '(i32.const 0)';
            const a2 = ins.args.length > 2 ? `(local.get $r${ins.args[2]!})` : '(i32.const 0)';
            const a3 = ins.args.length > 3 ? `(local.get $r${ins.args[3]!})` : '(i32.const 0)';
            const a4 = ins.args.length > 4 ? `(local.get $r${ins.args[4]!})` : '(i32.const 0)';
            const a5 = ins.args.length > 5 ? `(local.get $r${ins.args[5]!})` : '(i32.const 0)';
            switch (ins.name) {
              case 'sinq':
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.load16_s (i32.add (i32.const ${MUNGIL_WAT_SIN_LUT_OFFSET}) (i32.shl (i32.and ${a0} (i32.const 63)) (i32.const 1)))))`
                );
                break;
              case 'cosq':
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.load16_s (i32.add (i32.const ${MUNGIL_WAT_SIN_LUT_OFFSET}) (i32.shl (i32.and (i32.add ${a0} (i32.const 16)) (i32.const 63)) (i32.const 1)))))`
                );
                break;
              case 'abs':
                lines.push(`${stmtPad}(local.set $tmp0 ${a0})`);
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (select (i32.sub (i32.const 0) (local.get $tmp0)) (local.get $tmp0) (i32.lt_s (local.get $tmp0) (i32.const 0))))`
                );
                break;
              case 'sign':
                lines.push(`${stmtPad}(local.set $tmp0 ${a0})`);
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.sub (i32.gt_s (local.get $tmp0) (i32.const 0)) (i32.lt_s (local.get $tmp0) (i32.const 0))))`
                );
                break;
              case 'mulq':
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (i32.shr_s (i32.mul ${a0} ${a1}) (i32.const 8)))`);
                break;
              case 'lerpq':
                lines.push(`${stmtPad}(local.set $tmp0 ${a0})`);
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.add (local.get $tmp0) (i32.shr_s (i32.mul (i32.sub ${a1} (local.get $tmp0)) ${a2}) (i32.const 8))))`
                );
                break;
              case 'dot2q':
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.add (i32.shr_s (i32.mul ${a0} ${a2}) (i32.const 8)) (i32.shr_s (i32.mul ${a1} ${a3}) (i32.const 8))))`
                );
                break;
              case 'dist2sq_q':
                lines.push(`${stmtPad}(local.set $tmp0 ${a0})`);
                lines.push(`${stmtPad}(local.set $tmp1 ${a1})`);
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.add (i32.shr_s (i32.mul (local.get $tmp0) (local.get $tmp0)) (i32.const 8)) (i32.shr_s (i32.mul (local.get $tmp1) (local.get $tmp1)) (i32.const 8))))`
                );
                break;
              case 'dot3q':
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.add (i32.add (i32.shr_s (i32.mul ${a0} ${a3}) (i32.const 8)) (i32.shr_s (i32.mul ${a1} ${a4}) (i32.const 8))) (i32.shr_s (i32.mul ${a2} ${a5}) (i32.const 8))))`
                );
                break;
              case 'dist3sq_q':
                lines.push(
                  `${stmtPad}(local.set $r${ins.dst!} (i32.add (i32.add (i32.shr_s (i32.mul ${a0} ${a0}) (i32.const 8)) (i32.shr_s (i32.mul ${a1} ${a1}) (i32.const 8))) (i32.shr_s (i32.mul ${a2} ${a2}) (i32.const 8))))`
                );
                break;
              case 'min':
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (select ${a0} ${a1} (i32.lt_s ${a0} ${a1})))`);
                break;
              case 'max':
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (select ${a0} ${a1} (i32.gt_s ${a0} ${a1})))`);
                break;
              case 'clamp':
                lines.push(`${stmtPad}(local.set $tmp0 (select ${a1} ${a2} (i32.lt_s ${a1} ${a2})))`); // lo
                lines.push(`${stmtPad}(local.set $tmp1 (select ${a1} ${a2} (i32.gt_s ${a1} ${a2})))`); // hi
                lines.push(`${stmtPad}(local.set $tmp2 (select ${a0} (local.get $tmp1) (i32.lt_s ${a0} (local.get $tmp1))))`); // min(hi, v)
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (select (local.get $tmp0) (local.get $tmp2) (i32.gt_s (local.get $tmp0) (local.get $tmp2))))`);
                break;
              case 'to_q8':
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (i32.shl ${a0} (i32.const 8)))`);
                break;
              case 'from_q8':
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (i32.shr_s ${a0} (i32.const 8)))`);
                break;
              case 'rng_next':
                lines.push(`${stmtPad}(local.set $tmp0 (select (i32.const 1831565813) ${a0} (i32.eq ${a0} (i32.const 0))))`);
                lines.push(`${stmtPad}(local.set $tmp0 (i32.xor (local.get $tmp0) (i32.shl (local.get $tmp0) (i32.const 13))))`);
                lines.push(`${stmtPad}(local.set $tmp0 (i32.xor (local.get $tmp0) (i32.shr_u (local.get $tmp0) (i32.const 17))))`);
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (i32.xor (local.get $tmp0) (i32.shl (local.get $tmp0) (i32.const 5))))`);
                break;
              case 'emit':
                lines.push(`${stmtPad}(call $host_emit ${a0})`);
                break;
              case 'spawn3d':
                lines.push(`${stmtPad}(call $host_spawn3d ${a0} ${a1} ${a2})`);
                break;
              case 'roty':
                lines.push(`${stmtPad}(local.set $r${ins.dst!} (call $host_roty ${a0}))`);
                break;
              case 'mem_load': {
                if (ins.immSlot !== undefined) {
                  const slot = ins.immSlot;
                  if (slot < 0 || slot >= ASM_SANDBOX_MEM_WORDS) {
                    lines.push(`${stmtPad}(global.set $trap_code (i32.const 2))`);
                    lines.push(`${stmtPad}${earlyTrapRet}`);
                  } else {
                    lines.push(`${stmtPad}(local.set $r${ins.dst!} (i32.load (i32.const ${slot * 4})))`);
                  }
                } else {
                  lines.push(`${stmtPad}(local.set $tmp0 ${a0})`);
                  lines.push(
                    `${stmtPad}(if (i32.or (i32.lt_s (local.get $tmp0) (i32.const 0)) (i32.ge_s (local.get $tmp0) (i32.const ${ASM_SANDBOX_MEM_WORDS})))`
                  );
                  lines.push(`${stmtPad}  (then`);
                  lines.push(`${stmtPad}    (global.set $trap_code (i32.const 2))`);
                  lines.push(`${stmtPad}    ${earlyTrapRet}`);
                  lines.push(`${stmtPad}  )`);
                  lines.push(`${stmtPad})`);
                  lines.push(`${stmtPad}(local.set $r${ins.dst!} (i32.load (i32.shl (local.get $tmp0) (i32.const 2))))`);
                }
                break;
              }
              case 'mem_store': {
                if (ins.immSlot !== undefined) {
                  const slot = ins.immSlot;
                  if (slot < 0 || slot >= ASM_SANDBOX_MEM_WORDS) {
                    lines.push(`${stmtPad}(global.set $trap_code (i32.const 2))`);
                    lines.push(`${stmtPad}${earlyTrapRet}`);
                  } else {
                    lines.push(`${stmtPad}(i32.store (i32.const ${slot * 4}) ${a0})`);
                  }
                } else {
                  lines.push(`${stmtPad}(local.set $tmp0 ${a1})`);
                  lines.push(
                    `${stmtPad}(if (i32.or (i32.lt_s (local.get $tmp0) (i32.const 0)) (i32.ge_s (local.get $tmp0) (i32.const ${ASM_SANDBOX_MEM_WORDS})))`
                  );
                  lines.push(`${stmtPad}  (then`);
                  lines.push(`${stmtPad}    (global.set $trap_code (i32.const 2))`);
                  lines.push(`${stmtPad}    ${earlyTrapRet}`);
                  lines.push(`${stmtPad}  )`);
                  lines.push(`${stmtPad})`);
                  lines.push(`${stmtPad}(i32.store (i32.shl (local.get $tmp0) (i32.const 2)) ${a0})`);
                }
                break;
              }
            }
            break;
          }

          case 'call': {
            const calleeFn = fnMap.get(ins.callee);
            if (!calleeFn) {
              diagnostics.push(
                diag('MGL071', 'error', `Missing callee "${ins.callee}" during WAT lowering.`, ins.span.line, ins.span.col, ins.span.offset)
              );
              return false;
            }
            const callArgs = ins.args.map((r) => `(local.get $r${r})`).join(' ');
            const callExpr = `(call $fn_${sanitizeWatIdent(calleeFn.name)}${callArgs ? ` ${callArgs}` : ''})`;
            if (calleeFn.returnType === 'void' || ins.dst === null) {
              if (calleeFn.returnType !== 'void') {
                lines.push(`${stmtPad}(drop ${callExpr})`);
              } else {
                lines.push(`${stmtPad}${callExpr}`);
              }
            } else {
              lines.push(`${stmtPad}(local.set $r${ins.dst} ${callExpr})`);
            }
            lines.push(`${stmtPad}(if (global.get $trap_code) (then ${earlyTrapRet}))`);
            break;
          }

          case 'jmp': {
            const targetIdx = labelToBlock.get(ins.target);
            if (targetIdx === undefined) {
              diagnostics.push(diag('MGL071', 'error', `Undefined IR branch label "${ins.target}" in "${fn.name}".`));
              return false;
            }
            lines.push(`${stmtPad}(local.set $pc (i32.const ${targetIdx}))`);
            lines.push(`${stmtPad}(br $dispatch)`);
            terminated = true;
            break;
          }

          case 'jz': {
            const targetIdx = labelToBlock.get(ins.target);
            if (targetIdx === undefined) {
              diagnostics.push(diag('MGL071', 'error', `Undefined IR branch label "${ins.target}" in "${fn.name}".`));
              return false;
            }
            lines.push(`${stmtPad}(if (i32.eqz (local.get $r${ins.cond}))`);
            lines.push(`${stmtPad}  (then`);
            lines.push(`${stmtPad}    (local.set $pc (i32.const ${targetIdx}))`);
            lines.push(`${stmtPad}    (br $dispatch)`);
            lines.push(`${stmtPad}  )`);
            lines.push(`${stmtPad})`);
            if (b + 1 < blocks.length) {
              lines.push(`${stmtPad}(local.set $pc (i32.const ${b + 1}))`);
              lines.push(`${stmtPad}(br $dispatch)`);
            } else {
              lines.push(`${stmtPad}(br $fn_done)`);
            }
            terminated = true;
            break;
          }

          case 'jnz': {
            const targetIdx = labelToBlock.get(ins.target);
            if (targetIdx === undefined) {
              diagnostics.push(diag('MGL071', 'error', `Undefined IR branch label "${ins.target}" in "${fn.name}".`));
              return false;
            }
            lines.push(`${stmtPad}(if (i32.ne (local.get $r${ins.cond}) (i32.const 0))`);
            lines.push(`${stmtPad}  (then`);
            lines.push(`${stmtPad}    (local.set $pc (i32.const ${targetIdx}))`);
            lines.push(`${stmtPad}    (br $dispatch)`);
            lines.push(`${stmtPad}  )`);
            lines.push(`${stmtPad})`);
            if (b + 1 < blocks.length) {
              lines.push(`${stmtPad}(local.set $pc (i32.const ${b + 1}))`);
              lines.push(`${stmtPad}(br $dispatch)`);
            } else {
              lines.push(`${stmtPad}(br $fn_done)`);
            }
            terminated = true;
            break;
          }

          case 'ret':
            if (isVoid || ins.value === null) {
              lines.push(`${stmtPad}(return${isVoid ? '' : ' (i32.const 0)'})`);
            } else {
              lines.push(`${stmtPad}(return (local.get $r${ins.value}))`);
            }
            terminated = true;
            break;
        }
      }

      if (!terminated) {
        if (b + 1 < blocks.length) {
          lines.push(`${stmtPad}(local.set $pc (i32.const ${b + 1}))`);
          lines.push(`${stmtPad}(br $dispatch)`);
        } else {
          lines.push(`${stmtPad}(br $fn_done)`);
        }
      }
    }

    lines.push('      ) ;; end $dispatch');
    lines.push('    ) ;; end $fn_done');
    if (!isVoid) {
      lines.push('    (i32.const 0)');
    }
    lines.push('  )');
    lines.push('');
    return true;
  };

  for (const fn of program.functions) {
    if (!emitFunction(fn)) {
      return { ok: false, watSource: '', diagnostics };
    }
  }

  // Exported deterministic entrypoint: resets sandbox memory, enforces bounded gas, invokes main()
  lines.push('  (func (export "main") (param $limit i32) (result i32)');
  lines.push('    (local $i i32)');
  lines.push('    (local.set $i (i32.const 0))');
  lines.push('    (loop $zero_mem');
  lines.push(`      (i32.store (local.get $i) (i32.const 0))`);
  lines.push('      (local.set $i (i32.add (local.get $i) (i32.const 4)))');
  lines.push(`      (br_if $zero_mem (i32.lt_u (local.get $i) (i32.const ${MUNGIL_WAT_SANDBOX_BYTES})))`);
  lines.push('    )');
  lines.push('    (if (i32.lt_s (local.get $limit) (i32.const 1))');
  lines.push('      (then (global.set $max_steps (i32.const 1)))');
  lines.push('      (else');
  lines.push(`        (if (i32.gt_s (local.get $limit) (i32.const ${MAX_MUNGIL_IR_STEPS}))`);
  lines.push(`          (then (global.set $max_steps (i32.const ${MAX_MUNGIL_IR_STEPS})))`);
  lines.push('          (else (global.set $max_steps (local.get $limit)))');
  lines.push('        )');
  lines.push('      )');
  lines.push('    )');
  lines.push('    (global.set $steps_used (i32.const 0))');
  lines.push('    (global.set $trap_code (i32.const 0))');
  lines.push('    (global.set $has_return (i32.const 0))');
  lines.push('    (global.set $return_value (i32.const 0))');
  if (mainFn.returnType === 'void') {
    lines.push('    (call $fn_main)');
  } else {
    lines.push('    (global.set $return_value (call $fn_main))');
    lines.push('    (if (i32.eqz (global.get $trap_code))');
    lines.push('      (then (global.set $has_return (i32.const 1)))');
    lines.push('    )');
  }
  lines.push('    (global.get $trap_code)');
  lines.push('  )');
  lines.push('  (func (export "get_steps") (result i32) (global.get $steps_used))');
  lines.push('  (func (export "get_trap") (result i32) (global.get $trap_code))');
  lines.push('  (func (export "get_return_value") (result i32) (global.get $return_value))');
  lines.push('  (func (export "get_has_return") (result i32) (global.get $has_return))');
  lines.push(`  (global (export "host_abi_version") i32 (i32.const ${hostAbiVersion}))`);
  lines.push(')');

  return {
    ok: true,
    watSource: lines.join('\n'),
    diagnostics,
  };
}

/**
 * End-to-end `.mg` source -> Typed IR -> WAT compiler pipeline.
 */
export function compileMungilToWat(
  source: string,
  options: MungilCompileOptions & { hostAbiVersion?: MungilWasmHostAbiVersion } = {}
): MungilWatCompileResult {
  const parsed = parseMungilSource(source);
  if (!parsed.ast || parsed.diagnostics.some((d) => d.severity === 'error')) {
    return {
      ok: false,
      diagnostics: parsed.diagnostics,
      ast: null,
      ir: null,
      watSource: '',
    };
  }

  const checked = checkAndLowerAstToIr(parsed.ast, options);
  if (!checked.ir || checked.diagnostics.some((d) => d.severity === 'error')) {
    return {
      ok: false,
      diagnostics: checked.diagnostics,
      ast: null,
      ir: null,
      watSource: '',
    };
  }

  const ir = options.optimize === false ? checked.ir : optimizeTypedIr(checked.ir);
  const lowered = lowerTypedIrToWat(ir, {
    allowedCapabilities: options.allowedCapabilities,
    hostAbiVersion: options.hostAbiVersion,
  });
  if (!lowered.ok) {
    return {
      ok: false,
      diagnostics: [...checked.diagnostics, ...lowered.diagnostics],
      ast: null,
      ir: null,
      watSource: '',
    };
  }

  return {
    ok: true,
    diagnostics: [...checked.diagnostics, ...lowered.diagnostics],
    ast: parsed.ast,
    ir,
    watSource: lowered.watSource,
  };
}

const TRAP_CODE_MAP: Record<number, MungilIrExecutionResult['trap']> = {
  0: 'OK',
  1: 'GAS_LIMIT',
  2: 'TRAP_MEM_OOB',
  3: 'RUNTIME_ERROR',
  4: 'TRAP_DIV_ZERO',
};

/**
 * Instantiates and executes compiled Mungil WASM bytes in a capability-isolated
 * linear memory sandbox, producing the exact `MungilIrExecutionResult` contract for differential checks.
 */
const MUNGIL_WASM_PAGE_BYTES = 64 * 1024;

function readWasmU32Leb(bytes: Uint8Array, offset: number): { value: number; next: number } | null {
  let value = 0;
  let cursor = offset;
  for (let index = 0; index < 5; index += 1) {
    if (cursor >= bytes.length) return null;
    const byte = bytes[cursor++]!;
    if (index === 4 && (byte & 0xf0) !== 0) return null;
    value |= (byte & 0x7f) << (index * 7);
    if ((byte & 0x80) === 0) return { value: value >>> 0, next: cursor };
  }
  return null;
}

/**
 * Inspect the bounded WebAssembly memory and start sections without instantiating.
 * A start section is rejected because the runtime invokes it automatically,
 * before the Mungil metered main() function can enforce its instruction budget.
 * WebAssembly.validate() must run before this function.
 */
function inspectWasmModulePolicy(
  bytes: Uint8Array
): { minimumPages: number; maximumPages: number | null; hasStartSection: boolean } | null {
  if (bytes.length < 8) return null;
  let cursor = 8;
  let memoryLimits: { minimumPages: number; maximumPages: number | null } | null = null;
  let hasStartSection = false;

  while (cursor < bytes.length) {
    const sectionId = bytes[cursor++]!;
    const sectionLength = readWasmU32Leb(bytes, cursor);
    if (!sectionLength) return null;
    cursor = sectionLength.next;
    const sectionEnd = cursor + sectionLength.value;
    if (sectionEnd > bytes.length) return null;

    if (sectionId === 5) {
      if (memoryLimits !== null) return null;
      const count = readWasmU32Leb(bytes, cursor);
      if (!count || count.value !== 1) return null;
      const flags = readWasmU32Leb(bytes, count.next);
      if (!flags || (flags.value !== 0 && flags.value !== 1)) return null;
      const minimum = readWasmU32Leb(bytes, flags.next);
      if (!minimum) return null;
      let maximumPages: number | null = null;
      let next = minimum.next;
      if (flags.value === 1) {
        const maximum = readWasmU32Leb(bytes, next);
        if (!maximum) return null;
        maximumPages = maximum.value;
        next = maximum.next;
      }
      if (next !== sectionEnd) return null;
      memoryLimits = { minimumPages: minimum.value, maximumPages };
    } else if (sectionId === 8) {
      // Validated Wasm start payload is one function-index LEB.
      const startFunction = readWasmU32Leb(bytes, cursor);
      if (!startFunction || startFunction.next !== sectionEnd) return null;
      hasStartSection = true;
    }

    cursor = sectionEnd;
  }

  if (!memoryLimits) return null;
  return { ...memoryLimits, hasStartSection };
}

export async function executeMungilWasmBytes(
  wasmBytes: Uint8Array,
  options: {
    maxSteps?: number;
    allowedCapabilities?: readonly MungilCapability[];
    allowLegacyEnv?: boolean;
    hostCommandSink?: MungilHostCommandSink;
  } = {}
): Promise<MungilIrExecutionResult> {
  const maxSteps = Number.isFinite(options.maxSteps)
    ? Math.max(1, Math.min(MAX_MUNGIL_IR_STEPS, Math.floor(options.maxSteps!)))
    : 512;
  const spawned3d: Array<{ x: number; y: number; z: number }> = [];
  const log: string[] = [];
  let yawDeg = 0;
  const hostCommands: MungilHostCommand[] = [];
  let hostCommandOverflow = false;
  const stageHostCommand = (command: MungilHostCommand): void => {
    // Preserve the historical no-sink execution path: staging and its new
    // batch ceiling apply only when the caller opts into engine integration.
    if (!options.hostCommandSink) return;
    if (hostCommands.length >= MAX_MUNGIL_HOST_COMMANDS_PER_BATCH) {
      hostCommandOverflow = true;
      return;
    }
    hostCommands.push(Object.freeze(command));
  };
  const failure = (message: string): MungilIrExecutionResult => ({
    halted: false,
    trap: 'RUNTIME_ERROR',
    steps: 0,
    returnValue: null,
    memoryNonZero: [],
    spawned3d,
    yawDeg,
    log: ['[RUNTIME ERROR] ' + message],
  });

  if (!(wasmBytes instanceof Uint8Array) || wasmBytes.byteLength === 0 || wasmBytes.byteLength > MAX_MUNGIL_WASM_BINARY_BYTES) {
    return failure('WASM binary size is invalid or exceeds the bounded 2 MiB limit');
  }

  const owned = new Uint8Array(wasmBytes.byteLength);
  owned.set(wasmBytes);
  if (!WebAssembly.validate(owned.buffer)) {
    return failure('Invalid WebAssembly binary');
  }

  let module: WebAssembly.Module;
  try {
    module = await WebAssembly.compile(owned.buffer);
  } catch {
    return failure('WebAssembly module compilation failed');
  }

  // Only the versioned Mungil ABI or the explicitly permitted legacy env
  // namespace may be linked. Memory/table/global imports are never accepted.
  const allowedCapabilities = new Set<MungilCapability>(
    options.allowedCapabilities ?? ALL_MUNGIL_CAPABILITIES
  );
  const capabilityByImport = new Map<string, MungilCapability>([
    ['emit', 'emit'],
    ['spawn3d', 'spawn3d'],
    ['roty', 'roty'],
  ]);
  let importedAbi: MungilWasmHostAbiVersion | null = null;
  for (const imported of WebAssembly.Module.imports(module)) {
    if (imported.kind !== 'function') {
      return failure('Unsupported WASM import kind "' + imported.kind + '"');
    }
    const abi = imported.module === MUNGIL_WASM_HOST_ABI_MODULE
      ? 1
      : imported.module === 'env'
        ? 0
        : null;
    if (abi === null) {
      return failure('Untrusted WASM import namespace "' + imported.module + '" is not allowed');
    }
    if (abi === 0 && options.allowLegacyEnv === false) {
      return failure('Legacy unversioned WASM host imports are disabled by policy');
    }
    if (importedAbi !== null && importedAbi !== abi) {
      return failure('Mixed legacy and versioned WASM host ABI imports are not allowed');
    }
    importedAbi = abi;
    const capability = capabilityByImport.get(imported.name);
    if (!capability) {
      return failure('Unknown WASM host import "' + imported.name + '"');
    }
    if (!allowedCapabilities.has(capability)) {
      return failure('WASM host capability "' + capability + '" is denied by policy');
    }
  }

  const modulePolicy = inspectWasmModulePolicy(owned);
  if (!modulePolicy) {
    return failure('WASM module must define exactly one Mungil linear memory');
  }
  if (modulePolicy.hasStartSection) {
    return failure('WASM start sections are not allowed; execution must begin at the metered Mungil main() export');
  }
  const allowLegacyUnboundedMemory = importedAbi === 0 && options.allowLegacyEnv !== false;
  if (
    modulePolicy.minimumPages !== 1 ||
    (modulePolicy.maximumPages !== 1 && !(modulePolicy.maximumPages === null && allowLegacyUnboundedMemory))
  ) {
    return failure('WASM linear memory must be one bounded 64 KiB page');
  }

  const hostImports = {
    emit: (value: number) => {
      const normalized = value | 0;
      stageHostCommand({ type: 'emit', value: normalized });
      if (log.length < MAX_MUNGIL_IR_STEPS) log.push('EMIT=' + normalized);
    },
    spawn3d: (x: number, y: number, z: number) => {
      const command = { x: x | 0, y: y | 0, z: z | 0 };
      stageHostCommand({ type: 'spawn3d', ...command });
      if (spawned3d.length < 32) spawned3d.push(command);
      if (log.length < MAX_MUNGIL_IR_STEPS) log.push('SPAWN3D (' + command.x + ', ' + command.y + ', ' + command.z + ')');
    },
    roty: (angle: number) => {
      const normalizedAngle = angle | 0;
      yawDeg = (Math.imul(normalizedAngle, 360) >> 6) % 360;
      stageHostCommand({ type: 'roty', angle: normalizedAngle, yawDeg: yawDeg | 0 });
      if (log.length < MAX_MUNGIL_IR_STEPS) log.push('ROTY yaw=' + yawDeg + '°');
      return yawDeg | 0;
    },
  };

  let instance: WebAssembly.Instance;
  try {
    instance = await WebAssembly.instantiate(module, {
      env: hostImports,
      [MUNGIL_WASM_HOST_ABI_MODULE]: hostImports,
    });
  } catch {
    return failure('WASM import linking failed');
  }

  const exports = instance.exports as {
    mem?: WebAssembly.Memory;
    main?: (limit: number) => number;
    get_steps?: () => number;
    get_trap?: () => number;
    get_return_value?: () => number;
    get_has_return?: () => number;
    host_abi_version?: WebAssembly.Global;
  };

  if (typeof exports.main !== 'function' || !(exports.mem instanceof WebAssembly.Memory)) {
    return failure('Missing Mungil WASM ABI exports (main/mem)');
  }
  if (exports.mem.buffer.byteLength !== MUNGIL_WASM_PAGE_BYTES) {
    return failure('WASM linear memory size changed after instantiation');
  }

  if (exports.host_abi_version instanceof WebAssembly.Global) {
    const reportedAbi = Number(exports.host_abi_version.value) | 0;
    if (reportedAbi !== 0 && reportedAbi !== MUNGIL_WASM_HOST_ABI_VERSION) {
      return failure('Unsupported Mungil WASM host ABI version ' + reportedAbi);
    }
    if (reportedAbi === 0 && options.allowLegacyEnv === false) {
      return failure('Legacy WASM host ABI v0 is disabled by policy');
    }
    if (importedAbi !== null && reportedAbi !== importedAbi) {
      return failure('WASM import namespace and exported host ABI version do not match');
    }
  } else if (options.allowLegacyEnv === false || importedAbi !== 0) {
    return failure('WASM module is missing the required versioned host ABI export');
  }

  let trapCode: number;
  try {
    trapCode = exports.main(maxSteps) | 0;
  } catch {
    return failure('WASM entrypoint trapped outside the Mungil deterministic trap contract');
  }
  const steps = typeof exports.get_steps === 'function' ? exports.get_steps() | 0 : 0;
  const hasRet = typeof exports.get_has_return === 'function' ? (exports.get_has_return() | 0) !== 0 : false;
  const returnValue = hasRet && typeof exports.get_return_value === 'function' ? exports.get_return_value() | 0 : null;
  const trap = TRAP_CODE_MAP[trapCode] ?? 'RUNTIME_ERROR';

  const memView = new Int32Array(exports.mem.buffer, 0, ASM_SANDBOX_MEM_WORDS);
  const memoryNonZero: Array<{ slot: number; value: number }> = [];
  for (let i = 0; i < ASM_SANDBOX_MEM_WORDS; i += 1) {
    if (memView[i] !== 0) memoryNonZero.push({ slot: i, value: memView[i]! });
  }

  const executionResult: MungilIrExecutionResult = {
    halted: trap === 'OK',
    trap,
    steps,
    returnValue,
    memoryNonZero,
    spawned3d,
    yawDeg,
    log,
  };

  // Side effects are committed as one bounded batch only after successful
  // metered execution. A trap or over-budget batch never partially mutates
  // the host engine.
  if (hostCommandOverflow) {
    return {
      ...executionResult,
      halted: false,
      trap: 'RUNTIME_ERROR',
      log: [...log, '[HOST COMMAND BUDGET] WASM execution exceeded the 256-command atomic batch limit.'],
    };
  }
  if (trap === 'OK' && options.hostCommandSink && hostCommands.length > 0) {
    let committed = false;
    try {
      const immutableBatch = Object.freeze(hostCommands.slice());
      committed = options.hostCommandSink.commitBatch(immutableBatch) === true;
    } catch {
      committed = false;
    }
    if (!committed) {
      return {
        ...executionResult,
        halted: false,
        trap: 'RUNTIME_ERROR',
        log: [...log, '[HOST COMMAND REJECTED] Engine host did not accept the atomic command batch.'],
      };
    }
  }

  return executionResult;
}

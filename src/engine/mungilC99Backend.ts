/**
 * MungilLang Typed IR v1 -> portable C99 backend.
 *
 * Emits freestanding-style C99 source with a caller-owned, fixed-capacity context.
 * This backend intentionally supports only the current scalar Typed IR v1 contract.
 * It does not emit native machine code and does not alter MBIN2 or WASM ABIs.
 */
import {
  MAX_MUNGIL_IR_STEPS,
  checkAndLowerAstToIr,
  compileMungilProject,
  optimizeTypedIr,
  parseMungilSource,
  verifyTypedIr,
  type IrInstr,
  type MungilCapability,
  type MungilCompileOptions,
  type MungilAstModule,
  type MungilDiagnostic,
  type MungilProjectCompileOptions,
  type MungilProjectModuleSource,
  type TypedIrFunction,
  type TypedIrProgram,
} from './mungilLang.ts';

export const MUNGIL_C99_ABI_VERSION = 1 as const;
export const MUNGIL_C99_MAX_SOURCE_CHARS = 1_048_576;
export const MUNGIL_C99_MAX_REGISTERS_PER_FUNCTION = 128;
export const MUNGIL_C99_MEMORY_WORDS = 64;
export const MUNGIL_C99_MAX_SPAWNED = 32;
export const MUNGIL_C99_MAX_EMITTED = MAX_MUNGIL_IR_STEPS;

const CAP_BITS: Readonly<Record<MungilCapability, number>> = Object.freeze({
  emit: 1,
  spawn3d: 2,
  roty: 4,
  mem: 8,
});
const SIN_Q8_LUT = Array.from(
  { length: 64 },
  (_, i) => Math.round(Math.sin((i / 64) * Math.PI * 2) * 256)
);

export interface MungilC99LowerResult {
  ok: boolean;
  cSource: string;
  diagnostics: MungilDiagnostic[];
  requiredCapabilities: number;
}

function diagnostic(code: string, message: string): MungilDiagnostic {
  return {
    code,
    severity: 'error',
    message,
    span: { line: 1, col: 1, offset: 0 },
  };
}

function cInt(value: number): string {
  return value === -0x80000000 ? 'INT32_MIN' : String(value);
}

function cFunctionName(index: number): string {
  return 'mungil_fn_' + index;
}

function cParamList(fn: TypedIrFunction): string {
  if (fn.params.length === 0) return 'MungilC99Context *ctx';
  return 'MungilC99Context *ctx, ' +
    fn.params.map((_, i) => 'int32_t a' + i).join(', ');
}

function emitIntrinsic(ins: Extract<IrInstr, { op: 'intrinsic' }>): string[] {
  const dst = ins.dst === null ? null : 'r[' + ins.dst + ']';
  const a0 = ins.args.length > 0 ? 'r[' + ins.args[0] + ']' : '0';
  const a1 = ins.args.length > 1 ? 'r[' + ins.args[1] + ']' : '0';
  const a2 = ins.args.length > 2 ? 'r[' + ins.args[2] + ']' : '0';
  const a3 = ins.args.length > 3 ? 'r[' + ins.args[3] + ']' : '0';
  const a4 = ins.args.length > 4 ? 'r[' + ins.args[4] + ']' : '0';
  const a5 = ins.args.length > 5 ? 'r[' + ins.args[5] + ']' : '0';
  const assign = (expr: string): string[] => dst === null ? ['(void)(' + expr + ');'] : [dst + ' = ' + expr + ';'];
  switch (ins.name) {
    case 'sinq':
      return assign('mungil_sin_q8[(uint32_t)' + a0 + ' & 63u]');
    case 'cosq':
      return assign('mungil_sin_q8[((uint32_t)' + a0 + ' + 16u) & 63u]');
    case 'mulq':
      return assign('mungil_asr32(mungil_i32_mul(' + a0 + ', ' + a1 + '), 8u)');
    case 'lerpq':
      return assign('mungil_i32_add(' + a0 + ', mungil_asr32(mungil_i32_mul(mungil_i32_sub(' + a1 + ', ' + a0 + '), ' + a2 + '), 8u))');
    case 'dot2q':
      return assign('mungil_i32_add(mungil_asr32(mungil_i32_mul(' + a0 + ', ' + a2 + '), 8u), mungil_asr32(mungil_i32_mul(' + a1 + ', ' + a3 + '), 8u))');
    case 'dist2sq_q':
      return assign('mungil_i32_add(mungil_asr32(mungil_i32_mul(' + a0 + ', ' + a0 + '), 8u), mungil_asr32(mungil_i32_mul(' + a1 + ', ' + a1 + '), 8u))');
    case 'dot3q':
      return assign('mungil_i32_add(mungil_i32_add(mungil_asr32(mungil_i32_mul(' + a0 + ', ' + a3 + '), 8u), mungil_asr32(mungil_i32_mul(' + a1 + ', ' + a4 + '), 8u)), mungil_asr32(mungil_i32_mul(' + a2 + ', ' + a5 + '), 8u))');
    case 'dist3sq_q':
      return assign('mungil_i32_add(mungil_i32_add(mungil_asr32(mungil_i32_mul(' + a0 + ', ' + a0 + '), 8u), mungil_asr32(mungil_i32_mul(' + a1 + ', ' + a1 + '), 8u)), mungil_asr32(mungil_i32_mul(' + a2 + ', ' + a2 + '), 8u))');
    case 'abs':
      return assign('(' + a0 + ' < 0 ? mungil_i32_from_u32(0u - (uint32_t)' + a0 + ') : ' + a0 + ')');
    case 'sign':
      return assign('(' + a0 + ' > 0 ? 1 : (' + a0 + ' < 0 ? -1 : 0))');
    case 'min':
      return assign('(' + a0 + ' < ' + a1 + ' ? ' + a0 + ' : ' + a1 + ')');
    case 'max':
      return assign('(' + a0 + ' > ' + a1 + ' ? ' + a0 + ' : ' + a1 + ')');
    case 'clamp':
      return assign('(' + a0 + ' < (' + a1 + ' < ' + a2 + ' ? ' + a1 + ' : ' + a2 + ') ? (' + a1 + ' < ' + a2 + ' ? ' + a1 + ' : ' + a2 + ') : (' + a0 + ' > (' + a1 + ' > ' + a2 + ' ? ' + a1 + ' : ' + a2 + ') ? (' + a1 + ' > ' + a2 + ' ? ' + a1 + ' : ' + a2 + ') : ' + a0 + '))');
    case 'to_q8':
      return assign('mungil_i32_from_u32((uint32_t)' + a0 + ' << 8)');
    case 'from_q8':
      return assign('mungil_asr32(' + a0 + ', 8u)');
    case 'rng_next':
      return assign('mungil_rng_next(' + a0 + ')');
    case 'emit':
      return [
        'if ((ctx->allowed_capabilities & MUNGIL_C99_CAP_EMIT) == 0u) { ctx->trap = MUNGIL_C99_TRAP_CAPABILITY_DENIED; return 0; }',
        'if (ctx->emitted_count < MUNGIL_C99_MAX_EMITTED) ctx->emitted_values[ctx->emitted_count++] = ' + a0 + ';',
        'else { ctx->trap = MUNGIL_C99_TRAP_RUNTIME_ERROR; return 0; }',
      ];
    case 'spawn3d':
      return [
        'if ((ctx->allowed_capabilities & MUNGIL_C99_CAP_SPAWN3D) == 0u) { ctx->trap = MUNGIL_C99_TRAP_CAPABILITY_DENIED; return 0; }',
        'if (ctx->spawned3d_count < MUNGIL_C99_MAX_SPAWNED) {',
        '  ctx->spawned3d[ctx->spawned3d_count][0] = ' + a0 + ';',
        '  ctx->spawned3d[ctx->spawned3d_count][1] = ' + a1 + ';',
        '  ctx->spawned3d[ctx->spawned3d_count][2] = ' + a2 + ';',
        '  ctx->spawned3d_count++;',
        '}',
      ];
    case 'roty':
      return [
        'if ((ctx->allowed_capabilities & MUNGIL_C99_CAP_ROTY) == 0u) { ctx->trap = MUNGIL_C99_TRAP_CAPABILITY_DENIED; return 0; }',
        'ctx->yaw_deg = (mungil_asr32(mungil_i32_mul(' + a0 + ', 360), 6u) % 360);',
        ...(dst === null ? [] : [dst + ' = ctx->yaw_deg;']),
      ];
    case 'mem_load': {
      const slot = ins.immSlot === undefined ? a0 : String(ins.immSlot);
      return [
        'if ((ctx->allowed_capabilities & MUNGIL_C99_CAP_MEM) == 0u) { ctx->trap = MUNGIL_C99_TRAP_CAPABILITY_DENIED; return 0; }',
        '{ int32_t slot = ' + slot + ';',
        '  if (slot < 0 || slot >= (int32_t)MUNGIL_C99_MEMORY_WORDS) { ctx->trap = MUNGIL_C99_TRAP_MEM_OOB; return 0; }',
        ...(dst === null ? ['  (void)ctx->memory[(uint32_t)slot];'] : ['  ' + dst + ' = ctx->memory[(uint32_t)slot];']),
        '}',
      ];
    }
    case 'mem_store': {
      const slot = ins.immSlot === undefined ? a1 : String(ins.immSlot);
      return [
        'if ((ctx->allowed_capabilities & MUNGIL_C99_CAP_MEM) == 0u) { ctx->trap = MUNGIL_C99_TRAP_CAPABILITY_DENIED; return 0; }',
        '{ int32_t slot = ' + slot + ';',
        '  if (slot < 0 || slot >= (int32_t)MUNGIL_C99_MEMORY_WORDS) { ctx->trap = MUNGIL_C99_TRAP_MEM_OOB; return 0; }',
        '  ctx->memory[(uint32_t)slot] = ' + a0 + ';',
        '}',
      ];
    }
  }
}

function emitInstruction(
  ins: IrInstr,
  fnIndex: number,
  fnIndexByName: ReadonlyMap<string, number>,
  labelIndex: ReadonlyMap<string, number>
): string[] {
  if (ins.op === 'label') return ['L_' + fnIndex + '_' + labelIndex.get(ins.id) + ': ;'];
  const lines = ['if (!mungil_consume_step(ctx)) return 0;'];
  switch (ins.op) {
    case 'const':
      lines.push('r[' + ins.dst + '] = ' + cInt(ins.value) + ';');
      break;
    case 'copy':
      lines.push('r[' + ins.dst + '] = r[' + ins.src + '];');
      break;
    case 'unary':
      if (ins.unaryOp === '-') lines.push('r[' + ins.dst + '] = mungil_i32_from_u32(0u - (uint32_t)r[' + ins.src + ']);');
      else if (ins.unaryOp === '~') lines.push('r[' + ins.dst + '] = mungil_i32_from_u32(~(uint32_t)r[' + ins.src + ']);');
      else lines.push('r[' + ins.dst + '] = (r[' + ins.src + '] == 0 ? 1 : 0);');
      break;
    case 'binop': {
      const l = 'r[' + ins.left + ']';
      const r = 'r[' + ins.right + ']';
      const d = 'r[' + ins.dst + ']';
      switch (ins.binop) {
        case '+': lines.push(d + ' = mungil_i32_add(' + l + ', ' + r + ');'); break;
        case '-': lines.push(d + ' = mungil_i32_sub(' + l + ', ' + r + ');'); break;
        case '*': lines.push(d + ' = mungil_i32_mul(' + l + ', ' + r + ');'); break;
        case '*q': lines.push(d + ' = mungil_asr32(mungil_i32_mul(' + l + ', ' + r + '), 8u);'); break;
        case '/':
          lines.push('if (' + r + ' == 0) { ctx->trap = MUNGIL_C99_TRAP_DIV_ZERO; return 0; }');
          lines.push(d + ' = (' + l + ' == INT32_MIN && ' + r + ' == -1) ? INT32_MIN : (' + l + ' / ' + r + ');');
          break;
        case '%':
          lines.push('if (' + r + ' == 0) { ctx->trap = MUNGIL_C99_TRAP_DIV_ZERO; return 0; }');
          lines.push(d + ' = (' + l + ' == INT32_MIN && ' + r + ' == -1) ? 0 : (' + l + ' % ' + r + ');');
          break;
        case '&': lines.push(d + ' = mungil_i32_from_u32((uint32_t)' + l + ' & (uint32_t)' + r + ');'); break;
        case '|': lines.push(d + ' = mungil_i32_from_u32((uint32_t)' + l + ' | (uint32_t)' + r + ');'); break;
        case '^': lines.push(d + ' = mungil_i32_from_u32((uint32_t)' + l + ' ^ (uint32_t)' + r + ');'); break;
        case '<<': lines.push(d + ' = mungil_i32_from_u32((uint32_t)' + l + ' << ((uint32_t)' + r + ' & 31u));'); break;
        case '>>': lines.push(d + ' = mungil_asr32(' + l + ', (uint32_t)' + r + ' & 31u);'); break;
        case '==': lines.push(d + ' = (' + l + ' == ' + r + ' ? 1 : 0);'); break;
        case '!=': lines.push(d + ' = (' + l + ' != ' + r + ' ? 1 : 0);'); break;
        case '<': lines.push(d + ' = (' + l + ' < ' + r + ' ? 1 : 0);'); break;
        case '<=': lines.push(d + ' = (' + l + ' <= ' + r + ' ? 1 : 0);'); break;
        case '>': lines.push(d + ' = (' + l + ' > ' + r + ' ? 1 : 0);'); break;
        case '>=': lines.push(d + ' = (' + l + ' >= ' + r + ' ? 1 : 0);'); break;
        case '&&': lines.push(d + ' = (' + l + ' != 0 && ' + r + ' != 0 ? 1 : 0);'); break;
        case '||': lines.push(d + ' = (' + l + ' != 0 || ' + r + ' != 0 ? 1 : 0);'); break;
      }
      break;
    }
    case 'intrinsic':
      lines.push(...emitIntrinsic(ins));
      break;
    case 'call': {
      const calleeIndex = fnIndexByName.get(ins.callee);
      if (calleeIndex === undefined) return ['ctx->trap = MUNGIL_C99_TRAP_RUNTIME_ERROR;', 'return 0;'];
      const args = ins.args.map((arg) => 'r[' + arg + ']');
      const call = cFunctionName(calleeIndex) + '(ctx' + (args.length ? ', ' + args.join(', ') : '') + ')';
      if (ins.dst === null) lines.push('(void)' + call + ';');
      else lines.push('r[' + ins.dst + '] = ' + call + ';');
      lines.push('if (ctx->trap != MUNGIL_C99_TRAP_OK) return 0;');
      break;
    }
    case 'jmp':
      lines.push('goto L_' + fnIndex + '_' + labelIndex.get(ins.target) + ';');
      break;
    case 'jz':
      lines.push('if (r[' + ins.cond + '] == 0) goto L_' + fnIndex + '_' + labelIndex.get(ins.target) + ';');
      break;
    case 'jnz':
      lines.push('if (r[' + ins.cond + '] != 0) goto L_' + fnIndex + '_' + labelIndex.get(ins.target) + ';');
      break;
    case 'ret':
      lines.push('return ' + (ins.value === null ? '0' : 'r[' + ins.value + ']') + ';');
      break;
  }
  return lines;
}

/** Lower verified Typed IR v1 to bounded, deterministic C99 source. */
export function lowerTypedIrToC99(
  program: TypedIrProgram,
  options: { allowedCapabilities?: readonly MungilCapability[] } = {}
): MungilC99LowerResult {
  const verified = verifyTypedIr(program, {
    allowedCapabilities: options.allowedCapabilities,
    requireMain: true,
  });
  if (!verified.valid) {
    return {
      ok: false,
      cSource: '',
      diagnostics: verified.errors.map((error) => diagnostic('MGL091', error)),
      requiredCapabilities: 0,
    };
  }
  const mainIndex = program.functions.findIndex((fn) => fn.name === 'main');
  if (mainIndex < 0 || program.functions[mainIndex]!.params.length !== 0) {
    return {
      ok: false,
      cSource: '',
      diagnostics: [diagnostic('MGL092', 'C99 target requires fn main() with zero parameters.')],
      requiredCapabilities: 0,
    };
  }
  if (program.functions.length > 128) {
    return {
      ok: false,
      cSource: '',
      diagnostics: [diagnostic('MGL093', 'C99 target function count exceeds 128.')],
      requiredCapabilities: 0,
    };
  }
  if (program.functions.some((fn) => fn.tempCount + 4 > MUNGIL_C99_MAX_REGISTERS_PER_FUNCTION)) {
    return {
      ok: false,
      cSource: '',
      diagnostics: [diagnostic('MGL096', 'C99 target register frame exceeds 128 i32 slots per function.')],
      requiredCapabilities: 0,
    };
  }

  const fnIndexByName = new Map<string, number>();
  program.functions.forEach((fn, index) => fnIndexByName.set(fn.name, index));
  let requiredCapabilities = 0;
  for (const capability of program.capabilitiesUsed) requiredCapabilities |= CAP_BITS[capability];
  const usesSinLut = program.functions.some((fn) => fn.instrs.some((ins) => ins.op === 'intrinsic' && (ins.name === 'sinq' || ins.name === 'cosq')));

  const forwardLines: string[] = [];
  for (let i = 0; i < program.functions.length; i += 1) {
    forwardLines.push('static int32_t ' + cFunctionName(i) + '(' + cParamList(program.functions[i]!) + ');');
  }
  forwardLines.push('');

  const bodyLines: string[] = [];
  for (let fnIndex = 0; fnIndex < program.functions.length; fnIndex += 1) {
    const fn = program.functions[fnIndex]!;
    const labelIndex = new Map<string, number>();
    fn.instrs.forEach((ins, index) => {
      if (ins.op === 'label') labelIndex.set(ins.id, index);
    });
    const registerCount = Math.max(16, fn.tempCount + 4);
    bodyLines.push('static int32_t ' + cFunctionName(fnIndex) + '(' + cParamList(fn) + ') {');
    bodyLines.push('  int32_t r[' + registerCount + '] = { 0 };');
    fn.params.forEach((param, index) => bodyLines.push('  r[' + param.reg + '] = a' + index + ';'));
    for (const ins of fn.instrs) {
      const emitted = emitInstruction(ins, fnIndex, fnIndexByName, labelIndex);
      for (const line of emitted) bodyLines.push('  ' + line);
    }
    bodyLines.push('  return 0;');
    bodyLines.push('}');
    bodyLines.push('');
  }

  const bodyJoined = bodyLines.join('\n');
  const usesI32Add = bodyJoined.includes('mungil_i32_add(');
  const usesI32Sub = bodyJoined.includes('mungil_i32_sub(');
  const usesI32Mul = bodyJoined.includes('mungil_i32_mul(');
  const usesAsr32 = bodyJoined.includes('mungil_asr32(');
  const usesI32FromU32 =
    usesI32Add ||
    bodyJoined.includes('mungil_rng_next(') ||
    usesI32Sub ||
    usesI32Mul ||
    usesAsr32 ||
    bodyJoined.includes('mungil_i32_from_u32(');
  const usesConsumeStep = bodyJoined.includes('mungil_consume_step(');

  const lines: string[] = [
    '/* Generated by MungilLang C99 backend v1. Do not edit by hand. */',
    '#include <stdint.h>',
    '#include <stddef.h>',
    '#include <limits.h>',
    '#include <string.h>',
    '',
    '#define MUNGIL_C99_ABI_VERSION 1u',
    '#define MUNGIL_C99_MEMORY_WORDS 64u',
    '#define MUNGIL_C99_MAX_SPAWNED 32u',
    '#define MUNGIL_C99_MAX_EMITTED 4096u',
    '#define MUNGIL_C99_MAX_STEPS 4096u',
    '#define MUNGIL_C99_CAP_EMIT 1u',
    '#define MUNGIL_C99_CAP_SPAWN3D 2u',
    '#define MUNGIL_C99_CAP_ROTY 4u',
    '#define MUNGIL_C99_CAP_MEM 8u',
    '#define MUNGIL_C99_CAP_ALL 15u',
    '#define MUNGIL_C99_TRAP_OK 0',
    '#define MUNGIL_C99_TRAP_GAS_LIMIT 1',
    '#define MUNGIL_C99_TRAP_MEM_OOB 2',
    '#define MUNGIL_C99_TRAP_DIV_ZERO 3',
    '#define MUNGIL_C99_TRAP_CAPABILITY_DENIED 4',
    '#define MUNGIL_C99_TRAP_RUNTIME_ERROR 5',
    '',
    'typedef struct MungilC99Context {',
    '  uint32_t steps;',
    '  uint32_t max_steps;',
    '  uint32_t allowed_capabilities;',
    '  int32_t trap;',
    '  int32_t return_value;',
    '  int32_t yaw_deg;',
    '  int32_t memory[MUNGIL_C99_MEMORY_WORDS];',
    '  int32_t emitted_values[MUNGIL_C99_MAX_EMITTED];',
    '  uint32_t emitted_count;',
    '  int32_t spawned3d[MUNGIL_C99_MAX_SPAWNED][3];',
    '  uint32_t spawned3d_count;',
    '} MungilC99Context;',
    '',
    ...(usesI32FromU32
      ? ['static int32_t mungil_i32_from_u32(uint32_t value) { int32_t out; memcpy(&out, &value, sizeof(out)); return out; }']
      : []),
    ...(bodyJoined.includes('mungil_rng_next(')
      ? ['static int32_t mungil_rng_next(int32_t seed) {', '  uint32_t x = (uint32_t)seed;', '  if (x == 0u) x = 0x6d2b79f5u;', '  x ^= x << 13;', '  x ^= x >> 17;', '  x ^= x << 5;', '  return mungil_i32_from_u32(x);', '}']
      : []),
    ...(usesI32Add
      ? ['static int32_t mungil_i32_add(int32_t a, int32_t b) { return mungil_i32_from_u32((uint32_t)a + (uint32_t)b); }']
      : []),
    ...(usesI32Sub
      ? ['static int32_t mungil_i32_sub(int32_t a, int32_t b) { return mungil_i32_from_u32((uint32_t)a - (uint32_t)b); }']
      : []),
    ...(usesI32Mul
      ? ['static int32_t mungil_i32_mul(int32_t a, int32_t b) { return mungil_i32_from_u32((uint32_t)a * (uint32_t)b); }']
      : []),
    ...(usesAsr32
      ? [
          'static int32_t mungil_asr32(int32_t value, uint32_t shift) {',
          '  uint32_t bits = (uint32_t)value;',
          '  shift &= 31u;',
          '  if (shift == 0u) return value;',
          '  if (value >= 0) return mungil_i32_from_u32(bits >> shift);',
          '  return mungil_i32_from_u32((bits >> shift) | (~(uint32_t)0 << (32u - shift)));',
          '}',
        ]
      : []),
    ...(usesConsumeStep
      ? [
          'static int mungil_consume_step(MungilC99Context *ctx) {',
          '  if (ctx->steps >= ctx->max_steps) { ctx->trap = MUNGIL_C99_TRAP_GAS_LIMIT; return 0; }',
          '  ctx->steps++; return 1;',
          '}',
        ]
      : []),
    '',
    ...(usesSinLut ? ['static const int16_t mungil_sin_q8[64] = { ' + SIN_Q8_LUT.join(', ') + ' };', ''] : []),
    ...forwardLines,
    ...bodyLines,
  ];

  lines.push('int32_t mungil_c99_run(MungilC99Context *ctx, uint32_t allowed_capabilities, uint32_t max_steps) {');
  lines.push('  if (ctx == NULL) return MUNGIL_C99_TRAP_RUNTIME_ERROR;');
  lines.push('  memset(ctx, 0, sizeof(*ctx));');
  lines.push('  if ((allowed_capabilities & ~MUNGIL_C99_CAP_ALL) != 0u) { ctx->trap = MUNGIL_C99_TRAP_RUNTIME_ERROR; return ctx->trap; }');
  lines.push('  ctx->allowed_capabilities = allowed_capabilities;');
  lines.push('  ctx->max_steps = (max_steps == 0u ? 1u : (max_steps > MUNGIL_C99_MAX_STEPS ? MUNGIL_C99_MAX_STEPS : max_steps));');
  lines.push('  if ((allowed_capabilities & ' + requiredCapabilities + 'u) != ' + requiredCapabilities + 'u) { ctx->trap = MUNGIL_C99_TRAP_CAPABILITY_DENIED; return ctx->trap; }');
  lines.push('  ctx->return_value = ' + cFunctionName(mainIndex) + '(ctx);');
  lines.push('  return ctx->trap;');
  lines.push('}');

  const cSource = lines.join('\n') + '\n';
  if (cSource.length > MUNGIL_C99_MAX_SOURCE_CHARS) {
    return {
      ok: false,
      cSource: '',
      diagnostics: [diagnostic('MGL094', 'Generated C99 source exceeds the 1 MiB output limit.')],
      requiredCapabilities,
    };
  }
  return { ok: true, cSource, diagnostics: [], requiredCapabilities };
}

export const MUNGIL_C99_CAPABILITY_BITS = CAP_BITS;

export interface MungilC99CompileResult extends MungilC99LowerResult {
  ast: MungilAstModule | null;
  ir: TypedIrProgram | null;
}

/** Parse and type-check .mg source directly to C99 without routing through MBIN2 lowering. */
export function compileMungilToC99(
  source: string,
  options: MungilCompileOptions = {}
): MungilC99CompileResult {
  const parsed = parseMungilSource(source);
  if (!parsed.ast || parsed.diagnostics.some((item) => item.severity === 'error')) {
    return {
      ok: false,
      cSource: '',
      diagnostics: parsed.diagnostics,
      requiredCapabilities: 0,
      ast: null,
      ir: null,
    };
  }
  if ((parsed.ast.imports?.length ?? 0) > 0) {
    return {
      ok: false,
      cSource: '',
      diagnostics: [diagnostic('MGL095', 'C99 source compilation requires project imports to be linked before backend lowering.')],
      requiredCapabilities: 0,
      ast: null,
      ir: null,
    };
  }
  const checked = checkAndLowerAstToIr(parsed.ast, options);
  if (!checked.ir) {
    return {
      ok: false,
      cSource: '',
      diagnostics: [...parsed.diagnostics, ...checked.diagnostics],
      requiredCapabilities: 0,
      ast: null,
      ir: null,
    };
  }
  const ir = options.optimize === true ? optimizeTypedIr(checked.ir) : checked.ir;
  const lowered = lowerTypedIrToC99(ir, {
    allowedCapabilities: options.allowedCapabilities,
  });
  return {
    ...lowered,
    diagnostics: [...parsed.diagnostics, ...checked.diagnostics, ...lowered.diagnostics],
    ast: lowered.ok ? parsed.ast : null,
    ir: lowered.ok ? ir : null,
  };
}

export interface MungilProjectC99Result extends MungilC99LowerResult {
  resolvedModules: readonly string[];
  ir: TypedIrProgram | null;
}

/** Link multi-module .mg projects via Typed IR and lower directly to C99 without MBIN2. */
export function compileMungilProjectToC99(
  moduleSources: readonly MungilProjectModuleSource[],
  entryModule: string,
  options: MungilProjectCompileOptions = {}
): MungilProjectC99Result {
  const project = compileMungilProject(moduleSources, entryModule, {
    ...options,
    emitAssembly: false,
  });
  if (!project.ok || !project.ir) {
    return {
      ok: false,
      cSource: '',
      diagnostics: project.diagnostics,
      requiredCapabilities: 0,
      resolvedModules: project.resolvedModules,
      ir: null,
    };
  }
  const lowered = lowerTypedIrToC99(project.ir, {
    allowedCapabilities: options.allowedCapabilities,
  });
  return {
    ...lowered,
    diagnostics: [...project.diagnostics, ...lowered.diagnostics],
    resolvedModules: project.resolvedModules,
    ir: lowered.ok ? project.ir : null,
  };
}

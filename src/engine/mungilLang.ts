/**
 * Mungil Language (.mg) Compiler Frontend, Deterministic Typed IR & MBIN2 Lowering (Issue #114).
 *
 * Pipeline stages:
 *   .mg source
 *     -> bounded lexer (tokens + source spans + diagnostics)
 *     -> recursive-descent parser (AST + depth/node ceilings)
 *     -> symbol resolution, type checker, capability check & CFG return validation
 *     -> deterministic Typed IR (3-address blocks, zero-error-on-failure guarantee)
 *     -> deterministic constant folding & DCE optimizer
 *     -> reference Typed IR evaluator (differential oracle)
 *     -> MBIN2 32-bit Register Assembly lowering (`compileAssembly` -> `runRegisterVm`)
 */

import { isPlainRecord } from './runtime/core.ts';

import {
  ASM_MAX_PROGRAM_WORDS,
  ASM_REGISTER_COUNT,
  ASM_SANDBOX_MEM_WORDS,
  buildAssemblySourceMap,
  compileAssembly,
  runRegisterVm,
  runRegisterVmWithDiagnostics,
  type CompiledAssemblyProgram,
  type RegisterVmDiagnosticRun,
  type RegisterVmDiagnostics,
  type RegisterVmResult,
  type RegisterVmTraceEntry,
} from './bytecode.ts';

export const MUNGIL_LANG_VERSION = '0.2.0' as const;

/**
 * Stable arithmetic and evaluation contract for the existing Mungil Typed IR.
 * Changing any field requires a new semantics version and cross-target fixtures.
 */
export const MUNGIL_SEMANTICS_V1 = Object.freeze({
  id: 'mungil-semantics-v1',
  i32Overflow: 'two-complement-wrap',
  signedDivision: 'truncate-toward-zero; INT_MIN / -1 wraps to INT_MIN',
  q8LiteralRounding: 'nearest-ties-away-from-zero',
  q8Multiply: 'signed-product-arithmetic-shift-right-8',
  evaluationOrder: 'left-to-right; logical operators are eager',
} as const);
export const MAX_MUNGIL_SOURCE_CHARS = 65_536;
export const MAX_MUNGIL_TOKENS = 4_096;
export const MAX_MUNGIL_AST_DEPTH = 32;
export const MAX_MUNGIL_AST_NODES = 2_048;
export const MAX_MUNGIL_IR_STEPS = 4_096;
export const MAX_MUNGIL_PROJECT_MODULES = 64;
export const MAX_MUNGIL_PROJECT_SOURCE_CHARS = 1_048_576;
export const MAX_MUNGIL_PROJECT_IMPORTS_PER_MODULE = 32;
export const MAX_MUNGIL_PROJECT_AST_OBJECTS = 8_192;
export const MAX_MUNGIL_PROJECT_TOTAL_AST_OBJECTS = 65_536;


export type MungilType = 'i32' | 'q8' | 'bool' | 'void';
export type MungilCapability = 'emit' | 'spawn3d' | 'roty' | 'mem';

export const ALL_MUNGIL_CAPABILITIES: readonly MungilCapability[] = ['emit', 'spawn3d', 'roty', 'mem'] as const;

export interface SourceSpan {
  readonly line: number;
  readonly col: number;
  readonly offset: number;
}

export interface MungilDiagnostic {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  span: SourceSpan;
}

export type TokenKind =
  | 'kw'
  | 'ident'
  | 'int'
  | 'q8lit'
  | 'op'
  | 'punct'
  | 'eof';

export interface MungilToken {
  kind: TokenKind;
  value: string;
  numericValue?: number;
  span: SourceSpan;
}

export type BinaryOp =
  | '+'
  | '-'
  | '*'
  | '*q'
  | '/'
  | '%'
  | '&'
  | '|'
  | '^'
  | '<<'
  | '>>'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | '&&'
  | '||';

export type UnaryOp = '-' | '!' | '~';

export type AstExpr =
  | { readonly kind: 'int'; readonly value: number; readonly span: SourceSpan; readonly inferredType?: MungilType }
  | { readonly kind: 'q8'; readonly value: number; readonly span: SourceSpan; readonly inferredType?: MungilType }
  | { readonly kind: 'bool'; readonly value: boolean; readonly span: SourceSpan; readonly inferredType?: MungilType }
  | { readonly kind: 'var'; readonly name: string; readonly span: SourceSpan; readonly inferredType?: MungilType }
  | { readonly kind: 'enum_access'; readonly enumName: string; readonly member: string; readonly span: SourceSpan; readonly inferredType?: MungilType }
  | { readonly kind: 'unary'; readonly op: UnaryOp; readonly operand: AstExpr; readonly span: SourceSpan; readonly inferredType?: MungilType }
  | {
      readonly kind: 'binary';
      readonly op: BinaryOp;
      readonly left: AstExpr;
      readonly right: AstExpr;
      readonly span: SourceSpan;
      readonly inferredType?: MungilType;
    }
  | { readonly kind: 'call'; readonly callee: string; readonly args: readonly AstExpr[]; readonly span: SourceSpan; readonly inferredType?: MungilType };

export type AstStmt =
  | { readonly kind: 'let'; readonly name: string; readonly declaredType: MungilType | null; readonly init: AstExpr; readonly span: SourceSpan }
  | { readonly kind: 'assign'; readonly name: string; readonly value: AstExpr; readonly span: SourceSpan }
  | { readonly kind: 'if'; readonly cond: AstExpr; readonly thenBody: readonly AstStmt[]; readonly elseBody: readonly AstStmt[]; readonly span: SourceSpan }
  | { readonly kind: 'while'; readonly cond: AstExpr; readonly body: readonly AstStmt[]; readonly span: SourceSpan }
  | {
      readonly kind: 'for';
      readonly varName: string;
      readonly start: AstExpr;
      readonly end: AstExpr;
      readonly inclusive: boolean;
      readonly body: readonly AstStmt[];
      readonly span: SourceSpan;
    }
  | { readonly kind: 'break'; readonly span: SourceSpan }
  | { readonly kind: 'continue'; readonly span: SourceSpan }
  | { readonly kind: 'return'; readonly value: AstExpr | null; readonly span: SourceSpan }
  | { readonly kind: 'expr'; readonly expr: AstExpr; readonly span: SourceSpan };

export interface AstConstDecl {
  readonly name: string;
  readonly type: Exclude<MungilType, 'void'>;
  readonly value: AstExpr;
  readonly span: SourceSpan;
}

export interface AstEnumMember {
  readonly name: string;
  readonly value: AstExpr | null;
  readonly span: SourceSpan;
}

export interface AstEnumDecl {
  readonly name: string;
  readonly members: readonly AstEnumMember[];
  readonly span: SourceSpan;
}

export interface AstParamDecl {
  readonly name: string;
  readonly type: Exclude<MungilType, 'void'>;
  readonly span: SourceSpan;
}

export interface AstFnDecl {
  readonly name: string;
  readonly params: readonly AstParamDecl[];
  readonly returnType: MungilType;
  readonly body: readonly AstStmt[];
  readonly span: SourceSpan;
}

export interface AstModuleImport {
  readonly path: string;
  readonly span: SourceSpan;
}

export interface MungilAstModule {
  readonly moduleName: string;
  readonly imports?: readonly AstModuleImport[];
  readonly declaredCapabilities: readonly MungilCapability[] | null;
  readonly enums?: readonly AstEnumDecl[];
  readonly consts: readonly AstConstDecl[];
  readonly functions: readonly AstFnDecl[];
}

export type MungilIntrinsicName =
  | 'sinq'
  | 'cosq'
  | 'mulq'
  | 'lerpq'
  | 'dot2q'
  | 'dist2sq_q'
  | 'dot3q'
  | 'dist3sq_q'
  | 'min'
  | 'max'
  | 'clamp'
  | 'abs'
  | 'sign'
  | 'to_q8'
  | 'from_q8'
  | 'rng_next'
  | 'roty'
  | 'mem_load'
  | 'mem_store'
  | 'emit'
  | 'spawn3d';

export type IrInstr =
  | { op: 'const'; dst: number; type: Exclude<MungilType, 'void'>; value: number; span: SourceSpan }
  | { op: 'copy'; dst: number; src: number; type: Exclude<MungilType, 'void'>; span: SourceSpan }
  | {
      op: 'binop';
      binop: BinaryOp;
      dst: number;
      left: number;
      right: number;
      type: Exclude<MungilType, 'void'>;
      span: SourceSpan;
    }
  | { op: 'unary'; unaryOp: UnaryOp; dst: number; src: number; type: Exclude<MungilType, 'void'>; span: SourceSpan }
  | {
      op: 'intrinsic';
      name: MungilIntrinsicName;
      dst: number | null;
      args: number[];
      immSlot?: number;
      type: MungilType;
      span: SourceSpan;
    }
  | { op: 'call'; dst: number | null; callee: string; args: number[]; type: MungilType; span: SourceSpan }
  | { op: 'label'; id: string }
  | { op: 'jmp'; target: string }
  | { op: 'jz'; cond: number; target: string }
  | { op: 'jnz'; cond: number; target: string }
  | { op: 'ret'; value: number | null; span: SourceSpan };

export interface TypedIrFunction {
  name: string;
  params: ReadonlyArray<{ name: string; reg: number; type: Exclude<MungilType, 'void'> }>;
  returnType: MungilType;
  tempCount: number;
  instrs: IrInstr[];
}

export interface TypedIrProgram {
  irVersion: 'mungil-ir-v1';
  moduleName: string;
  capabilitiesUsed: MungilCapability[];
  consts: Readonly<Record<string, { type: Exclude<MungilType, 'void'>; value: number }>>;
  functions: TypedIrFunction[];
}

export interface MungilCompileOptions {
  allowedCapabilities?: readonly MungilCapability[];
  optimize?: boolean;
  requireMain?: boolean;
}

export interface MungilIrExecutionResult {
  halted: boolean;
  trap: 'OK' | 'GAS_LIMIT' | 'TRAP_MEM_OOB' | 'TRAP_DIV_ZERO' | 'CAPABILITY_DENIED' | 'RUNTIME_ERROR';
  steps: number;
  returnValue: number | null;
  memoryNonZero: Array<{ slot: number; value: number }>;
  spawned3d: Array<{ x: number; y: number; z: number }>;
  yawDeg: number;
  log: string[];
}

export interface MungilCompileResult {
  ok: boolean;
  diagnostics: MungilDiagnostic[];
  ast: MungilAstModule | null;
  ir: TypedIrProgram | null;
  asmSource: string;
  assembly: CompiledAssemblyProgram | null;
}

const KEYWORDS = new Set([
  'module',
  'import',
  'capability',
  'enum',
  'const',
  'fn',
  'let',
  'return',
  'if',
  'else',
  'while',
  'for',
  'in',
  'loop',
  'break',
  'continue',
  'true',
  'false',
  'i32',
  'q8',
  'bool',
  'void',
]);

const VALUE_TYPES = new Set<string>(['i32', 'q8', 'bool']);
const ALL_TYPES = new Set<string>(['i32', 'q8', 'bool', 'void']);
const CAPABILITY_SET = new Set<string>(ALL_MUNGIL_CAPABILITIES);
const isMungilCapability = (value: unknown): value is MungilCapability =>
  typeof value === "string" && CAPABILITY_SET.has(value as MungilCapability);

// Match bytecode.ts SIN_Q8_LUT identically so IR oracle and Register VM agree bit-for-bit.
const SIN_Q8_LUT = new Int16Array(64);
for (let i = 0; i < 64; i += 1) {
  SIN_Q8_LUT[i] = Math.round(Math.sin((i / 64) * Math.PI * 2) * 256);
}

function diag(
  code: string,
  severity: 'error' | 'warning',
  message: string,
  span: SourceSpan = { line: 1, col: 1, offset: 0 }
): MungilDiagnostic {
  return { code, severity, message, span };
}

function isIdentStart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}

function isIdentCont(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return isIdentStart(ch) || (c >= 48 && c <= 57);
}

function isDigit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}

function isHexDigit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
}

function hasValidNumericSeparators(raw: string, isDigitChar: (ch: string) => boolean): boolean {
  if (raw.length === 0) return false;
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] !== '_') continue;
    if (i === 0 || i === raw.length - 1) return false;
    if (!isDigitChar(raw[i - 1]!) || !isDigitChar(raw[i + 1]!)) return false;
  }
  return true;
}

/**
 * Convert a non-negative decimal Q8.8 literal without binary floating-point.
 * Every half-step of 1/256 is an exact decimal with at most 9 fractional
 * digits because 512 divides 1,000,000,000. Thus the first nine decimal
 * digits are sufficient for nearest/ties-up rounding.
 */
function parsePositiveQ8Decimal(wholeDigits: string, fractionalDigits: string): number | null {
  const whole = Number(wholeDigits);
  if (!Number.isSafeInteger(whole) || whole < 0) return null;
  const fractionPrefix = fractionalDigits.slice(0, 9).padEnd(9, '0');
  const fractionNumerator = fractionPrefix.length > 0 ? Number(fractionPrefix) : 0;
  if (!Number.isSafeInteger(fractionNumerator) || fractionNumerator < 0 || fractionNumerator >= 1_000_000_000) return null;
  const roundedFraction = Math.floor((fractionNumerator * 256 + 500_000_000) / 1_000_000_000);
  const raw = whole * 256 + roundedFraction;
  return Number.isSafeInteger(raw) && raw >= 0 && raw <= 0x7fffffff ? raw : null;
}

const THREE_CHAR_OPS = new Set(['<<=', '>>=', '..=']);
const TWO_CHAR_OPS = new Set([
  '->', '==', '!=', '<=', '>=', '&&', '||', '*q', '..',
  '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
]);

export function lexMungilSource(source: string): {
  tokens: MungilToken[];
  diagnostics: MungilDiagnostic[];
} {
  if (typeof source !== 'string') {
    return {
      tokens: [],
      diagnostics: [diag('MGL001', 'error', 'Source program must be a string.')],
    };
  }
  if (source.length > MAX_MUNGIL_SOURCE_CHARS) {
    return {
      tokens: [],
      diagnostics: [diag('MGL001', 'error', `Source exceeds ${MAX_MUNGIL_SOURCE_CHARS}-character compiler ceiling.`)],
    };
  }

  const tokens: MungilToken[] = [];
  const diagnostics: MungilDiagnostic[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const pushTok = (kind: TokenKind, value: string, span: SourceSpan, numericValue?: number): boolean => {
    if (tokens.length >= MAX_MUNGIL_TOKENS) {
      diagnostics.push(diag('MGL002', 'error', `Token count exceeds ${MAX_MUNGIL_TOKENS} compiler limit.`, span));
      return false;
    }
    tokens.push(numericValue !== undefined ? { kind, value, numericValue, span } : { kind, value, span });
    return true;
  };

  while (i < source.length) {
    const ch = source[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i += 1;
      col += 1;
      continue;
    }
    if (ch === '\n') {
      i += 1;
      line += 1;
      col = 1;
      continue;
    }
    if (ch === '#' || (ch === '/' && source[i + 1] === '/')) {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const commentSpan: SourceSpan = { line, col, offset: i };
      i += 2;
      col += 2;
      let closed = false;
      while (i < source.length) {
        const cur = source[i]!;
        if (cur === '*' && source[i + 1] === '/') {
          i += 2;
          col += 2;
          closed = true;
          break;
        }
        if (cur === '\n') {
          line += 1;
          col = 1;
        } else {
          col += 1;
        }
        i += 1;
      }
      if (!closed) {
        diagnostics.push(diag('MGL006', 'error', 'Unterminated block comment "/* ... */".', commentSpan));
        break;
      }
      continue;
    }

    const span: SourceSpan = { line, col, offset: i };

    // Three-char operators
    const three = source.slice(i, i + 3);
    if (THREE_CHAR_OPS.has(three)) {
      if (!pushTok('op', three, span)) break;
      i += 3;
      col += 3;
      continue;
    }

    // Two-char operators
    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      if (!pushTok('op', two, span)) break;
      i += 2;
      col += 2;
      continue;
    }

    // Identifiers / keywords
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < source.length && isIdentCont(source[end]!)) end += 1;
      const word = source.slice(i, end);
      if (word.length > 64) {
        diagnostics.push(diag('MGL004', 'error', `Identifier "${word.slice(0, 24)}..." exceeds 64 characters.`, span));
        break;
      }
      if (!pushTok(KEYWORDS.has(word) ? 'kw' : 'ident', word, span)) break;
      col += end - i;
      i = end;
      continue;
    }

    // Numeric literals: hex (0x...), binary (0b...), decimal, or Q8.8 fixed-point (e.g. 1.5q)
    if (isDigit(ch)) {
      if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        let end = i + 2;
        let digits = '';
        while (end < source.length && (isHexDigit(source[end]!) || source[end] === '_')) {
          if (source[end] !== '_') digits += source[end];
          end += 1;
        }
        const rawDigits = source.slice(i + 2, end);
        if (
          digits.length === 0 ||
          !hasValidNumericSeparators(rawDigits, isHexDigit) ||
          (end < source.length && isIdentStart(source[end]!))
        ) {
          diagnostics.push(diag('MGL003', 'error', 'Malformed hexadecimal literal or digit separator.', span));
          break;
        }
        const parsed = Number.parseInt(digits, 16);
        if (!Number.isSafeInteger(parsed) || parsed > 0xffffffff) {
          diagnostics.push(diag('MGL005', 'error', `Hex literal "0x${digits}" exceeds 32-bit range.`, span));
          break;
        }
        if (!pushTok('int', source.slice(i, end), span, parsed | 0)) break;
        col += end - i;
        i = end;
        continue;
      }
      if (ch === '0' && (source[i + 1] === 'b' || source[i + 1] === 'B')) {
        let end = i + 2;
        let digits = '';
        while (end < source.length && (source[end] === '0' || source[end] === '1' || source[end] === '_')) {
          if (source[end] !== '_') digits += source[end];
          end += 1;
        }
        const rawDigits = source.slice(i + 2, end);
        if (
          digits.length === 0 ||
          !hasValidNumericSeparators(rawDigits, (value) => value === '0' || value === '1') ||
          (end < source.length && (isDigit(source[end]!) || isIdentStart(source[end]!)))
        ) {
          diagnostics.push(diag('MGL003', 'error', 'Malformed binary literal or digit separator.', span));
          break;
        }
        const parsed = Number.parseInt(digits, 2);
        if (!Number.isSafeInteger(parsed) || parsed > 0xffffffff) {
          diagnostics.push(diag('MGL005', 'error', `Binary literal "0b${digits}" exceeds 32-bit range.`, span));
          break;
        }
        if (!pushTok('int', source.slice(i, end), span, parsed | 0)) break;
        col += end - i;
        i = end;
        continue;
      }

      let end = i + 1;
      let cleanInt = ch;
      while (end < source.length && (isDigit(source[end]!) || source[end] === '_')) {
        if (source[end] !== '_') cleanInt += source[end];
        end += 1;
      }
      const rawInteger = source.slice(i, end);
      if (!hasValidNumericSeparators(rawInteger, isDigit)) {
        diagnostics.push(diag('MGL003', 'error', 'Malformed decimal literal or digit separator.', span));
        break;
      }
      // Check optional fixed-point fractional Q8.8 suffix: e.g. 1.5q or 2q
      if (source[end] === '.' && end + 1 < source.length && isDigit(source[end + 1]!)) {
        let fracEnd = end + 1;
        let fracStr = '';
        while (fracEnd < source.length && (isDigit(source[fracEnd]!) || source[fracEnd] === '_')) {
          if (source[fracEnd] !== '_') fracStr += source[fracEnd];
          fracEnd += 1;
        }
        const rawFraction = source.slice(end + 1, fracEnd);
        if (
          !hasValidNumericSeparators(rawFraction, isDigit) ||
          source[fracEnd] !== 'q' ||
          (fracEnd + 1 < source.length && isIdentCont(source[fracEnd + 1]!))
        ) {
          diagnostics.push(diag('MGL003', 'error', 'Malformed numeric literal (only decimal integers or q8 literals like 1.5q are supported).', span));
          break;
        }
        const q8Val = parsePositiveQ8Decimal(cleanInt, fracStr);
        if (q8Val === null) {
          diagnostics.push(diag('MGL005', 'error', `Q8 literal "${source.slice(i, fracEnd + 1)}" exceeds signed 32-bit range.`, span));
          break;
        }
        if (!pushTok('q8lit', source.slice(i, fracEnd + 1), span, q8Val)) break;
        col += fracEnd + 1 - i;
        i = fracEnd + 1;
        continue;
      }
      if (source[end] === 'q' && !(end + 1 < source.length && isIdentCont(source[end + 1]!))) {
        const q8Val = parsePositiveQ8Decimal(cleanInt, '');
        if (q8Val === null) {
          diagnostics.push(diag('MGL005', 'error', `Q8 literal "${cleanInt}q" exceeds signed 32-bit range.`, span));
          break;
        }
        if (!pushTok('q8lit', source.slice(i, end + 1), span, q8Val)) break;
        col += end + 1 - i;
        i = end + 1;
        continue;
      }
      if (end < source.length && (isIdentStart(source[end]!) || (source[end] === '.' && source[end + 1] !== '.'))) {
        diagnostics.push(diag('MGL003', 'error', 'Malformed numeric literal (only decimal integers are supported).', span));
        break;
      }
      const parsed = Number(cleanInt);
      if (!Number.isSafeInteger(parsed) || parsed > 0x7fffffff) {
        diagnostics.push(diag('MGL005', 'error', `Integer literal "${cleanInt}" exceeds signed 32-bit range.`, span));
        break;
      }
      if (!pushTok('int', cleanInt, span, parsed | 0)) break;
      col += end - i;
      i = end;
      continue;
    }

    // Single-char ops / punct
    if (
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '%' ||
      ch === '&' ||
      ch === '|' ||
      ch === '^' ||
      ch === '~' ||
      ch === '<' ||
      ch === '>' ||
      ch === '=' ||
      ch === '!'
    ) {
      if (!pushTok('op', ch, span)) break;
      i += 1;
      col += 1;
      continue;
    }
    if (ch === '(' || ch === ')' || ch === '{' || ch === '}' || ch === ':' || ch === ',' || ch === '.' || ch === ';') {
      if (!pushTok('punct', ch, span)) break;
      i += 1;
      col += 1;
      continue;
    }

    // Keep source diagnostics deterministic and safe to render: never echo raw
    // control/bidi characters. Unicode code points are rejected outside comments.
    const codePoint = source.codePointAt(i) ?? ch.charCodeAt(0);
    const codePointWidth = codePoint > 0xffff ? 2 : 1;
    const codePointHex = codePoint.toString(16).toUpperCase().padStart(4, '0');
    if (codePoint > 0x7f) {
      diagnostics.push(diag(
        'MGL007',
        'error',
        `Non-ASCII character U+${codePointHex} is not allowed in code tokens; identifiers must use ASCII letters, digits, and underscore.`,
        span,
      ));
    } else {
      diagnostics.push(diag('MGL003', 'error', `Unexpected character U+${codePointHex}.`, span));
    }
    i += codePointWidth;
    col += codePointWidth;
    if (diagnostics.length >= 16) break;
  }

  tokens.push({ kind: 'eof', value: '', span: { line, col, offset: i } });
  return { tokens, diagnostics };
}

/**
 * Deep-freeze the compiler-owned AST snapshot before exposing it to callers.
 * The iterative walk avoids depending on the JS call stack and freezes arrays,
 * nodes and SourceSpan objects alike. Parser limits bound the reachable graph.
 */
function freezeMungilAst<T extends object>(root: T): T {
  const pending: object[] = [root];
  const visited = new Set<object>();
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const key of Object.keys(current)) {
      const child = (current as Record<string, unknown>)[key];
      if (child !== null && typeof child === 'object') pending.push(child as object);
    }
    Object.freeze(current);
  }
  return root;
}

export function parseMungilSource(source: string): {
  ast: MungilAstModule | null;
  diagnostics: MungilDiagnostic[];
} {
  const lex = lexMungilSource(source);
  if (lex.diagnostics.length > 0) {
    return { ast: null, diagnostics: lex.diagnostics };
  }

  const tokens = lex.tokens;
  const diagnostics: MungilDiagnostic[] = [];
  let pos = 0;
  let depth = 0;
  let nodeCount = 0;

  const peek = (): MungilToken => tokens[pos] ?? tokens[tokens.length - 1]!;
  const advance = (): MungilToken => {
    const tok = peek();
    if (pos + 1 < tokens.length) pos += 1;
    return tok;
  };
  const match = (kind: TokenKind, value?: string): boolean => {
    const tok = peek();
    if (tok.kind !== kind) return false;
    if (value !== undefined && tok.value !== value) return false;
    advance();
    return true;
  };
  const expect = (kind: TokenKind, value: string, message: string): MungilToken | null => {
    const tok = peek();
    if (tok.kind === kind && tok.value === value) {
      return advance();
    }
    diagnostics.push(diag('MGL012', 'error', `${message}, found "${tok.value || 'EOF'}"`, tok.span));
    return null;
  };

  const countNode = (span: SourceSpan): boolean => {
    nodeCount += 1;
    if (nodeCount > MAX_MUNGIL_AST_NODES) {
      diagnostics.push(diag('MGL011', 'error', `AST node count exceeds ${MAX_MUNGIL_AST_NODES} compiler limit.`, span));
      return false;
    }
    return true;
  };

  const enterDepth = (span: SourceSpan): boolean => {
    depth += 1;
    if (depth > MAX_MUNGIL_AST_DEPTH) {
      diagnostics.push(diag('MGL010', 'error', `Nesting depth exceeds ${MAX_MUNGIL_AST_DEPTH} compiler limit.`, span));
      return false;
    }
    return true;
  };
  const leaveDepth = () => {
    if (depth > 0) depth -= 1;
  };

  const skipSemis = () => {
    while (match('punct', ';')) {
      // consume optional semicolons
    }
  };

  const parseType = (allowVoid: boolean): MungilType | null => {
    const tok = peek();
    if (tok.kind !== 'kw' || (!ALL_TYPES.has(tok.value) || (!allowVoid && !VALUE_TYPES.has(tok.value)))) {
      diagnostics.push(
        diag(
          'MGL013',
          'error',
          allowVoid ? 'Expected type (i32, q8, bool, or void).' : 'Expected value type (i32, q8, or bool).',
          tok.span
        )
      );
      return null;
    }
    advance();
    return tok.value as MungilType;
  };

  const parseExpr = (): AstExpr | null => parseOr();

  const parseOr = (): AstExpr | null => {
    let left = parseAnd();
    if (!left) return null;
    while (peek().kind === 'op' && peek().value === '||') {
      const opTok = advance();
      const right = parseAnd();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: '||', left, right, span: opTok.span };
    }
    return left;
  };

  const parseAnd = (): AstExpr | null => {
    let left = parseBitOr();
    if (!left) return null;
    while (peek().kind === 'op' && peek().value === '&&') {
      const opTok = advance();
      const right = parseBitOr();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: '&&', left, right, span: opTok.span };
    }
    return left;
  };

  const parseBitOr = (): AstExpr | null => {
    let left = parseBitXor();
    if (!left) return null;
    while (peek().kind === 'op' && peek().value === '|') {
      const opTok = advance();
      const right = parseBitXor();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: '|', left, right, span: opTok.span };
    }
    return left;
  };

  const parseBitXor = (): AstExpr | null => {
    let left = parseBitAnd();
    if (!left) return null;
    while (peek().kind === 'op' && peek().value === '^') {
      const opTok = advance();
      const right = parseBitAnd();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: '^', left, right, span: opTok.span };
    }
    return left;
  };

  const parseBitAnd = (): AstExpr | null => {
    let left = parseEq();
    if (!left) return null;
    while (peek().kind === 'op' && peek().value === '&') {
      const opTok = advance();
      const right = parseEq();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: '&', left, right, span: opTok.span };
    }
    return left;
  };

  const parseEq = (): AstExpr | null => {
    let left = parseRel();
    if (!left) return null;
    while (peek().kind === 'op' && (peek().value === '==' || peek().value === '!=')) {
      const opTok = advance();
      const right = parseRel();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: opTok.value as '==' | '!=', left, right, span: opTok.span };
    }
    return left;
  };

  const parseRel = (): AstExpr | null => {
    let left = parseShift();
    if (!left) return null;
    while (peek().kind === 'op' && (peek().value === '<' || peek().value === '<=' || peek().value === '>' || peek().value === '>=')) {
      const opTok = advance();
      const right = parseShift();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: opTok.value as '<' | '<=' | '>' | '>=', left, right, span: opTok.span };
    }
    return left;
  };

  const parseShift = (): AstExpr | null => {
    let left = parseAdd();
    if (!left) return null;
    while (peek().kind === 'op' && (peek().value === '<<' || peek().value === '>>')) {
      const opTok = advance();
      const right = parseAdd();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: opTok.value as '<<' | '>>', left, right, span: opTok.span };
    }
    return left;
  };

  const parseAdd = (): AstExpr | null => {
    let left = parseMul();
    if (!left) return null;
    while (peek().kind === 'op' && (peek().value === '+' || peek().value === '-')) {
      const opTok = advance();
      const right = parseMul();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: opTok.value as '+' | '-', left, right, span: opTok.span };
    }
    return left;
  };

  const parseMul = (): AstExpr | null => {
    let left = parseUnary();
    if (!left) return null;
    while (
      peek().kind === 'op' &&
      (peek().value === '*' || peek().value === '*q' || peek().value === '/' || peek().value === '%')
    ) {
      const opTok = advance();
      const right = parseUnary();
      if (!right || !countNode(opTok.span)) return null;
      left = { kind: 'binary', op: opTok.value as '*' | '*q' | '/' | '%', left, right, span: opTok.span };
    }
    return left;
  };

  const parseUnary = (): AstExpr | null => {
    const tok = peek();
    if (tok.kind === 'op' && (tok.value === '-' || tok.value === '!' || tok.value === '~')) {
      advance();
      if (!enterDepth(tok.span)) return null;
      const inner = parseUnary();
      leaveDepth();
      if (!inner || !countNode(tok.span)) return null;
      // Fold negated integer or Q8 literal cleanly at parse time
      if (tok.value === '-' && inner.kind === 'int') {
        return { kind: 'int', value: -inner.value | 0, span: tok.span };
      }
      if (tok.value === '-' && inner.kind === 'q8') {
        return { kind: 'q8', value: -inner.value | 0, span: tok.span };
      }
      return { kind: 'unary', op: tok.value as UnaryOp, operand: inner, span: tok.span };
    }
    return parsePrimary();
  };

  const parsePrimary = (): AstExpr | null => {
    const tok = peek();
    if (!countNode(tok.span)) return null;

    if (tok.kind === 'int') {
      advance();
      return { kind: 'int', value: (tok.numericValue ?? Number(tok.value)) | 0, span: tok.span };
    }
    if (tok.kind === 'q8lit') {
      advance();
      return { kind: 'q8', value: (tok.numericValue ?? 0) | 0, span: tok.span };
    }
    if (tok.kind === 'kw' && (tok.value === 'true' || tok.value === 'false')) {
      advance();
      return { kind: 'bool', value: tok.value === 'true', span: tok.span };
    }
    if (tok.kind === 'ident') {
      advance();
      if (match('punct', '.')) {
        const memTok = peek();
        if (memTok.kind !== 'ident') {
          diagnostics.push(diag('MGL015', 'error', `Expected member identifier after "${tok.value}."`, memTok.span));
          return null;
        }
        advance();
        return { kind: 'enum_access', enumName: tok.value, member: memTok.value, span: tok.span };
      }
      if (match('punct', '(')) {
        if (!enterDepth(tok.span)) return null;
        const args: AstExpr[] = [];
        if (peek().kind !== 'punct' || peek().value !== ')') {
          while (true) {
            if (args.length >= 16) {
              diagnostics.push(diag('MGL014', 'error', 'Call exceeds 16-argument limit.', peek().span));
              leaveDepth();
              return null;
            }
            const arg = parseExpr();
            if (!arg) {
              leaveDepth();
              return null;
            }
            args.push(arg);
            if (!match('punct', ',')) break;
            if (peek().kind === 'punct' && peek().value === ')') break;
          }
        }
        const okParen = expect('punct', ')', 'Expected ")" after call arguments');
        leaveDepth();
        if (!okParen) return null;
        return { kind: 'call', callee: tok.value, args, span: tok.span };
      }
      return { kind: 'var', name: tok.value, span: tok.span };
    }
    if (tok.kind === 'punct' && tok.value === '(') {
      advance();
      if (!enterDepth(tok.span)) return null;
      const inner = parseExpr();
      const close = expect('punct', ')', 'Expected closing ")"');
      leaveDepth();
      if (!inner || !close) return null;
      return inner;
    }

    diagnostics.push(diag('MGL015', 'error', `Expected expression, found "${tok.value || 'EOF'}"`, tok.span));
    return null;
  };

  const parseBlock = (): AstStmt[] | null => {
    const open = expect('punct', '{', 'Expected "{" to open block');
    if (!open || !enterDepth(open.span)) return null;
    const stmts: AstStmt[] = [];
    skipSemis();
    while (peek().kind !== 'eof' && !(peek().kind === 'punct' && peek().value === '}')) {
      const stmt = parseStmt();
      if (!stmt) {
        leaveDepth();
        return null;
      }
      stmts.push(stmt);
      skipSemis();
    }
    const close = expect('punct', '}', 'Expected "}" to close block');
    leaveDepth();
    return close ? stmts : null;
  };

  const parseStmt = (): AstStmt | null => {
    const tok = peek();
    if (!countNode(tok.span)) return null;

    if (tok.kind === 'kw' && tok.value === 'let') {
      advance();
      const nameTok = peek();
      if (nameTok.kind !== 'ident') {
        diagnostics.push(diag('MGL016', 'error', 'Expected variable identifier after "let".', nameTok.span));
        return null;
      }
      advance();
      let declaredType: MungilType | null = null;
      if (match('punct', ':')) {
        declaredType = parseType(false);
        if (!declaredType) return null;
      }
      if (!expect('op', '=', 'Expected "=" in let declaration')) return null;
      const init = parseExpr();
      if (!init) return null;
      return { kind: 'let', name: nameTok.value, declaredType, init, span: tok.span };
    }

    if (tok.kind === 'kw' && tok.value === 'if') {
      advance();
      const cond = parseExpr();
      if (!cond) return null;
      const thenBody = parseBlock();
      if (!thenBody) return null;
      let elseBody: AstStmt[] = [];
      if (peek().kind === 'kw' && peek().value === 'else') {
        advance();
        if (peek().kind === 'kw' && peek().value === 'if') {
          const elifStmt = parseStmt();
          if (!elifStmt) return null;
          elseBody = [elifStmt];
        } else {
          const block = parseBlock();
          if (!block) return null;
          elseBody = block;
        }
      }
      return { kind: 'if', cond, thenBody, elseBody, span: tok.span };
    }

    if (tok.kind === 'kw' && tok.value === 'while') {
      advance();
      const cond = parseExpr();
      if (!cond) return null;
      const body = parseBlock();
      if (!body) return null;
      return { kind: 'while', cond, body, span: tok.span };
    }

    if (tok.kind === 'kw' && tok.value === 'for') {
      advance();
      const varTok = peek();
      if (varTok.kind !== 'ident') {
        diagnostics.push(diag('MGL016', 'error', 'Expected loop variable identifier after "for".', varTok.span));
        return null;
      }
      advance();
      if (!expect('kw', 'in', 'Expected "in" in for-range loop')) return null;
      const start = parseExpr();
      if (!start) return null;
      let inclusive = false;
      if (match('op', '..=')) {
        inclusive = true;
      } else if (!expect('op', '..', 'Expected ".." or "..=" in for-range loop')) {
        return null;
      }
      const end = parseExpr();
      if (!end) return null;
      const body = parseBlock();
      if (!body) return null;
      return { kind: 'for', varName: varTok.value, start, end, inclusive, body, span: tok.span };
    }

    if (tok.kind === 'kw' && tok.value === 'loop') {
      advance();
      const body = parseBlock();
      if (!body) return null;
      return { kind: 'while', cond: { kind: 'bool', value: true, span: tok.span }, body, span: tok.span };
    }

    if (tok.kind === 'kw' && tok.value === 'break') {
      advance();
      return { kind: 'break', span: tok.span };
    }

    if (tok.kind === 'kw' && tok.value === 'continue') {
      advance();
      return { kind: 'continue', span: tok.span };
    }

    if (tok.kind === 'kw' && tok.value === 'return') {
      advance();
      const next = peek();
      if (next.kind === 'eof' || (next.kind === 'punct' && (next.value === '}' || next.value === ';'))) {
        return { kind: 'return', value: null, span: tok.span };
      }
      const value = parseExpr();
      if (!value) return null;
      return { kind: 'return', value, span: tok.span };
    }

    const COMPOUND_OP_MAP: Record<string, BinaryOp> = {
      '+=': '+',
      '-=': '-',
      '*=': '*',
      '/=': '/',
      '%=': '%',
      '&=': '&',
      '|=': '|',
      '^=': '^',
      '<<=': '<<',
      '>>=': '>>',
    };
    if (tok.kind === 'ident' && tokens[pos + 1]?.kind === 'op') {
      const nextOp = tokens[pos + 1]!.value;
      if (nextOp === '=') {
        const nameTok = advance();
        advance(); // consume '='
        const value = parseExpr();
        if (!value) return null;
        return { kind: 'assign', name: nameTok.value, value, span: nameTok.span };
      }
      const mapped = COMPOUND_OP_MAP[nextOp];
      if (mapped) {
        const nameTok = advance();
        const opTok = advance();
        const rhs = parseExpr();
        if (!rhs) return null;
        return {
          kind: 'assign',
          name: nameTok.value,
          value: {
            kind: 'binary',
            op: mapped,
            left: { kind: 'var', name: nameTok.value, span: nameTok.span },
            right: rhs,
            span: opTok.span,
          },
          span: nameTok.span,
        };
      }
    }

    const expr = parseExpr();
    if (!expr) return null;
    return { kind: 'expr', expr, span: tok.span };
  };

  let moduleName = 'game.main';
  let declaredCapabilities: MungilCapability[] | null = null;
  const imports: AstModuleImport[] = [];
  const consts: AstConstDecl[] = [];
  const enums: AstEnumDecl[] = [];
  const functions: AstFnDecl[] = [];

  skipSemis();
  if (peek().kind === 'kw' && peek().value === 'module') {
    advance();
    const parts: string[] = [];
    const first = peek();
    if (first.kind !== 'ident') {
      diagnostics.push(diag('MGL017', 'error', 'Expected module identifier after "module".', first.span));
      return { ast: null, diagnostics };
    }
    parts.push(advance().value);
    while (match('punct', '.')) {
      const seg = peek();
      if (seg.kind !== 'ident') {
        diagnostics.push(diag('MGL017', 'error', 'Expected identifier after "." in module path.', seg.span));
        return { ast: null, diagnostics };
      }
      parts.push(advance().value);
    }
    moduleName = parts.join('.');
    if (parts.length > 16 || moduleName.length > 128) {
      diagnostics.push(diag('MGL017', 'error', 'Module path exceeds the 16-segment or 128-character compiler limit.', first.span));
      return { ast: null, diagnostics };
    }
    skipSemis();
  }

  if (peek().kind === 'kw' && peek().value === 'capability') {
    advance();
    declaredCapabilities = [];
    while (true) {
      const capTok = peek();
      if (capTok.kind !== 'ident' || !CAPABILITY_SET.has(capTok.value)) {
        diagnostics.push(
          diag('MGL018', 'error', 'Expected capability name (emit, spawn3d, roty, mem).', capTok.span)
        );
        return { ast: null, diagnostics };
      }
      advance();
      const cap = capTok.value as MungilCapability;
      if (!declaredCapabilities.includes(cap)) declaredCapabilities.push(cap);
      if (!match('punct', ',')) break;
    }
    skipSemis();
  }

  while (peek().kind !== 'eof') {
    const tok = peek();
    if (tok.kind === 'kw' && tok.value === 'import') {
      advance();
      const parts: string[] = [];
      const first = peek();
      if (first.kind !== 'ident') {
        diagnostics.push(diag('MGL020', 'error', 'Expected module path after "import".', first.span));
        return { ast: null, diagnostics };
      }
      parts.push(advance().value);
      while (match('punct', '.')) {
        const segment = peek();
        if (segment.kind !== 'ident') {
          diagnostics.push(diag('MGL020', 'error', 'Expected identifier after "." in import path.', segment.span));
          return { ast: null, diagnostics };
        }
        parts.push(advance().value);
        if (parts.length > 16) {
          diagnostics.push(diag('MGL020', 'error', 'Import path exceeds 16-segment limit.', segment.span));
          return { ast: null, diagnostics };
        }
      }
      const path = parts.join('.');
      if (path.length > 128 || !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){0,15}$/.test(path)) {
        diagnostics.push(diag('MGL020', 'error', 'Import path is not a valid bounded module identifier.', tok.span));
        return { ast: null, diagnostics };
      }
      if (imports.some((entry) => entry.path === path)) {
        diagnostics.push(diag('MGL020', 'error', 'Duplicate module import "' + path + '".', tok.span));
        return { ast: null, diagnostics };
      }
      if (imports.length >= MAX_MUNGIL_PROJECT_IMPORTS_PER_MODULE) {
        diagnostics.push(diag('MGL020', 'error', 'Module exceeds the 32-import compiler limit.', tok.span));
        return { ast: null, diagnostics };
      }
      imports.push({ path, span: tok.span });
      skipSemis();
      continue;
    }

    if (tok.kind === 'kw' && tok.value === 'enum') {
      advance();
      const nameTok = peek();
      if (nameTok.kind !== 'ident') {
        diagnostics.push(diag('MGL019', 'error', 'Expected identifier after "enum".', nameTok.span));
        return { ast: null, diagnostics };
      }
      advance();
      if (!expect('punct', '{', 'Expected "{" after enumeration name')) return { ast: null, diagnostics };
      const members: AstEnumMember[] = [];
      skipSemis();
      while (peek().kind !== 'eof' && !(peek().kind === 'punct' && peek().value === '}')) {
        const memTok = peek();
        if (memTok.kind !== 'ident') {
          diagnostics.push(diag('MGL019', 'error', 'Expected enumeration member identifier.', memTok.span));
          return { ast: null, diagnostics };
        }
        advance();
        let value: AstExpr | null = null;
        if (match('op', '=')) {
          value = parseExpr();
          if (!value) return { ast: null, diagnostics };
        }
        members.push({ name: memTok.value, value, span: memTok.span });
        if (members.length > 64) {
          diagnostics.push(diag('MGL019', 'error', 'Enumeration exceeds 64-member compiler limit.', memTok.span));
          return { ast: null, diagnostics };
        }
        if (!match('punct', ',')) {
          skipSemis();
          break;
        }
        skipSemis();
      }
      if (members.length === 0) {
        diagnostics.push(diag('MGL019', 'error', `Enum "${nameTok.value}" must declare at least one member.`, tok.span));
        return { ast: null, diagnostics };
      }
      if (!expect('punct', '}', 'Expected "}" after enumeration members')) return { ast: null, diagnostics };
      enums.push({ name: nameTok.value, members, span: tok.span });
      skipSemis();
      continue;
    }

    if (tok.kind === 'kw' && tok.value === 'const') {
      advance();
      const nameTok = peek();
      if (nameTok.kind !== 'ident') {
        diagnostics.push(diag('MGL019', 'error', 'Expected constant identifier after "const".', nameTok.span));
        return { ast: null, diagnostics };
      }
      advance();
      if (!expect('punct', ':', 'Expected ":" before constant type')) return { ast: null, diagnostics };
      const type = parseType(false);
      if (!type || type === 'void') return { ast: null, diagnostics };
      if (!expect('op', '=', 'Expected "=" in constant declaration')) return { ast: null, diagnostics };
      const val = parseExpr();
      if (!val) return { ast: null, diagnostics };
      consts.push({ name: nameTok.value, type, value: val, span: tok.span });
      skipSemis();
      continue;
    }

    if (tok.kind === 'kw' && tok.value === 'fn') {
      advance();
      const nameTok = peek();
      if (nameTok.kind !== 'ident') {
        diagnostics.push(diag('MGL019', 'error', 'Expected function identifier after "fn".', nameTok.span));
        return { ast: null, diagnostics };
      }
      advance();
      if (!expect('punct', '(', 'Expected "(" after function name')) return { ast: null, diagnostics };
      const params: AstParamDecl[] = [];
      if (!(peek().kind === 'punct' && peek().value === ')')) {
        while (true) {
          const pTok = peek();
          if (pTok.kind !== 'ident') {
            diagnostics.push(diag('MGL019', 'error', 'Expected parameter name.', pTok.span));
            return { ast: null, diagnostics };
          }
          advance();
          if (!expect('punct', ':', 'Expected ":" after parameter name')) return { ast: null, diagnostics };
          const pType = parseType(false);
          if (!pType || pType === 'void') return { ast: null, diagnostics };
          params.push({ name: pTok.value, type: pType, span: pTok.span });
          if (params.length > 8) {
            diagnostics.push(diag('MGL014', 'error', 'Function parameter limit (8) exceeded.', pTok.span));
            return { ast: null, diagnostics };
          }
          if (!match('punct', ',')) break;
        }
      }
      if (!expect('punct', ')', 'Expected ")" after function parameters')) return { ast: null, diagnostics };
      let returnType: MungilType = 'void';
      if (match('op', '->')) {
        const ret = parseType(true);
        if (!ret) return { ast: null, diagnostics };
        returnType = ret;
      }
      const body = parseBlock();
      if (!body) return { ast: null, diagnostics };
      functions.push({ name: nameTok.value, params, returnType, body, span: tok.span });
      skipSemis();
      continue;
    }

    diagnostics.push(
      diag('MGL019', 'error', `Expected top-level "enum", "const", or "fn", found "${tok.value || tok.kind}"`, tok.span)
    );
    return { ast: null, diagnostics };
  }

  if (diagnostics.length > 0) {
    return { ast: null, diagnostics };
  }

  const ast: MungilAstModule = { moduleName, ...(imports.length > 0 ? { imports } : {}), declaredCapabilities, enums, consts, functions };
  return { ast: freezeMungilAst(ast), diagnostics: [] };
}

function evalConstExpr(
  expr: AstExpr,
  consts: ReadonlyMap<string, { type: Exclude<MungilType, 'void'>; value: number }>,
  enums?: ReadonlyMap<string, ReadonlyMap<string, number>>
): { ok: true; type: Exclude<MungilType, 'void'>; value: number } | { ok: false; message: string; span: SourceSpan } {
  switch (expr.kind) {
    case 'int':
      return { ok: true, type: 'i32', value: expr.value | 0 };
    case 'q8':
      return { ok: true, type: 'q8', value: expr.value | 0 };
    case 'bool':
      return { ok: true, type: 'bool', value: expr.value ? 1 : 0 };
    case 'var': {
      const found = consts.get(expr.name);
      if (!found) return { ok: false, message: `Unknown or non-constant identifier "${expr.name}"`, span: expr.span };
      return { ok: true, ...found };
    }
    case 'enum_access': {
      const enumEntry = enums?.get(expr.enumName);
      if (!enumEntry) return { ok: false, message: `Unknown enum "${expr.enumName}".`, span: expr.span };
      const val = enumEntry.get(expr.member);
      if (val === undefined) {
        return { ok: false, message: `Unknown member "${expr.member}" on enum "${expr.enumName}".`, span: expr.span };
      }
      return { ok: true, type: 'i32', value: val };
    }
    case 'unary': {
      const sub = evalConstExpr(expr.operand, consts, enums);
      if (!sub.ok) return sub;
      if (expr.op === '-') {
        if (sub.type === 'bool') return { ok: false, message: 'Cannot negate bool literal.', span: expr.span };
        return { ok: true, type: sub.type, value: -sub.value | 0 };
      }
      if (expr.op === '~') {
        if (sub.type === 'bool') return { ok: false, message: 'Bitwise "~" cannot apply to bool.', span: expr.span };
        return { ok: true, type: sub.type, value: ~sub.value | 0 };
      }
      if (sub.type !== 'bool') return { ok: false, message: '"!" expects bool operand.', span: expr.span };
      return { ok: true, type: 'bool', value: sub.value === 0 ? 1 : 0 };
    }
    case 'binary': {
      const l = evalConstExpr(expr.left, consts, enums);
      if (!l.ok) return l;
      const r = evalConstExpr(expr.right, consts, enums);
      if (!r.ok) return r;
      if (expr.op === '<<' || expr.op === '>>') {
        if (l.type === 'bool' || r.type !== 'i32') {
          return { ok: false, message: `Shift "${expr.op}" requires numeric left operand and i32 shift amount.`, span: expr.span };
        }
        const value = expr.op === '<<' ? (l.value << r.value) | 0 : (l.value >> r.value) | 0;
        return { ok: true, type: l.type, value };
      }
      if (
        expr.op === '+' ||
        expr.op === '-' ||
        expr.op === '*' ||
        expr.op === '*q' ||
        expr.op === '/' ||
        expr.op === '%' ||
        expr.op === '&' ||
        expr.op === '|' ||
        expr.op === '^'
      ) {
        if (l.type === 'bool' || l.type !== r.type) {
          return { ok: false, message: `Type mismatch for "${expr.op}" in constant expression.`, span: expr.span };
        }
        if ((expr.op === '/' || expr.op === '%') && r.value === 0) {
          return { ok: false, message: `Division/modulo by zero in constant expression.`, span: expr.span };
        }
        let value = 0;
        switch (expr.op) {
          case '+': value = (l.value + r.value) | 0; break;
          case '-': value = (l.value - r.value) | 0; break;
          case '*': value = Math.imul(l.value, r.value) | 0; break;
          case '*q': value = Math.imul(l.value, r.value) >> 8; break;
          case '/': value = Math.trunc(l.value / r.value) | 0; break;
          case '%': value = (l.value % r.value) | 0; break;
          case '&': value = (l.value & r.value) | 0; break;
          case '|': value = (l.value | r.value) | 0; break;
          case '^': value = (l.value ^ r.value) | 0; break;
        }
        return { ok: true, type: l.type, value };
      }
      if (expr.op === '&&' || expr.op === '||') {
        if (l.type !== 'bool' || r.type !== 'bool') {
          return { ok: false, message: `Logical "${expr.op}" requires bool operands.`, span: expr.span };
        }
        return {
          ok: true,
          type: 'bool',
          value: expr.op === '&&' ? (l.value && r.value ? 1 : 0) : (l.value || r.value ? 1 : 0),
        };
      }
      if (l.type !== r.type) {
        return { ok: false, message: `Comparison "${expr.op}" requires matching operand types.`, span: expr.span };
      }
      const cmp =
        expr.op === '=='
          ? l.value === r.value
          : expr.op === '!='
            ? l.value !== r.value
            : expr.op === '<'
              ? l.value < r.value
              : expr.op === '<='
                ? l.value <= r.value
                : expr.op === '>'
                  ? l.value > r.value
                  : l.value >= r.value;
      return { ok: true, type: 'bool', value: cmp ? 1 : 0 };
    }
    case 'call':
      return { ok: false, message: 'Calls are not permitted in top-level constant initializers.', span: expr.span };
  }
}

/** One xorshift32 step. Zero seed is remapped to a fixed non-zero state.
 * All arithmetic is modulo 2^32; the returned i32 preserves the state bit pattern.
 */
export function mungilRngNext(stateInput: number): number {
  let state = stateInput >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return state | 0;
}

function bodyGuaranteedToReturn(stmts: readonly AstStmt[]): boolean {
  for (const s of stmts) {
    if (s.kind === 'return') return true;
    if (s.kind === 'if' && s.elseBody.length > 0 && bodyGuaranteedToReturn(s.thenBody) && bodyGuaranteedToReturn(s.elseBody)) {
      return true;
    }
  }
  return false;
}

const BUILTIN_NAMES = new Set([
  'sinq',
  'cosq',
  'mulq',
  'lerpq',
  'dot2q',
  'dist2sq_q',
  'dot3q',
  'dist3sq_q',
  'min',
  'max',
  'clamp',
  'abs',
  'sign',
  'to_q8',
  'from_q8',
  'rng_next',
  'emit',
  'spawn3d',
  'roty',
  'mem_load',
  'mem_store',
]);


const MAX_MUNGIL_STATIC_CALL_DEPTH = 64;

/**
 * Iteratively validates the static call graph and computes the longest path.
 * A global visited/color map alone is insufficient for depth checks: a shared
 * completed subgraph must still contribute its cached depth to every caller.
 */
function analyzeMungilCallGraph(graph: ReadonlyMap<string, Iterable<string>>): string | null {
  const state = new Map<string, 0 | 1 | 2>();
  const depthByFunction = new Map<string, number>();
  type Frame = { name: string; edges: string[]; next: number; maxChildDepth: number };

  const edgesFor = (name: string): string[] =>
    Array.from(graph.get(name) ?? []).filter((next) => graph.has(next)).sort();

  for (const root of graph.keys()) {
    if (state.get(root) === 2) continue;
    const stack: Frame[] = [{ name: root, edges: edgesFor(root), next: 0, maxChildDepth: 0 }];
    state.set(root, 1);

    while (stack.length > 0) {
      // The stack itself is bounded even for adversarial externally supplied IR.
      if (stack.length > MAX_MUNGIL_STATIC_CALL_DEPTH) {
        return "Call depth exceeds the " + MAX_MUNGIL_STATIC_CALL_DEPTH + "-function limit.";
      }

      const frame = stack[stack.length - 1]!;
      if (frame.next < frame.edges.length) {
        const next = frame.edges[frame.next++]!;
        const nextState = state.get(next) ?? 0;
        if (nextState === 1) {
          return 'Call cycle involving "' + next + '" is disallowed.';
        }
        if (nextState === 2) {
          frame.maxChildDepth = Math.max(frame.maxChildDepth, depthByFunction.get(next) ?? 0);
        } else {
          state.set(next, 1);
          stack.push({ name: next, edges: edgesFor(next), next: 0, maxChildDepth: 0 });
        }
        continue;
      }

      const depth = frame.maxChildDepth + 1;
      if (depth > MAX_MUNGIL_STATIC_CALL_DEPTH) {
        return "Call depth exceeds the " + MAX_MUNGIL_STATIC_CALL_DEPTH + "-function limit.";
      }
      depthByFunction.set(frame.name, depth);
      state.set(frame.name, 2);
      stack.pop();
      const parent = stack[stack.length - 1];
      if (parent) parent.maxChildDepth = Math.max(parent.maxChildDepth, depth);
    }
  }
  return null;
}

export function checkAndLowerAstToIr(
  ast: MungilAstModule,
  options: MungilCompileOptions = {}
): { ir: TypedIrProgram | null; diagnostics: MungilDiagnostic[] } {
  const diagnostics: MungilDiagnostic[] = [];
  const enumMap = new Map<string, Map<string, number>>();
  const constMap = new Map<string, { type: Exclude<MungilType, 'void'>; value: number }>();

  for (const en of ast.enums ?? []) {
    if (enumMap.has(en.name) || BUILTIN_NAMES.has(en.name)) {
      diagnostics.push(diag('MGL020', 'error', `Duplicate or reserved enumeration name "${en.name}".`, en.span));
      continue;
    }
    const members = new Map<string, number>();
    let nextVal = 0;
    for (const m of en.members) {
      if (members.has(m.name)) {
        diagnostics.push(diag('MGL020', 'error', `Duplicate enumeration member "${en.name}.${m.name}".`, m.span));
        continue;
      }
      let resolved = nextVal | 0;
      if (m.value !== null) {
        const evaluated = evalConstExpr(m.value, constMap, enumMap);
        if (!evaluated.ok) {
          diagnostics.push(diag('MGL021', 'error', evaluated.message, evaluated.span));
          continue;
        }
        if (evaluated.type !== 'i32') {
          diagnostics.push(diag('MGL022', 'error', `Enum member "${en.name}.${m.name}" requires i32 value, got ${evaluated.type}.`, m.span));
          continue;
        }
        resolved = evaluated.value | 0;
      }
      members.set(m.name, resolved);
      nextVal = (resolved + 1) | 0;
    }
    enumMap.set(en.name, members);
  }

  for (const c of ast.consts) {
    if (constMap.has(c.name) || enumMap.has(c.name)) {
      diagnostics.push(diag('MGL020', 'error', `Duplicate constant "${c.name}".`, c.span));
      continue;
    }
    const evaluated = evalConstExpr(c.value, constMap, enumMap);
    if (!evaluated.ok) {
      diagnostics.push(diag('MGL021', 'error', evaluated.message, evaluated.span));
      continue;
    }
    if (c.type === 'q8' && evaluated.type === 'i32' && c.value.kind === 'int') {
      constMap.set(c.name, { type: 'q8', value: evaluated.value });
    } else if (evaluated.type !== c.type) {
      diagnostics.push(diag('MGL022', 'error', `Constant "${c.name}" expects ${c.type}, got ${evaluated.type}.`, c.span));
      continue;
    } else {
      constMap.set(c.name, { type: c.type, value: evaluated.value });
    }
  }

  const fnSignatures = new Map<string, AstFnDecl>();
  for (const fn of ast.functions) {
    if (BUILTIN_NAMES.has(fn.name)) {
      diagnostics.push(diag('MGL023', 'error', `Cannot redefine builtin intrinsic "${fn.name}".`, fn.span));
      continue;
    }
    if (constMap.has(fn.name) || enumMap.has(fn.name) || fnSignatures.has(fn.name)) {
      diagnostics.push(diag('MGL024', 'error', `Duplicate symbol "${fn.name}".`, fn.span));
      continue;
    }
    fnSignatures.set(fn.name, fn);
  }

  const allowedCaps = new Set<MungilCapability>(
    options.allowedCapabilities ?? ast.declaredCapabilities ?? ALL_MUNGIL_CAPABILITIES
  );
  const capabilitiesUsed = new Set<MungilCapability>();

  const requireCapability = (cap: MungilCapability, span: SourceSpan): boolean => {
    if (!allowedCaps.has(cap)) {
      diagnostics.push(diag('MGL042', 'error', `Capability "${cap}" is denied by module/compiler policy.`, span));
      return false;
    }
    if (ast.declaredCapabilities && !ast.declaredCapabilities.includes(cap)) {
      diagnostics.push(diag('MGL042', 'error', `Capability "${cap}" must be declared in module capability list.`, span));
      return false;
    }
    capabilitiesUsed.add(cap);
    return true;
  };

  if (options.requireMain !== false && !fnSignatures.has('main')) {
    diagnostics.push(diag('MGL045', 'error', 'Program entry function "fn main()" is required.', { line: 1, col: 1, offset: 0 }));
  }
  const mainFn = fnSignatures.get('main');
  if (mainFn && mainFn.params.length > 0) {
    diagnostics.push(diag('MGL046', 'error', '"fn main()" must take zero parameters.', mainFn.span));
  }

  const irFunctions: TypedIrFunction[] = [];

  for (const fn of ast.functions) {
    if (fn.returnType !== 'void' && !bodyGuaranteedToReturn(fn.body)) {
      diagnostics.push(diag('MGL040', 'error', `Function "${fn.name}" missing return on at least one path.`, fn.span));
    }

    type LocalSlot = {
      reg: number;
      type: Exclude<MungilType, 'void'>;
      used: boolean;
      name: string;
      span: SourceSpan;
      isParam?: boolean;
    };
    const scopes: Array<Map<string, LocalSlot>> = [new Map()];
    let nextReg = 0;
    const labelCounter = { n: 0 };
    const instrs: IrInstr[] = [];

    const allocReg = () => nextReg++;
    const newLabel = (prefix: string) => `${fn.name}_${prefix}_${labelCounter.n++}`;

    const paramRecords: Array<{ name: string; reg: number; type: Exclude<MungilType, 'void'> }> = [];
    for (const p of fn.params) {
      if (constMap.has(p.name) || enumMap.has(p.name) || scopes[0]!.has(p.name)) {
        diagnostics.push(diag('MGL025', 'error', `Duplicate parameter "${p.name}".`, p.span));
        continue;
      }
      const reg = allocReg();
      scopes[0]!.set(p.name, { reg, type: p.type, used: false, name: p.name, span: p.span, isParam: true });
      paramRecords.push({ name: p.name, reg, type: p.type });
    }

    const lookupVar = (name: string): LocalSlot | null => {
      for (let i = scopes.length - 1; i >= 0; i -= 1) {
        const hit = scopes[i]!.get(name);
        if (hit) return hit;
      }
      return null;
    };

    const warnUnusedInScope = (scope: ReadonlyMap<string, LocalSlot>) => {
      for (const entry of scope.values()) {
        if (!entry.isParam && !entry.used && !entry.name.startsWith('_')) {
          diagnostics.push(
            diag('MGLW002', 'warning', `Unused local variable "${entry.name}".`, entry.span)
          );
        }
      }
    };

    const loopStack: Array<{ continueLabel: string; endLabel: string }> = [];

    const lowerExpr = (
      expr: AstExpr,
      expectedHint?: Exclude<MungilType, 'void'>
    ): { reg: number; type: MungilType } | null => {
      switch (expr.kind) {
        case 'int': {
          const type: Exclude<MungilType, 'void'> = expectedHint === 'q8' ? 'q8' : 'i32';
          const dst = allocReg();
          instrs.push({ op: 'const', dst, type, value: expr.value | 0, span: expr.span });
          return { reg: dst, type };
        }
        case 'q8': {
          const dst = allocReg();
          instrs.push({ op: 'const', dst, type: 'q8', value: expr.value | 0, span: expr.span });
          return { reg: dst, type: 'q8' };
        }
        case 'bool': {
          const dst = allocReg();
          instrs.push({ op: 'const', dst, type: 'bool', value: expr.value ? 1 : 0, span: expr.span });
          return { reg: dst, type: 'bool' };
        }
        case 'var': {
          const local = lookupVar(expr.name);
          if (local) {
            local.used = true;
            return { reg: local.reg, type: local.type };
          }
          const k = constMap.get(expr.name);
          if (k) {
            const dst = allocReg();
            instrs.push({ op: 'const', dst, type: k.type, value: k.value, span: expr.span });
            return { reg: dst, type: k.type };
          }
          diagnostics.push(diag('MGL030', 'error', `Undeclared identifier "${expr.name}".`, expr.span));
          return null;
        }
        case 'enum_access': {
          const enumMembers = enumMap.get(expr.enumName);
          if (!enumMembers) {
            diagnostics.push(diag('MGL030', 'error', `Undeclared enum "${expr.enumName}".`, expr.span));
            return null;
          }
          const memberVal = enumMembers.get(expr.member);
          if (memberVal === undefined) {
            diagnostics.push(diag('MGL030', 'error', `Unknown member "${expr.member}" on enum "${expr.enumName}".`, expr.span));
            return null;
          }
          const dst = allocReg();
          instrs.push({ op: 'const', dst, type: 'i32', value: memberVal, span: expr.span });
          return { reg: dst, type: 'i32' };
        }
        case 'unary': {
          const inner = lowerExpr(expr.operand, expectedHint);
          if (!inner || inner.type === 'void') return null;
          if (expr.op === '-') {
            if (inner.type === 'bool') {
              diagnostics.push(diag('MGL031', 'error', 'Unary "-" cannot apply to bool.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'unary', unaryOp: '-', dst, src: inner.reg, type: inner.type, span: expr.span });
            return { reg: dst, type: inner.type };
          }
          if (expr.op === '~') {
            if (inner.type === 'bool') {
              diagnostics.push(diag('MGL031', 'error', 'Unary "~" cannot apply to bool.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'unary', unaryOp: '~', dst, src: inner.reg, type: inner.type, span: expr.span });
            return { reg: dst, type: inner.type };
          }
          if (inner.type !== 'bool') {
            diagnostics.push(diag('MGL031', 'error', 'Unary "!" requires bool operand.', expr.span));
            return null;
          }
          const dst = allocReg();
          instrs.push({ op: 'unary', unaryOp: '!', dst, src: inner.reg, type: 'bool', span: expr.span });
          return { reg: dst, type: 'bool' };
        }
        case 'binary': {
          const hint =
            expr.left.kind !== 'int'
              ? expectedHint
              : expr.right.kind === 'var'
                ? lookupVar(expr.right.name)?.type
                : expectedHint;
          const left = lowerExpr(expr.left, hint);
          const rightHint =
            expr.op === '<<' || expr.op === '>>'
              ? 'i32'
              : left && left.type !== 'void'
                ? left.type
                : expectedHint;
          const right = lowerExpr(expr.right, rightHint);
          if (!left || !right || left.type === 'void' || right.type === 'void') return null;

          if (expr.op === '&&' || expr.op === '||') {
            if (left.type !== 'bool' || right.type !== 'bool') {
              diagnostics.push(diag('MGL032', 'error', `Operator "${expr.op}" requires bool operands.`, expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'binop', binop: expr.op, dst, left: left.reg, right: right.reg, type: 'bool', span: expr.span });
            return { reg: dst, type: 'bool' };
          }

          if (expr.op === '==' || expr.op === '!=' || expr.op === '<' || expr.op === '<=' || expr.op === '>' || expr.op === '>=') {
            if (left.type !== right.type) {
              diagnostics.push(diag('MGL032', 'error', `Comparison "${expr.op}" mismatch: ${left.type} vs ${right.type}.`, expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'binop', binop: expr.op, dst, left: left.reg, right: right.reg, type: 'bool', span: expr.span });
            return { reg: dst, type: 'bool' };
          }

          if (expr.op === '<<' || expr.op === '>>') {
            if (left.type === 'bool' || right.type !== 'i32') {
              diagnostics.push(
                diag('MGL032', 'error', `Shift "${expr.op}" requires numeric left operand and i32 shift amount.`, expr.span)
              );
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'binop', binop: expr.op, dst, left: left.reg, right: right.reg, type: left.type, span: expr.span });
            return { reg: dst, type: left.type };
          }

          if (left.type === 'bool' || left.type !== right.type) {
            diagnostics.push(diag('MGL032', 'error', `Arithmetic "${expr.op}" mismatch: ${left.type} vs ${right.type}.`, expr.span));
            return null;
          }
          if (expr.op === '/' || expr.op === '%') {
            const rConst = evalConstExpr(expr.right, constMap, enumMap);
            if (rConst.ok && rConst.value === 0) {
              diagnostics.push(diag('MGL036', 'error', `Compile-time division/modulo by zero for "${expr.op}".`, expr.span));
              return null;
            }
          }
          const dst = allocReg();
          instrs.push({ op: 'binop', binop: expr.op, dst, left: left.reg, right: right.reg, type: left.type, span: expr.span });
          return { reg: dst, type: left.type };
        }
        case 'call': {
          const name = expr.callee;
          if (name === 'sinq' || name === 'cosq') {
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', `${name}(angle) expects 1 i32 argument.`, expr.span));
              return null;
            }
            const arg0 = lowerExpr(expr.args[0]!, 'i32');
            if (!arg0 || arg0.type !== 'i32') {
              diagnostics.push(diag('MGL033', 'error', `${name}(angle) argument must be i32.`, expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name, dst, args: [arg0.reg], type: 'q8', span: expr.span });
            return { reg: dst, type: 'q8' };
          }
          if (name === 'abs') {
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', 'abs(v) expects 1 numeric argument.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, expectedHint);
            if (!a0 || a0.type === 'bool' || a0.type === 'void') {
              diagnostics.push(diag('MGL033', 'error', 'abs(v) requires an i32 or q8 argument.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'abs', dst, args: [a0.reg], type: a0.type, span: expr.span });
            return { reg: dst, type: a0.type };
          }
          if (name === 'sign') {
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', 'sign(v) expects 1 numeric argument.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!);
            if (!a0 || a0.type === 'bool' || a0.type === 'void') {
              diagnostics.push(diag('MGL033', 'error', 'sign(v) requires an i32 or q8 argument.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'sign', dst, args: [a0.reg], type: 'i32', span: expr.span });
            return { reg: dst, type: 'i32' };
          }
          if (name === 'mulq') {
            if (expr.args.length !== 2) {
              diagnostics.push(diag('MGL033', 'error', 'mulq(a, b) expects 2 numeric arguments.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, expectedHint);
            const a1 = lowerExpr(expr.args[1]!, a0 && a0.type !== 'void' ? a0.type : expectedHint);
            if (!a0 || !a1 || a0.type === 'bool' || a0.type === 'void' || a0.type !== a1.type) {
              diagnostics.push(diag('MGL033', 'error', 'mulq(a, b) requires two matching i32 or q8 arguments.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'mulq', dst, args: [a0.reg, a1.reg], type: a0.type, span: expr.span });
            return { reg: dst, type: a0.type };
          }
          if (name === 'lerpq') {
            if (expr.args.length !== 3) {
              diagnostics.push(diag('MGL033', 'error', 'lerpq(a, b, t) expects 3 q8 arguments.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, 'q8');
            const a1 = lowerExpr(expr.args[1]!, 'q8');
            const a2 = lowerExpr(expr.args[2]!, 'q8');
            if (!a0 || !a1 || !a2 || a0.type !== 'q8' || a1.type !== 'q8' || a2.type !== 'q8') {
              diagnostics.push(diag('MGL033', 'error', 'lerpq(a, b, t) requires three q8 arguments.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'lerpq', dst, args: [a0.reg, a1.reg, a2.reg], type: 'q8', span: expr.span });
            return { reg: dst, type: 'q8' };
          }
          if (name === 'dot2q') {
            if (expr.args.length !== 4) {
              diagnostics.push(diag('MGL033', 'error', 'dot2q(ax, ay, bx, by) expects 4 q8 arguments.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, 'q8');
            const a1 = lowerExpr(expr.args[1]!, 'q8');
            const a2 = lowerExpr(expr.args[2]!, 'q8');
            const a3 = lowerExpr(expr.args[3]!, 'q8');
            if (!a0 || !a1 || !a2 || !a3 || a0.type !== 'q8' || a1.type !== 'q8' || a2.type !== 'q8' || a3.type !== 'q8') {
              diagnostics.push(diag('MGL033', 'error', 'dot2q(ax, ay, bx, by) requires four q8 arguments.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'dot2q', dst, args: [a0.reg, a1.reg, a2.reg, a3.reg], type: 'q8', span: expr.span });
            return { reg: dst, type: 'q8' };
          }
          if (name === 'dist2sq_q') {
            if (expr.args.length !== 2) {
              diagnostics.push(diag('MGL033', 'error', 'dist2sq_q(dx, dy) expects 2 q8 arguments.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, 'q8');
            const a1 = lowerExpr(expr.args[1]!, 'q8');
            if (!a0 || !a1 || a0.type !== 'q8' || a1.type !== 'q8') {
              diagnostics.push(diag('MGL033', 'error', 'dist2sq_q(dx, dy) requires two q8 arguments.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'dist2sq_q', dst, args: [a0.reg, a1.reg], type: 'q8', span: expr.span });
            return { reg: dst, type: 'q8' };
          }
          if (name === 'dot3q') {
            if (expr.args.length !== 6) {
              diagnostics.push(diag('MGL033', 'error', 'dot3q(ax, ay, az, bx, by, bz) expects 6 q8 arguments.', expr.span));
              return null;
            }
            const args = expr.args.map((arg) => lowerExpr(arg, 'q8'));
            if (args.some((arg) => !arg || arg.type !== 'q8')) {
              diagnostics.push(diag('MGL033', 'error', 'dot3q(ax, ay, az, bx, by, bz) requires six q8 arguments.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'dot3q', dst, args: args.map((arg) => arg!.reg), type: 'q8', span: expr.span });
            return { reg: dst, type: 'q8' };
          }
          if (name === 'dist3sq_q') {
            if (expr.args.length !== 3) {
              diagnostics.push(diag('MGL033', 'error', 'dist3sq_q(dx, dy, dz) expects 3 q8 arguments.', expr.span));
              return null;
            }
            const args = expr.args.map((arg) => lowerExpr(arg, 'q8'));
            if (args.some((arg) => !arg || arg.type !== 'q8')) {
              diagnostics.push(diag('MGL033', 'error', 'dist3sq_q(dx, dy, dz) requires three q8 arguments.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'dist3sq_q', dst, args: args.map((arg) => arg!.reg), type: 'q8', span: expr.span });
            return { reg: dst, type: 'q8' };
          }
          if (name === 'min' || name === 'max') {
            if (expr.args.length !== 2) {
              diagnostics.push(diag('MGL033', 'error', `${name}(a, b) expects 2 arguments.`, expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, expectedHint);
            const a1 = lowerExpr(expr.args[1]!, a0 && a0.type !== 'void' ? a0.type : expectedHint);
            if (!a0 || !a1 || a0.type === 'bool' || a0.type === 'void' || a0.type !== a1.type) {
              diagnostics.push(diag('MGL033', 'error', `${name}(a, b) expects matching i32 or q8 arguments.`, expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name, dst, args: [a0.reg, a1.reg], type: a0.type, span: expr.span });
            return { reg: dst, type: a0.type };
          }
          if (name === 'clamp') {
            if (expr.args.length !== 3) {
              diagnostics.push(diag('MGL033', 'error', 'clamp(v, lo, hi) expects 3 arguments.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, expectedHint);
            const hintType = a0 && a0.type !== 'void' ? a0.type : expectedHint;
            const a1 = lowerExpr(expr.args[1]!, hintType);
            const a2 = lowerExpr(expr.args[2]!, hintType);
            if (!a0 || !a1 || !a2 || a0.type === 'bool' || a0.type === 'void' || a0.type !== a1.type || a1.type !== a2.type) {
              diagnostics.push(diag('MGL033', 'error', 'clamp(v, lo, hi) expects matching i32 or q8 arguments.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'clamp', dst, args: [a0.reg, a1.reg, a2.reg], type: a0.type, span: expr.span });
            return { reg: dst, type: a0.type };
          }
          if (name === 'to_q8' || name === 'from_q8') {
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', `${name}(v) expects 1 argument.`, expr.span));
              return null;
            }
            const expectArg = name === 'to_q8' ? 'i32' : 'q8';
            const a0 = lowerExpr(expr.args[0]!, expectArg);
            if (!a0 || a0.type !== expectArg) {
              diagnostics.push(diag('MGL033', 'error', `${name} expects ${expectArg} argument.`, expr.span));
              return null;
            }
            const dst = allocReg();
            const outType = name === 'to_q8' ? 'q8' : 'i32';
            instrs.push({ op: 'intrinsic', name, dst, args: [a0.reg], type: outType, span: expr.span });
            return { reg: dst, type: outType };
          }
          if (name === 'rng_next') {
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', 'rng_next(state) expects one i32 state.', expr.span));
              return null;
            }
            const state = lowerExpr(expr.args[0]!, 'i32');
            if (!state || state.type !== 'i32') {
              diagnostics.push(diag('MGL033', 'error', 'rng_next(state) requires an i32 state.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'rng_next', dst, args: [state.reg], type: 'i32', span: expr.span });
            return { reg: dst, type: 'i32' };
          }
          if (name === 'emit') {
            if (!requireCapability('emit', expr.span)) return null;
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', 'emit(value) expects 1 argument.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!);
            if (!a0 || a0.type === 'void') {
              diagnostics.push(diag('MGL033', 'error', 'emit(value) cannot emit void.', expr.span));
              return null;
            }
            instrs.push({ op: 'intrinsic', name: 'emit', dst: null, args: [a0.reg], type: 'void', span: expr.span });
            return { reg: -1, type: 'void' };
          }
          if (name === 'spawn3d') {
            if (!requireCapability('spawn3d', expr.span)) return null;
            if (expr.args.length !== 3) {
              diagnostics.push(diag('MGL033', 'error', 'spawn3d(x, y, z) expects 3 numeric arguments.', expr.span));
              return null;
            }
            const ax = lowerExpr(expr.args[0]!);
            const ay = lowerExpr(expr.args[1]!);
            const az = lowerExpr(expr.args[2]!);
            if (!ax || !ay || !az || ax.type === 'void' || ax.type === 'bool' || ay.type === 'void' || ay.type === 'bool' || az.type === 'void' || az.type === 'bool') {
              diagnostics.push(diag('MGL033', 'error', 'spawn3d(x, y, z) expects numeric i32/q8 arguments.', expr.span));
              return null;
            }
            instrs.push({ op: 'intrinsic', name: 'spawn3d', dst: null, args: [ax.reg, ay.reg, az.reg], type: 'void', span: expr.span });
            return { reg: -1, type: 'void' };
          }
          if (name === 'roty') {
            if (!requireCapability('roty', expr.span)) return null;
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', 'roty(angle) expects 1 i32 argument.', expr.span));
              return null;
            }
            const a0 = lowerExpr(expr.args[0]!, 'i32');
            if (!a0 || a0.type !== 'i32') {
              diagnostics.push(diag('MGL033', 'error', 'roty(angle) expects i32 argument.', expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'roty', dst, args: [a0.reg], type: 'i32', span: expr.span });
            return { reg: dst, type: 'i32' };
          }
          if (name === 'mem_load') {
            if (!requireCapability('mem', expr.span)) return null;
            if (expr.args.length !== 1) {
              diagnostics.push(diag('MGL033', 'error', 'mem_load(slot) expects 1 slot argument (0..63).', expr.span));
              return null;
            }
            const slotEval = evalConstExpr(expr.args[0]!, constMap, enumMap);
            if (slotEval.ok) {
              if (slotEval.type !== 'i32' || slotEval.value < 0 || slotEval.value >= ASM_SANDBOX_MEM_WORDS) {
                diagnostics.push(diag('MGL034', 'error', `mem_load slot must be in 0..${ASM_SANDBOX_MEM_WORDS - 1}.`, expr.span));
                return null;
              }
              const dst = allocReg();
              instrs.push({ op: 'intrinsic', name: 'mem_load', dst, args: [], immSlot: slotEval.value, type: 'i32', span: expr.span });
              return { reg: dst, type: 'i32' };
            }
            const slotReg = lowerExpr(expr.args[0]!, 'i32');
            if (!slotReg || slotReg.type !== 'i32') {
              diagnostics.push(diag('MGL034', 'error', `mem_load slot must be an i32 in 0..${ASM_SANDBOX_MEM_WORDS - 1}.`, expr.span));
              return null;
            }
            const dst = allocReg();
            instrs.push({ op: 'intrinsic', name: 'mem_load', dst, args: [slotReg.reg], type: 'i32', span: expr.span });
            return { reg: dst, type: 'i32' };
          }
          if (name === 'mem_store') {
            if (!requireCapability('mem', expr.span)) return null;
            if (expr.args.length !== 2) {
              diagnostics.push(diag('MGL033', 'error', 'mem_store(slot, value) expects 2 arguments.', expr.span));
              return null;
            }
            const slotEval = evalConstExpr(expr.args[0]!, constMap, enumMap);
            if (slotEval.ok) {
              if (slotEval.type !== 'i32' || slotEval.value < 0 || slotEval.value >= ASM_SANDBOX_MEM_WORDS) {
                diagnostics.push(diag('MGL034', 'error', `mem_store slot must be in 0..${ASM_SANDBOX_MEM_WORDS - 1}.`, expr.span));
                return null;
              }
              const val = lowerExpr(expr.args[1]!);
              if (!val || val.type === 'void') {
                diagnostics.push(diag('MGL033', 'error', 'mem_store value cannot be void.', expr.span));
                return null;
              }
              instrs.push({ op: 'intrinsic', name: 'mem_store', dst: null, args: [val.reg], immSlot: slotEval.value, type: 'void', span: expr.span });
              return { reg: -1, type: 'void' };
            }
            const slotReg = lowerExpr(expr.args[0]!, 'i32');
            if (!slotReg || slotReg.type !== 'i32') {
              diagnostics.push(diag('MGL034', 'error', `mem_store slot must be an i32 in 0..${ASM_SANDBOX_MEM_WORDS - 1}.`, expr.span));
              return null;
            }
            const val = lowerExpr(expr.args[1]!);
            if (!val || val.type === 'void') {
              diagnostics.push(diag('MGL033', 'error', 'mem_store value cannot be void.', expr.span));
              return null;
            }
            instrs.push({ op: 'intrinsic', name: 'mem_store', dst: null, args: [val.reg, slotReg.reg], type: 'void', span: expr.span });
            return { reg: -1, type: 'void' };
          }

          const targetFn = fnSignatures.get(name);
          if (!targetFn) {
            diagnostics.push(diag('MGL030', 'error', `Undeclared function "${name}".`, expr.span));
            return null;
          }
          if (targetFn.name === fn.name) {
            diagnostics.push(diag('MGL041', 'error', `Direct recursion in "${name}" is disallowed by deterministic stack bounds.`, expr.span));
            return null;
          }
          if (expr.args.length !== targetFn.params.length) {
            diagnostics.push(
              diag('MGL033', 'error', `Function "${name}" expects ${targetFn.params.length} argument(s), got ${expr.args.length}.`, expr.span)
            );
            return null;
          }
          const argRegs: number[] = [];
          for (let i = 0; i < targetFn.params.length; i += 1) {
            const param = targetFn.params[i]!;
            const lowered = lowerExpr(expr.args[i]!, param.type);
            if (!lowered || lowered.type !== param.type) {
              diagnostics.push(
                diag('MGL032', 'error', `Argument #${i + 1} of "${name}" expects ${param.type}, got ${lowered?.type ?? 'invalid'}.`, expr.args[i]!.span)
              );
              return null;
            }
            argRegs.push(lowered.reg);
          }
          const dst = targetFn.returnType === 'void' ? null : allocReg();
          instrs.push({ op: 'call', dst, callee: name, args: argRegs, type: targetFn.returnType, span: expr.span });
          return { reg: dst ?? -1, type: targetFn.returnType };
        }
      }
    };

    const lowerStmtSequence = (stmts: readonly AstStmt[]): void => {
      let terminated = false;
      let warnedUnreachable = false;
      for (const stmt of stmts) {
        if (terminated) {
          if (!warnedUnreachable) {
            diagnostics.push(
              diag('MGLW001', 'warning', 'Unreachable statement after control-flow terminator.', stmt.span)
            );
            warnedUnreachable = true;
          }
          continue;
        }
        lowerStmt(stmt);
        if (stmt.kind === 'return' || stmt.kind === 'break' || stmt.kind === 'continue') {
          terminated = true;
        }
      }
    };

    const lowerBlock = (stmts: readonly AstStmt[]): void => {
      scopes.push(new Map());
      lowerStmtSequence(stmts);
      const popped = scopes.pop();
      if (popped) warnUnusedInScope(popped);
    };

    const lowerStmt = (stmt: AstStmt): void => {
      switch (stmt.kind) {
        case 'let': {
          const curScope = scopes[scopes.length - 1]!;
          if (curScope.has(stmt.name) || constMap.has(stmt.name) || enumMap.has(stmt.name)) {
            diagnostics.push(diag('MGL025', 'error', `Duplicate variable "${stmt.name}" in current scope.`, stmt.span));
            return;
          }
          const hint = stmt.declaredType && stmt.declaredType !== 'void' ? stmt.declaredType : undefined;
          const initVal = lowerExpr(stmt.init, hint);
          if (!initVal || initVal.type === 'void') {
            diagnostics.push(diag('MGL032', 'error', `Cannot initialize variable "${stmt.name}" with void.`, stmt.span));
            return;
          }
          if (stmt.declaredType && stmt.declaredType !== initVal.type) {
            diagnostics.push(
              diag('MGL032', 'error', `Variable "${stmt.name}" declared as ${stmt.declaredType}, got ${initVal.type}.`, stmt.span)
            );
            return;
          }
          const reg = allocReg();
          instrs.push({ op: 'copy', dst: reg, src: initVal.reg, type: initVal.type, span: stmt.span });
          curScope.set(stmt.name, { reg, type: initVal.type, used: false, name: stmt.name, span: stmt.span });
          return;
        }
        case 'assign': {
          const target = lookupVar(stmt.name);
          if (!target) {
            const msg = constMap.has(stmt.name)
              ? `Cannot reassign constant "${stmt.name}".`
              : `Undeclared variable "${stmt.name}".`;
            diagnostics.push(diag('MGL030', 'error', msg, stmt.span));
            return;
          }
          const val = lowerExpr(stmt.value, target.type);
          if (!val || val.type !== target.type) {
            diagnostics.push(
              diag('MGL032', 'error', `Cannot assign ${val?.type ?? 'invalid'} to "${stmt.name}" (${target.type}).`, stmt.span)
            );
            return;
          }
          instrs.push({ op: 'copy', dst: target.reg, src: val.reg, type: target.type, span: stmt.span });
          return;
        }
        case 'if': {
          const cond = lowerExpr(stmt.cond, 'bool');
          if (!cond || cond.type !== 'bool') {
            diagnostics.push(diag('MGL032', 'error', '"if" condition must be bool.', stmt.cond.span));
            return;
          }
          const elseLbl = newLabel('else');
          const endLbl = newLabel('endif');
          instrs.push({ op: 'jz', cond: cond.reg, target: stmt.elseBody.length > 0 ? elseLbl : endLbl });
          lowerBlock(stmt.thenBody);
          if (stmt.elseBody.length > 0) {
            instrs.push({ op: 'jmp', target: endLbl });
            instrs.push({ op: 'label', id: elseLbl });
            lowerBlock(stmt.elseBody);
          }
          instrs.push({ op: 'label', id: endLbl });
          return;
        }
        case 'while': {
          const loopHead = newLabel('while_head');
          const loopEnd = newLabel('while_end');
          instrs.push({ op: 'label', id: loopHead });
          const cond = lowerExpr(stmt.cond, 'bool');
          if (!cond || cond.type !== 'bool') {
            diagnostics.push(diag('MGL032', 'error', '"while" condition must be bool.', stmt.cond.span));
            return;
          }
          instrs.push({ op: 'jz', cond: cond.reg, target: loopEnd });
          loopStack.push({ continueLabel: loopHead, endLabel: loopEnd });
          lowerBlock(stmt.body);
          loopStack.pop();
          instrs.push({ op: 'jmp', target: loopHead });
          instrs.push({ op: 'label', id: loopEnd });
          return;
        }
        case 'for': {
          const startConst = evalConstExpr(stmt.start, constMap, enumMap);
          const endConst = evalConstExpr(stmt.end, constMap, enumMap);
          const startVal = lowerExpr(stmt.start, 'i32');
          const endVal = lowerExpr(stmt.end, 'i32');
          if (!startVal || startVal.type !== 'i32' || !endVal || endVal.type !== 'i32') {
            diagnostics.push(diag('MGL032', 'error', '"for" range bounds must have type i32.', stmt.span));
            return;
          }
          if (constMap.has(stmt.varName) || enumMap.has(stmt.varName)) {
            diagnostics.push(diag('MGL025', 'error', `Loop variable "${stmt.varName}" conflicts with constant or enum.`, stmt.span));
            return;
          }

          scopes.push(new Map());
          const idxReg = allocReg();
          instrs.push({ op: 'copy', dst: idxReg, src: startVal.reg, type: 'i32', span: stmt.span });
          scopes[scopes.length - 1]!.set(stmt.varName, {
            reg: idxReg,
            type: 'i32',
            used: true,
            name: stmt.varName,
            span: stmt.span,
          });

          const loopHead = newLabel('for_head');
          const loopStep = newLabel('for_step');
          const loopEnd = newLabel('for_end');
          const oneReg = allocReg();
          instrs.push({ op: 'const', dst: oneReg, type: 'i32', value: 1, span: stmt.span });

          if (startConst.ok && endConst.ok && startConst.type === 'i32' && endConst.type === 'i32') {
            // Compile-time constant bounds lower via != countdown so counted for-loops run identically on BOTH MBIN2 & WAT/WASM.
            const rawDiff = endConst.value - startConst.value + (stmt.inclusive ? 1 : 0);
            const iterations = rawDiff > 0 ? Math.min(rawDiff, 0x7fffffff) | 0 : 0;
            const remReg = allocReg();
            const zeroReg = allocReg();
            instrs.push({ op: 'const', dst: remReg, type: 'i32', value: iterations, span: stmt.span });
            instrs.push({ op: 'const', dst: zeroReg, type: 'i32', value: 0, span: stmt.span });
            instrs.push({ op: 'label', id: loopHead });
            const condReg = allocReg();
            instrs.push({ op: 'binop', binop: '!=', dst: condReg, left: remReg, right: zeroReg, type: 'bool', span: stmt.span });
            instrs.push({ op: 'jz', cond: condReg, target: loopEnd });
            loopStack.push({ continueLabel: loopStep, endLabel: loopEnd });
            lowerStmtSequence(stmt.body);
            loopStack.pop();
            instrs.push({ op: 'label', id: loopStep });
            instrs.push({ op: 'binop', binop: '+', dst: idxReg, left: idxReg, right: oneReg, type: 'i32', span: stmt.span });
            instrs.push({ op: 'binop', binop: '-', dst: remReg, left: remReg, right: oneReg, type: 'i32', span: stmt.span });
            instrs.push({ op: 'jmp', target: loopHead });
            instrs.push({ op: 'label', id: loopEnd });
          } else {
            const boundReg = allocReg();
            instrs.push({ op: 'copy', dst: boundReg, src: endVal.reg, type: 'i32', span: stmt.span });
            instrs.push({ op: 'label', id: loopHead });
            const condReg = allocReg();
            instrs.push({
              op: 'binop',
              binop: stmt.inclusive ? '<=' : '<',
              dst: condReg,
              left: idxReg,
              right: boundReg,
              type: 'bool',
              span: stmt.span,
            });
            instrs.push({ op: 'jz', cond: condReg, target: loopEnd });
            loopStack.push({ continueLabel: loopStep, endLabel: loopEnd });
            lowerStmtSequence(stmt.body);
            loopStack.pop();
            instrs.push({ op: 'label', id: loopStep });
            instrs.push({ op: 'binop', binop: '+', dst: idxReg, left: idxReg, right: oneReg, type: 'i32', span: stmt.span });
            instrs.push({ op: 'jmp', target: loopHead });
            instrs.push({ op: 'label', id: loopEnd });
          }
          const popped = scopes.pop();
          if (popped) warnUnusedInScope(popped);
          return;
        }
        case 'break': {
          const active = loopStack[loopStack.length - 1];
          if (!active) {
            diagnostics.push(diag('MGL037', 'error', '"break" may only appear inside a while/for/loop block.', stmt.span));
            return;
          }
          instrs.push({ op: 'jmp', target: active.endLabel });
          return;
        }
        case 'continue': {
          const active = loopStack[loopStack.length - 1];
          if (!active) {
            diagnostics.push(diag('MGL037', 'error', '"continue" may only appear inside a while/for/loop block.', stmt.span));
            return;
          }
          instrs.push({ op: 'jmp', target: active.continueLabel });
          return;
        }
        case 'return': {
          if (fn.returnType === 'void') {
            if (stmt.value !== null) {
              diagnostics.push(diag('MGL035', 'error', `Void function "${fn.name}" cannot return a value.`, stmt.span));
              return;
            }
            instrs.push({ op: 'ret', value: null, span: stmt.span });
            return;
          }
          if (stmt.value === null) {
            diagnostics.push(diag('MGL035', 'error', `Function "${fn.name}" must return ${fn.returnType}.`, stmt.span));
            return;
          }
          const val = lowerExpr(stmt.value, fn.returnType);
          if (!val || val.type !== fn.returnType) {
            diagnostics.push(
              diag('MGL035', 'error', `Return type mismatch in "${fn.name}": expected ${fn.returnType}, got ${val?.type ?? 'invalid'}.`, stmt.span)
            );
            return;
          }
          instrs.push({ op: 'ret', value: val.reg, span: stmt.span });
          return;
        }
        case 'expr': {
          lowerExpr(stmt.expr);
          return;
        }
      }
    };

    lowerStmtSequence(fn.body);
    const rootScope = scopes.pop();
    if (rootScope) warnUnusedInScope(rootScope);
    if (fn.returnType === 'void' && (instrs.length === 0 || instrs[instrs.length - 1]!.op !== 'ret')) {
      instrs.push({ op: 'ret', value: null, span: fn.span });
    }

    irFunctions.push({
      name: fn.name,
      params: paramRecords,
      returnType: fn.returnType,
      tempCount: nextReg,
      instrs,
    });
  }

  // Enforce cycle and longest-path limits using an iterative, shared analysis.
  const callGraph = new Map<string, Set<string>>();
  for (const fn of irFunctions) {
    const edges = new Set<string>();
    for (const ins of fn.instrs) {
      if (ins.op === 'call') edges.add(ins.callee);
    }
    callGraph.set(fn.name, edges);
  }
  const callGraphError = analyzeMungilCallGraph(callGraph);
  if (callGraphError) diagnostics.push(diag('MGL041', 'error', callGraphError, { line: 1, col: 1, offset: 0 }));

  if (diagnostics.some((d) => d.severity === 'error')) {
    return { ir: null, diagnostics };
  }

  const constsObj: Record<string, { type: Exclude<MungilType, 'void'>; value: number }> = {};
  for (const [k, v] of constMap) {
    constsObj[k] = v;
  }

  return {
    ir: {
      irVersion: 'mungil-ir-v1',
      moduleName: ast.moduleName,
      capabilitiesUsed: [...capabilitiesUsed].sort(),
      consts: constsObj,
      functions: irFunctions,
    },
    diagnostics,
  };
}

const PURE_OPT_INTRINSICS = new Set([
  'sinq', 'cosq', 'mulq', 'lerpq', 'dot2q', 'dist2sq_q', 'dot3q', 'dist3sq_q',
  'min', 'max', 'clamp', 'abs', 'sign', 'to_q8', 'from_q8', 'rng_next',
]);

/**
 * Deterministic constant-folding + algebraic-identity + copy-propagation +
 * unreachable-code + dead-code optimization pass over Typed IR.
 * Preserves 100% observable side-effect order (emit, spawn3d, roty, mem_store, call).
 */
export function optimizeTypedIr(program: TypedIrProgram): TypedIrProgram {
  const optimizedFunctions = program.functions.map((fn) => {
    const knownConsts = new Map<number, { type: Exclude<MungilType, 'void'>; value: number }>();
    const copyAlias = new Map<number, number>();
    const reverseCopyAlias = new Map<number, Set<number>>();
    const out: IrInstr[] = [];
    let inDeadRegion = false;

    const setCopyAlias = (dst: number, src: number) => {
      const prev = copyAlias.get(dst);
      if (prev !== undefined && prev !== src) {
        reverseCopyAlias.get(prev)?.delete(dst);
      }
      copyAlias.set(dst, src);
      let rev = reverseCopyAlias.get(src);
      if (!rev) {
        rev = new Set<number>();
        reverseCopyAlias.set(src, rev);
      }
      rev.add(dst);
    };

    const resolveSrc = (r: number): number => {
      let cur = r;
      const path: number[] = [];
      // Alias chains can be longer than a fixed instruction-count threshold.
      // Bound traversal by the map size to fail closed on malformed cycles,
      // then compress the traversed path so later lookups are amortized O(1).
      for (let hops = 0; hops <= copyAlias.size; hops += 1) {
        const next = copyAlias.get(cur);
        if (next === undefined || next === cur) break;
        if (hops === copyAlias.size) return r;
        path.push(cur);
        cur = next;
      }
      for (let i = 0; i < path.length; i += 1) setCopyAlias(path[i]!, cur);
      return cur;
    };

    const invalidateReg = (r: number) => {
      knownConsts.delete(r);
      const oldSrc = copyAlias.get(r);
      if (oldSrc !== undefined) {
        reverseCopyAlias.get(oldSrc)?.delete(r);
        copyAlias.delete(r);
      }
      const dependents = reverseCopyAlias.get(r);
      if (dependents) {
        for (const dep of dependents) copyAlias.delete(dep);
        reverseCopyAlias.delete(r);
      }
    };

    const flushStraightLine = () => {
      knownConsts.clear();
      copyAlias.clear();
      reverseCopyAlias.clear();
    };

    for (const rawIns of fn.instrs) {
      if (rawIns.op === 'label') {
        inDeadRegion = false;
        flushStraightLine();
        out.push(rawIns);
        continue;
      }
      if (inDeadRegion) {
        continue;
      }

      if (rawIns.op === 'const') {
        invalidateReg(rawIns.dst);
        knownConsts.set(rawIns.dst, { type: rawIns.type, value: rawIns.value | 0 });
        out.push(rawIns);
        continue;
      }
      if (rawIns.op === 'copy') {
        const src = resolveSrc(rawIns.src);
        if (src === rawIns.dst) {
          continue;
        }
        invalidateReg(rawIns.dst);
        const k = knownConsts.get(src);
        if (k) {
          knownConsts.set(rawIns.dst, { type: rawIns.type, value: k.value });
          out.push({ op: 'const', dst: rawIns.dst, type: rawIns.type, value: k.value, span: rawIns.span });
        } else {
          setCopyAlias(rawIns.dst, src);
          out.push({ ...rawIns, src });
        }
        continue;
      }
      if (rawIns.op === 'unary') {
        const src = resolveSrc(rawIns.src);
        invalidateReg(rawIns.dst);
        const k = knownConsts.get(src);
        if (k) {
          const val =
            rawIns.unaryOp === '-'
              ? (-k.value | 0)
              : rawIns.unaryOp === '~'
                ? (~k.value | 0)
                : (k.value === 0 ? 1 : 0);
          knownConsts.set(rawIns.dst, { type: rawIns.type, value: val });
          out.push({ op: 'const', dst: rawIns.dst, type: rawIns.type, value: val, span: rawIns.span });
        } else {
          out.push({ ...rawIns, src });
        }
        continue;
      }
      if (rawIns.op === 'binop') {
        const left = resolveSrc(rawIns.left);
        const right = resolveSrc(rawIns.right);
        const kl = knownConsts.get(left);
        const kr = knownConsts.get(right);
        invalidateReg(rawIns.dst);

        if (kl && kr) {
          if ((rawIns.binop === '/' || rawIns.binop === '%') && kr.value === 0) {
            out.push({ ...rawIns, left, right });
            continue;
          }
          let val = 0;
          switch (rawIns.binop) {
            case '+': val = (kl.value + kr.value) | 0; break;
            case '-': val = (kl.value - kr.value) | 0; break;
            case '*': val = Math.imul(kl.value, kr.value) | 0; break;
            case '*q': val = Math.imul(kl.value, kr.value) >> 8; break;
            case '/': val = Math.trunc(kl.value / kr.value) | 0; break;
            case '%': val = (kl.value % kr.value) | 0; break;
            case '&': val = (kl.value & kr.value) | 0; break;
            case '|': val = (kl.value | kr.value) | 0; break;
            case '^': val = (kl.value ^ kr.value) | 0; break;
            case '<<': val = (kl.value << kr.value) | 0; break;
            case '>>': val = (kl.value >> kr.value) | 0; break;
            case '==': val = kl.value === kr.value ? 1 : 0; break;
            case '!=': val = kl.value !== kr.value ? 1 : 0; break;
            case '<': val = kl.value < kr.value ? 1 : 0; break;
            case '<=': val = kl.value <= kr.value ? 1 : 0; break;
            case '>': val = kl.value > kr.value ? 1 : 0; break;
            case '>=': val = kl.value >= kr.value ? 1 : 0; break;
            case '&&': val = kl.value !== 0 && kr.value !== 0 ? 1 : 0; break;
            case '||': val = kl.value !== 0 || kr.value !== 0 ? 1 : 0; break;
          }
          knownConsts.set(rawIns.dst, { type: rawIns.type, value: val });
          out.push({ op: 'const', dst: rawIns.dst, type: rawIns.type, value: val, span: rawIns.span });
          continue;
        }

        // Algebraic identities & strength reduction
        const emitConst = (val: number) => {
          knownConsts.set(rawIns.dst, { type: rawIns.type, value: val | 0 });
          out.push({ op: 'const', dst: rawIns.dst, type: rawIns.type, value: val | 0, span: rawIns.span });
        };
        const emitAlias = (src: number) => {
          if (src !== rawIns.dst) {
            setCopyAlias(rawIns.dst, src);
            out.push({ op: 'copy', dst: rawIns.dst, src, type: rawIns.type, span: rawIns.span });
          }
        };

        if (rawIns.binop === '+' && kr?.value === 0) { emitAlias(left); continue; }
        if (rawIns.binop === '+' && kl?.value === 0) { emitAlias(right); continue; }
        if (rawIns.binop === '-' && kr?.value === 0) { emitAlias(left); continue; }
        if (rawIns.binop === '-' && left === right) { emitConst(0); continue; }
        if (rawIns.binop === '*' && (kr?.value === 0 || kl?.value === 0)) { emitConst(0); continue; }
        if (rawIns.binop === '*' && kr?.value === 1) { emitAlias(left); continue; }
        if (rawIns.binop === '*' && kl?.value === 1) { emitAlias(right); continue; }
        if (rawIns.binop === '*q' && (kr?.value === 0 || kl?.value === 0)) { emitConst(0); continue; }
        if (rawIns.binop === '*q' && kr?.value === 256) { emitAlias(left); continue; }
        if (rawIns.binop === '*q' && kl?.value === 256) { emitAlias(right); continue; }
        if (rawIns.binop === '/' && kr?.value === 1) { emitAlias(left); continue; }
        if (rawIns.binop === '%' && kr?.value === 1) { emitConst(0); continue; }
        if (rawIns.binop === '&' && (kr?.value === 0 || kl?.value === 0)) { emitConst(0); continue; }
        if (rawIns.binop === '|' && kr?.value === 0) { emitAlias(left); continue; }
        if (rawIns.binop === '|' && kl?.value === 0) { emitAlias(right); continue; }
        if (rawIns.binop === '^' && kr?.value === 0) { emitAlias(left); continue; }
        if (rawIns.binop === '^' && kl?.value === 0) { emitAlias(right); continue; }
        if (rawIns.binop === '^' && left === right) { emitConst(0); continue; }
        if ((rawIns.binop === '<<' || rawIns.binop === '>>') && kr && (kr.value & 31) === 0) { emitAlias(left); continue; }
        if (rawIns.binop === '&&' && (kr?.value === 0 || kl?.value === 0)) { emitConst(0); continue; }
        if (rawIns.binop === '&&' && kr && kr.value !== 0) { emitAlias(left); continue; }
        if (rawIns.binop === '&&' && kl && kl.value !== 0) { emitAlias(right); continue; }
        if (rawIns.binop === '||' && ((kr && kr.value !== 0) || (kl && kl.value !== 0))) { emitConst(1); continue; }
        if (rawIns.binop === '||' && kr?.value === 0) { emitAlias(left); continue; }
        if (rawIns.binop === '||' && kl?.value === 0) { emitAlias(right); continue; }
        if (rawIns.binop === '==' && left === right) { emitConst(1); continue; }
        if (rawIns.binop === '!=' && left === right) { emitConst(0); continue; }

        out.push({ ...rawIns, left, right });
        continue;
      }
      if (rawIns.op === 'intrinsic') {
        const resolvedArgs = rawIns.args.map(resolveSrc);
        if ((rawIns.name === 'sinq' || rawIns.name === 'cosq') && resolvedArgs.length === 1) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          if (ka) {
            const offset = rawIns.name === 'cosq' ? 16 : 0;
            const idx = ((((ka.value + offset) | 0) % 64) + 64) % 64;
            const val = SIN_Q8_LUT[idx] ?? 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: 'q8', value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: 'q8', value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'abs' && resolvedArgs.length === 1) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          if (ka) {
            const val = (ka.value < 0 ? -ka.value : ka.value) | 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: rawIns.type as Exclude<MungilType, 'void'>, value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: rawIns.type as Exclude<MungilType, 'void'>, value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'sign' && resolvedArgs.length === 1) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          if (ka) {
            const val = ka.value > 0 ? 1 : ka.value < 0 ? -1 : 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: 'i32', value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: 'i32', value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'mulq' && resolvedArgs.length === 2) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          const kb = knownConsts.get(resolvedArgs[1]!);
          if (ka && kb) {
            const val = Math.imul(ka.value, kb.value) >> 8;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: rawIns.type as Exclude<MungilType, 'void'>, value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: rawIns.type as Exclude<MungilType, 'void'>, value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'lerpq' && resolvedArgs.length === 3) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          const kb = knownConsts.get(resolvedArgs[1]!);
          const kt = knownConsts.get(resolvedArgs[2]!);
          if (ka && kb && kt) {
            const val = (ka.value + (Math.imul((kb.value - ka.value) | 0, kt.value) >> 8)) | 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: 'q8', value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: 'q8', value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'dot2q' && resolvedArgs.length === 4) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          const kb = knownConsts.get(resolvedArgs[1]!);
          const kc = knownConsts.get(resolvedArgs[2]!);
          const kd = knownConsts.get(resolvedArgs[3]!);
          if (ka && kb && kc && kd) {
            const val = ((Math.imul(ka.value, kc.value) >> 8) + (Math.imul(kb.value, kd.value) >> 8)) | 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: 'q8', value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: 'q8', value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'dist2sq_q' && resolvedArgs.length === 2) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          const kb = knownConsts.get(resolvedArgs[1]!);
          if (ka && kb) {
            const val = ((Math.imul(ka.value, ka.value) >> 8) + (Math.imul(kb.value, kb.value) >> 8)) | 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: 'q8', value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: 'q8', value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'dot3q' && resolvedArgs.length === 6) {
          const values = resolvedArgs.map((reg) => knownConsts.get(reg));
          if (values.every((value) => value !== undefined)) {
            const val = ((Math.imul(values[0]!.value, values[3]!.value) >> 8) +
              (Math.imul(values[1]!.value, values[4]!.value) >> 8) +
              (Math.imul(values[2]!.value, values[5]!.value) >> 8)) | 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: 'q8', value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: 'q8', value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'dist3sq_q' && resolvedArgs.length === 3) {
          const values = resolvedArgs.map((reg) => knownConsts.get(reg));
          if (values.every((value) => value !== undefined)) {
            const val = ((Math.imul(values[0]!.value, values[0]!.value) >> 8) +
              (Math.imul(values[1]!.value, values[1]!.value) >> 8) +
              (Math.imul(values[2]!.value, values[2]!.value) >> 8)) | 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: 'q8', value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: 'q8', value: val, span: rawIns.span });
            continue;
          }
        }
        if ((rawIns.name === 'min' || rawIns.name === 'max') && resolvedArgs.length === 2) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          const kb = knownConsts.get(resolvedArgs[1]!);
          if (ka && kb) {
            const val = rawIns.name === 'min' ? Math.min(ka.value, kb.value) : Math.max(ka.value, kb.value);
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: rawIns.type as Exclude<MungilType, 'void'>, value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: rawIns.type as Exclude<MungilType, 'void'>, value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.name === 'clamp' && resolvedArgs.length === 3) {
          const kv = knownConsts.get(resolvedArgs[0]!);
          const klo = knownConsts.get(resolvedArgs[1]!);
          const khi = knownConsts.get(resolvedArgs[2]!);
          if (kv && klo && khi) {
            const lo = Math.min(klo.value, khi.value);
            const hi = Math.max(klo.value, khi.value);
            const val = Math.max(lo, Math.min(hi, kv.value));
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: rawIns.type as Exclude<MungilType, 'void'>, value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: rawIns.type as Exclude<MungilType, 'void'>, value: val, span: rawIns.span });
            continue;
          }
        }
        if ((rawIns.name === 'to_q8' || rawIns.name === 'from_q8') && resolvedArgs.length === 1) {
          const ka = knownConsts.get(resolvedArgs[0]!);
          if (ka) {
            const val = rawIns.name === 'to_q8' ? (ka.value << 8) | 0 : (ka.value >> 8) | 0;
            invalidateReg(rawIns.dst!);
            knownConsts.set(rawIns.dst!, { type: rawIns.type as Exclude<MungilType, 'void'>, value: val });
            out.push({ op: 'const', dst: rawIns.dst!, type: rawIns.type as Exclude<MungilType, 'void'>, value: val, span: rawIns.span });
            continue;
          }
        }
        if (rawIns.dst !== null) invalidateReg(rawIns.dst);
        out.push({ ...rawIns, args: resolvedArgs });
        continue;
      }
      if (rawIns.op === 'jz' || rawIns.op === 'jnz') {
        const cond = resolveSrc(rawIns.cond);
        const kc = knownConsts.get(cond);
        if (kc) {
          const takeJump = rawIns.op === 'jz' ? kc.value === 0 : kc.value !== 0;
          if (takeJump) {
            out.push({ op: 'jmp', target: rawIns.target });
            flushStraightLine();
            inDeadRegion = true;
          }
          continue;
        }
        out.push({ ...rawIns, cond });
        continue;
      }
      if (rawIns.op === 'jmp') {
        flushStraightLine();
        out.push(rawIns);
        inDeadRegion = true;
        continue;
      }
      if (rawIns.op === 'ret') {
        const value = rawIns.value === null ? null : resolveSrc(rawIns.value);
        flushStraightLine();
        out.push({ ...rawIns, value });
        inDeadRegion = true;
        continue;
      }
      if (rawIns.op === 'call') {
        const resolvedArgs = rawIns.args.map(resolveSrc);
        if (rawIns.dst !== null) invalidateReg(rawIns.dst);
        out.push({ ...rawIns, args: resolvedArgs });
        continue;
      }
      out.push(rawIns);
    }

    // Prune trivial fallthrough `jmp L` immediately followed by `label L`
    const noFallthroughJumps: IrInstr[] = [];
    for (let i = 0; i < out.length; i += 1) {
      const cur = out[i]!;
      const next = out[i + 1];
      if (cur.op === 'jmp' && next?.op === 'label' && cur.target === next.id) {
        continue;
      }
      noFallthroughJumps.push(cur);
    }

    // Dead label pruning (keep only referenced labels)
    const referencedLabels = new Set<string>();
    for (const ins of noFallthroughJumps) {
      if (ins.op === 'jmp' || ins.op === 'jz' || ins.op === 'jnz') {
        referencedLabels.add(ins.target);
      }
    }
    let cleaned = noFallthroughJumps.filter((ins) => ins.op !== 'label' || referencedLabels.has(ins.id));

    // Fixed-point dead pure-instruction elimination (zero observable effect removed)
    for (let pass = 0; pass < 8; pass += 1) {
      const readRegs = new Set<number>();
      for (const ins of cleaned) {
        if (ins.op === 'copy' || ins.op === 'unary') readRegs.add(ins.src);
        else if (ins.op === 'binop') {
          readRegs.add(ins.left);
          readRegs.add(ins.right);
        } else if (ins.op === 'intrinsic' || ins.op === 'call') {
          for (const a of ins.args) readRegs.add(a);
        } else if (ins.op === 'jz' || ins.op === 'jnz') {
          readRegs.add(ins.cond);
        } else if (ins.op === 'ret' && ins.value !== null) {
          readRegs.add(ins.value);
        }
      }
      const nextCleaned = cleaned.filter((ins) => {
        if (ins.op === 'const' || ins.op === 'copy' || ins.op === 'unary' || ins.op === 'binop') {
          return readRegs.has(ins.dst);
        }
        if (ins.op === 'intrinsic' && PURE_OPT_INTRINSICS.has(ins.name) && ins.dst !== null) {
          return readRegs.has(ins.dst);
        }
        return true;
      });
      if (nextCleaned.length === cleaned.length) break;
      cleaned = nextCleaned;
    }

    return {
      ...fn,
      instrs: cleaned,
    };
  });

  // Whole-program reachability dead-function elimination: when an entry point
  // (`main`) exists, strip functions provably unreachable via IR `call` edges.
  // Library modules compiled with `requireMain: false` (no `main`) keep all exports.
  const fnByName = new Map(optimizedFunctions.map((fn) => [fn.name, fn]));
  let liveFunctions = optimizedFunctions;
  if (fnByName.has('main') && optimizedFunctions.length > 1) {
    const reachable = new Set<string>(['main']);
    const queue: string[] = ['main'];
    while (queue.length > 0) {
      const currentName = queue.shift()!;
      const currentFn = fnByName.get(currentName);
      if (!currentFn) continue;
      for (const ins of currentFn.instrs) {
        if (ins.op === 'call' && fnByName.has(ins.callee) && !reachable.has(ins.callee)) {
          reachable.add(ins.callee);
          queue.push(ins.callee);
        }
      }
    }
    liveFunctions = optimizedFunctions.filter((fn) => reachable.has(fn.name));
  }

  return {
    ...program,
    functions: liveFunctions,
  };
}

/**
 * Structural Typed IR Verifier (fail-closed gate before IR interpretation or backend lowering).
 */
export function verifyTypedIr(
  program: TypedIrProgram,
  options: { allowedCapabilities?: readonly MungilCapability[]; requireMain?: boolean } = {}
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const fail = (message: string) => {
    if (errors.length < 128) errors.push(message);
  };
  const isName = (value: unknown): value is string =>
    typeof value === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(value);
  const isI32 = (value: unknown): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff;
  const isValueType = (value: unknown): value is Exclude<MungilType, "void"> =>
    value === "i32" || value === "q8" || value === "bool";
  const isNumericType = (value: MungilType | null): value is "i32" | "q8" =>
    value === "i32" || value === "q8";
  const isMungilType = (value: unknown): value is MungilType => isValueType(value) || value === "void";
  const isCapability = (value: unknown): value is MungilCapability =>
    typeof value === "string" && CAPABILITY_SET.has(value as MungilCapability);
  const isSpan = (value: unknown): boolean =>
    isPlainRecord(value) &&
    Number.isInteger(value.line) && (value.line as number) >= 1 &&
    Number.isInteger(value.col) && (value.col as number) >= 1 &&
    Number.isInteger(value.offset) && (value.offset as number) >= 0;
  const checkReg = (value: unknown, regCap: number, role: string, fnName: string): value is number => {
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= regCap) {
      fail("Function \"" + fnName + "\" " + role + " register " + String(value) +
        " out of bounds (0.." + (regCap - 1) + ").");
      return false;
    }
    return true;
  };
  const validBinaryOps = new Set<BinaryOp>([
    "+", "-", "*", "*q", "/", "%", "&", "|", "^", "<<", ">>",
    "==", "!=", "<", "<=", ">", ">=", "&&", "||",
  ]);
  const validUnaryOps = new Set<UnaryOp>(["-", "!", "~"]);
  const validIntrinsics = new Set<MungilIntrinsicName>([
    "sinq", "cosq", "mulq", "lerpq", "dot2q", "dist2sq_q", "dot3q", "dist3sq_q", "min", "max", "clamp", "abs", "sign",
    "to_q8", "from_q8", "rng_next", "roty", "mem_load", "mem_store", "emit", "spawn3d",
  ]);
  const intrinsicCapMap: Partial<Record<MungilIntrinsicName, MungilCapability>> = {
    emit: "emit", spawn3d: "spawn3d", roty: "roty", mem_load: "mem", mem_store: "mem",
  };

  try {
    if (!isPlainRecord(program) || program.irVersion !== "mungil-ir-v1") {
      return { valid: false, errors: ["Invalid or unsupported Typed IR version."] };
    }
    if (
      typeof program.moduleName !== "string" || program.moduleName.length === 0 ||
      program.moduleName.length > 128 ||
      !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(program.moduleName)
    ) {
      fail("Typed IR has an invalid module name.");
    }
    if (!Array.isArray(program.functions) || program.functions.length === 0 || program.functions.length > 128) {
      return { valid: false, errors: ["Typed IR must declare between 1 and 128 functions."] };
    }
    if (!Array.isArray(program.capabilitiesUsed) || program.capabilitiesUsed.length > ALL_MUNGIL_CAPABILITIES.length) {
      return { valid: false, errors: ["Typed IR capabilitiesUsed must be a bounded array."] };
    }
    if (!isPlainRecord(program.consts)) {
      return { valid: false, errors: ["Typed IR consts must be an object."] };
    }
    const constNames = Object.keys(program.consts);
    if (constNames.length > 256) {
      return { valid: false, errors: ["Typed IR const count exceeds structural bound."] };
    }
    for (const [name, raw] of Object.entries(program.consts)) {
      if (!isName(name) || !isPlainRecord(raw) || !isValueType(raw.type) || !isI32(raw.value)) {
        fail("Typed IR constant \"" + name + "\" has an invalid name, type, or value.");
      } else if (raw.type === "bool" && raw.value !== 0 && raw.value !== 1) {
        fail("Typed IR boolean constant \"" + name + "\" must be 0 or 1.");
      }
    }

    const allowedValues = options.allowedCapabilities ?? ALL_MUNGIL_CAPABILITIES;
    if (!Array.isArray(allowedValues) || allowedValues.length > ALL_MUNGIL_CAPABILITIES.length) {
      return { valid: false, errors: ["Verifier capability policy must be a bounded array."] };
    }
    const allowed = new Set<MungilCapability>();
    for (const cap of allowedValues) {
      if (!isMungilCapability(cap)) {
        fail("Unknown verifier capability \"" + String(cap) + "\".");
      } else {
        allowed.add(cap);
      }
    }
    const declaredUsed = new Set<MungilCapability>();
    for (const rawCap of program.capabilitiesUsed) {
      if (!isMungilCapability(rawCap)) {
        fail("Unknown declared capability \"" + String(rawCap) + "\".");
      } else {
        if (declaredUsed.has(rawCap)) fail("Duplicate declared capability \"" + rawCap + "\".");
        declaredUsed.add(rawCap);
        if (!allowed.has(rawCap)) fail("Capability \"" + rawCap + "\" is denied by verifier policy.");
      }
    }

    const fnMap = new Map<string, TypedIrFunction>();
    let totalInstrs = 0;
    for (const rawFn of program.functions) {
      if (!isPlainRecord(rawFn)) {
        fail("Typed IR contains a malformed function record.");
        continue;
      }
      const fn = rawFn as unknown as TypedIrFunction;
      if (!isName(fn.name)) {
        fail("Typed IR contains a function with an invalid name.");
        continue;
      }
      if (fnMap.has(fn.name)) {
        fail("Duplicate function \"" + fn.name + "\" in Typed IR.");
        continue;
      }
      if (
        !Array.isArray(fn.params) || fn.params.length > 64 ||
        !Array.isArray(fn.instrs) || fn.instrs.length > MAX_MUNGIL_AST_NODES * 4
      ) {
        fail("Function \"" + fn.name + "\" has malformed or oversized params/instructions.");
        continue;
      }
      totalInstrs += fn.instrs.length;
      if (totalInstrs > MAX_MUNGIL_AST_NODES * 4) {
        return { valid: false, errors: ["Typed IR total instruction count exceeds structural bound."] };
      }
      if (!Number.isInteger(fn.tempCount) || fn.tempCount < 0 || fn.tempCount > 4092) {
        fail("Function \"" + fn.name + "\" has out-of-range tempCount (" + String(fn.tempCount) + ").");
        continue;
      }
      if (!isMungilType(fn.returnType)) fail("Function \"" + fn.name + "\" has invalid return type.");
      fnMap.set(fn.name, fn);
    }
    if (options.requireMain !== false && !fnMap.has("main")) {
      fail("Typed IR missing required \"main\" entrypoint.");
    }

    for (const fn of fnMap.values()) {
      const regCap = Math.max(16, fn.tempCount + 4);
      const regTypes = new Map<number, Exclude<MungilType, "void">>();
      const checkRead = (value: unknown, role: string): Exclude<MungilType, "void"> | null => {
        if (!checkReg(value, regCap, role, fn.name)) return null;
        const valueType = regTypes.get(value);
        if (!valueType) {
          fail("Function \"" + fn.name + "\" reads undefined " + role + " register r" + String(value) + ".");
          return null;
        }
        return valueType;
      };
      const checkWrite = (value: unknown, valueType: unknown, role: string) => {
        if (!isValueType(valueType)) {
          fail("Function \"" + fn.name + "\" " + role + " cannot write a void or invalid register type.");
          return;
        }
        if (!checkReg(value, regCap, role, fn.name)) return;
        const previous = regTypes.get(value);
        if (previous && previous !== valueType) {
          fail("Function \"" + fn.name + "\" " + role + " changes register r" + String(value) +
            " from " + previous + " to " + valueType + ".");
        }
        regTypes.set(value, valueType);
      };
      const paramNames = new Set<string>();
      const paramRegs = new Set<number>();
      for (const rawParam of fn.params) {
        if (!isPlainRecord(rawParam) || !isName(rawParam.name) || !isValueType(rawParam.type)) {
          fail("Function \"" + fn.name + "\" contains a malformed parameter.");
          continue;
        }
        if (paramNames.has(rawParam.name)) {
          fail("Function \"" + fn.name + "\" has duplicate parameter \"" + rawParam.name + "\".");
        }
        paramNames.add(rawParam.name);
        if (Number.isInteger(rawParam.reg)) {
          if (paramRegs.has(rawParam.reg as number)) fail("Function \"" + fn.name + "\" has duplicate parameter register.");
          paramRegs.add(rawParam.reg as number);
        }
        checkWrite(rawParam.reg, rawParam.type, "parameter \"" + rawParam.name + "\"");
      }

      const labels = new Set<string>();
      for (const rawIns of fn.instrs) {
        if (!isPlainRecord(rawIns) || typeof rawIns.op !== "string") {
          fail("Function \"" + fn.name + "\" contains a malformed instruction.");
          continue;
        }
        if (rawIns.op === "label") {
          if (typeof rawIns.id !== "string" || rawIns.id.length === 0 || rawIns.id.length > 128) {
            fail("Function \"" + fn.name + "\" contains an invalid label.");
          } else if (labels.has(rawIns.id)) {
            fail("Function \"" + fn.name + "\" has duplicate label \"" + rawIns.id + "\".");
          } else {
            labels.add(rawIns.id);
          }
        }
      }

      for (const rawIns of fn.instrs) {
        if (!isPlainRecord(rawIns) || typeof rawIns.op !== "string") continue;
        const ins = rawIns as unknown as IrInstr;
        const spanRequired = ins.op !== "label" && ins.op !== "jmp" && ins.op !== "jz" && ins.op !== "jnz";
        if (spanRequired && !isSpan((rawIns as Record<string, unknown>).span)) {
          fail("Function \"" + fn.name + "\" instruction \"" + ins.op + "\" has an invalid source span.");
        }
        switch (ins.op) {
          case "const":
            if (!isValueType(ins.type) || !isI32(ins.value)) {
              fail("Function \"" + fn.name + "\" has invalid const type/value.");
            }
            if (ins.type === "bool" && ins.value !== 0 && ins.value !== 1) {
              fail("Function \"" + fn.name + "\" has invalid bool constant.");
            }
            checkWrite(ins.dst, ins.type, "const.dst");
            break;
          case "copy": {
            const sourceType = checkRead(ins.src, "copy.src");
            if (!isValueType(ins.type) || sourceType !== ins.type) {
              fail("Function \"" + fn.name + "\" copy type does not match its source register.");
            }
            checkWrite(ins.dst, ins.type, "copy.dst");
            break;
          }
          case "unary": {
            const sourceType = checkRead(ins.src, "unary.src");
            const expectedType = ins.unaryOp === "!" ? "bool" : sourceType;
            if (!validUnaryOps.has(ins.unaryOp)) {
              fail("Function \"" + fn.name + "\" has unsupported unary operation.");
            }
            if (
              (ins.unaryOp === "!" && sourceType !== "bool") ||
              ((ins.unaryOp === "-" || ins.unaryOp === "~") && !isNumericType(sourceType)) ||
              !isValueType(ins.type) || ins.type !== expectedType
            ) {
              fail("Function \"" + fn.name + "\" unary operation has incompatible operand/result types.");
            }
            checkWrite(ins.dst, ins.type, "unary.dst");
            break;
          }
          case "binop": {
            const leftType = checkRead(ins.left, "binop.left");
            const rightType = checkRead(ins.right, "binop.right");
            if (!validBinaryOps.has(ins.binop)) fail("Function \"" + fn.name + "\" has unsupported binary operation.");
            let expectedType: MungilType | null = null;
            if (ins.binop === "&&" || ins.binop === "||") {
              if (leftType === "bool" && rightType === "bool") expectedType = "bool";
            } else if (
              ins.binop === "==" || ins.binop === "!=" ||
              ins.binop === "<" || ins.binop === "<=" || ins.binop === ">" || ins.binop === ">="
            ) {
              if (leftType !== null && leftType === rightType) expectedType = "bool";
            } else if (ins.binop === "<<" || ins.binop === ">>") {
              if (isNumericType(leftType) && rightType === "i32") expectedType = leftType;
            } else if (isNumericType(leftType) && leftType === rightType) {
              expectedType = leftType;
            }
            if (!expectedType || ins.type !== expectedType) {
              fail("Function \"" + fn.name + "\" binary operation has incompatible operand/result types.");
            }
            checkWrite(ins.dst, ins.type, "binop.dst");
            break;
          }
          case "intrinsic": {
            if (!validIntrinsics.has(ins.name) || !Array.isArray(ins.args) || ins.args.length > (ins.name === "dot3q" ? 6 : 4)) {
              fail("Function \"" + fn.name + "\" has an invalid intrinsic or argument list.");
              break;
            }
            const argTypes: Array<Exclude<MungilType, "void"> | null> = [];
            for (let index = 0; index < ins.args.length; index += 1) {
              argTypes.push(checkRead(ins.args[index], "intrinsic." + ins.name + ".arg" + index));
            }
            const hasImmediateSlot = ins.immSlot !== undefined;
            if (hasImmediateSlot && (
              !Number.isInteger(ins.immSlot) || (ins.immSlot as number) < 0 ||
              (ins.immSlot as number) >= ASM_SANDBOX_MEM_WORDS
            )) {
              fail("Function \"" + fn.name + "\" " + ins.name + " immediate slot is out of sandbox bounds.");
            }
            let expectedResult: MungilType | null = null;
            let validArgs = false;
            if (ins.name === "sinq" || ins.name === "cosq") {
              validArgs = argTypes.length === 1 && argTypes[0] === "i32";
              expectedResult = "q8";
            } else if (ins.name === "abs") {
              validArgs = argTypes.length === 1 && isNumericType(argTypes[0]);
              expectedResult = argTypes[0];
            } else if (ins.name === "sign") {
              validArgs = argTypes.length === 1 && isNumericType(argTypes[0]);
              expectedResult = "i32";
            } else if (ins.name === "mulq" || ins.name === "min" || ins.name === "max") {
              validArgs = argTypes.length === 2 && isNumericType(argTypes[0]) && argTypes[0] === argTypes[1];
              expectedResult = argTypes[0];
            } else if (ins.name === "clamp") {
              validArgs = argTypes.length === 3 && isNumericType(argTypes[0]) &&
                argTypes[0] === argTypes[1] && argTypes[1] === argTypes[2];
              expectedResult = argTypes[0];
            } else if (ins.name === "lerpq") {
              validArgs = argTypes.length === 3 && argTypes.every((valueType) => valueType === "q8");
              expectedResult = "q8";
            } else if (ins.name === "dot2q") {
              validArgs = argTypes.length === 4 && argTypes.every((valueType) => valueType === "q8");
              expectedResult = "q8";
            } else if (ins.name === "dist2sq_q") {
              validArgs = argTypes.length === 2 && argTypes.every((valueType) => valueType === "q8");
              expectedResult = "q8";
            } else if (ins.name === "dot3q") {
              validArgs = argTypes.length === 6 && argTypes.every((valueType) => valueType === "q8");
              expectedResult = "q8";
            } else if (ins.name === "dist3sq_q") {
              validArgs = argTypes.length === 3 && argTypes.every((valueType) => valueType === "q8");
              expectedResult = "q8";
            } else if (ins.name === "to_q8") {
              validArgs = argTypes.length === 1 && argTypes[0] === "i32";
              expectedResult = "q8";
            } else if (ins.name === "from_q8") {
              validArgs = argTypes.length === 1 && argTypes[0] === "q8";
              expectedResult = "i32";
            } else if (ins.name === "rng_next") {
              validArgs = argTypes.length === 1 && argTypes[0] === "i32";
              expectedResult = "i32";
            } else if (ins.name === "roty") {
              validArgs = argTypes.length === 1 && argTypes[0] === "i32";
              expectedResult = "i32";
            } else if (ins.name === "mem_load") {
              validArgs = hasImmediateSlot
                ? argTypes.length === 0
                : argTypes.length === 1 && argTypes[0] === "i32";
              expectedResult = "i32";
            } else if (ins.name === "mem_store") {
              validArgs = hasImmediateSlot
                ? argTypes.length === 1 && isValueType(argTypes[0])
                : argTypes.length === 2 && isValueType(argTypes[0]) && argTypes[1] === "i32";
              expectedResult = "void";
            } else if (ins.name === "emit") {
              validArgs = argTypes.length === 1 && isValueType(argTypes[0]);
              expectedResult = "void";
            } else if (ins.name === "spawn3d") {
              validArgs = argTypes.length === 3 && argTypes.every((valueType) => isNumericType(valueType));
              expectedResult = "void";
            }
            if (!validArgs) {
              fail("Function \"" + fn.name + "\" intrinsic \"" + ins.name + "\" has incompatible argument types or slot form.");
            }
            if (expectedResult === "void") {
              if (ins.type !== "void" || ins.dst !== null) {
                fail("Function \"" + fn.name + "\" void intrinsic \"" + ins.name + "\" has invalid result contract.");
              }
            } else if (expectedResult) {
              if (ins.type !== expectedResult) {
                fail("Function \"" + fn.name + "\" intrinsic \"" + ins.name + "\" has incompatible result type.");
              }
              checkWrite(ins.dst, expectedResult, "intrinsic." + ins.name + ".dst");
            } else {
              fail("Function \"" + fn.name + "\" intrinsic result could not be verified.");
            }
            const requiredCapability = intrinsicCapMap[ins.name];
            if (requiredCapability) {
              if (!declaredUsed.has(requiredCapability)) {
                fail("Function \"" + fn.name + "\" uses \"" + ins.name + "\" without declaring capability \"" + requiredCapability + "\".");
              }
              if (!allowed.has(requiredCapability)) {
                fail("Function \"" + fn.name + "\" uses \"" + ins.name + "\" denied by capability \"" + requiredCapability + "\".");
              }
            }
            break;
          }
          case "call": {
            if (typeof ins.callee !== "string" || !Array.isArray(ins.args) || ins.args.length > 64) {
              fail("Function \"" + fn.name + "\" has an invalid call target or argument list.");
              break;
            }
            const callee = fnMap.get(ins.callee);
            if (!callee) {
              fail("Function \"" + fn.name + "\" calls undeclared \"" + ins.callee + "\".");
              for (let index = 0; index < ins.args.length; index += 1) {
                checkRead(ins.args[index], "call.arg" + index);
              }
              break;
            }
            if (callee.params.length !== ins.args.length) {
              fail("Call to \"" + ins.callee + "\" arity mismatch (" + ins.args.length + " != " + callee.params.length + ").");
            }
            for (let index = 0; index < ins.args.length; index += 1) {
              const argumentType = checkRead(ins.args[index], "call.arg" + index);
              const expectedType = callee.params[index]?.type;
              if (expectedType && argumentType !== expectedType) {
                fail("Call to \"" + ins.callee + "\" argument " + index + " type does not match parameter \"" +
                  callee.params[index]!.name + "\".");
              }
            }
            if (ins.type !== callee.returnType) {
              fail("Call to \"" + ins.callee + "\" has result type mismatch.");
            }
            if (callee.returnType === "void") {
              if (ins.dst !== null) fail("Call to void function \"" + ins.callee + "\" must not have a destination register.");
            } else {
              checkWrite(ins.dst, callee.returnType, "call.dst");
            }
            break;
          }
          case "jmp":
            if (typeof ins.target !== "string" || !labels.has(ins.target)) {
              fail("Function \"" + fn.name + "\" jumps to undefined/invalid label.");
            }
            break;
          case "jz":
          case "jnz": {
            const conditionType = checkRead(ins.cond, ins.op + ".cond");
            if (conditionType !== "bool") fail("Function \"" + fn.name + " " + ins.op + " condition must be bool.");
            if (typeof ins.target !== "string" || !labels.has(ins.target)) {
              fail("Function \"" + fn.name + "\" branches to undefined/invalid label.");
            }
            break;
          }
          case "label":
            break;
          case "ret":
            if (fn.returnType === "void") {
              if (ins.value !== null) fail("Function \"" + fn.name + "\" void return cannot carry a value register.");
            } else {
              const returnedType = checkRead(ins.value, "ret.value");
              if (returnedType !== fn.returnType) fail("Function \"" + fn.name + "\" return type does not match its signature.");
            }
            break;
          default:
            fail("Function \"" + fn.name + "\" contains unsupported opcode \"" +
              String((rawIns as Record<string, unknown>).op) + "\".");
        }
      }
      // Forward must-analysis: a register read is accepted only when every reachable
      // control-flow path reaching the instruction defines it with the same type.
      if (fn.instrs.length > 0) {
        type RegisterTypes = Map<number, Exclude<MungilType, "void">>;
        const labelPositions = new Map<string, number>();
        for (let index = 0; index < fn.instrs.length; index += 1) {
          const raw = fn.instrs[index] as unknown;
          if (isPlainRecord(raw) && raw.op === "label" && typeof raw.id === "string" && !labelPositions.has(raw.id)) {
            labelPositions.set(raw.id, index);
          }
        }

        const entryState: RegisterTypes = new Map();
        for (const rawParam of fn.params) {
          if (isPlainRecord(rawParam) && isValueType(rawParam.type) &&
              Number.isInteger(rawParam.reg) && (rawParam.reg as number) >= 0 &&
              (rawParam.reg as number) < regCap) {
            entryState.set(rawParam.reg as number, rawParam.type);
          }
        }

        const incoming: Array<RegisterTypes | undefined> = new Array(fn.instrs.length);
        incoming[0] = entryState;
        const worklist: number[] = [0];
        const reportedReads = new Set<string>();
        let workIndex = 0;
        let flowSteps = 0;
        const maxFlowSteps = Math.max(256, Math.min(32_768, fn.instrs.length * 8 + 128));

        const mergeIncoming = (target: number, candidate: RegisterTypes): boolean => {
          const current = incoming[target];
          if (!current) {
            incoming[target] = new Map(candidate);
            return true;
          }
          let changed = false;
          const merged = new Map(current);
          for (const [register, valueType] of current) {
            if (candidate.get(register) !== valueType) {
              merged.delete(register);
              changed = true;
            }
          }
          if (changed) incoming[target] = merged;
          return changed;
        };

        while (workIndex < worklist.length) {
          flowSteps += 1;
          if (flowSteps > maxFlowSteps) {
            fail("Function \"" + fn.name + "\" exceeds the control-flow verifier work budget.");
            break;
          }
          const index = worklist[workIndex++]!;
          const input = incoming[index];
          if (!input) continue;
          const raw = fn.instrs[index] as unknown;
          if (!isPlainRecord(raw) || typeof raw.op !== "string") continue;

          const readRegisters: unknown[] = [];
          switch (raw.op) {
            case "copy":
            case "unary":
              readRegisters.push(raw.src);
              break;
            case "binop":
              readRegisters.push(raw.left, raw.right);
              break;
            case "intrinsic":
            case "call":
              if (Array.isArray(raw.args)) readRegisters.push(...raw.args);
              break;
            case "jz":
            case "jnz":
              readRegisters.push(raw.cond);
              break;
            case "ret":
              if (raw.value !== null) readRegisters.push(raw.value);
              break;
          }
          for (const register of readRegisters) {
            if (!Number.isInteger(register) || (register as number) < 0 || (register as number) >= regCap) continue;
            if (!input.has(register as number)) {
              const key = index + ":" + String(register);
              if (!reportedReads.has(key)) {
                reportedReads.add(key);
                fail("Function \"" + fn.name + "\" may read uninitialized register r" + String(register) +
                  " at instruction " + index + " on at least one control-flow path.");
              }
            }
          }

          const output = new Map(input);
          const define = (register: unknown, valueType: unknown) => {
            if (isValueType(valueType) && Number.isInteger(register) &&
                (register as number) >= 0 && (register as number) < regCap) {
              output.set(register as number, valueType);
            }
          };
          switch (raw.op) {
            case "const":
            case "copy":
            case "unary":
            case "binop":
              define(raw.dst, raw.type);
              break;
            case "intrinsic":
              if (raw.type !== "void") define(raw.dst, raw.type);
              break;
            case "call": {
              const callee = typeof raw.callee === "string" ? fnMap.get(raw.callee) : undefined;
              if (callee && callee.returnType !== "void") define(raw.dst, callee.returnType);
              break;
            }
          }

          const successors: number[] = [];
          if (raw.op === "ret") {
            // Return terminates this path.
          } else if (raw.op === "jmp") {
            const target = typeof raw.target === "string" ? labelPositions.get(raw.target) : undefined;
            if (target !== undefined) successors.push(target);
          } else if (raw.op === "jz" || raw.op === "jnz") {
            const target = typeof raw.target === "string" ? labelPositions.get(raw.target) : undefined;
            if (target !== undefined) successors.push(target);
            if (index + 1 < fn.instrs.length) successors.push(index + 1);
            else fail("Function \"" + fn.name + "\" has a reachable conditional fallthrough without return.");
          } else if (index + 1 < fn.instrs.length) {
            successors.push(index + 1);
          } else {
            fail("Function \"" + fn.name + "\" has a reachable fallthrough without return.");
          }

          for (const target of successors) {
            if (mergeIncoming(target, output)) worklist.push(target);
          }
        }
      }
    }

    // Apply the same iterative longest-path policy to untrusted Typed IR.
    const callGraph = new Map<string, string[]>();
    for (const [name, fn] of fnMap) {
      callGraph.set(
        name,
        fn.instrs
          .filter((ins): ins is Extract<IrInstr, { op: "call" }> => ins.op === "call")
          .map((ins) => ins.callee)
          .filter((callee) => fnMap.has(callee))
      );
    }
    const callGraphFailure = analyzeMungilCallGraph(callGraph);
    if (callGraphFailure) fail(callGraphFailure);
  } catch {
    return { valid: false, errors: ["Malformed Typed IR input could not be safely verified."] };
  }

  return { valid: errors.length === 0, errors };
}
/**
 * Deterministic Typed IR Reference Evaluator (oracle for cross-backend equivalence).
 */
export function evaluateTypedIr(
  program: TypedIrProgram,
  options: { maxSteps?: number; allowedCapabilities?: readonly MungilCapability[] } = {}
): MungilIrExecutionResult {
  const maxSteps = Number.isFinite(options.maxSteps)
    ? Math.max(1, Math.min(MAX_MUNGIL_IR_STEPS, Math.floor(options.maxSteps!)))
    : 512;
  const allowed = new Set<MungilCapability>(options.allowedCapabilities ?? ALL_MUNGIL_CAPABILITIES);
  for (const cap of program.capabilitiesUsed ?? []) {
    if (!allowed.has(cap)) {
      return {
        halted: false,
        trap: 'CAPABILITY_DENIED',
        steps: 0,
        returnValue: null,
        memoryNonZero: [],
        spawned3d: [],
        yawDeg: 0,
        log: [`[CAPABILITY DENIED] ${cap}`],
      };
    }
  }

  const verified = verifyTypedIr(program, { allowedCapabilities: options.allowedCapabilities });
  if (!verified.valid) {
    return {
      halted: false,
      trap: 'RUNTIME_ERROR',
      steps: 0,
      returnValue: null,
      memoryNonZero: [],
      spawned3d: [],
      yawDeg: 0,
      log: verified.errors.map((e) => `[IR VERIFIER BLOCKED] ${e}`),
    };
  }

  const fnMap = new Map<string, TypedIrFunction>();
  for (const fn of program.functions) fnMap.set(fn.name, fn);
  const mainFn = fnMap.get('main')!;

  const mem = new Int32Array(ASM_SANDBOX_MEM_WORDS);
  const spawned3d: Array<{ x: number; y: number; z: number }> = [];
  const log: string[] = [];
  let yawDeg = 0;
  let steps = 0;
  let trap: MungilIrExecutionResult['trap'] = 'OK';

  const labelPcByFn = new Map<TypedIrFunction, Map<string, number>>();
  for (const fn of program.functions) {
    const labelPc = new Map<string, number>();
    for (let i = 0; i < fn.instrs.length; i += 1) {
      const ins = fn.instrs[i]!;
      if (ins.op === 'label') labelPc.set(ins.id, i);
    }
    labelPcByFn.set(fn, labelPc);
  }
  const EMPTY_CALL_ARGS: number[] = [];

  const runFn = (fn: TypedIrFunction, argVals: number[], depth: number): number | null => {
    if (depth >= MAX_MUNGIL_STATIC_CALL_DEPTH) {
      trap = 'RUNTIME_ERROR';
      return null;
    }
    const regs = new Int32Array(Math.max(16, fn.tempCount + 4));
    for (let i = 0; i < fn.params.length; i += 1) {
      regs[fn.params[i]!.reg] = (argVals[i] ?? 0) | 0;
    }
    const labelPc = labelPcByFn.get(fn) ?? new Map<string, number>();

    let pc = 0;
    while (pc < fn.instrs.length && steps < maxSteps && trap === 'OK') {
      const ins = fn.instrs[pc++]!;
      if (ins.op === 'label') continue;
      steps += 1;

      switch (ins.op) {
        case 'const':
          regs[ins.dst] = ins.value | 0;
          break;
        case 'copy':
          regs[ins.dst] = regs[ins.src] ?? 0;
          break;
        case 'unary':
          regs[ins.dst] =
            ins.unaryOp === '-'
              ? (-(regs[ins.src] ?? 0) | 0)
              : ins.unaryOp === '~'
                ? (~(regs[ins.src] ?? 0) | 0)
                : ((regs[ins.src] ?? 0) === 0 ? 1 : 0);
          break;
        case 'binop': {
          const l = regs[ins.left] ?? 0;
          const r = regs[ins.right] ?? 0;
          switch (ins.binop) {
            case '+': regs[ins.dst] = (l + r) | 0; break;
            case '-': regs[ins.dst] = (l - r) | 0; break;
            case '*': regs[ins.dst] = Math.imul(l, r) | 0; break;
            case '*q': regs[ins.dst] = Math.imul(l, r) >> 8; break;
            case '/':
              if (r === 0) {
                trap = 'TRAP_DIV_ZERO';
                return null;
              }
              regs[ins.dst] = Math.trunc(l / r) | 0;
              break;
            case '%':
              if (r === 0) {
                trap = 'TRAP_DIV_ZERO';
                return null;
              }
              regs[ins.dst] = (l % r) | 0;
              break;
            case '&': regs[ins.dst] = (l & r) | 0; break;
            case '|': regs[ins.dst] = (l | r) | 0; break;
            case '^': regs[ins.dst] = (l ^ r) | 0; break;
            case '<<': regs[ins.dst] = (l << r) | 0; break;
            case '>>': regs[ins.dst] = (l >> r) | 0; break;
            case '==': regs[ins.dst] = l === r ? 1 : 0; break;
            case '!=': regs[ins.dst] = l !== r ? 1 : 0; break;
            case '<': regs[ins.dst] = l < r ? 1 : 0; break;
            case '<=': regs[ins.dst] = l <= r ? 1 : 0; break;
            case '>': regs[ins.dst] = l > r ? 1 : 0; break;
            case '>=': regs[ins.dst] = l >= r ? 1 : 0; break;
            case '&&': regs[ins.dst] = l !== 0 && r !== 0 ? 1 : 0; break;
            case '||': regs[ins.dst] = l !== 0 || r !== 0 ? 1 : 0; break;
          }
          break;
        }
        case 'intrinsic': {
          const a0 = ins.args.length > 0 ? (regs[ins.args[0]!] ?? 0) : 0;
          const a1 = ins.args.length > 1 ? (regs[ins.args[1]!] ?? 0) : 0;
          const a2 = ins.args.length > 2 ? (regs[ins.args[2]!] ?? 0) : 0;
          const a3 = ins.args.length > 3 ? (regs[ins.args[3]!] ?? 0) : 0;
          const a4 = ins.args.length > 4 ? (regs[ins.args[4]!] ?? 0) : 0;
          const a5 = ins.args.length > 5 ? (regs[ins.args[5]!] ?? 0) : 0;
          switch (ins.name) {
            case 'sinq':
              regs[ins.dst!] = SIN_Q8_LUT[((a0 % 64) + 64) % 64] ?? 0;
              break;
            case 'cosq':
              regs[ins.dst!] = SIN_Q8_LUT[((((a0 + 16) | 0) % 64) + 64) % 64] ?? 0;
              break;
            case 'mulq':
              regs[ins.dst!] = Math.imul(a0, a1) >> 8;
              break;
            case 'lerpq':
              regs[ins.dst!] = (a0 + (Math.imul((a1 - a0) | 0, a2) >> 8)) | 0;
              break;
            case 'dot2q':
              regs[ins.dst!] = ((Math.imul(a0, a2) >> 8) + (Math.imul(a1, a3) >> 8)) | 0;
              break;
            case 'dist2sq_q':
              regs[ins.dst!] = ((Math.imul(a0, a0) >> 8) + (Math.imul(a1, a1) >> 8)) | 0;
              break;
            case 'dot3q':
              regs[ins.dst!] = ((Math.imul(a0, a3) >> 8) + (Math.imul(a1, a4) >> 8) + (Math.imul(a2, a5) >> 8)) | 0;
              break;
            case 'dist3sq_q':
              regs[ins.dst!] = ((Math.imul(a0, a0) >> 8) + (Math.imul(a1, a1) >> 8) + (Math.imul(a2, a2) >> 8)) | 0;
              break;
            case 'abs':
              regs[ins.dst!] = (a0 < 0 ? -a0 : a0) | 0;
              break;
            case 'sign':
              regs[ins.dst!] = a0 > 0 ? 1 : a0 < 0 ? -1 : 0;
              break;
            case 'min':
              regs[ins.dst!] = Math.min(a0, a1);
              break;
            case 'max':
              regs[ins.dst!] = Math.max(a0, a1);
              break;
            case 'clamp': {
              const lo = Math.min(a1, a2);
              const hi = Math.max(a1, a2);
              regs[ins.dst!] = Math.max(lo, Math.min(hi, a0));
              break;
            }
            case 'to_q8':
              regs[ins.dst!] = (a0 << 8) | 0;
              break;
            case 'from_q8':
              regs[ins.dst!] = (a0 >> 8) | 0;
              break;
            case 'rng_next':
              regs[ins.dst!] = mungilRngNext(a0);
              break;
            case 'emit':
              log.push(`EMIT=${a0}`);
              break;
            case 'spawn3d':
              if (spawned3d.length < 32) spawned3d.push({ x: a0, y: a1, z: a2 });
              log.push(`SPAWN3D (${a0}, ${a1}, ${a2})`);
              break;
            case 'roty':
              yawDeg = (Math.imul(a0, 360) >> 6) % 360;
              regs[ins.dst!] = yawDeg;
              log.push(`ROTY yaw=${yawDeg}°`);
              break;
            case 'mem_load': {
              const slot = ins.immSlot !== undefined ? ins.immSlot : a0;
              if (slot < 0 || slot >= ASM_SANDBOX_MEM_WORDS) {
                trap = 'TRAP_MEM_OOB';
                return null;
              }
              regs[ins.dst!] = mem[slot] ?? 0;
              break;
            }
            case 'mem_store': {
              const slot = ins.immSlot !== undefined ? ins.immSlot : a1;
              if (slot < 0 || slot >= ASM_SANDBOX_MEM_WORDS) {
                trap = 'TRAP_MEM_OOB';
                return null;
              }
              mem[slot] = a0;
              break;
            }
          }
          break;
        }
        case 'call': {
          const callee = fnMap.get(ins.callee);
          if (!callee) {
            trap = 'RUNTIME_ERROR';
            return null;
          }
          const argc = ins.args.length;
          let argValues = EMPTY_CALL_ARGS;
          if (argc > 0) {
            argValues = new Array<number>(argc);
            for (let i = 0; i < argc; i += 1) argValues[i] = regs[ins.args[i]!] ?? 0;
          }
          const retVal = runFn(callee, argValues, depth + 1);
          if (ins.dst !== null) regs[ins.dst] = (retVal ?? 0) | 0;
          break;
        }
        case 'jmp': {
          const next = labelPc.get(ins.target);
          if (next === undefined) {
            trap = 'RUNTIME_ERROR';
            return null;
          }
          pc = next;
          break;
        }
        case 'jz':
          if ((regs[ins.cond] ?? 0) === 0) {
            const next = labelPc.get(ins.target);
            if (next === undefined) {
              trap = 'RUNTIME_ERROR';
              return null;
            }
            pc = next;
          }
          break;
        case 'jnz':
          if ((regs[ins.cond] ?? 0) !== 0) {
            const next = labelPc.get(ins.target);
            if (next === undefined) {
              trap = 'RUNTIME_ERROR';
              return null;
            }
            pc = next;
          }
          break;
        case 'ret':
          return ins.value === null ? null : (regs[ins.value] ?? 0);
      }
    }

    if (steps >= maxSteps && trap === 'OK') {
      trap = 'GAS_LIMIT';
    }
    return null;
  };

  const returnValue = runFn(mainFn, [], 0);
  const halted = trap === 'OK';
  const memoryNonZero: Array<{ slot: number; value: number }> = [];
  for (let i = 0; i < ASM_SANDBOX_MEM_WORDS; i += 1) {
    if (mem[i] !== 0) memoryNonZero.push({ slot: i, value: mem[i]! });
  }

  return {
    halted,
    trap,
    steps,
    returnValue,
    memoryNonZero,
    spawned3d,
    yawDeg,
    log,
  };
}

/**
 * Lowers verified Typed IR to canonical 32-bit Register Assembly (`src/engine/bytecode.ts`)
 * and compiles to verified MBIN2 bytecode. Non-recursive user functions are deterministically
 * inlined into `main` so hardware register pressure remains flat (R0..R13, scratch R14..R15).
 */
export function lowerTypedIrToAssembly(program: TypedIrProgram): {
  ok: boolean;
  asmSource: string;
  assembly: CompiledAssemblyProgram | null;
  diagnostics: MungilDiagnostic[];
} {
  const diagnostics: MungilDiagnostic[] = [];
  const fnMap = new Map<string, TypedIrFunction>();
  for (const fn of program.functions) fnMap.set(fn.name, fn);
  const mainFn = fnMap.get('main');
  if (!mainFn) {
    return {
      ok: false,
      asmSource: '',
      assembly: null,
      diagnostics: [diag('MGL045', 'error', 'Cannot lower module to MBIN2 without fn main().')],
    };
  }
  const verified = verifyTypedIr(program, { requireMain: true });
  if (!verified.valid) {
    return {
      ok: false,
      asmSource: '',
      assembly: null,
      diagnostics: verified.errors.map((e) => diag(e.includes('Capability') ? 'MGL042' : 'MGL071', 'error', e)),
    };
  }

  // Deterministic inline expansion into flat virtual-register instructions
  let nextVReg = 0;
  let inlineSeq = 0;
  const flat: IrInstr[] = [];
  const allocV = () => nextVReg++;

  const inlineFunction = (fn: TypedIrFunction, argVRegs: number[], retDst: number | null, endLabel: string) => {
    const vMap = new Map<number, number>();
    const mapV = (r: number) => {
      let mapped = vMap.get(r);
      if (mapped === undefined) {
        mapped = allocV();
        vMap.set(r, mapped);
      }
      return mapped;
    };
    const lPrefix = `inl_${inlineSeq++}_`;
    for (let i = 0; i < fn.params.length; i += 1) {
      const paramDst = mapV(fn.params[i]!.reg);
      flat.push({
        op: 'copy',
        dst: paramDst,
        src: argVRegs[i]!,
        type: fn.params[i]!.type,
        span: { line: 1, col: 1, offset: 0 },
      });
    }
    for (const ins of fn.instrs) {
      if (ins.op === 'label') {
        flat.push({ op: 'label', id: `${lPrefix}${ins.id}` });
      } else if (ins.op === 'jmp') {
        flat.push({ op: 'jmp', target: `${lPrefix}${ins.target}` });
      } else if (ins.op === 'jz' || ins.op === 'jnz') {
        flat.push({ ...ins, cond: mapV(ins.cond), target: `${lPrefix}${ins.target}` });
      } else if (ins.op === 'ret') {
        if (retDst !== null && ins.value !== null) {
          flat.push({ op: 'copy', dst: retDst, src: mapV(ins.value), type: 'i32', span: ins.span });
        }
        flat.push({ op: 'jmp', target: endLabel });
      } else if (ins.op === 'call') {
        const callee = fnMap.get(ins.callee);
        if (!callee) continue;
        const subEnd = `${lPrefix}ret_${inlineSeq++}`;
        const mappedArgs = ins.args.map(mapV);
        const mappedDst = ins.dst === null ? null : mapV(ins.dst);
        inlineFunction(callee, mappedArgs, mappedDst, subEnd);
        flat.push({ op: 'label', id: subEnd });
      } else if (ins.op === 'const') {
        flat.push({ ...ins, dst: mapV(ins.dst) });
      } else if (ins.op === 'copy') {
        flat.push({ ...ins, dst: mapV(ins.dst), src: mapV(ins.src) });
      } else if (ins.op === 'unary') {
        flat.push({ ...ins, dst: mapV(ins.dst), src: mapV(ins.src) });
      } else if (ins.op === 'binop') {
        flat.push({ ...ins, dst: mapV(ins.dst), left: mapV(ins.left), right: mapV(ins.right) });
      } else if (ins.op === 'intrinsic') {
        flat.push({
          ...ins,
          dst: ins.dst === null ? null : mapV(ins.dst),
          args: ins.args.map(mapV),
        });
      }
    }
  };

  inlineFunction(mainFn, [], null, 'prog_halt');
  flat.push({ op: 'label', id: 'prog_halt' });

  // Straight-line copy-forwarding + dead-pure cleanup before register allocation
  // reduces virtual register pressure and eliminates redundant MOV instructions.
  const flatCopyAlias = new Map<number, number>();
  const flatConsts = new Map<number, number>();
  const resolveFlat = (v: number): number => {
    let cur = v;
    for (let h = 0; h < 8; h += 1) {
      const nxt = flatCopyAlias.get(cur);
      if (nxt === undefined || nxt === cur) break;
      cur = nxt;
    }
    return cur;
  };
  const dropAlias = (v: number) => {
    flatCopyAlias.delete(v);
    flatConsts.delete(v);
    for (const [k, target] of flatCopyAlias) {
      if (target === v) flatCopyAlias.delete(k);
    }
  };
  const compactedFlat: IrInstr[] = [];
  for (let idx = 0; idx < flat.length; idx += 1) {
    const ins = flat[idx]!;
    if (ins.op === 'label' || ins.op === 'jmp') {
      if (ins.op === 'jmp' && flat[idx + 1]?.op === 'label' && flat[idx + 1]!.op === 'label' && (flat[idx + 1] as { op: 'label'; id: string }).id === ins.target) {
        continue;
      }
      flatCopyAlias.clear();
      flatConsts.clear();
      compactedFlat.push(ins);
      continue;
    }
    if (ins.op === 'const') {
      dropAlias(ins.dst);
      flatConsts.set(ins.dst, ins.value | 0);
      compactedFlat.push(ins);
      continue;
    }
    if (ins.op === 'copy') {
      const src = resolveFlat(ins.src);
      if (src === ins.dst) continue;
      dropAlias(ins.dst);
      if (flatConsts.has(src)) {
        const kv = flatConsts.get(src)!;
        flatConsts.set(ins.dst, kv);
        compactedFlat.push({ op: 'const', dst: ins.dst, type: ins.type, value: kv, span: ins.span });
      } else {
        flatCopyAlias.set(ins.dst, src);
        compactedFlat.push({ ...ins, src });
      }
      continue;
    }
    if (ins.op === 'unary') {
      const src = resolveFlat(ins.src);
      dropAlias(ins.dst);
      compactedFlat.push({ ...ins, src });
      continue;
    }
    if (ins.op === 'binop') {
      const left = resolveFlat(ins.left);
      const right = resolveFlat(ins.right);
      dropAlias(ins.dst);
      compactedFlat.push({ ...ins, left, right });
      continue;
    }
    if (ins.op === 'intrinsic') {
      const args = ins.args.map(resolveFlat);
      if (ins.dst !== null) dropAlias(ins.dst);
      compactedFlat.push({ ...ins, args });
      continue;
    }
    if (ins.op === 'jz' || ins.op === 'jnz') {
      compactedFlat.push({ ...ins, cond: resolveFlat(ins.cond) });
      continue;
    }
    compactedFlat.push(ins);
  }

  // Eliminate dead pure definitions inside flattened stream
  const flatPureIntrinsics = new Set(['sinq', 'cosq', 'mulq', 'lerpq', 'dot2q', 'dist2sq_q', 'dot3q', 'dist3sq_q', 'min', 'max', 'clamp', 'abs', 'sign', 'to_q8', 'from_q8']);
  let loweredFlat = compactedFlat;
  for (let pass = 0; pass < 4; pass += 1) {
    const readV = new Set<number>();
    for (const ins of loweredFlat) {
      if (ins.op === 'copy' || ins.op === 'unary') readV.add(ins.src);
      else if (ins.op === 'binop') { readV.add(ins.left); readV.add(ins.right); }
      else if (ins.op === 'intrinsic') ins.args.forEach((a) => readV.add(a));
      else if (ins.op === 'jz' || ins.op === 'jnz') readV.add(ins.cond);
    }
    const nextFlat = loweredFlat.filter((ins) => {
      if (ins.op === 'const' || ins.op === 'copy' || ins.op === 'unary' || ins.op === 'binop') {
        return readV.has(ins.dst);
      }
      if (ins.op === 'intrinsic' && flatPureIntrinsics.has(ins.name) && ins.dst !== null) {
        return readV.has(ins.dst);
      }
      return true;
    });
    if (nextFlat.length === loweredFlat.length) break;
    loweredFlat = nextFlat;
  }

  // Linear-scan liveness intervals on virtual registers (R0..R13 allocatable, R14..R15 scratch)
  const firstUse = new Map<number, number>();
  const lastUse = new Map<number, number>();
  const touch = (v: number | null, idx: number) => {
    if (v === null || v < 0) return;
    if (!firstUse.has(v)) firstUse.set(v, idx);
    lastUse.set(v, idx);
  };
  for (let idx = 0; idx < loweredFlat.length; idx += 1) {
    const ins = loweredFlat[idx]!;
    if (ins.op === 'const') touch(ins.dst, idx);
    else if (ins.op === 'copy' || ins.op === 'unary') { touch(ins.src, idx); touch(ins.dst, idx); }
    else if (ins.op === 'binop') { touch(ins.left, idx); touch(ins.right, idx); touch(ins.dst, idx); }
    else if (ins.op === 'intrinsic') { ins.args.forEach((a) => touch(a, idx)); touch(ins.dst, idx); }
    else if (ins.op === 'jz' || ins.op === 'jnz') touch(ins.cond, idx);
  }
  // Extend lifetimes across backward loop edges so loop-carried variables are never clobbered
  const labelPositions = new Map<string, number>();
  for (let idx = 0; idx < loweredFlat.length; idx += 1) {
    const ins = loweredFlat[idx]!;
    if (ins.op === 'label') labelPositions.set(ins.id, idx);
  }
  for (let idx = 0; idx < loweredFlat.length; idx += 1) {
    const ins = loweredFlat[idx]!;
    if (ins.op === 'jmp' || ins.op === 'jz' || ins.op === 'jnz') {
      const targetIdx = labelPositions.get(ins.target);
      if (targetIdx !== undefined && targetIdx <= idx) {
        for (const [v, defIdx] of firstUse) {
          const endIdx = lastUse.get(v) ?? defIdx;
          if (defIdx <= targetIdx && endIdx >= targetIdx) {
            lastUse.set(v, Math.max(endIdx, idx));
          }
        }
      }
    }
  }

  const allocatableRegs = ASM_REGISTER_COUNT - 2; // R0..R13; R14 & R15 reserved as scratch
  const vregToPhys = new Map<number, number>();
  const physBusyUntil = new Int32Array(allocatableRegs).fill(-1);
  const intervals = [...firstUse.keys()]
    .map((v) => ({ v, start: firstUse.get(v)!, end: lastUse.get(v)! }))
    .sort((a, b) => a.start - b.start || a.v - b.v);

  for (const iv of intervals) {
    let chosen = -1;
    for (let r = 0; r < allocatableRegs; r += 1) {
      if (physBusyUntil[r]! < iv.start) {
        chosen = r;
        break;
      }
    }
    if (chosen < 0) {
      diagnostics.push(
        diag('MGL050', 'error', 'Register pressure exceeds 14 live variables for MBIN2 target.', { line: 1, col: 1, offset: 0 })
      );
      return { ok: false, asmSource: '', assembly: null, diagnostics };
    }
    physBusyUntil[chosen] = iv.end;
    vregToPhys.set(iv.v, chosen);
  }

  const phys = (v: number): string => `R${vregToPhys.get(v) ?? 0}`;
  const asmLines: string[] = [`; MUNGIL-ASM generated from "${program.moduleName}"`];
  let cmpSeq = 0;

  const emitLoadImm32 = (reg: string, value: number) => {
    const v32 = value | 0;
    if (v32 >= -32768 && v32 <= 32767) {
      asmLines.push(`LOADI ${reg}, #${v32}`);
      return true;
    }
    // Materialize arbitrary signed 32-bit constant via 16-bit high half + left-shift 16 + low half.
    const lo16 = (v32 << 16) >> 16;
    const hi16 = ((v32 - lo16) | 0) >> 16;
    asmLines.push(`LOADI ${reg}, #${hi16}`);
    for (let shift = 0; shift < 16; shift += 1) {
      asmLines.push(`ADD ${reg}, ${reg}, ${reg}`);
    }
    if (lo16 !== 0) {
      asmLines.push(`LOADI R14, #${lo16}`);
      asmLines.push(`ADD ${reg}, ${reg}, R14`);
    }
    return true;
  };

  // Extract the signed high bit without adding an opcode: four Q8.8 multiplies
  // by raw 1 map every nonnegative i32 to 0 and every negative i32 to -1.
  // R14/R15 are reserved scratch registers and never overlap allocated values.
  const emitNegativeFlag = (target: string, source: string) => {
    if (source !== 'R15') asmLines.push(`MOV R15, ${source}`);
    asmLines.push('LOADI R14, #1');
    for (let i = 0; i < 4; i += 1) asmLines.push('MULQ R15, R15, R14');
    if (target !== 'R15') asmLines.push(`MOV ${target}, R15`);
  };

  // Signed comparison using sign partitioning. Subtraction is only used when
  // both operands have the same sign, so the difference cannot overflow.
  const emitSignedLessThan = (dst: string, left: string, right: string) => {
    const sameSign = `slt_same_${cmpSeq}`;
    const leftNegative = `slt_left_negative_${cmpSeq}`;
    const less = `slt_true_${cmpSeq}`;
    const done = `slt_done_${cmpSeq++}`;
    emitNegativeFlag(dst, left);
    emitNegativeFlag('R15', right);
    asmLines.push(`SUB R14, ${dst}, R15`);
    asmLines.push(`JZ R14, ${sameSign}`);
    asmLines.push(`JNZ ${dst}, ${leftNegative}`);
    asmLines.push(`LOADI ${dst}, #0`);
    asmLines.push(`JMP ${done}`);
    asmLines.push(`${leftNegative}:`);
    asmLines.push(`LOADI ${dst}, #1`);
    asmLines.push(`JMP ${done}`);
    asmLines.push(`${sameSign}:`);
    asmLines.push(`SUB R14, ${left}, ${right}`);
    emitNegativeFlag('R14', 'R14');
    asmLines.push(`JNZ R14, ${less}`);
    asmLines.push(`LOADI ${dst}, #0`);
    asmLines.push(`JMP ${done}`);
    asmLines.push(`${less}:`);
    asmLines.push(`LOADI ${dst}, #1`);
    asmLines.push(`${done}:`);
  };

  const emitInvertBoolean = (reg: string) => {
    const wasTrue = `invert_true_${cmpSeq}`;
    const done = `invert_done_${cmpSeq++}`;
    asmLines.push(`JNZ ${reg}, ${wasTrue}`);
    asmLines.push(`LOADI ${reg}, #1`);
    asmLines.push(`JMP ${done}`);
    asmLines.push(`${wasTrue}:`);
    asmLines.push(`LOADI ${reg}, #0`);
    asmLines.push(`${done}:`);
  };

  const vConst = new Map<number, number>();
  for (const ins of loweredFlat) {
    switch (ins.op) {
      case 'label':
        vConst.clear();
        asmLines.push(`${ins.id}:`);
        break;
      case 'const':
        if (!emitLoadImm32(phys(ins.dst), ins.value)) {
          return { ok: false, asmSource: '', assembly: null, diagnostics };
        }
        vConst.set(ins.dst, ins.value | 0);
        break;
      case 'copy': {
        const srcImm = vConst.get(ins.src);
        vConst.delete(ins.dst);
        if (srcImm !== undefined) vConst.set(ins.dst, srcImm);
        if (phys(ins.dst) !== phys(ins.src)) {
          asmLines.push(`MOV ${phys(ins.dst)}, ${phys(ins.src)}`);
        }
        break;
      }
      case 'unary':
        vConst.delete(ins.dst);
        if (ins.unaryOp === '-') {
          asmLines.push('LOADI R14, #0');
          asmLines.push(`SUB ${phys(ins.dst)}, R14, ${phys(ins.src)}`);
        } else if (ins.unaryOp === '!') {
          const zLbl = `not_zero_${cmpSeq}`;
          const endLbl = `not_end_${cmpSeq++}`;
          asmLines.push(`JZ ${phys(ins.src)}, ${zLbl}`);
          asmLines.push(`LOADI ${phys(ins.dst)}, #0`);
          asmLines.push(`JMP ${endLbl}`);
          asmLines.push(`${zLbl}:`);
          asmLines.push(`LOADI ${phys(ins.dst)}, #1`);
          asmLines.push(`${endLbl}:`);
        } else {
          // ~x == -1 - x in two's complement
          asmLines.push('LOADI R14, #-1');
          asmLines.push(`SUB ${phys(ins.dst)}, R14, ${phys(ins.src)}`);
        }
        break;
      case 'binop': {
        const d = phys(ins.dst);
        const l = phys(ins.left);
        const r = phys(ins.right);
        const leftImm = vConst.get(ins.left);
        const rightImm = vConst.get(ins.right);
        vConst.delete(ins.dst);
        if (ins.binop === '+') {
          asmLines.push(`ADD ${d}, ${l}, ${r}`);
        } else if (ins.binop === '-') {
          asmLines.push(`SUB ${d}, ${l}, ${r}`);
        } else if (ins.binop === '*q') {
          asmLines.push(`MULQ ${d}, ${l}, ${r}`);
        } else if (ins.binop === '<<' && rightImm !== undefined && rightImm >= 0 && rightImm <= 24) {
          if (leftImm !== undefined) {
            const shifted = (leftImm << rightImm) | 0;
            if (!emitLoadImm32(d, shifted)) {
              return { ok: false, asmSource: '', assembly: null, diagnostics };
            }
            vConst.set(ins.dst, shifted);
          } else {
            if (d !== l) asmLines.push(`MOV ${d}, ${l}`);
            for (let sh = 0; sh < rightImm; sh += 1) {
              asmLines.push(`ADD ${d}, ${d}, ${d}`);
            }
          }
        } else if (ins.binop === '*' && (rightImm !== undefined || leftImm !== undefined)) {
          if (leftImm !== undefined && rightImm !== undefined) {
            const prod = Math.imul(leftImm, rightImm) | 0;
            if (!emitLoadImm32(d, prod)) {
              return { ok: false, asmSource: '', assembly: null, diagnostics };
            }
            vConst.set(ins.dst, prod);
            break;
          }
          const k = (rightImm !== undefined ? rightImm : leftImm!) | 0;
          const varReg = rightImm !== undefined ? l : r;
          const absK = Math.abs(k);
          const isPow2 = absK > 0 && absK <= (1 << 24) && (absK & (absK - 1)) === 0;
          if (k === 0) {
            asmLines.push(`LOADI ${d}, #0`);
            vConst.set(ins.dst, 0);
          } else if (k === 1) {
            if (d !== varReg) asmLines.push(`MOV ${d}, ${varReg}`);
          } else if (k === -1) {
            asmLines.push('LOADI R14, #0');
            asmLines.push(`SUB ${d}, R14, ${varReg}`);
          } else if (isPow2) {
            const shift = 31 - Math.clz32(absK);
            if (d !== varReg) asmLines.push(`MOV ${d}, ${varReg}`);
            for (let sh = 0; sh < shift; sh += 1) {
              asmLines.push(`ADD ${d}, ${d}, ${d}`);
            }
            if (k < 0) {
              asmLines.push('LOADI R14, #0');
              asmLines.push(`SUB ${d}, R14, ${d}`);
            }
          } else if (absK <= 64) {
            // Alias-safe binary double-and-add using scratch R14 (shifted operand) and R15 (accumulator)
            asmLines.push('LOADI R15, #0');
            asmLines.push(`MOV R14, ${varReg}`);
            let rem = absK;
            while (rem > 0) {
              if ((rem & 1) !== 0) {
                asmLines.push('ADD R15, R15, R14');
              }
              rem >>= 1;
              if (rem > 0) {
                asmLines.push('ADD R14, R14, R14');
              }
            }
            if (k < 0) {
              asmLines.push('LOADI R14, #0');
              asmLines.push(`SUB ${d}, R14, R15`);
            } else {
              asmLines.push(`MOV ${d}, R15`);
            }
          } else {
            diagnostics.push(
              diag(
                'MGL060',
                'error',
                `Runtime "*" by ${k} exceeds inline MBIN2 multiplier bounds (|k|<=64 or power of 2 <= 2^24).`,
                ins.span
              )
            );
            return { ok: false, asmSource: '', assembly: null, diagnostics };
          }
        } else if (ins.binop === '==' || ins.binop === '!=') {
          const eqLbl = `cmp_true_${cmpSeq}`;
          const doneLbl = `cmp_done_${cmpSeq++}`;
          asmLines.push(`SUB R14, ${l}, ${r}`);
          asmLines.push(ins.binop === '==' ? `JZ R14, ${eqLbl}` : `JNZ R14, ${eqLbl}`);
          asmLines.push(`LOADI ${d}, #0`);
          asmLines.push(`JMP ${doneLbl}`);
          asmLines.push(`${eqLbl}:`);
          asmLines.push(`LOADI ${d}, #1`);
          asmLines.push(`${doneLbl}:`);
        } else if (ins.binop === '<' || ins.binop === '<=' || ins.binop === '>' || ins.binop === '>=') {
          const reverse = ins.binop === '>' || ins.binop === '<=';
          emitSignedLessThan(d, reverse ? r : l, reverse ? l : r);
          if (ins.binop === '<=' || ins.binop === '>=') emitInvertBoolean(d);
        } else if (ins.binop === '&&' || ins.binop === '||') {
          const tLbl = `log_t_${cmpSeq}`;
          const fLbl = `log_f_${cmpSeq}`;
          const doneLbl = `log_d_${cmpSeq++}`;
          if (ins.binop === '&&') {
            asmLines.push(`JZ ${l}, ${fLbl}`);
            asmLines.push(`JZ ${r}, ${fLbl}`);
            asmLines.push(`LOADI ${d}, #1`);
            asmLines.push(`JMP ${doneLbl}`);
            asmLines.push(`${fLbl}:`);
            asmLines.push(`LOADI ${d}, #0`);
            asmLines.push(`${doneLbl}:`);
          } else {
            asmLines.push(`JNZ ${l}, ${tLbl}`);
            asmLines.push(`JNZ ${r}, ${tLbl}`);
            asmLines.push(`LOADI ${d}, #0`);
            asmLines.push(`JMP ${doneLbl}`);
            asmLines.push(`${tLbl}:`);
            asmLines.push(`LOADI ${d}, #1`);
            asmLines.push(`${doneLbl}:`);
          }
        } else {
          diagnostics.push(
            diag(
              'MGL060',
              'error',
              `Runtime operator "${ins.binop}" requires Typed IR or WebAssembly target; use constants or ==/!= in MBIN2.`,
              ins.span
            )
          );
          return { ok: false, asmSource: '', assembly: null, diagnostics };
        }
        break;
      }
      case 'intrinsic':
        if (ins.dst !== null) vConst.delete(ins.dst);
        if (ins.name === 'sinq') {
          asmLines.push(`SINQ ${phys(ins.dst!)}, ${phys(ins.args[0]!)}`);
        } else if (ins.name === 'cosq') {
          asmLines.push('LOADI R14, #16');
          asmLines.push(`ADD R14, ${phys(ins.args[0]!)}, R14`);
          asmLines.push(`SINQ ${phys(ins.dst!)}, R14`);
        } else if (ins.name === 'mulq') {
          asmLines.push(`MULQ ${phys(ins.dst!)}, ${phys(ins.args[0]!)}, ${phys(ins.args[1]!)}`);
        } else if (ins.name === 'lerpq') {
          const d = phys(ins.dst!);
          const a = phys(ins.args[0]!);
          const b = phys(ins.args[1]!);
          const t = phys(ins.args[2]!);
          asmLines.push(`SUB R14, ${b}, ${a}`);
          asmLines.push(`MULQ R14, R14, ${t}`);
          asmLines.push(`ADD ${d}, ${a}, R14`);
        } else if (ins.name === 'dot2q') {
          const d = phys(ins.dst!);
          const ax = phys(ins.args[0]!);
          const ay = phys(ins.args[1]!);
          const bx = phys(ins.args[2]!);
          const by = phys(ins.args[3]!);
          asmLines.push(`MULQ R14, ${ax}, ${bx}`);
          asmLines.push(`MULQ R15, ${ay}, ${by}`);
          asmLines.push(`ADD ${d}, R14, R15`);
        } else if (ins.name === 'dist2sq_q') {
          const d = phys(ins.dst!);
          const dx = phys(ins.args[0]!);
          const dy = phys(ins.args[1]!);
          asmLines.push(`MULQ R14, ${dx}, ${dx}`);
          asmLines.push(`MULQ R15, ${dy}, ${dy}`);
          asmLines.push(`ADD ${d}, R14, R15`);
        } else if (ins.name === 'dot3q') {
          const d = phys(ins.dst!);
          const ax = phys(ins.args[0]!);
          const ay = phys(ins.args[1]!);
          const az = phys(ins.args[2]!);
          const bx = phys(ins.args[3]!);
          const by = phys(ins.args[4]!);
          const bz = phys(ins.args[5]!);
          asmLines.push(`MULQ R14, ${ax}, ${bx}`);
          asmLines.push(`MULQ R15, ${ay}, ${by}`);
          asmLines.push('ADD R14, R14, R15');
          asmLines.push(`MULQ R15, ${az}, ${bz}`);
          asmLines.push(`ADD ${d}, R14, R15`);
        } else if (ins.name === 'dist3sq_q') {
          const d = phys(ins.dst!);
          const dx = phys(ins.args[0]!);
          const dy = phys(ins.args[1]!);
          const dz = phys(ins.args[2]!);
          asmLines.push(`MULQ R14, ${dx}, ${dx}`);
          asmLines.push(`MULQ R15, ${dy}, ${dy}`);
          asmLines.push('ADD R14, R14, R15');
          asmLines.push(`MULQ R15, ${dz}, ${dz}`);
          asmLines.push(`ADD ${d}, R14, R15`);
        } else if (ins.name === 'to_q8') {
          const d = phys(ins.dst!);
          const s = phys(ins.args[0]!);
          if (d !== s) asmLines.push(`MOV ${d}, ${s}`);
          for (let sh = 0; sh < 8; sh += 1) asmLines.push(`ADD ${d}, ${d}, ${d}`);
        } else if (ins.name === 'from_q8') {
          asmLines.push('LOADI R14, #1');
          asmLines.push(`MULQ ${phys(ins.dst!)}, ${phys(ins.args[0]!)}, R14`);
        } else if (ins.name === 'sign') {
          const d = phys(ins.dst!);
          const s = phys(ins.args[0]!);
          const zLbl = `sign_z_${cmpSeq}`;
          const endLbl = `sign_e_${cmpSeq++}`;
          asmLines.push(`JZ ${s}, ${zLbl}`);
          asmLines.push('LOADI R14, #1');
          asmLines.push(`MULQ R15, ${s}, R14`);
          asmLines.push('MULQ R15, R15, R14');
          asmLines.push('MULQ R15, R15, R14');
          asmLines.push('MULQ R15, R15, R14');
          asmLines.push('ADD R14, R15, R14');
          asmLines.push(`ADD ${d}, R15, R14`);
          asmLines.push(`JMP ${endLbl}`);
          asmLines.push(`${zLbl}:`);
          asmLines.push(`LOADI ${d}, #0`);
          asmLines.push(`${endLbl}:`);
        } else if (ins.name === 'abs') {
          const d = phys(ins.dst!);
          const s = phys(ins.args[0]!);
          const negative = `abs_negative_${cmpSeq}`;
          const done = `abs_done_${cmpSeq++}`;
          emitNegativeFlag('R15', s);
          asmLines.push(`JNZ R15, ${negative}`);
          if (d !== s) asmLines.push(`MOV ${d}, ${s}`);
          asmLines.push(`JMP ${done}`);
          asmLines.push(`${negative}:`);
          asmLines.push('LOADI R14, #0');
          asmLines.push(`SUB ${d}, R14, ${s}`);
          asmLines.push(`${done}:`);
        } else if (ins.name === 'min' || ins.name === 'max') {
          const d = phys(ins.dst!);
          const a = phys(ins.args[0]!);
          const b = phys(ins.args[1]!);
          const takeA = `minmax_take_a_${cmpSeq}`;
          const done = `minmax_done_${cmpSeq++}`;
          // Compare a < b for both operations; the selected branch determines min versus max.
          emitSignedLessThan(d, a, b);
          asmLines.push(`JNZ ${d}, ${takeA}`);
          asmLines.push(`MOV ${d}, ${ins.name === 'min' ? b : a}`);
          asmLines.push(`JMP ${done}`);
          asmLines.push(`${takeA}:`);
          asmLines.push(`MOV ${d}, ${ins.name === 'min' ? a : b}`);
          asmLines.push(`${done}:`);
        } else if (ins.name === 'clamp') {
          const d = phys(ins.dst!);
          const value = phys(ins.args[0]!);
          const lower = phys(ins.args[1]!);
          const upper = phys(ins.args[2]!);
          const ordered = `clamp_ordered_${cmpSeq}`;
          const chooseLower = `clamp_lower_${cmpSeq}`;
          const chooseUpper = `clamp_upper_${cmpSeq}`;
          const done = `clamp_done_${cmpSeq++}`;
          emitSignedLessThan(d, lower, upper);
          asmLines.push(`JNZ ${d}, ${ordered}`);
          // Reversed bounds are sorted exactly as in the reference evaluator.
          emitSignedLessThan(d, value, upper);
          asmLines.push(`JNZ ${d}, ${chooseUpper}`);
          emitSignedLessThan(d, lower, value);
          asmLines.push(`JNZ ${d}, ${chooseLower}`);
          asmLines.push(`MOV ${d}, ${value}`);
          asmLines.push(`JMP ${done}`);
          asmLines.push(`${ordered}:`);
          emitSignedLessThan(d, value, lower);
          asmLines.push(`JNZ ${d}, ${chooseLower}`);
          emitSignedLessThan(d, upper, value);
          asmLines.push(`JNZ ${d}, ${chooseUpper}`);
          asmLines.push(`MOV ${d}, ${value}`);
          asmLines.push(`JMP ${done}`);
          asmLines.push(`${chooseLower}:`);
          asmLines.push(`MOV ${d}, ${lower}`);
          asmLines.push(`JMP ${done}`);
          asmLines.push(`${chooseUpper}:`);
          asmLines.push(`MOV ${d}, ${upper}`);
          asmLines.push(`${done}:`);
        } else if (ins.name === 'roty') {
          asmLines.push(`ROTY ${phys(ins.dst!)}, ${phys(ins.args[0]!)}`);
        } else if (ins.name === 'emit') {
          asmLines.push(`EMIT ${phys(ins.args[0]!)}`);
        } else if (ins.name === 'spawn3d') {
          asmLines.push(`SPAWN3D ${phys(ins.args[0]!)}, ${phys(ins.args[1]!)}, ${phys(ins.args[2]!)}`);
        } else if (ins.name === 'mem_load' && ins.immSlot !== undefined) {
          asmLines.push(`LOADM ${phys(ins.dst!)}, M${ins.immSlot}`);
        } else if (ins.name === 'mem_store' && ins.immSlot !== undefined) {
          asmLines.push(`STOREM ${phys(ins.args[0]!)}, M${ins.immSlot}`);
        } else {
          diagnostics.push(
            diag(
              'MGL060',
              'error',
              `Runtime "${ins.name}" requires Typed IR or WebAssembly target (or constant slot 0..63 for MBIN2).`,
              ins.span
            )
          );
          return { ok: false, asmSource: '', assembly: null, diagnostics };
        }
        break;
      case 'jmp':
        vConst.clear();
        asmLines.push(`JMP ${ins.target}`);
        break;
      case 'jz':
        vConst.clear();
        asmLines.push(`JZ ${phys(ins.cond)}, ${ins.target}`);
        break;
      case 'jnz':
        vConst.clear();
        asmLines.push(`JNZ ${phys(ins.cond)}, ${ins.target}`);
        break;
      case 'call':
      case 'ret':
        break;
    }
  }

  asmLines.push('HALT');

  // Straight-line physical-register & control-flow peephole compaction:
  // 1) Resolve jump trampolines (L1 -> JMP L2 or L1 -> HALT).
  // 2) Prune fallthrough JMPs, unreachable tails after JMP/HALT, and unreferenced labels.
  // 3) Track known immediate values across straight-line basic blocks to elide duplicate LOADI.
  const labelFirstInst = new Map<string, string>();
  const pendingLabels: string[] = [];
  for (const line of asmLines) {
    if (line.startsWith(';')) continue;
    if (line.endsWith(':')) {
      pendingLabels.push(line.slice(0, -1));
      continue;
    }
    while (pendingLabels.length > 0) {
      labelFirstInst.set(pendingLabels.pop()!, line);
    }
  }
  const resolveLabelTarget = (label: string): string => {
    let cur = label;
    const seen = new Set<string>();
    for (let hop = 0; hop < 16; hop += 1) {
      if (seen.has(cur)) break;
      seen.add(cur);
      const first = labelFirstInst.get(cur);
      const nextMatch = first?.match(/^JMP\s+([^\s]+)$/);
      if (!nextMatch) break;
      cur = nextMatch[1]!;
    }
    return cur;
  };
  const nextImmediatesContainLabel = (startIdx: number, targetLabel: string): boolean => {
    for (let j = startIdx; j < asmLines.length; j += 1) {
      const candidate = asmLines[j]!;
      if (candidate.startsWith(';')) continue;
      if (candidate.endsWith(':')) {
        if (candidate.slice(0, -1) === targetLabel) return true;
        continue;
      }
      return false;
    }
    return false;
  };

  const peepholed: string[] = [];
  const knownImm = new Map<string, number>();
  const clearBlockFacts = () => knownImm.clear();
  let unreachable = false;
  for (let i = 0; i < asmLines.length; i += 1) {
    const rawLine = asmLines[i]!;
    if (rawLine.startsWith(';')) {
      peepholed.push(rawLine);
      continue;
    }
    if (rawLine.endsWith(':')) {
      unreachable = false;
      clearBlockFacts();
      peepholed.push(rawLine);
      continue;
    }
    if (unreachable) {
      continue;
    }
    let line = rawLine;
    const jmpMatch = line.match(/^JMP\s+([^\s]+)$/);
    if (jmpMatch) {
      const resolved = resolveLabelTarget(jmpMatch[1]!);
      if (nextImmediatesContainLabel(i + 1, resolved)) {
        continue;
      }
      if (labelFirstInst.get(resolved) === 'HALT') {
        clearBlockFacts();
        peepholed.push('HALT');
        unreachable = true;
        continue;
      }
      line = `JMP ${resolved}`;
      clearBlockFacts();
      peepholed.push(line);
      unreachable = true;
      continue;
    }
    const branchMatch = line.match(/^(JZ|JNZ)\s+(R\d+),\s+([^\s]+)$/);
    if (branchMatch) {
      const resolved = resolveLabelTarget(branchMatch[3]!);
      if (nextImmediatesContainLabel(i + 1, resolved)) {
        continue;
      }
      line = `${branchMatch[1]} ${branchMatch[2]}, ${resolved}`;
      clearBlockFacts();
      peepholed.push(line);
      continue;
    }
    if (line === 'HALT') {
      clearBlockFacts();
      peepholed.push(line);
      unreachable = true;
      continue;
    }
    const loadiMatch = line.match(/^LOADI\s+(R\d+),\s+#(-?\d+)$/);
    if (loadiMatch) {
      const reg = loadiMatch[1]!;
      const imm = Number(loadiMatch[2]);
      if (knownImm.get(reg) === imm) {
        continue;
      }
      knownImm.set(reg, imm);
      peepholed.push(line);
      continue;
    }
    const movMatch = line.match(/^MOV\s+(R\d+),\s+(R\d+)$/);
    if (movMatch) {
      const dst = movMatch[1]!;
      const src = movMatch[2]!;
      if (dst === src) continue;
      const srcImm = knownImm.get(src);
      if (srcImm !== undefined) {
        if (knownImm.get(dst) === srcImm) continue;
        knownImm.set(dst, srcImm);
      } else {
        knownImm.delete(dst);
      }
      peepholed.push(line);
      continue;
    }
    const writeMatch = line.match(/^(?:ADD|SUB|MULQ|SINQ|ROTY|LOADM)\s+(R\d+),/);
    if (writeMatch) {
      knownImm.delete(writeMatch[1]!);
    }
    peepholed.push(line);
  }

  // Drop labels not targeted by any surviving jump/branch, and ensure no duplicate trailing HALT
  const usedAsmLabels = new Set<string>();
  for (const line of peepholed) {
    const m = line.match(/^(?:JMP|JZ\s+R\d+,|JNZ\s+R\d+,)\s+([^\s]+)$/);
    if (m) usedAsmLabels.add(m[1]!);
  }
  const finalAsmLines = peepholed.filter((line) => !line.endsWith(':') || usedAsmLabels.has(line.slice(0, -1)));
  while (
    finalAsmLines.length >= 2 &&
    finalAsmLines[finalAsmLines.length - 1] === 'HALT' &&
    finalAsmLines[finalAsmLines.length - 2] === 'HALT'
  ) {
    finalAsmLines.pop();
  }

  const asmSource = finalAsmLines.join('\n');
  const compiled = compileAssembly(asmSource);
  if (compiled.errors.length > 0 || compiled.instructions.length > ASM_MAX_PROGRAM_WORDS) {
    for (const err of compiled.errors) {
      diagnostics.push(diag('MGL070', 'error', `Assembler error: ${err}`));
    }
    return { ok: false, asmSource: '', assembly: null, diagnostics };
  }

  return {
    ok: true,
    asmSource,
    assembly: compiled,
    diagnostics,
  };
}

function compileMungilAst(
  ast: MungilAstModule,
  options: MungilCompileOptions = {},
  emitAssembly = true,
  rejectUnsupportedUserCalls = false
): MungilCompileResult {
  const checked = checkAndLowerAstToIr(ast, options);
  if (!checked.ir || checked.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
    return {
      ok: false,
      diagnostics: checked.diagnostics,
      ast: null,
      ir: null,
      asmSource: '',
      assembly: null,
    };
  }

  const ir = options.optimize === false ? checked.ir : optimizeTypedIr(checked.ir);
  if (emitAssembly && rejectUnsupportedUserCalls && ir.functions.some((fn) => fn.instrs.some((instruction) => instruction.op === 'call'))) {
    return {
      ok: false,
      diagnostics: [...checked.diagnostics, diag('MGL060', 'error', 'MBIN2 assembly does not encode user-function call/ret instructions; use the linked Typed IR/WASM target.')],
      ast: null,
      ir: null,
      asmSource: '',
      assembly: null,
    };
  }

  if (!emitAssembly || (options.requireMain === false && !ast.functions.some((fn) => fn.name === 'main'))) {
    return {
      ok: true,
      diagnostics: checked.diagnostics,
      ast,
      ir,
      asmSource: '',
      assembly: null,
    };
  }

  const lowered = lowerTypedIrToAssembly(ir);
  if (!lowered.ok || !lowered.assembly) {
    return {
      ok: false,
      diagnostics: [...checked.diagnostics, ...lowered.diagnostics],
      ast: null,
      ir: null,
      asmSource: '',
      assembly: null,
    };
  }

  return {
    ok: true,
    diagnostics: [...checked.diagnostics, ...lowered.diagnostics],
    ast,
    ir,
    asmSource: lowered.asmSource,
    assembly: lowered.assembly,
  };
}

export function compileMungilSource(
  source: string,
  options: MungilCompileOptions = {}
): MungilCompileResult {
  const parsed = parseMungilSource(source);
  if (!parsed.ast || parsed.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
    return {
      ok: false,
      diagnostics: parsed.diagnostics,
      ast: null,
      ir: null,
      asmSource: '',
      assembly: null,
    };
  }
  if ((parsed.ast.imports?.length ?? 0) > 0) {
    return {
      ok: false,
      diagnostics: [diag('MGL081', 'error', 'Module imports require compileMungilProject() so import policy and dependencies are resolved.')],
      ast: null,
      ir: null,
      asmSource: '',
      assembly: null,
    };
  }
  return compileMungilAst(parsed.ast, options);
}

export interface MungilProjectModuleSource {
  readonly moduleName: string;
  readonly source: string;
}

export interface MungilProjectCompileOptions extends MungilCompileOptions {
  /** Exact module names the caller permits the project to import. Default: no imports. */
  readonly allowedImports?: readonly string[];
  /** Emit MBIN2 assembly only when the linked IR uses no user-function call instructions. Default: false. */
  readonly emitAssembly?: boolean;
}

export interface MungilProjectCompileResult extends MungilCompileResult {
  /** Deterministic dependency-first order, with the entry module last. */
  readonly resolvedModules: readonly string[];
}

const MUNGIL_MODULE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){0,15}$/;
function isValidMungilModuleName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && MUNGIL_MODULE_NAME_PATTERN.test(value);
}

function collectAstModuleCapabilities(ast: MungilAstModule): Set<MungilCapability> {
  const capabilityByIntrinsic: Readonly<Record<string, MungilCapability>> = {
    emit: 'emit',
    spawn3d: 'spawn3d',
    roty: 'roty',
    mem_load: 'mem',
    mem_store: 'mem',
  };
  const used = new Set<MungilCapability>();
  const pending: object[] = [...ast.functions, ...ast.consts, ...(ast.enums ?? [])];
  const visited = new Set<object>();

  while (pending.length > 0) {
    const current = pending.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    const record = current as Record<string, unknown>;
    if (record.kind === 'call' && typeof record.callee === 'string') {
      const capability = capabilityByIntrinsic[record.callee];
      if (capability) used.add(capability);
    }
    for (const [key, value] of Object.entries(record)) {
      if (key === 'span' || value === null || typeof value !== 'object') continue;
      if (Array.isArray(value)) {
        for (const child of value) {
          if (child !== null && typeof child === 'object') pending.push(child as object);
        }
      } else {
        pending.push(value as object);
      }
    }
  }
  return used;
}

function countAstObjects(ast: MungilAstModule): number {
  const pending: object[] = [ast];
  const visited = new Set<object>();
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    if (visited.size > MAX_MUNGIL_PROJECT_AST_OBJECTS) return visited.size;
    for (const [key, value] of Object.entries(current)) {
      if (key === 'span' || value === null || typeof value !== 'object') continue;
      if (Array.isArray(value)) {
        for (const child of value) {
          if (child !== null && typeof child === 'object') pending.push(child as object);
        }
      } else {
        pending.push(value as object);
      }
    }
  }
  return visited.size;
}

function projectFailure(diagnostics: MungilDiagnostic[]): MungilProjectCompileResult {
  return {
    ok: false,
    diagnostics,
    ast: null,
    ir: null,
    asmSource: '',
    assembly: null,
    resolvedModules: [],
  };
}

/**
 * Parses, resolves and links a bounded multi-module project.
 *
 * Imports are explicit open-imports: every top-level declaration in an imported
 * module is visible by its unqualified name. Symbol collisions are rejected.
 * Transitive dependencies are resolved in deterministic dependency-first order.
 */
export function compileMungilProject(
  moduleSources: readonly MungilProjectModuleSource[],
  entryModule: string,
  options: MungilProjectCompileOptions = {}
): MungilProjectCompileResult {
  const diagnostics: MungilDiagnostic[] = [];
  if (!Array.isArray(moduleSources) || moduleSources.length === 0 || moduleSources.length > MAX_MUNGIL_PROJECT_MODULES) {
    return projectFailure([diag('MGL080', 'error', 'Project must contain between 1 and 64 module sources.')]);
  }
  if (!isValidMungilModuleName(entryModule)) {
    return projectFailure([diag('MGL080', 'error', 'Entry module name is invalid or exceeds 16 path segments.')]);
  }

  let totalChars = 0;
  const sourceByModule = new Map<string, string>();
  for (const item of moduleSources) {
    if (!item || !isValidMungilModuleName(item.moduleName)) {
      diagnostics.push(diag('MGL080', 'error', 'Project contains an invalid module source identifier.'));
      continue;
    }
    if (typeof item.source !== 'string') {
      diagnostics.push(diag('MGL080', 'error', 'Project module "' + item.moduleName + '" has no source text.'));
      continue;
    }
    totalChars += item.source.length;
    if (totalChars > MAX_MUNGIL_PROJECT_SOURCE_CHARS) {
      diagnostics.push(diag('MGL080', 'error', 'Project source exceeds the 1 MiB aggregate limit.'));
      break;
    }
    if (sourceByModule.has(item.moduleName)) {
      diagnostics.push(diag('MGL080', 'error', 'Duplicate project module source "' + item.moduleName + '".'));
      continue;
    }
    sourceByModule.set(item.moduleName, item.source);
  }
  if (diagnostics.length > 0) return projectFailure(diagnostics);

  const astByModule = new Map<string, MungilAstModule>();
  let totalAstObjects = 0;
  for (const [moduleName, sourceText] of sourceByModule) {
    const parsed = parseMungilSource(sourceText);
    if (!parsed.ast || parsed.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
      diagnostics.push(...parsed.diagnostics.map((diagnostic) => ({
        ...diagnostic,
        message: '[' + moduleName + '] ' + diagnostic.message,
      })));
      continue;
    }
    if (parsed.ast.moduleName !== moduleName) {
      diagnostics.push(diag(
        'MGL081',
        'error',
        'Source module "' + parsed.ast.moduleName + '" does not match supplied module key "' + moduleName + '".'
      ));
      continue;
    }
    const moduleAstObjects = countAstObjects(parsed.ast);
    if (moduleAstObjects > MAX_MUNGIL_PROJECT_AST_OBJECTS) {
      diagnostics.push(diag('MGL080', 'error', 'Module "' + moduleName + '" exceeds the 8,192-object AST budget.'));
      continue;
    }
    totalAstObjects += moduleAstObjects;
    if (totalAstObjects > MAX_MUNGIL_PROJECT_TOTAL_AST_OBJECTS) {
      diagnostics.push(diag('MGL080', 'error', 'Project exceeds the 65,536-object aggregate AST budget.'));
      break;
    }
    astByModule.set(moduleName, parsed.ast);
  }
  if (diagnostics.length > 0) return projectFailure(diagnostics);
  if (!astByModule.has(entryModule)) {
    return projectFailure([diag('MGL081', 'error', 'Entry module "' + entryModule + '" was not supplied.')]);
  }

  const allowedImports = new Set(options.allowedImports ?? []);
  for (const importName of allowedImports) {
    if (!isValidMungilModuleName(importName)) {
      diagnostics.push(diag('MGL082', 'error', 'Import policy contains invalid module name "' + importName + '".'));
    }
  }
  if (allowedImports.size > MAX_MUNGIL_PROJECT_MODULES) {
    diagnostics.push(diag('MGL082', 'error', 'Import policy exceeds the 64-module allowlist limit.'));
  }
  if (diagnostics.length > 0) return projectFailure(diagnostics);

  // Resolve the entry's transitive dependency closure without recursion.
  const reachable = new Set<string>();
  const pending = [entryModule];
  while (pending.length > 0) {
    const moduleName = pending.pop()!;
    if (reachable.has(moduleName)) continue;
    const ast = astByModule.get(moduleName);
    if (!ast) {
      diagnostics.push(diag('MGL083', 'error', 'Imported module "' + moduleName + '" is missing from the project source set.'));
      continue;
    }
    reachable.add(moduleName);
    for (const imported of ast.imports ?? []) {
      if (!allowedImports.has(imported.path)) {
        diagnostics.push(diag('MGL082', 'error', 'Module "' + moduleName + '" imports "' + imported.path + '" which is not permitted by policy.', imported.span));
        continue;
      }
      pending.push(imported.path);
    }
  }
  if (diagnostics.length > 0) return projectFailure(diagnostics);

  // Kahn topological order, with alphabetical tie-breaking for reproducible linking.
  const dependencyCount = new Map<string, number>();
  const importersByDependency = new Map<string, string[]>();
  for (const moduleName of reachable) {
    const dependencies = Array.from(new Set((astByModule.get(moduleName)?.imports ?? []).map((entry) => entry.path))).sort();
    dependencyCount.set(moduleName, dependencies.length);
    for (const dependency of dependencies) {
      const importers = importersByDependency.get(dependency) ?? [];
      importers.push(moduleName);
      importersByDependency.set(dependency, importers);
    }
  }
  for (const importers of importersByDependency.values()) importers.sort();
  const ready = Array.from(reachable).filter((name) => dependencyCount.get(name) === 0).sort();
  const order: string[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    order.push(current);
    for (const importer of importersByDependency.get(current) ?? []) {
      const count = (dependencyCount.get(importer) ?? 1) - 1;
      dependencyCount.set(importer, count);
      if (count === 0) {
        ready.push(importer);
        ready.sort();
      }
    }
  }
  if (order.length !== reachable.size) {
    const cycleMembers = Array.from(reachable).filter((name) => (dependencyCount.get(name) ?? 0) > 0).sort();
    return projectFailure([diag('MGL084', 'error', 'Module import cycle contains: ' + cycleMembers.join(', ') + '.')]);
  }

  // Each module must separately declare the capabilities used by its own code.
  const declaredCapabilityUnion = new Set<MungilCapability>();
  for (const moduleName of order) {
    const ast = astByModule.get(moduleName)!;
    for (const cap of ast.declaredCapabilities ?? []) declaredCapabilityUnion.add(cap);
    const used = collectAstModuleCapabilities(ast);
    for (const cap of used) {
      if (!ast.declaredCapabilities?.includes(cap)) {
        diagnostics.push(diag('MGL086', 'error', 'Module "' + moduleName + '" uses capability "' + cap + '" without declaring it.'));
      }
      if (options.allowedCapabilities && !options.allowedCapabilities.includes(cap)) {
        diagnostics.push(diag('MGL087', 'error', 'Project policy denies capability "' + cap + '" used by module "' + moduleName + '".'));
      }
    }
  }
  if (diagnostics.length > 0) return projectFailure(diagnostics);

  // Imported declarations share an unqualified namespace; collisions fail before lowering.
  const symbols = new Map<string, { moduleName: string; kind: string }>();
  const registerSymbol = (name: string, kind: string, moduleName: string, span: SourceSpan): void => {
    const previous = symbols.get(name);
    if (previous) {
      diagnostics.push(diag(
        'MGL085',
        'error',
        'Symbol "' + name + '" from module "' + moduleName + '" conflicts with ' + previous.kind + ' in module "' + previous.moduleName + '".',
        span
      ));
      return;
    }
    symbols.set(name, { moduleName, kind });
  };
  for (const moduleName of order) {
    const ast = astByModule.get(moduleName)!;
    for (const item of ast.enums ?? []) registerSymbol(item.name, 'enum', moduleName, item.span);
    for (const item of ast.consts) registerSymbol(item.name, 'constant', moduleName, item.span);
    for (const item of ast.functions) registerSymbol(item.name, 'function', moduleName, item.span);
  }
  if (diagnostics.length > 0) return projectFailure(diagnostics);

  const entryAst = astByModule.get(entryModule)!;
  const mergedAst: MungilAstModule = freezeMungilAst({
    moduleName: entryModule,
    imports: entryAst.imports ?? [],
    declaredCapabilities: ALL_MUNGIL_CAPABILITIES.filter((capability) => declaredCapabilityUnion.has(capability)),
    enums: order.flatMap((name) => astByModule.get(name)?.enums ?? []),
    consts: order.flatMap((name) => astByModule.get(name)?.consts ?? []),
    functions: order.flatMap((name) => astByModule.get(name)?.functions ?? []),
  });

  const compiled = compileMungilAst(
    mergedAst,
    options,
    options.emitAssembly === true,
    options.emitAssembly === true
  );
  return {
    ...compiled,
    resolvedModules: Object.freeze([...order]),
  };
}

export function compileAndRunMungilSource(
  source: string,
  options: MungilCompileOptions & { maxSteps?: number } = {}
): {
  compile: MungilCompileResult;
  vm: RegisterVmResult | null;
  irOracle: MungilIrExecutionResult | null;
} {
  const compile = compileMungilSource(source, options);
  if (!compile.ok || !compile.assembly || !compile.ir) {
    return { compile, vm: null, irOracle: null };
  }
  const maxSteps = options.maxSteps ?? 512;
  const vm = runRegisterVm(compile.assembly.instructions, maxSteps);
  const irOracle = evaluateTypedIr(compile.ir, {
    maxSteps,
    allowedCapabilities: options.allowedCapabilities,
  });
  return { compile, vm, irOracle };
}

export function formatMungilDiagnostics(diagnostics: readonly MungilDiagnostic[]): string {
  return diagnostics
    .map((d) => `[${d.code}] ${d.severity.toUpperCase()} line ${d.span.line}:${d.span.col} — ${d.message}`)
    .join('\n');
}

export const MUNGIL_PRESET_PROGRAMS: ReadonlyArray<{ id: string; title: string; source: string }> = [
  {
    id: 'orbit_q8',
    title: 'Orbit 3D + Q8.8 Sin/Cos',
    source: `module game.orbit
capability emit, spawn3d, roty, mem

const RADIUS: q8 = 32.0q
const STEP_ANGLE: i32 = 16

fn main() -> void {
  let yaw: i32 = roty(STEP_ANGLE)
  let x: i32 = from_q8(sinq(STEP_ANGLE) *q RADIUS)
  let z: i32 = from_q8(cosq(STEP_ANGLE) *q RADIUS)
  mem_store(0, x)
  mem_store(1, yaw)
  spawn3d(x, 12, z)
  emit(x)
}`,
  },
  {
    id: 'loop_lerp',
    title: 'Q8.8 Lerp + Bitmask Loop',
    source: `module game.lerp_loop
capability emit, mem

const MASK: i32 = 0xff & 0x3f

fn main() -> void {
  let acc: q8 = 0.5q
  let target: q8 = 4.5q
  let i: i32 = 0
  while i != 4 {
    acc = lerpq(acc, target, 0.5q)
    i += 1
    if i == 3 {
      break
    }
  }
  let out: i32 = from_q8(acc) + MASK
  mem_store(2, out)
  emit(out)
}`,
  },
  {
    id: 'sprite_fsm',
    title: 'Sprite & Movement State FSM',
    source: `module game.sprite_fsm
capability emit, roty, mem

const ROLE_CHAR: i32 = 1
const STATE_ATTACK: i32 = 8
const FPS: i32 = 12

fn main() -> void {
  let bob: i32 = from_q8(sinq(16) *q 2.0q)
  let yaw: i32 = roty(12)
  mem_store(0, ROLE_CHAR)
  mem_store(1, STATE_ATTACK)
  mem_store(2, FPS)
  mem_store(3, bob)
  mem_store(4, yaw)
  emit(STATE_ATTACK)
}`,
  },
  {
    id: 'enum_for_patrol',
    title: 'Enum + Counted For-Range Loop',
    source: [
      'module game.patrol',
      'capability emit, spawn3d, mem',
      '',
      'enum' + ' Waypoint {',
      '  START = 1,',
      '  END = 4',
      '}',
      '',
      'fn main() -> void {',
      '  let sum: i32 = 0',
      '  for step in Waypoint.START..=Waypoint.END {',
      '    if step == 2 {',
      '      continue',
      '    }',
      '    sum += step',
      '  }',
      '  let dir: i32 = sign(12)',
      '  mem_store(0, sum)',
      '  spawn3d(sum, dir, 4)',
      '  emit(sum)',
      '}',
    ].join('\n'),
  },
];

export interface MungilDiagnosticRunResult {
  compile: MungilCompileResult;
  irOracle: MungilIrExecutionResult | null;
  vmRun: RegisterVmDiagnosticRun | null;
  sourceMap: { lineByPc: number[]; textByPc: string[]; labels: Record<string, number> } | null;
  trapAsmLine: number | null;
  trapAsmText: string | null;
  irVmParity: boolean | null;
}

/**
 * Compiles `.mg` source, runs both the deterministic Typed IR Oracle and the sandboxed
 * Register VM with execution diagnostics + PC-to-ASM source mapping, and verifies observable parity.
 */
export function diagnoseMungilExecution(
  source: string,
  options: MungilCompileOptions & { maxSteps?: number; traceLimit?: number } = {}
): MungilDiagnosticRunResult {
  const compile = compileMungilSource(source, options);
  if (!compile.ok || !compile.assembly || !compile.ir) {
    return {
      compile,
      irOracle: null,
      vmRun: null,
      sourceMap: null,
      trapAsmLine: null,
      trapAsmText: null,
      irVmParity: null,
    };
  }

  const maxSteps = options.maxSteps ?? 512;
  const vmRun = runRegisterVmWithDiagnostics(compile.assembly.instructions, maxSteps, {
    traceLimit: options.traceLimit,
  });
  const irOracle = evaluateTypedIr(compile.ir, {
    maxSteps,
    allowedCapabilities: options.allowedCapabilities,
  });
  const sourceMap = buildAssemblySourceMap(compile.asmSource);
  const trapPc = vmRun.diagnostics.trapPc;
  const trapAsmLine = trapPc !== null ? (sourceMap.lineByPc[trapPc] ?? null) : null;
  const trapAsmText = trapPc !== null ? (sourceMap.textByPc[trapPc] ?? null) : null;

  const sameMemory =
    vmRun.result.memoryNonZero.length === irOracle.memoryNonZero.length &&
    vmRun.result.memoryNonZero.every(
      (entry, i) =>
        irOracle.memoryNonZero[i]?.slot === entry.slot &&
        irOracle.memoryNonZero[i]?.value === entry.value
    );
  const sameSpawn =
    vmRun.result.spawned3d.length === irOracle.spawned3d.length &&
    vmRun.result.spawned3d.every(
      (pt, i) =>
        irOracle.spawned3d[i]?.x === pt.x &&
        irOracle.spawned3d[i]?.y === pt.y &&
        irOracle.spawned3d[i]?.z === pt.z
    );
  const irVmParity =
    vmRun.result.trap === irOracle.trap &&
    vmRun.result.yawDeg === irOracle.yawDeg &&
    sameMemory &&
    sameSpawn;

  return {
    compile,
    irOracle,
    vmRun,
    sourceMap,
    trapAsmLine,
    trapAsmText,
    irVmParity,
  };
}

export {
  buildAssemblySourceMap,
  runRegisterVmWithDiagnostics,
  type RegisterVmDiagnosticRun,
  type RegisterVmDiagnostics,
  type RegisterVmTraceEntry,
};

export {
  compileMungilToWat,
  executeMungilWasmBytes,
  lowerTypedIrToWat,
  type MungilWatCompileResult,
  type MungilWatLowerResult,
} from './mungilWatBackend.ts';


import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileMungilSource,
  lexMungilSource,
  MAX_MUNGIL_SOURCE_CHARS,
  MAX_MUNGIL_TOKENS,
  parseMungilSource,
} from '../engine/mungilLang';

const SOURCE_SEEDS = [
  [
    'module fuzz.arithmetic',
    'capability emit',
    'fn main() -> void { let a: i32 = 1 + 2 * 3; emit(a) }',
  ].join('\n'),
  [
    'module fuzz.enums',
    'enum State { IDLE = 0, RUN = 1 }',
    'fn value(x: i32) -> i32 { return x + State.RUN }',
    'fn main() -> void { let result: i32 = value(4) }',
  ].join('\n'),
  [
    'module fuzz.fixed',
    'fn main() -> void { let amount: q8 = 1.5q; let raw: i32 = from_q8(amount) }',
  ].join('\n'),
  [
    'module fuzz.loops',
    'fn main() -> void { let total: i32 = 0; for i in 0..=8 { total += i } }',
  ].join('\n'),
] as const;

const MUTATION_ATOMS = [
  '_', '0x', '0b2', '1__2', '/*', '*/', '//', '#',
  ')', '}', '{', '(', ']', '@', '?', '->', '..=', '&&', '||',
  '\u0000', '\uD800', '\uDC00', '😀', '\uFEFF', '\u2028',
  'enum', 'import', 'capability', 'fn', 'return', 'true', 'false',
] as const;

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state;
  };
}

function mutateSource(source: string, next: () => number): string {
  const mode = next() % 3;
  const start = next() % (source.length + 1);
  const atom = MUTATION_ATOMS[next() % MUTATION_ATOMS.length]!;
  const end = Math.min(source.length, start + (next() % 5));
  if (mode === 0) return source.slice(0, start) + atom + source.slice(start);
  if (mode === 1) return source.slice(0, start) + source.slice(end);
  return source.slice(0, start) + atom + source.slice(end);
}

function assertDeeplyFrozen(root: object): void {
  const pending: object[] = [root];
  const visited = new Set<object>();
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    assert.equal(Object.isFrozen(current), true, 'all published AST objects must be frozen');
    for (const value of Object.values(current)) {
      if (value !== null && typeof value === 'object') pending.push(value);
    }
  }
}

function assertDiagnosticSpans(
  diagnostics: readonly { span: { line: number; col: number; offset: number } }[],
  source: string
): void {
  for (const diagnostic of diagnostics) {
    assert.ok(Number.isInteger(diagnostic.span.line) && diagnostic.span.line >= 1);
    assert.ok(Number.isInteger(diagnostic.span.col) && diagnostic.span.col >= 1);
    assert.ok(Number.isInteger(diagnostic.span.offset));
    assert.ok(diagnostic.span.offset >= 0 && diagnostic.span.offset <= source.length);
  }
}

test('10,000 seeded source mutations keep lexer/parser deterministic, bounded and exception-safe', () => {
  const next = createRandom(0x4d474c31);
  let parsedAstCount = 0;

  // Keep the high-volume property campaign focused on lexing/parsing. The
  // complete compiler path is sampled every 128 cases to exercise fail-closed
  // behavior without making the regular cross-version CI suite unnecessarily
  // expensive. The fixed PRNG seed makes every failure reproducible.
  for (let round = 0; round < 10_000; round += 1) {
    const seed = SOURCE_SEEDS[next() % SOURCE_SEEDS.length]!;
    let source = seed;
    const mutationCount = round === 0 ? 0 : 1 + (next() % 3);
    for (let mutation = 0; mutation < mutationCount; mutation += 1) {
      source = mutateSource(source, next);
    }
    assert.ok(source.length <= MAX_MUNGIL_SOURCE_CHARS);

    const firstLex = lexMungilSource(source);
    const secondLex = lexMungilSource(source);
    assert.deepEqual(firstLex, secondLex, `lexer determinism failed for mutation round ${round}`);
    assert.ok(firstLex.tokens.length <= MAX_MUNGIL_TOKENS + 1);
    assertDiagnosticSpans(firstLex.diagnostics, source);
    for (const token of firstLex.tokens) {
      assert.ok(Number.isInteger(token.span.offset));
      assert.ok(token.span.offset >= 0 && token.span.offset <= source.length);
      assert.ok(token.span.line >= 1 && token.span.col >= 1);
    }

    const firstParse = parseMungilSource(source);
    const secondParse = parseMungilSource(source);
    assert.deepEqual(firstParse, secondParse, `parser determinism failed for mutation round ${round}`);
    assertDiagnosticSpans(firstParse.diagnostics, source);
    if (firstParse.ast) {
      parsedAstCount += 1;
      assertDeeplyFrozen(firstParse.ast);
    }

    // Exercise the full compile path on a bounded subset while checking the
    // fail-closed, no-partial-executable contract on every attempted compile.
    if (round % 128 === 0) {
      const firstCompile = compileMungilSource(source);
      const secondCompile = compileMungilSource(source);
      assert.equal(firstCompile.ok, secondCompile.ok);
      assert.deepEqual(firstCompile.diagnostics, secondCompile.diagnostics);
      assert.equal(firstCompile.asmSource, secondCompile.asmSource);
      assert.deepEqual(firstCompile.ir, secondCompile.ir);
      if (!firstCompile.ok) {
        assert.equal(firstCompile.ast, null);
        assert.equal(firstCompile.ir, null);
        assert.equal(firstCompile.assembly, null);
        assert.equal(firstCompile.asmSource, '');
      } else {
        assert.ok(firstCompile.ast);
        assert.ok(firstCompile.ir);
        assert.ok(firstCompile.assembly);
        assert.equal(firstCompile.asmSource.length > 0, true);
      }
    }
  }

  // The deterministic corpus includes unchanged portions of valid programs;
  // at least one AST should survive the mutations and be checked for deep freeze.
  assert.ok(parsedAstCount > 0);
});

test('lexer rejects unpaired UTF-16 surrogates and enforces token/source budgets', () => {
  const malformedUnicode = lexMungilSource('fn main() -> void { let x: i32 = 1; }\uD800');
  assert.ok(malformedUnicode.diagnostics.length > 0);
  assert.equal(parseMungilSource('fn main() -> void { let x: i32 = 1; }\uD800').ast, null);

  const tooManyTokens = lexMungilSource('name '.repeat(MAX_MUNGIL_TOKENS + 1));
  assert.equal(tooManyTokens.tokens.length, MAX_MUNGIL_TOKENS + 1); // bounded tokens + EOF
  assert.equal(tooManyTokens.diagnostics[0]?.code, 'MGL002');

  const tooLarge = lexMungilSource('x'.repeat(MAX_MUNGIL_SOURCE_CHARS + 1));
  assert.deepEqual(tooLarge.tokens, []);
  assert.equal(tooLarge.diagnostics[0]?.code, 'MGL001');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileMungilProject,
  compileMungilSource,
  evaluateTypedIr,
  formatMungilDiagnostics,
  parseMungilSource,
  type MungilProjectModuleSource,
} from '../engine/mungilLang';

const baseModule: MungilProjectModuleSource = {
  moduleName: 'lib.base',
  source: [
    'module lib.base',
    'const BASE: i32 = 4',
    'fn add_base(value: i32) -> i32 { return value + BASE }',
  ].join('\n'),
};

const middleModule: MungilProjectModuleSource = {
  moduleName: 'lib.mid',
  source: [
    'module lib.mid',
    'import lib.base',
    'fn add_two(value: i32) -> i32 { return add_base(value) + 2 }',
  ].join('\n'),
};

const entryModule: MungilProjectModuleSource = {
  moduleName: 'game.main',
  source: [
    'module game.main',
    'capability emit',
    'import lib.mid',
    'fn main() -> void { let result: i32 = add_two(5); emit(result) }',
  ].join('\n'),
};

const codes = (result: { diagnostics: Array<{ code: string }> }): string[] =>
  result.diagnostics.map((diagnostic) => diagnostic.code);

test('Mungil AST snapshots are deeply immutable, including nested expressions and source spans', () => {
  const parsed = parseMungilSource('fn main() -> void { let value: i32 = 1 + 2; }');
  assert.ok(parsed.ast, formatMungilDiagnostics(parsed.diagnostics));

  const ast = parsed.ast;
  const fn = ast.functions[0];
  assert.ok(fn);
  const statement = fn.body[0];
  assert.ok(statement);
  assert.equal(statement.kind, 'let');
  if (statement.kind !== 'let') return;
  assert.equal(statement.init.kind, 'binary');
  if (statement.init.kind !== 'binary') return;

  for (const value of [
    ast,
    ast.functions,
    fn,
    fn.body,
    statement,
    statement.init,
    statement.init.left,
    statement.init.right,
    statement.span,
    statement.init.span,
  ]) {
    assert.equal(Object.isFrozen(value), true);
  }
});

test('Mungil parser records immutable imports and single-file compilation refuses unresolved imports', () => {
  const parsed = parseMungilSource([
    'module game.main',
    'capability emit',
    'import lib.math',
    'fn main() -> void { emit(1) }',
  ].join('\n'));
  assert.ok(parsed.ast, formatMungilDiagnostics(parsed.diagnostics));
  assert.deepEqual(parsed.ast.imports?.map((item) => item.path), ['lib.math']);
  assert.equal(Object.isFrozen(parsed.ast.imports), true);
  assert.equal(Object.isFrozen(parsed.ast.imports?.[0]), true);

  const legacy = parseMungilSource('fn main() -> void {}');
  assert.ok(legacy.ast, formatMungilDiagnostics(legacy.diagnostics));
  assert.equal(legacy.ast.imports, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(legacy.ast, 'imports'), false);

  const singleFile = compileMungilSource([
    'module game.main',
    'import lib.math',
    'fn main() -> void {}',
  ].join('\n'));
  assert.equal(singleFile.ok, false);
  assert.ok(codes(singleFile).includes('MGL081'));
});

test('Mungil project compiler resolves transitive imports deterministically and preserves Typed IR execution', () => {
  const sources = [entryModule, middleModule, baseModule];
  const first = compileMungilProject(sources, 'game.main', {
    allowedImports: ['lib.base', 'lib.mid'],
  });
  assert.equal(first.ok, true, formatMungilDiagnostics(first.diagnostics));
  assert.deepEqual(first.resolvedModules, ['lib.base', 'lib.mid', 'game.main']);
  assert.equal(Object.isFrozen(first.resolvedModules), true);
  assert.ok(first.ir);

  const calls = first.ir.functions.flatMap((fn) => fn.instrs.filter((instruction) => instruction.op === 'call'));
  assert.equal(calls.length, 2);
  const execution = evaluateTypedIr(first.ir);
  assert.equal(execution.trap, 'OK');
  assert.ok(execution.log.includes('EMIT=11'), execution.log.join('\n'));

  const reversed = compileMungilProject([...sources].reverse(), 'game.main', {
    allowedImports: ['lib.mid', 'lib.base'],
  });
  assert.equal(reversed.ok, true, formatMungilDiagnostics(reversed.diagnostics));
  assert.deepEqual(reversed.resolvedModules, first.resolvedModules);
  assert.deepEqual(reversed.ir?.functions.map((fn) => fn.name), first.ir.functions.map((fn) => fn.name));
});

test('Mungil project compiler enforces the exact import allowlist and reports missing modules', () => {
  const denied = compileMungilProject([entryModule, middleModule, baseModule], 'game.main');
  assert.equal(denied.ok, false);
  assert.ok(codes(denied).includes('MGL082'));

  const missing = compileMungilProject([
    {
      moduleName: 'game.main',
      source: [
        'module game.main',
        'import lib.missing',
        'fn main() -> void {}',
      ].join('\n'),
    },
  ], 'game.main', { allowedImports: ['lib.missing'] });
  assert.equal(missing.ok, false);
  assert.ok(codes(missing).includes('MGL083'));
});

test('Mungil project compiler rejects import cycles and conflicting open-import symbols', () => {
  const cycle = compileMungilProject([
    {
      moduleName: 'cycle.a',
      source: ['module cycle.a', 'import cycle.b', 'fn main() -> void {}'].join('\n'),
    },
    {
      moduleName: 'cycle.b',
      source: ['module cycle.b', 'import cycle.a', 'fn helper() -> void {}'].join('\n'),
    },
  ], 'cycle.a', { allowedImports: ['cycle.a', 'cycle.b'] });
  assert.equal(cycle.ok, false);
  assert.ok(codes(cycle).includes('MGL084'));

  const conflict = compileMungilProject([
    { moduleName: 'shared.one', source: 'module shared.one\nconst VALUE: i32 = 1' },
    { moduleName: 'shared.two', source: 'module shared.two\nconst VALUE: i32 = 2' },
    {
      moduleName: 'game.main',
      source: ['module game.main', 'import shared.one', 'import shared.two', 'fn main() -> void {}'].join('\n'),
    },
  ], 'game.main', { allowedImports: ['shared.one', 'shared.two'] });
  assert.equal(conflict.ok, false);
  assert.ok(codes(conflict).includes('MGL085'));
});

test('Mungil project compiler enforces module-local capabilities and global capability policy', () => {
  const undeclared = compileMungilProject([
    {
      moduleName: 'lib.output',
      source: ['module lib.output', 'fn write() -> void { emit(1) }'].join('\n'),
    },
    {
      moduleName: 'game.main',
      source: ['module game.main', 'import lib.output', 'fn main() -> void { write() }'].join('\n'),
    },
  ], 'game.main', { allowedImports: ['lib.output'] });
  assert.equal(undeclared.ok, false);
  assert.ok(codes(undeclared).includes('MGL086'));

  const denied = compileMungilProject([
    {
      moduleName: 'lib.output',
      source: ['module lib.output', 'capability emit', 'fn write() -> void { emit(1) }'].join('\n'),
    },
    {
      moduleName: 'game.main',
      source: ['module game.main', 'import lib.output', 'fn main() -> void { write() }'].join('\n'),
    },
  ], 'game.main', { allowedImports: ['lib.output'], allowedCapabilities: [] });
  assert.equal(denied.ok, false);
  assert.ok(codes(denied).includes('MGL087'));
});

test('Mungil project compiler distinguishes MBIN2 intrinsic support from user-function calls', () => {
  const intrinsic = compileMungilProject([
    {
      moduleName: 'game.main',
      source: ['module game.main', 'capability emit', 'fn main() -> void { emit(3) }'].join('\n'),
    },
  ], 'game.main', { emitAssembly: true });
  assert.equal(intrinsic.ok, true, formatMungilDiagnostics(intrinsic.diagnostics));
  assert.ok(intrinsic.assembly);

  const userCall = compileMungilProject([
    {
      moduleName: 'game.main',
      source: [
        'module game.main',
        'fn helper() -> i32 { return 3 }',
        'fn main() -> void { let value: i32 = helper() }',
      ].join('\n'),
    },
  ], 'game.main', { emitAssembly: true });
  assert.equal(userCall.ok, false);
  assert.ok(codes(userCall).includes('MGL060'));
});

test('Mungil project compiler enforces module, source and import budgets', () => {
  const tooMany: MungilProjectModuleSource[] = Array.from({ length: 65 }, (_, index) => ({
    moduleName: 'budget.module' + index,
    source: 'module budget.module' + index,
  }));
  const countResult = compileMungilProject(tooMany, 'budget.module0');
  assert.equal(countResult.ok, false);
  assert.ok(codes(countResult).includes('MGL080'));

  const tooLarge: MungilProjectModuleSource[] = Array.from({ length: 17 }, (_, index) => ({
    moduleName: 'large.module' + index,
    source: 'x'.repeat(65_536),
  }));
  const sizeResult = compileMungilProject(tooLarge, 'large.module0');
  assert.equal(sizeResult.ok, false);
  assert.ok(codes(sizeResult).includes('MGL080'));

  const importList = Array.from({ length: 33 }, (_, index) => 'import budget.dep' + index).join('\n');
  const importResult = parseMungilSource([
    'module budget.main',
    importList,
    'fn main() -> void {}',
  ].join('\n'));
  assert.equal(importResult.ast, null);
  assert.ok(codes(importResult).includes('MGL020'));
});

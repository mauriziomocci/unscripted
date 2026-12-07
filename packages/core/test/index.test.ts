import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import * as core from '../src/index';
import * as testing from '../testing/index';

const CONTRACT = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'specs',
  '20261126-130502-wi1-foundation',
  'contracts',
  'core-ports.d.ts',
);

/** The values (not the types) `contracts/core-ports.d.ts` declares, sorted. */
function declaredValues(): string[] {
  const declarations = readFileSync(CONTRACT, 'utf8').matchAll(
    /^export declare (?:const|function|class) (\w+)/gm,
  );
  return [...declarations].map(([, name]) => name ?? '').sort();
}

/**
 * Contract types core does not export: the planners are internal to
 * `StoreArchive` (the contract describes them as the shape of its helpers),
 * so neither `ArchivePlanners` nor the `PlannedBatch` they return is public.
 */
const INTERNAL_CONTRACT_TYPES = new Set(['ArchivePlanners', 'PlannedBatch']);

/** The interfaces and type aliases `contracts/core-ports.d.ts` declares. */
function declaredTypes(): string[] {
  const declarations = readFileSync(CONTRACT, 'utf8').matchAll(
    /^export (?:interface|type) (\w+)/gm,
  );
  return [...declarations]
    .map(([, name]) => name ?? '')
    .filter((name) => !INTERNAL_CONTRACT_TYPES.has(name))
    .sort();
}

/** Every name `src/index.ts` exports, types included, as the compiler sees them: the runtime cannot show a type. */
function compilerExports(): string[] {
  const entry = join(import.meta.dirname, '..', 'src', 'index.ts');
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: [],
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry);
  if (source === undefined) throw new Error('src/index.ts is not part of the program');
  const module = checker.getSymbolAtLocation(source);
  if (module === undefined) throw new Error('src/index.ts exports nothing');
  return checker.getExportsOfModule(module).map((symbol) => symbol.name);
}

describe('the public surface of @unscripted/core', () => {
  it('exports exactly the values the contract declares', () => {
    expect(Object.keys(core).sort()).toEqual(declaredValues());
  });

  it('exports every type the contract declares', () => {
    const exported = new Set(compilerExports());
    expect(declaredTypes().filter((name) => !exported.has(name))).toEqual([]);
  });

  it('exports nothing the contract does not declare, types included', () => {
    const declared = new Set([...declaredValues(), ...declaredTypes(), ...INTERNAL_CONTRACT_TYPES]);
    expect(compilerExports().filter((name) => !declared.has(name))).toEqual([]);
  });

  it('exports for tests exactly the three suites and the in-memory store', () => {
    expect(Object.keys(testing).sort()).toEqual([
      'createMemoryCharacterStore',
      'describeArchiveClient',
      'describeCharacterStore',
      'describeLlmClient',
    ]);
  });
});

#!/usr/bin/env node
/**
 * Fails on a circular import between modules in `src/`. A cycle makes a module read an export before it is set,
 * which shows up as an `undefined` that depends on which route loaded first.
 *
 * It parses every file once and looks for loops in the import graph, so it takes about a second and finds a cycle of
 * any length. `import/no-cycle` answers the same question in many minutes, which is why nobody ran it.
 * Type-only imports are skipped (erased at build time), and so are `import()` calls (they run after both modules).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src') + path.sep;
const { config } = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
const files = fileNames
  .map(file => path.normalize(file))
  .filter(file => file.startsWith(src) && !file.endsWith('.d.ts'));
const known = new Set(files);
const cache = ts.createModuleResolutionCache(root, name => name, options);

const allTypes = named => named.elements.length > 0 && named.elements.every(element => element.isTypeOnly);

function isErased(statement) {
  if (ts.isExportDeclaration(statement)) {
    const names = statement.exportClause;
    return statement.isTypeOnly || Boolean(names && ts.isNamedExports(names) && allTypes(names));
  }
  const clause = statement.importClause;
  if (!clause) return false;
  const names = clause.namedBindings;
  return clause.isTypeOnly || Boolean(!clause.name && names && ts.isNamedImports(names) && allTypes(names));
}

function importsOf(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  const found = new Set();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    if (!statement.moduleSpecifier || isErased(statement)) continue;
    const { resolvedModule } = ts.resolveModuleName(statement.moduleSpecifier.text, file, options, ts.sys, cache);
    const target = resolvedModule && path.normalize(resolvedModule.resolvedFileName);
    if (target && known.has(target)) found.add(target);
  }
  return [...found];
}

const graph = new Map(files.map(file => [file, importsOf(file)]));
const edges = [...graph.values()].reduce((sum, targets) => sum + targets.length, 0);
// Every import failing to resolve would look exactly like a clean graph.
if (edges === 0) throw new Error('check-import-cycles resolved no imports: is tsconfig.json readable?');

/** One loop per back edge of a depth-first walk: the path from the imported file back to itself. */
const done = new Set();
const cycles = [];
for (const start of files) {
  if (done.has(start)) continue;
  const trail = [start];
  const onTrail = new Set(trail);
  const pending = [[...graph.get(start)]];
  while (trail.length > 0) {
    const next = pending.at(-1).pop();
    if (next === undefined) {
      const file = trail.pop();
      onTrail.delete(file);
      done.add(file);
      pending.pop();
    } else if (onTrail.has(next)) {
      cycles.push([...trail.slice(trail.indexOf(next)), next]);
    } else if (!done.has(next)) {
      trail.push(next);
      onTrail.add(next);
      pending.push([...graph.get(next)]);
    }
  }
}

if (cycles.length > 0) {
  console.error(`${cycles.length} circular import(s):`);
  for (const cycle of cycles) console.error(`  ${cycle.map(file => path.relative(root, file)).join('\n    → ')}`);
  console.error('Move what both sides need into a file that imports neither of them.');
  process.exit(1);
}
console.log(`No circular imports: ${files.length} files, ${edges} imports.`);

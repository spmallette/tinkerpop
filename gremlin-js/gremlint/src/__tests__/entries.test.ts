/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import ts from 'typescript';

// These tests read the built package, so they need `npm run build` first; Maven builds before it tests.
const root = process.cwd();

const runNode = (args: string[]): unknown =>
  JSON.parse(execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8' }));

const requiredKeys = (specifier: string) =>
  runNode(['-e', `console.log(JSON.stringify(Object.keys(require(${JSON.stringify(specifier)})).sort()))`]);

const importedKeys = (specifier: string) =>
  runNode([
    '--input-type=module',
    '-e',
    `console.log(JSON.stringify(Object.keys(await import(${JSON.stringify(specifier)})).sort()))`,
  ]);

const declaredNames = (files: string[]): string[][] => {
  const program = ts.createProgram(files, {
    module: ts.ModuleKind.Node16,
    moduleResolution: ts.ModuleResolutionKind.Node16,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  return files.map((file) => {
    const source = program.getSourceFile(file);
    const moduleSymbol = source && checker.getSymbolAtLocation(source);
    if (!moduleSymbol) throw new Error(`no module declared in ${file}`);
    return checker
      .getExportsOfModule(moduleSymbol)
      .map((s) => s.getName())
      .sort();
  });
};

const antlrModulesAfterRequire = (specifier: string) =>
  runNode([
    '-e',
    `require(${JSON.stringify(specifier)});` +
      `const sep = require('node:path').sep;` +
      `console.log(JSON.stringify(Object.keys(require.cache).filter((p) => p.includes(sep + 'antlr4ng' + sep))))`,
  ]) as string[];

describe('the gremlint and gremlint/check entries', () => {
  test('export the same runtime names through require and import', () => {
    const main = requiredKeys('gremlint');
    expect(main).toEqual(expect.arrayContaining(['format', 'lint', 'FLAVOR_NAMES']));
    expect(requiredKeys('gremlint/check')).toEqual(main);
    expect(importedKeys('gremlint')).toEqual(main);
    expect(importedKeys('gremlint/check')).toEqual(main);
  });

  test('declare the same names in their type declarations', () => {
    const [main, check] = declaredNames([join(root, 'lib/esm/index.d.ts'), join(root, 'lib/esm/check.d.ts')]);
    expect(main).toEqual(expect.arrayContaining(['format', 'lint', 'FLAVOR_NAMES', 'FormatResult', 'CheckStatus']));
    expect(check).toEqual(main);
  });

  test('requiring gremlint loads no antlr4ng module, while gremlint/check does', () => {
    expect(antlrModulesAfterRequire('gremlint')).toEqual([]);
    expect(antlrModulesAfterRequire('gremlint/check')).not.toEqual([]);
  });
});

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

import assert from 'assert';
import { execFileSync } from 'child_process';
import * as esbuild from 'esbuild';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const flavorSource = path.join(packageDir, 'lib/language/flavor/index.ts');
const forbidden = [/node_modules\/antlr4ng\//, /\/language\/grammar\//, /\/language\/translator\//, /parseGremlin/];

describe('gremlin/language/flavor loads no ANTLR code', function () {
  this.timeout(30000);

  for (const format of ['esm', 'cjs']) {
    it(`bundles as ${format} without the grammar, the translators or antlr4ng`, async function () {
      const result = await esbuild.build({
        entryPoints: [flavorSource],
        bundle: true,
        write: false,
        metafile: true,
        platform: 'neutral',
        format,
        logLevel: 'silent',
      });
      const inputs = Object.keys(result.metafile.inputs).map((input) => path.resolve(packageDir, input));
      assert.ok(
        inputs.some((input) => input.endsWith(path.join('lib', 'language', 'flavor', 'index.ts'))),
        `the bundle does not hold the flavor entry: ${inputs.join(', ')}`,
      );
      const offending = inputs.filter((input) => forbidden.some((pattern) => pattern.test(input.replace(/\\/g, '/'))));
      assert.deepStrictEqual(offending, []);
    });
  }

  it('loads no antlr4ng module through require()', function () {
    assertBuilt('build/cjs/language/flavor/index.cjs');
    const script =
      "const flavor = require('gremlin/language/flavor');" +
      "if (!Array.isArray(flavor.FLAVOR_NAMES)) throw new Error('FLAVOR_NAMES is missing');" +
      'process.stdout.write(JSON.stringify(Object.keys(require.cache)));';
    const loaded = JSON.parse(execFileSync(process.execPath, ['-e', script], { cwd: packageDir, encoding: 'utf8' }));
    assert.ok(loaded.length > 0, 'require.cache is empty');
    assert.deepStrictEqual(
      loaded.filter((file) => file.includes('antlr4ng')),
      [],
    );
  });

  it('loads no antlr4ng module through import()', function () {
    assertBuilt('build/esm/language/flavor/index.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gremlin-flavor-'));
    try {
      const record = path.join(dir, 'resolved.txt');
      const hook =
        "import fs from 'node:fs';" +
        'let record;' +
        'export function initialize(data) { record = data.record; }' +
        'export async function resolve(specifier, context, next) {' +
        '  const result = await next(specifier, context);' +
        "  fs.appendFileSync(record, result.url + '\\n');" +
        '  return result;' +
        '}';
      const script =
        "import { register } from 'node:module';" +
        `register('data:text/javascript,' + encodeURIComponent(${JSON.stringify(hook)}), import.meta.url,` +
        ` { data: { record: ${JSON.stringify(record)} } });` +
        "const flavor = await import('gremlin/language/flavor');" +
        "if (!Array.isArray(flavor.FLAVOR_NAMES)) throw new Error('FLAVOR_NAMES is missing');";
      execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: packageDir, encoding: 'utf8' });
      const loaded = fs.readFileSync(record, 'utf8').split('\n').filter(Boolean);
      assert.ok(
        loaded.some((url) => url.endsWith('/build/esm/language/flavor/index.js')),
        `the flavor entry was not resolved: ${loaded.join(', ')}`,
      );
      assert.deepStrictEqual(
        loaded.filter((url) => url.includes('antlr4ng')),
        [],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

function assertBuilt(relative) {
  if (!fs.existsSync(path.join(packageDir, relative))) {
    assert.fail(`${relative} is missing: run npm run build before the unit tests`);
  }
}

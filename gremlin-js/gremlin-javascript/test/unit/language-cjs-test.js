/*
 *  Licensed to the Apache Software Foundation (ASF) under one
 *  or more contributor license agreements.  See the NOTICE file
 *  distributed with this work for additional information
 *  regarding copyright ownership.  The ASF licenses this file
 *  to you under the Apache License, Version 2.0 (the
 *  "License"); you may not use this file except in compliance
 *  with the License.  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing,
 *  software distributed under the License is distributed on an
 *  "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 *  KIND, either express or implied.  See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

import assert from 'assert';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cjsLanguageEntry = path.join(packageDir, 'build/cjs/language/index.cjs');

describe('gremlin/language from CommonJS', function () {
  it('exports GremlinTranslator and parseGremlin to require()', function () {
    if (!fs.existsSync(cjsLanguageEntry)) {
      assert.fail(`${cjsLanguageEntry} is missing: run npm run build before the unit tests`);
    }
    const script =
      "const language = require('gremlin/language');" +
      'process.stdout.write(JSON.stringify({' +
      'GremlinTranslator: typeof language.GremlinTranslator,' +
      'parseGremlin: typeof language.parseGremlin}));';
    const output = execFileSync(process.execPath, ['-e', script], { cwd: packageDir, encoding: 'utf8' });
    assert.deepStrictEqual(JSON.parse(output), { GremlinTranslator: 'function', parseGremlin: 'function' });
  });
});

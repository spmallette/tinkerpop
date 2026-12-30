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
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FLAVOR_SPECS } from '../../../lib/language/flavor/spec/index.js';
import { vocabulary } from '../../../lib/language/flavor/generated/vocabulary.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cloneRoot = path.resolve(__dirname, '../../../../..');
const pythonPackage = 'gremlin-python/src/main/python/gremlin_python';

function readCloneFile(relativePath) {
  const file = path.join(cloneRoot, relativePath);
  assert.ok(fs.existsSync(file), `${relativePath} should exist in the clone`);
  return fs.readFileSync(file, 'utf8');
}

const indentOf = (line) => line.length - line.trimStart().length;

// The top-level statements of a Python block: each is its first line and the lines up to where its brackets
// close. `lines` are the block's lines, all indented by at least `indent`.
function statements(lines, indent) {
  const result = [];
  let current = null;
  let depth = 0;
  for (const line of lines) {
    if (line.trim() === '' || line.trim().startsWith('#')) {
      continue;
    }
    if (depth === 0 && indentOf(line) === indent) {
      current = [];
      result.push(current);
    }
    if (current !== null) {
      current.push(line);
    }
    const code = line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').replace(/#.*$/, '');
    for (const c of code) {
      depth += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0;
    }
  }
  return result.map((s) => s.map((l) => l.trim()).join(' '));
}

// The classes of a Python module, each with its methods in order and each method with its top-level body
// statements.
function pythonClasses(text) {
  const lines = text.split('\n');
  const classes = new Map();
  let methods = null;
  let method = null;
  for (const line of lines) {
    const classMatch = /^class (\w+)/.exec(line);
    if (classMatch) {
      methods = new Map();
      classes.set(classMatch[1], methods);
      method = null;
      continue;
    }
    if (line.trim() !== '' && indentOf(line) === 0) {
      methods = null;
      method = null;
      continue;
    }
    if (methods === null) {
      continue;
    }
    const defMatch = /^ {4}def (\w+)\s*\(/.exec(line);
    if (defMatch) {
      method = [];
      methods.set(defMatch[1], method);
      continue;
    }
    if (line.trim() !== '' && indentOf(line) <= 4) {
      method = null;
      continue;
    }
    if (method !== null) {
      method.push(line);
    }
  }
  for (const methodsOfClass of classes.values()) {
    for (const [name, body] of methodsOfClass) {
      // the signature may continue over several lines; the body starts at the first line indented by eight
      const start = body.findIndex((l) => indentOf(l) === 8 && l.trim() !== '');
      methodsOfClass.set(name, start < 0 ? [] : statements(body.slice(start), 8));
    }
  }
  return classes;
}

// Every method that warns with a DeprecationWarning as a top-level statement and then returns a call of another
// method of its class, or, where it builds its result itself, the other method of its class with the same return.
function deprecatedAliases(text) {
  const aliases = [];
  for (const [owner, methods] of pythonClasses(text)) {
    for (const [name, body] of methods) {
      const warns = body.some((s) => s.startsWith('warnings.warn(') && s.includes('DeprecationWarning'));
      const last = body[body.length - 1];
      if (!warns || last === undefined || !last.startsWith('return ')) {
        continue;
      }
      let current = null;
      const call = /^return (?:self|cls|\w+)\.(\w+)\s*\(/.exec(last);
      if (call && call[1] !== name && methods.has(call[1])) {
        current = call[1];
      } else {
        for (const [other, otherBody] of methods) {
          if (other !== name && otherBody.length === 1 && otherBody[0] === last) {
            current = other;
          }
        }
      }
      if (current !== null) {
        aliases.push({ owner, name, current });
      }
    }
  }
  return aliases;
}

const byOwnerAndName = (a, b) => (a.owner + '.' + a.name).localeCompare(b.owner + '.' + b.name);

describe('Flavor specs against the GLV sources', function () {
  describe('python deprecated aliases', function () {
    const fromGraphTraversal = deprecatedAliases(readCloneFile(`${pythonPackage}/process/graph_traversal.py`));
    const fromTraversal = deprecatedAliases(readCloneFile(`${pythonPackage}/process/traversal.py`));

    it('finds 73 aliases in graph_traversal.py and 9 in traversal.py', function () {
      assert.strictEqual(fromGraphTraversal.length, 73);
      assert.strictEqual(fromTraversal.length, 9);
    });

    it('equal the python spec alias list', function () {
      const expected = [...fromGraphTraversal, ...fromTraversal].sort(byOwnerAndName);
      const actual = FLAVOR_SPECS.python.deprecatedAliases.map((a) => ({ ...a })).sort(byOwnerAndName);
      assert.deepStrictEqual(actual, expected);
    });

    it('do not include match, whose warning depends on its arguments', function () {
      assert.ok(!FLAVOR_SPECS.python.deprecatedAliases.some((a) => a.name === 'match'));
    });
  });

  describe('python shadowed bare names', function () {
    const statics = readCloneFile(`${pythonPackage}/statics.py`);
    const graphTraversal = readCloneFile(`${pythonPackage}/process/graph_traversal.py`);
    const traversal = readCloneFile(`${pythonPackage}/process/traversal.py`);

    it('load_statics binds the step functions before the enum members', function () {
      const body = /def load_statics\(global_dict\):\n((?: {4}.*\n)+)/.exec(statics);
      assert.ok(body, 'statics.py should define load_statics');
      const methodsAt = body[1].indexOf('staticMethods');
      const enumsAt = body[1].indexOf('staticEnums');
      assert.ok(methodsAt >= 0 && enumsAt > methodsAt, 'load_statics should bind staticMethods, then staticEnums');
    });

    it('equal the python spec list', function () {
      const enumClasses = new Set([...traversal.matchAll(/^(\w+) = Enum\(/gm)].map((m) => m[1]));
      assert.ok(enumClasses.size > 0, 'traversal.py should declare enums');
      const methods = new Set();
      const enums = new Set();
      for (const text of [graphTraversal, traversal]) {
        for (const m of text.matchAll(/^statics\.add_static\('(\w+)', ([\w.]+)\)/gm)) {
          const owner = /^(\w+)\.\w+$/.exec(m[2]);
          (owner && enumClasses.has(owner[1]) ? enums : methods).add(m[1]);
        }
      }
      const shadowed = [...enums].filter((name) => methods.has(name)).sort();
      assert.deepStrictEqual([...FLAVOR_SPECS.python.shadowedBareNames].sort(), shadowed);
      assert.strictEqual(shadowed.length, 17);
    });
  });

  describe('go class aliases', function () {
    it('equal the gremlingo package variables that name a grammar class', function () {
      const grammar = readCloneFile('gremlin-language/src/main/antlr4/Gremlin.g4');
      const lexerText = new Map([...grammar.matchAll(/^(K_\w+)\s*:\s*'([^']*)'\s*;/gm)].map((m) => [m[1], m[2]]));
      // the classes of the enums and predicates, and of the configuration constants such as WithOptions and IO
      const classes = new Set([
        ...vocabulary.enums.map((e) => e.classKeyword),
        ...vocabulary.predicates.filter((p) => p.classKeyword !== null).map((p) => p.classKeyword),
        ...[...grammar.matchAll(/^\w+StringConstant\s*:\s*(K_\w+)\s*;/gm)].map((m) => lexerText.get(m[1])),
      ]);
      assert.ok(classes.has('WithOptions') && classes.has('IO'), 'the grammar should name WithOptions and IO');
      const traversalGo = readCloneFile('gremlin-go/driver/traversal.go');
      const variables = [...traversalGo.matchAll(/^var (\w+)\b/gm)].map((m) => m[1]);
      const aliases = variables.filter((name) => classes.has(name)).sort();
      assert.deepStrictEqual([...FLAVOR_SPECS.go.classAliases].sort(), aliases);
    });
  });
});

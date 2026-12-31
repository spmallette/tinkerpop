/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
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
import { FLAVOR_NAMES, canonicalize, readGremlin } from '../../../lib/language/flavor/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The reader cases of each flavor. A case is `{ query, sourceName?, expect }`, where `expect` is either
 * `{ error, offset }`, the code and start offset of the first error, or `{ canonical, status, unchecked? }`, what
 * the query reads to: its canonical text, its check status and, where given, its unchecked spans. The canonical
 * text and the unchecked spans are compared here; the status needs the grammar check.
 */
function fixtures(flavor) {
  const file = path.join(__dirname, 'fixtures', `${flavor}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function label(c) {
  return JSON.stringify(c.query) + (c.sourceName !== undefined ? ` (source ${c.sourceName})` : '');
}

describe('readGremlin', function () {
  FLAVOR_NAMES.forEach((flavor) => {
    describe(`${flavor} fixtures`, function () {
      fixtures(flavor).forEach((c) => {
        const options = c.sourceName !== undefined ? { sourceName: c.sourceName } : undefined;
        if (c.expect.error !== undefined) {
          it(`rejects ${label(c)} with ${c.expect.error} at ${c.expect.offset}`, function () {
            const result = readGremlin(c.query, flavor, options);
            assert.ok(!result.ok, 'the query should not read');
            assert.strictEqual(result.error.code, c.expect.error, result.error.message);
            assert.strictEqual(result.error.span.start, c.expect.offset);
          });
        } else {
          it(`reads ${label(c)} as ${c.expect.canonical}`, function () {
            const result = readGremlin(c.query, flavor, options);
            assert.ok(result.ok, result.ok ? '' : `${result.error.code}: ${result.error.message}`);
            assert.strictEqual(result.tree.flavor, flavor);
            assert.strictEqual(result.tree.text, c.query);
            assert.strictEqual(result.tree.sourceName, c.sourceName ?? 'g');
            const canonical = canonicalize(result.tree);
            assert.strictEqual(canonical.text, c.expect.canonical);
            if (c.expect.unchecked !== undefined) {
              assert.deepStrictEqual(canonical.unchecked, c.expect.unchecked);
            } else if (c.expect.status === 'valid') {
              assert.deepStrictEqual(canonical.unchecked, []);
            }
          });
        }
      });
    });
  });

  it('rejects brackets nested more than 256 deep', function () {
    const query = 'g.inject(' + '['.repeat(256) + ']'.repeat(256) + ')';
    const result = readGremlin(query, 'canonical');
    assert.ok(!result.ok);
    assert.strictEqual(result.error.code, 'nesting-too-deep');
    assert.strictEqual(result.error.span.start, 'g.inject('.length + 255);
  });

  it('marks the anonymous root', function () {
    assert.strictEqual(readGremlin('__.out()', 'java').tree.anonymous, true);
    assert.strictEqual(readGremlin('gremlingo.T__.Out()', 'go').tree.anonymous, true);
    assert.strictEqual(readGremlin('g.V()', 'java').tree.anonymous, false);
  });

  it('throws a TypeError when the query is not a string', function () {
    assert.throws(() => readGremlin(undefined, 'java'), TypeError);
    assert.throws(() => readGremlin(42, 'java'), TypeError);
  });

  it('throws a RangeError naming the flavors for an unknown flavor', function () {
    assert.throws(
      () => readGremlin('g.V()', 'ruby'),
      (e) => e instanceof RangeError && /canonical, groovy/.test(e.message),
    );
    assert.throws(() => readGremlin('g.V()', 'toString'), RangeError);
  });

  it('throws a RangeError for a source name the flavor cannot use', function () {
    const bad = [
      ['java', '__'],
      ['go', 'gremlingo'],
      ['python', 'True'],
      ['java', 'null'],
      ['go', 'nil'],
      ['java', ''],
      ['java', 'a.b'],
      ['java', '1g'],
      ['dotnet', '@g'],
      ['python', 'ｇ'],
      ['java', 7],
    ];
    for (const [flavor, sourceName] of bad) {
      assert.throws(() => readGremlin('g.V()', flavor, { sourceName }), RangeError, `${flavor} ${sourceName}`);
    }
  });

  it('marks deprecated Python spellings with their current spelling', function () {
    const result = readGremlin('g.V().hasLabel("a").outE().toList()', 'python');
    assert.ok(result.ok);
    const links = result.tree.root.body.links;
    assert.deepStrictEqual(
      links.map((l) => [l.role, l.canonical, l.deprecated?.current]),
      [
        ['spawn', 'V', undefined],
        ['step', 'hasLabel', 'has_label'],
        ['step', 'outE', 'out_e'],
        ['terminal', 'toList', 'to_list'],
      ],
    );
  });

  it('reads a Python bare call that load_statics shadows as a host call, not the step', function () {
    const result = readGremlin("g.V().local(values('name'))", 'python');
    assert.ok(result.ok);
    const local = result.tree.root.body.links[1];
    assert.strictEqual(local.role, 'step');
    assert.strictEqual(local.args.items[0].role, 'shadowed-step');
    assert.strictEqual(
      readGremlin("g.V().local(__.values('name'))", 'python').tree.root.body.links[1].args.items[0].role,
      'nested-traversal',
    );
  });
});

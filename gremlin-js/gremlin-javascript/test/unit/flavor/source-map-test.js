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
import { FLAVOR_NAMES, canonicalize, readGremlin, toSourceSpan } from '../../../lib/language/flavor/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function fixtures(flavor) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${flavor}.json`), 'utf8'));
}

function read(query, flavor) {
  const result = readGremlin(query, flavor);
  assert.ok(result.ok, result.ok ? '' : `${result.error.code}: ${result.error.message}`);
  return result.tree;
}

/** The source text a canonical range maps to. */
function mapped(query, flavor, start, end) {
  const tree = read(query, flavor);
  const canonical = canonicalize(tree);
  const span = toSourceSpan(tree, canonical, start, end);
  return [span.start, span.end, query.slice(span.start, span.end)];
}

/** Checks that the segments cover the canonical text exactly once and in order, and that each one is well formed. */
function assertTotal(query, canonical) {
  let c = 0;
  for (const s of canonical.map) {
    assert.ok(['copy', 'token', 'synth'].includes(s.kind), `unknown kind ${s.kind}`);
    assert.strictEqual(s.cStart, c, `a segment starts at ${s.cStart}, not where the previous one ends`);
    assert.ok(s.cEnd > s.cStart, 'an empty segment');
    assert.ok(s.sStart >= 0 && s.sStart <= s.sEnd && s.sEnd <= query.length, 'a source span outside the query');
    if (s.kind === 'copy') {
      assert.strictEqual(canonical.text.slice(s.cStart, s.cEnd), query.slice(s.sStart, s.sEnd));
    } else {
      assert.ok(s.sEnd > s.sStart, `a ${s.kind} segment maps to no source text`);
    }
    c = s.cEnd;
  }
  assert.strictEqual(c, canonical.text.length, 'the segments do not reach the end of the text');
}

describe('canonicalize source map', function () {
  FLAVOR_NAMES.forEach((flavor) => {
    it(`covers the canonical text of every ${flavor} fixture in order`, function () {
      fixtures(flavor)
        .filter((c) => c.expect.error === undefined)
        .forEach((c) => {
          const result = readGremlin(c.query, flavor, c.sourceName !== undefined ? { sourceName: c.sourceName } : {});
          assert.ok(result.ok, `${c.query}: ${result.ok ? '' : result.error.message}`);
          assertTotal(c.query, canonicalize(result.tree));
        });
    });
  });

  it('writes respelled tokens and generated text as their own segments', function () {
    const query = 'g.V.out';
    const canonical = canonicalize(read(query, 'groovy'));
    assert.strictEqual(canonical.text, 'g.V().identity()');
    assert.deepStrictEqual(
      canonical.map.map((s) => [s.kind, canonical.text.slice(s.cStart, s.cEnd), query.slice(s.sStart, s.sEnd)]),
      [
        ['copy', 'g', 'g'],
        ['synth', '.V()', '.V'],
        ['synth', '.identity()', '.out'],
      ],
    );
  });
});

describe('toSourceSpan', function () {
  // dotnet g.V().Has("name", "x") reads as g.V().has("name", "x"): "Has" and "," are respelled tokens
  const dotnet = 'g.V().Has("name",   "x")';

  it('maps a range inside a copy segment character for character', function () {
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 2, 3), [2, 3, 'V']);
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 10, 15), [10, 15, '"name']);
  });

  it('maps any part of a respelled token to the whole token', function () {
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 7, 8), [6, 9, 'Has']);
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 16, 17), [16, 17, ',']);
  });

  it('maps any part of generated text to the whole node it stands for', function () {
    // groovy g.V().map{ it }.is() reads as g.V().identity().is()
    const query = 'g.V().map{ it }.is()';
    assert.deepStrictEqual(mapped(query, 'groovy', 6, 9), [5, 15, '.map{ it }']);
  });

  it('maps a range over several segments to the union of their spans', function () {
    // ').has("' spans a copy, a respelled name and a copy
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 4, 11), [4, 11, ').Has("']);
    // '"name", "x"' spans a copy, a respelled comma and a copy
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 10, 21), [10, 23, '"name",   "x"']);
  });

  it('maps an insertion point inside a copy segment exactly', function () {
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 3, 3), [3, 3, '']);
  });

  it('maps an insertion point in a respelled token to the start of the token', function () {
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 7, 7), [6, 6, '']);
  });

  it('maps an insertion point at a segment boundary to the start of the next segment', function () {
    // canonical offset 18 is the '"' after ', ', the source '"' after the spaces
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 18, 18), [20, 20, '']);
    assert.deepStrictEqual(mapped(dotnet, 'dotnet', 16, 16), [16, 16, '']);
  });

  it('maps an insertion point in generated text to the whole node', function () {
    assert.deepStrictEqual(mapped('g.V().map{ it }.is()', 'groovy', 5, 5), [5, 15, '.map{ it }']);
  });

  it('maps the end of the canonical text to the end of the query', function () {
    assert.deepStrictEqual(mapped('g.tx()', 'canonical', 6, 6), [6, 6, '']);
    assert.deepStrictEqual(mapped('g.V().count()  // done', 'java', 13, 13), [13, 13, '']);
  });

  it('maps the end of the canonical text to the last token before the wrapper end', function () {
    const query = '(g.V().has_label("a").count()) ';
    const canonical = canonicalize(read(query, 'python'));
    const end = canonical.text.length;
    assert.deepStrictEqual(mapped(query, 'python', end, end), [29, 29, '']);
    const groovy = 'g.V().count() ;';
    assert.deepStrictEqual(mapped(groovy, 'groovy', 13, 13), [13, 13, '']);
  });

  it('maps through non-BMP characters by UTF-16 offset', function () {
    const query = 'g.V().has("name", "😀").is()';
    const canonical = canonicalize(read(query, 'java'));
    const close = canonical.text.lastIndexOf(')');
    assert.deepStrictEqual(mapped(query, 'java', close, close + 1), [27, 28, ')']);
  });

  it('rejects a tree or a canonical result that is not one', function () {
    const tree = read('g.V()', 'canonical');
    const canonical = canonicalize(tree);
    assert.throws(() => toSourceSpan({}, canonical, 0, 1), TypeError);
    assert.throws(() => toSourceSpan(null, canonical, 0, 1), TypeError);
    assert.throws(() => toSourceSpan(tree, { text: 'g.V()' }, 0, 1), TypeError);
  });

  it('rejects a range outside the canonical text', function () {
    const tree = read('g.V()', 'canonical');
    const canonical = canonicalize(tree);
    assert.throws(() => toSourceSpan(tree, canonical, -1, 1), RangeError);
    assert.throws(() => toSourceSpan(tree, canonical, 3, 2), RangeError);
    assert.throws(() => toSourceSpan(tree, canonical, 0, 6), RangeError);
    assert.throws(() => toSourceSpan(tree, canonical, 0.5, 1), RangeError);
  });
});

describe('reader error positions', function () {
  // Python reads two adjacent strings as one implicit concatenation
  FLAVOR_NAMES.filter((flavor) => flavor !== 'python').forEach((flavor) => {
    it(`reports a missing comma in ${flavor} at the token after it`, function () {
      const query = 'g.V().has("a" "b")';
      const result = readGremlin(query, flavor);
      assert.ok(!result.ok);
      assert.strictEqual(result.error.code, 'unexpected-token');
      assert.strictEqual(query.slice(result.error.span.start, result.error.span.end), '"b"');
    });
  });

  FLAVOR_NAMES.forEach((flavor) => {
    it(`reports an unterminated final call in ${flavor} zero-width at the end`, function () {
      const query = 'g.V().has("a", 1';
      const result = readGremlin(query, flavor);
      assert.ok(!result.ok);
      assert.strictEqual(result.error.code, 'unexpected-token');
      assert.deepStrictEqual(result.error.span, { start: query.length, end: query.length });
    });
  });
});

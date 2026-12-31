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
import { canonicalize, readGremlin } from '../../../lib/language/flavor/index.js';

function read(query, flavor, sourceName) {
  const result = readGremlin(query, flavor, sourceName !== undefined ? { sourceName } : undefined);
  assert.ok(result.ok, result.ok ? '' : `${result.error.code}: ${result.error.message}`);
  return result.tree;
}

/** The unchecked spans of a result as `[reason, start, end, source text]`. */
function uncheckedOf(result, query) {
  return result.unchecked.map((u) => [u.reason, u.span.start, u.span.end, query.slice(u.span.start, u.span.end)]);
}

/**
 * One query per reason, with its canonical text and unchecked list: the stand-in replaces the smallest enclosing
 * construct the grammar accepts there. A step becomes identity(), a spawn V(), and a source method or terminal is
 * dropped; sugar links and indexes become identity() themselves, and Groovy spawn sugar V() or E().
 */
const CASES = [
  ['opaque', 'groovy', 'g.V().map{ it.get() }.count()', 'g.V().identity().count()', [[9, 21, '{ it.get() }']]],
  ['opaque', 'java', 'g.V().map(String::valueOf)', 'g.V().identity()', [[10, 25, 'String::valueOf']]],
  ['opaque', 'java', 'g.withSideEffect("a", x -> x).V()', 'g.V()', [[22, 28, 'x -> x']]],
  ['sugar', 'python', 'g.V().name.to_list()', 'g.V().identity().toList()', [[5, 10, '.name']]],
  ['sugar', 'python', 'g.V().both()[1].to_list()', 'g.V().both().identity().toList()', [[12, 15, '[1]']]],
  ['sugar', 'groovy', 'g.V.out()', 'g.V().out()', [[1, 3, '.V']]],
  ['sugar', 'groovy', 'g.E.count()', 'g.E().count()', [[1, 3, '.E']]],
  [
    'sugar',
    'groovy',
    "g.V().where(outE('knows') & outE('created'))",
    'g.V().identity()',
    [[12, 43, "outE('knows') & outE('created')"]],
  ],
  ['interpolated-string', 'javascript', 'g.V().has("a", `a${x}`)', 'g.V().identity()', [[15, 22, '`a${x}`']]],
  ['interpolated-string', 'python', 'g.V(f"a{x}").out()', 'g.V().out()', [[4, 11, 'f"a{x}"']]],
  ['host-expression', 'python', 'g.V().limit(n + 1).count()', 'g.V().identity().count()', [[12, 17, 'n + 1']]],
  ['host-expression', 'java', 'g.V().next(n + 1)', 'g.V()', [[11, 16, 'n + 1']]],
  ['host-variable', 'java', 'g.V(g).out()', 'g.V().out()', [[4, 5, 'g']]],
  ['host-variable', 'java', 'g.V(__).out()', 'g.V().out()', [[4, 6, '__']]],
  ['host-variable', 'go', 'g.V(𐐨).Count()', 'g.V().count()', [[4, 6, '𐐨']]],
  ['host-variable', 'java', 'g.V().where(out(g))', 'g.V().where(identity())', [[16, 17, 'g']]],
  ['host-variable', 'groovy', 'g.V().has("a", [g, 1]).out()', 'g.V().identity().out()', [[16, 17, 'g']]],
  ['host-spread', 'go', 'g.V(ids...).Count()', 'g.V().count()', [[4, 10, 'ids...']]],
  ['host-spread', 'python', 'g.V().to_list(*a)', 'g.V()', [[14, 16, '*a']]],
  ['unsigned-number', 'dotnet', 'g.V().Has("a", 5u)', 'g.V().identity()', [[15, 17, '5u']]],
  ['host-terminal', 'java', 'g.V().promise(t -> t.toList())', 'g.V()', [[5, 30, '.promise(t -> t.toList())']]],
  ['host-terminal', 'python', 'g.V().next_traverser()', 'g.V()', [[5, 22, '.next_traverser()']]],
  ['host-source-method', 'java', 'g.withComputer().V().count()', 'g.V().count()', [[1, 16, '.withComputer()']]],
  ['string-escape', 'groovy', 'g.V().has("a", "\\uu0041").out()', 'g.V().identity().out()', [[15, 24, '"\\uu0041"']]],
  ['string-form', 'python', 'g.inject(b"abc").count()', 'g.V().count()', [[9, 15, 'b"abc"']]],
];

const REASONS = [
  'opaque',
  'sugar',
  'interpolated-string',
  'host-expression',
  'host-variable',
  'host-spread',
  'unsigned-number',
  'host-terminal',
  'host-source-method',
  'string-escape',
  'string-form',
];

describe('canonicalize stand-ins', function () {
  it('has a case for every unchecked reason', function () {
    assert.deepStrictEqual([...new Set(CASES.map(([reason]) => reason))].sort(), [...REASONS].sort());
  });

  for (const [reason, flavor, query, text, spans] of CASES) {
    it(`writes the ${flavor} ${query} as ${text} with ${reason}`, function () {
      const result = canonicalize(read(query, flavor));
      assert.strictEqual(result.text, text);
      assert.deepStrictEqual(
        uncheckedOf(result, query),
        spans.map((s) => [reason, ...s]),
      );
    });
  }

  describe('host variables', function () {
    it('copies a variable the grammar can take', function () {
      const result = canonicalize(read('g.V(x).has("a", y)', 'java'));
      assert.strictEqual(result.text, 'g.V(x).has("a", y)');
      assert.deepStrictEqual(result.unchecked, []);
    });

    it('copies a variable that lexes as a grammar keyword, which only the parser can judge', function () {
      const result = canonicalize(read('g.V(ids)', 'java'));
      assert.strictEqual(result.text, 'g.V(ids)');
      assert.deepStrictEqual(result.unchecked, []);
    });

    it('replaces a variable named g with another source name', function () {
      const query = 'x.V(g).out()';
      const result = canonicalize(read(query, 'java', 'x'));
      assert.strictEqual(result.text, 'g.V().out()');
      assert.deepStrictEqual(uncheckedOf(result, query), [['host-variable', 4, 5, 'g']]);
    });

    it('copies the variables of canonical Gremlin as written', function () {
      const result = canonicalize(read('g.V(ids).out(x)', 'canonical'));
      assert.strictEqual(result.text, 'g.V(ids).out(x)');
      assert.deepStrictEqual(result.unchecked, []);
    });

    it('gives the enclosing construct of each variable in options.standIn its stand-in', function () {
      const query = 'g.V(1).out(x).inject(y).count()';
      const tree = read(query, 'groovy');
      const first = canonicalize(tree);
      assert.strictEqual(first.text, 'g.V(1).out(x).inject(y).count()');
      assert.deepStrictEqual(
        first.variables.map((v) => v.node.token.text),
        ['x', 'y'],
      );
      const x = first.variables[0].node;
      const once = canonicalize(tree, { standIn: new Set([x]) });
      assert.strictEqual(once.text, 'g.V(1).identity().inject(y).count()');
      assert.deepStrictEqual(uncheckedOf(once, query), [['host-variable', 11, 12, 'x']]);
      assert.deepStrictEqual(
        once.variables.map((v) => v.node.token.text),
        ['y'],
      );
      const twice = canonicalize(tree, { standIn: new Set(first.variables.map((v) => v.node)) });
      assert.strictEqual(twice.text, 'g.V(1).identity().identity().count()');
      assert.deepStrictEqual(uncheckedOf(twice, query), [
        ['host-variable', 11, 12, 'x'],
        ['host-variable', 21, 22, 'y'],
      ]);
    });

    it('gives a spawn holding a variable in options.standIn the stand-in V()', function () {
      const query = 'g.V(ids).out()';
      const tree = read(query, 'python');
      const ids = canonicalize(tree).variables[0].node;
      const result = canonicalize(tree, { standIn: new Set([ids]) });
      assert.strictEqual(result.text, 'g.V().out()');
      assert.deepStrictEqual(uncheckedOf(result, query), [['host-variable', 4, 7, 'ids']]);
    });

    it('drops a source method holding a variable in options.standIn', function () {
      const query = 'g.with_bulk(b).V()';
      const tree = read(query, 'python');
      const b = canonicalize(tree).variables[0].node;
      const result = canonicalize(tree, { standIn: new Set([b]) });
      assert.strictEqual(result.text, 'g.V()');
      assert.deepStrictEqual(uncheckedOf(result, query), [['host-variable', 12, 13, 'b']]);
    });

    it('rejects an options.standIn node that is not a variable of the tree', function () {
      const tree = read('g.V(x)', 'java');
      const other = canonicalize(read('g.V(x)', 'java')).variables[0].node;
      assert.throws(() => canonicalize(tree, { standIn: new Set([other]) }), TypeError);
      const source = tree.root.body.head;
      assert.throws(() => canonicalize(tree, { standIn: new Set([source]) }), TypeError);
    });
  });
});

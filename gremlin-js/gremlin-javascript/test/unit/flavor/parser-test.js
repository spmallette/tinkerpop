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
import { lex } from '../../../lib/language/flavor/lexer.js';
import { parse } from '../../../lib/language/flavor/parser.js';
import { FLAVOR_SPECS } from '../../../lib/language/flavor/spec/index.js';

function lexemes(text, flavor) {
  const result = lex(text, FLAVOR_SPECS[flavor]);
  assert.ok(result.ok, `${flavor} ${JSON.stringify(text)} should lex: ${result.ok ? '' : result.error.message}`);
  return result.lexemes;
}

function tokensOf(node) {
  const out = [];
  const walk = (c) => {
    if ('kind' in c) c.children.forEach(walk);
    else out.push(c);
  };
  walk(node);
  return out;
}

/** Parses a query that must read, and checks that the tree holds every token once and in order. */
function read(text, flavor, options) {
  const all = lexemes(text, flavor);
  const result = parse(text, all, FLAVOR_SPECS[flavor], options);
  assert.ok(result.ok, `${flavor} ${JSON.stringify(text)} should parse: ${result.ok ? '' : result.error.message}`);
  const tokens = tokensOf(result.root);
  assert.strictEqual(tokens.length, all.length, 'every token is in the tree once');
  tokens.forEach((t, i) => assert.strictEqual(t, all[i].token, `token ${i} is in source order`));
  const printed = tokens.map((t) => [...t.leading, t, ...t.trailing].map((x) => x.text).join('')).join('');
  assert.strictEqual(printed, text);
  return result;
}

function parseError(text, flavor, options) {
  const result = parse(text, lexemes(text, flavor), FLAVOR_SPECS[flavor], options);
  assert.ok(!result.ok, `${flavor} ${JSON.stringify(text)} should not parse`);
  return result.error;
}

function assertError(text, flavor, code, start, end) {
  const error = parseError(text, flavor);
  assert.strictEqual(error.code, code, `${flavor} ${JSON.stringify(text)}: ${error.message}`);
  assert.strictEqual(error.span.start, start, `${flavor} ${JSON.stringify(text)} start`);
  if (end !== undefined) assert.strictEqual(error.span.end, end, `${flavor} ${JSON.stringify(text)} end`);
  return error;
}

/** Every node of a tree, depth first. */
function nodesOf(node) {
  const out = [];
  const walk = (c) => {
    if (!('kind' in c)) return;
    out.push(c);
    c.children.forEach(walk);
  };
  walk(node);
  return out;
}

function slice(text, node) {
  return text.slice(node.span.start, node.span.end);
}

function opaques(text, flavor, kind) {
  return nodesOf(read(text, flavor).root)
    .filter((n) => n.kind === 'Opaque' && (kind === undefined || n.opaque === kind))
    .map((n) => slice(text, n));
}

/** The arguments of the last link of the query body. */
function lastArgs(root) {
  const links = root.body.links;
  return links[links.length - 1].args.items;
}

describe('parse', function () {
  describe('syntax errors', function () {
    const rows = [
      ['python', 'g.V() // c', 'unexpected-operator', 6, 8],
      ['canonical', '', 'empty-query', 0, 0],
      ['java', '   \n  ', 'empty-query', 0, 0],
      ['java', 'x = g.V()', 'unexpected-token', 0, 1],
      ['groovy', 'def t = g.V(); t.next()', 'unexpected-token', 0, 3],
      ['go', 'x := g.V()', 'unexpected-token', 0, 1],
      ['java', 'g.V().out())', 'unexpected-token', 11, 12],
      ['groovy', 'g.V()::foo', 'unexpected-token', 5, 7],
      ['go', 'g.V(ids..., 1)', 'unexpected-token', 10, 11],
      ['java', 'g.V().has("a" "b")', 'unexpected-token', 14, 17],
      ['java', 'g.V().has("a", 1', 'unexpected-token', 16, 16],
      ['groovy', 'g.V().map{ it ', 'unbalanced-bracket', 9, 10],
      ['java', 'g.V().map(t -> t.get(', 'unbalanced-bracket', 20, 21],
      ['java', 'x.out()', 'not-a-query', 0, 1],
      ['java', '""', 'not-a-query', 0, 2],
      ['canonical', '"".count()', 'unexpected-token', 2, 3],
      ['java', 'g.V(); g.E()', 'second-query', 7, 8],
      ['python', 'g.V(); g.E()', 'second-query', 5, 6],
      ['groovy', 'g.V()\ng.E()', 'second-query', 6, 7],
      ['java', 'g.V().promise(t -> t.toList()).join()', 'host-code-after-terminal', 30, 37],
      ['java', 'g.V().toList().count()', 'host-code-after-terminal', 14, 22],
      ['python', 'g.V().promise().next()', 'host-code-after-terminal', 15, 22],
      ['go', 'g.V().GetResultSet().Next()', 'host-code-after-terminal', 20, 27],
      ['python', '__.out() & __.in_()', 'unsupported-expression', 0, 10],
      ['python', 'g.V().where(a & b)', 'unsupported-expression', 12, 15],
      ['groovy', 'g.V()[1, 2]', 'unsupported-expression', 5, 11],
      ['go', 'g.V().Out()\n.In()', 'line-break-ends-statement', 12, 13],
      ['java', 'g.V()[0]', 'sugar-not-in-flavor', 5, 8],
      ['canonical', 'g.V()[0]', 'sugar-not-in-flavor', 5, 8],
      ['canonical', 'g.V().limit(1 + 1)', 'not-gremlin', 12, 13],
    ];
    for (const [flavor, text, code, start, end] of rows) {
      it(`${flavor} ${JSON.stringify(text)} is ${code} at ${start}`, function () {
        const error = assertError(text, flavor, code, start, end);
        assert.strictEqual(error.line, 1 + (text.slice(0, start).match(/\n/g) ?? []).length);
      });
    }

    it('reports nesting deeper than 256 at the bracket that exceeds it', function () {
      const ok = `g.inject(${'['.repeat(255)}${']'.repeat(255)})`;
      read(ok, 'canonical');
      const deep = `g.inject(${'['.repeat(256)}${']'.repeat(256)})`;
      assertError(deep, 'canonical', 'nesting-too-deep', 'g.inject('.length + 255, 'g.inject('.length + 256);
      const unary = `g.V().has("a", ${'!'.repeat(300)}x)`;
      assert.strictEqual(parseError(unary, 'java').code, 'nesting-too-deep');
    });
  });

  describe('query forms', function () {
    it('reads the source alone, source methods, tx and anonymous roots', function () {
      assert.strictEqual(read('g', 'groovy').root.body.kind, 'Name');
      assert.strictEqual(read('g', 'groovy').root.body.role, 'source');
      read('g.withSack(1).withBulk(false)', 'java');
      read('g.tx().commit()', 'java');
      for (const [flavor, text] of [
        ['java', '__.out().in()'],
        ['python', '__.out()'],
        ['go', '__.Out().In()'],
      ]) {
        const result = read(text, flavor);
        assert.ok(result.anonymous, text);
        assert.strictEqual(result.root.body.head.role, 'anonymous-root');
      }
      const go = read('gremlingo.T__.Out().In()', 'go');
      assert.ok(go.anonymous);
      assert.strictEqual(go.root.body.head.role, 'package');
      assert.strictEqual(go.root.body.links[0].role, 'anonymous-root');
      assert.ok(!read('g.V()', 'go').anonymous);
    });

    it('reads the configured source name only', function () {
      read('x.V(x).out()', 'java', { sourceName: 'x' });
      assert.strictEqual(parseError('g.V()', 'java', { sourceName: 'x' }).code, 'not-a-query');
    });

    it("reads canonical Gremlin's empty query", function () {
      for (const text of ['""', "''", '"".toString()']) {
        const { root } = read(text, 'canonical');
        assert.ok(root.body.kind === 'Literal' || root.body.head.kind === 'Literal', text);
      }
    });

    it('marks terminals, host terminals and toString on the query', function () {
      const roles = (text, flavor) => read(text, flavor).root.body.links.map((l) => l.role);
      assert.deepStrictEqual(roles('g.V().toList().toString()', 'java'), ['step', 'terminal', 'to-string']);
      assert.deepStrictEqual(roles('g.V().to_list()', 'python'), ['step', 'terminal']);
      assert.deepStrictEqual(roles('g.V().toList()', 'python'), ['step', 'terminal']);
      assert.deepStrictEqual(roles('g.V().NextN(2)', 'go'), ['step', 'terminal']);
      assert.deepStrictEqual(roles('g.V().Next()', 'go'), ['step', 'terminal']);
      assert.deepStrictEqual(roles('g.V().Next(2)', 'go'), ['step', 'step']);
      assert.deepStrictEqual(roles('g.V().promise{ it.toList() }', 'groovy'), ['step', 'host-terminal']);
      assert.deepStrictEqual(roles('g.V().next_traverser()', 'python'), ['step', 'host-terminal']);
      assert.deepStrictEqual(roles('g.V().NextTraverser()', 'dotnet'), ['step', 'host-terminal']);
      assert.deepStrictEqual(roles('g.V().ToString()', 'dotnet'), ['step', 'to-string']);
    });

    it('reads discard() as a step that steps may follow', function () {
      read('g.V().discard().count()', 'java');
    });

    it('reads the wrappers of each flavor', function () {
      const js = read('await g.V().toList();', 'javascript').root;
      assert.deepStrictEqual(
        js.prefix.map((w) => w.wrapper),
        ['await'],
      );
      assert.deepStrictEqual(
        js.suffix.map((w) => w.wrapper),
        ['semicolon'],
      );
      const cs = read('await gtx.AddV("person").Property("name", "jorge").Promise(t => t.Iterate());', 'dotnet', {
        sourceName: 'gtx',
      }).root;
      assert.strictEqual(cs.body.links[cs.body.links.length - 1].role, 'host-terminal');
      const py = read('(g.V()\n  .out())', 'python').root;
      assert.deepStrictEqual(
        py.prefix.map((w) => w.wrapper),
        ['open-paren'],
      );
      assert.deepStrictEqual(
        py.suffix.map((w) => w.wrapper),
        ['close-paren'],
      );
      read('g.V();', 'groovy');
      assertError('g.V();', 'go', 'unexpected-token', 5, 6);
    });
  });

  describe('host line rules', function () {
    it('python: a break outside brackets ends the statement', function () {
      assertError('g.V()\n  .out()', 'python', 'line-break-ends-statement', 8, 9);
      read('(g.V()\n  .out())', 'python');
      read('g.V() \\\n  .out()', 'python');
      read('g.V().has(\n  "a",\n  1)', 'python');
      assertError('g.V()\ng.E()', 'python', 'line-break-ends-statement', 6, 7);
    });

    it('go: a break after an identifier, literal or closing bracket ends the statement', function () {
      assertError('g.V().Out()\n  .In()', 'go', 'line-break-ends-statement', 14, 15);
      read('g.V().Out().\n  In()', 'go');
      read('g.V().Has(\n  "a",\n  1,\n)', 'go');
      assertError('g.V().Has(\n  "a",\n  1\n)', 'go', 'line-break-ends-statement', 22, 23);
      assertError('g.V().Has("age", gremlingo.P.Gt(x\n * 2))', 'go', 'line-break-ends-statement', 35, 36);
      assertError('g.V() /* a\nb */.Out()', 'go', 'line-break-ends-statement', 15, 16);
      read('g.V() /* a */.Out()', 'go');
      read('g.V(). // c\n  Out()', 'go');
    });

    it('groovy: a break between a name and ( or { ends the statement', function () {
      assertError('g.V().out\n("x")', 'groovy', 'line-break-ends-statement', 10, 11);
      assertError('g.V().map\n{ it }', 'groovy', 'line-break-ends-statement', 10, 11);
      read('g.V()\n  .out()\n  .in()', 'groovy');
    });

    it('java, javascript, dotnet and canonical have no line rule', function () {
      read('g.V()\n  .out()', 'java');
      read('g.V()\n  .out\n  ()', 'javascript');
      read('g.V()\n  .Out()', 'dotnet');
      read('g.V()\n  .out()', 'canonical');
    });
  });

  describe('operator expressions in an argument', function () {
    const cases = [
      ['python', 'g.V().limit(n + 1)', ['n + 1']],
      ['python', 'g.V().limit(n // 2)', ['n // 2']],
      ['python', 'g.V().limit(n-1)', ['n-1']],
      ['python', 'g.V().has("a", x if y else z)', ['x if y else z']],
      ['python', 'g.V().has("a", not x)', ['not x']],
      ['java', 'g.V().has("a", x + "b")', ['x + "b"']],
      ['java', 'g.V().has("a", (x + 1) * 2, 3)', ['(x + 1) * 2']],
      ['groovy', "g.V().has('a', x ? 1 : 2)", ['x ? 1 : 2']],
      ['groovy', "g.V().has('a', x ?: 2)", ['x ?: 2']],
      ['go', 'g.V().Has("age", gremlingo.P.Gt(x * 2))', ['x * 2']],
      ['javascript', 'g.V().has("a", x ?? y)', ['x ?? y']],
      ['javascript', 'g.V().has("a", f(1, 2) > g[0])', ['f(1, 2) > g[0]']],
      ['dotnet', 'g.V().Has("a", x == 1)', ['x == 1']],
      ['groovy', 'g.inject([a: x - 1, b: 2])', ['x - 1']],
      ['python', 'g.V().has("a", {"k": n + 1})', ['n + 1']],
    ];
    for (const [flavor, text, expected] of cases) {
      it(`${flavor} ${text}`, function () {
        assert.deepStrictEqual(opaques(text, flavor, 'operator-expression'), expected);
      });
    }

    it('reads a sign in prefix position as part of a number', function () {
      for (const [text, items] of [
        ['g.V().limit(-1)', ['-1']],
        ['g.V().range(0,-1)', ['0', '-1']],
        ['g.V().range(0, +1)', ['0', '+1']],
      ]) {
        const result = read(text, 'javascript');
        assert.deepStrictEqual(opaques(text, 'javascript'), []);
        const args = lastArgs(result.root);
        assert.deepStrictEqual(
          args.map((a) => slice(text, a)),
          items,
        );
        assert.strictEqual(args[args.length - 1].kind, 'Literal');
        assert.ok(args[args.length - 1].sign);
      }
      const unary = lastArgs(read('g.V().has("a", -x)', 'java').root)[1];
      assert.strictEqual(unary.kind, 'Unary');
      const cast = lastArgs(read('g.V().has("a", (sbyte) -1)', 'dotnet').root)[1];
      assert.strictEqual(cast.kind, 'Cast');
    });

    it('rejects a host operator outside an argument element', function () {
      assertError('g.V() // c', 'python', 'unexpected-operator', 6, 8);
      assertError('g.V() + 1', 'java', 'unexpected-operator', 6, 7);
    });
  });

  describe('opaque bodies', function () {
    it('closures end at their balanced brace, past brackets inside strings', function () {
      assert.deepStrictEqual(opaques('g.V().map{ it.get().value(")}") }.count()', 'groovy', 'closure'), [
        '{ it.get().value(")}") }',
      ]);
      assert.deepStrictEqual(opaques('g.V().branch({ it.get().label() })', 'groovy', 'closure'), [
        '{ it.get().label() }',
      ]);
      const bare = read('g.V().where(map{ it }).count()', 'groovy').root;
      const call = lastArgs({ body: { links: [bare.body.links[1]] } })[0];
      assert.strictEqual(call.kind, 'BareCall');
      assert.strictEqual(call.closure.opaque, 'closure');
    });

    it('lambdas end at the next comma or closing bracket at their depth', function () {
      assert.deepStrictEqual(opaques('g.V().map(t -> t.get().value("a)"), 1).count()', 'java', 'lambda'), [
        't -> t.get().value("a)")',
      ]);
      assert.deepStrictEqual(opaques('g.V().map((a, b) -> { return a; })', 'java', 'lambda'), [
        '(a, b) -> { return a; }',
      ]);
      assert.deepStrictEqual(opaques('g.V().map(x => x * 2).next()', 'javascript', 'lambda'), ['x => x * 2']);
      assert.deepStrictEqual(opaques('g.V().Promise(t => t.Iterate())', 'dotnet', 'lambda'), ['t => t.Iterate()']);
      assert.deepStrictEqual(opaques('g.V().map(lambda x, y: x + y, 2)', 'python', 'lambda'), ['lambda x, y: x + y']);
      assert.deepStrictEqual(opaques('g.V().map(lambda: ("it.get()", "gremlin-groovy"))', 'python', 'lambda'), [
        'lambda: ("it.get()", "gremlin-groovy")',
      ]);
    });

    it('method references and pointers are one opaque node from the receiver', function () {
      assert.deepStrictEqual(opaques('g.V().map(String::valueOf)', 'java', 'method-reference'), ['String::valueOf']);
      assert.deepStrictEqual(opaques('g.V().map(String::valueOf)', 'groovy', 'method-reference'), ['String::valueOf']);
      assert.deepStrictEqual(
        opaques("g.V().hasLabel('person').sideEffect(System.out.&println)", 'groovy', 'method-reference'),
        ['System.out.&println'],
      );
      assertError('g.V().map(String::valueOf)', 'python', 'unexpected-token', 17, 18);
      assertError('g.V().map(String::valueOf)', 'javascript', 'unexpected-token', 17, 18);
    });

    it('type arguments and witnesses are opaque', function () {
      assert.deepStrictEqual(opaques('g.V().<Integer>values("age")', 'java', 'type-witness'), ['<Integer>']);
      assert.deepStrictEqual(opaques('g.V().Values<IDictionary<string, object>>("age")', 'dotnet', 'type-arguments'), [
        '<IDictionary<string, object>>',
      ]);
      assert.deepStrictEqual(opaques('g.V().values<string>("a")', 'javascript', 'type-arguments'), ['<string>']);
      assertError('g.V().<Integer values("a")', 'java', 'unbalanced-bracket', 6, 7);
    });

    it('java initializers are read when they hold only add and put, otherwise kept opaque', function () {
      const init = nodesOf(read('g.inject(new ArrayList<Object>() {{ add(1); add("a"); }})', 'java').root).find(
        (n) => n.kind === 'Initializer',
      );
      assert.deepStrictEqual(
        init.calls.map((c) => c.name.text),
        ['add', 'add'],
      );
      assert.deepStrictEqual(
        opaques('g.inject(new ArrayList<Object>() {{ addAll(x); }})', 'java', 'java-initializer'),
        ['{{ addAll(x); }}'],
      );
    });
  });

  describe('spreads', function () {
    const reads = [
      ['go', 'g.V(ids...)', 'suffix'],
      ['go', 'g.V().Has("a", gremlingo.P.Within(vals...,))', 'suffix'],
      ['python', 'g.V(*ids)', 'prefix'],
      ['groovy', 'g.V(*ids)', 'prefix'],
      ['javascript', 'g.V(...ids)', 'prefix'],
    ];
    for (const [flavor, text, position] of reads) {
      it(`${flavor} ${text} reads a spread`, function () {
        const spread = nodesOf(read(text, flavor).root).find((n) => n.kind === 'Spread');
        assert.ok(spread);
        assert.strictEqual(spread.position, position);
        assert.strictEqual(spread.operand.token.text, text.includes('vals') ? 'vals' : 'ids');
      });
    }
    const errors = [
      ['go', 'g.V(ids..., 1)', 10],
      ['java', 'g.V(*ids)', 4],
      ['python', 'g.V(**kw)', 4],
      ['python', 'g.inject([*a])', 10],
      ['javascript', 'g.inject([...a])', 10],
    ];
    for (const [flavor, text, start] of errors) {
      it(`${flavor} ${text} is unexpected-token`, function () {
        assertError(text, flavor, 'unexpected-token', start);
      });
    }
  });

  describe('trees', function () {
    it('reads collections, keyed elements, new, casts and coercions', function () {
      const kinds = (text, flavor) =>
        lastArgs(read(text, flavor).root).map((a) =>
          a.kind === 'Collection' ? `${a.collection}/${a.syntax}` : a.kind,
        );
      assert.deepStrictEqual(kinds('g.inject([a:1, (T.id):2], [1, 2] as Set, [:])', 'groovy'), [
        'map/bracket',
        'Coercion',
        'map/bracket',
      ]);
      assert.deepStrictEqual(kinds('g.inject({1, 2}, [1], [a: 1], {})', 'canonical'), [
        'set/brace',
        'list/bracket',
        'map/bracket',
        'set/brace',
      ]);
      assert.deepStrictEqual(kinds('g.inject({1, 2}, {}, {"k": 1}, [1])', 'python'), [
        'set/brace',
        'map/brace',
        'map/brace',
        'list/bracket',
      ]);
      assert.deepStrictEqual(kinds('g.inject({a: 1}, new Map([[1, 2]]))', 'javascript'), ['object/brace', 'New']);
      assert.deepStrictEqual(
        kinds('g.Inject([]interface{}{1, "a"}, map[interface{}]interface{}{"k": 1}, gremlingo.SConfig{Key: 1})', 'go'),
        ['list/go-composite', 'map/go-composite', 'object/go-composite'],
      );
      assert.deepStrictEqual(kinds('g.inject((String) null, (byte)1)', 'groovy'), ['Cast', 'Cast']);
      const dictionary = lastArgs(
        read('g.Inject(new Dictionary<object, object> { {"k", 1}, {"j", 2}, })', 'dotnet').root,
      )[0];
      assert.strictEqual(dictionary.kind, 'New');
      assert.strictEqual(dictionary.type.text, 'Dictionary<object,object>');
      assert.strictEqual(dictionary.initializer.kind, 'Braces');
      assert.deepStrictEqual(
        dictionary.initializer.items.map((i) => i.kind),
        ['Braces', 'Braces'],
      );
      assert.ok(dictionary.initializer.trailingComma);
      const strategy = lastArgs(
        read('g.withStrategies(new SubgraphStrategy(vertices: __.hasLabel("person")))', 'canonical').root,
      )[0];
      assert.strictEqual(strategy.args.items[0].kind, 'Keyed');
      const python = lastArgs(read('g.with_strategies(SubgraphStrategy(vertices=__.has_label("p")))', 'python').root);
      assert.strictEqual(python[0].kind, 'BareCall');
      assert.strictEqual(python[0].args.items[0].separator.text, '=');
    });

    it('reads python implicit string concatenation as one literal', function () {
      const literal = lastArgs(read("g.V().has('a' 'b' \"c\")", 'python').root)[0];
      assert.strictEqual(literal.kind, 'Literal');
      assert.deepStrictEqual(
        literal.continued.map((t) => t.text),
        ["'b'", '"c"'],
      );
      assert.strictEqual(literal.undecoded, 'string-form');
    });

    it('reads indexes only where the flavor has them', function () {
      const forms = (text, flavor) =>
        nodesOf(read(text, flavor).root)
          .filter((n) => n.kind === 'Index')
          .map((n) => n.form);
      assert.deepStrictEqual(forms('g.V[0..2]', 'groovy'), ['range']);
      assert.deepStrictEqual(forms('g.V[0..<2]', 'groovy'), ['range']);
      assert.deepStrictEqual(forms('g.V[2]', 'groovy'), ['element']);
      assert.deepStrictEqual(forms('g.V().both()[1:3].to_list()', 'python'), ['slice']);
      assert.deepStrictEqual(forms('g.V().both()[1].to_list()', 'python'), ['element']);
      const slice = nodesOf(read('g.V()[::2]', 'python').root).find((n) => n.kind === 'Index');
      assert.strictEqual(slice.colons.length, 2);
      assert.strictEqual(slice.start, undefined);
      assert.strictEqual(slice.stop, undefined);
      assert.strictEqual(slice.step.token.text, '2');
      assertError('g.V()[0]', 'javascript', 'sugar-not-in-flavor', 5, 8);
      assertError('g.V()[0]', 'go', 'sugar-not-in-flavor', 5, 8);
    });

    it('reads groovy sugar shapes and traversal operators', function () {
      read('g.V.outE.weight', 'groovy');
      read('g.V().age()', 'groovy');
      const sugar = nodesOf(read("g.V().where(outE('knows') & outE('created'))", 'groovy').root).find(
        (n) => n.kind === 'SugarOperator',
      );
      assert.strictEqual(sugar.op, '&');
      read('__.name.age', 'python');
    });

    it('keeps each argument list separator, trailing comma and empty list', function () {
      const args = read('g.V().has("a", 1,)', 'go').root.body.links[1].args;
      assert.strictEqual(args.items.length, 2);
      assert.strictEqual(args.separators.length, 1);
      assert.ok(args.trailingComma);
      assert.strictEqual(read('g.V()', 'go').root.body.links[0].args.items.length, 0);
      assertError('g.V(,)', 'java', 'unexpected-token', 4, 5);
    });
  });
});

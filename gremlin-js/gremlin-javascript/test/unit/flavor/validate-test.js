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
import { readGremlin } from '../../../lib/language/flavor/index.js';
import { GremlinCheckError, validateGremlin } from '../../../lib/language/index.js';
import { setParseForTests } from '../../../lib/language/validateGremlin.js';

function read(query, flavor, options) {
  const result = readGremlin(query, flavor, options);
  assert.ok(result.ok, result.ok ? '' : `${result.error.code}: ${result.error.message}`);
  return result.tree;
}

function validate(query, flavor, options) {
  return validateGremlin(read(query, flavor, options));
}

/** The unchecked spans of a result as `[reason, source text]` pairs. */
function unchecked(query, result) {
  return result.unchecked.map((u) => [u.reason, query.slice(u.span.start, u.span.end)]);
}

describe('validateGremlin', () => {
  describe('status', () => {
    it('is valid when the parse succeeds and nothing is unchecked', () => {
      const result = validate('g.V().has("name", "marko").out("knows")', 'java');
      assert.deepStrictEqual(result, { status: 'valid', errors: [], unchecked: [] });
    });

    it('is valid for an anonymous traversal, parsed to the end of the input', () => {
      assert.strictEqual(validate('__.out().in()', 'java').status, 'valid');
      assert.strictEqual(validate('gremlingo.T__.Out().In()', 'go').status, 'valid');
    });

    it('is partial when the parse succeeds but something is unchecked', () => {
      const query = 'g.V().map(x -> x.get()).count()';
      const result = validate(query, 'java');
      assert.strictEqual(result.status, 'partial');
      assert.deepStrictEqual(result.errors, []);
      assert.deepStrictEqual(unchecked(query, result), [['opaque', 'x -> x.get()']]);
    });

    it('is invalid with positioned errors when the grammar rejects the text', () => {
      const query = 'g.V().out().is()';
      const result = validate(query, 'java');
      assert.strictEqual(result.status, 'invalid');
      assert.strictEqual(result.errors.length, 1);
      const [error] = result.errors;
      assert.strictEqual(error.code, 'gremlin-syntax');
      assert.deepStrictEqual(error.span, { start: 15, end: 16 });
      assert.strictEqual(error.line, 1);
      assert.strictEqual(error.column, 16);
      assert.match(error.message, /^Gremlin does not accept `\)` here/);
    });

    it('reports java __.out().is() as invalid at the )', () => {
      const query = '__.out().is()';
      const result = validate(query, 'java');
      assert.strictEqual(result.status, 'invalid');
      assert.deepStrictEqual(result.errors[0].span, { start: 12, end: 13 });
      assert.strictEqual(result.errors[0].message, "Gremlin does not accept `)` here; expected one of: 'is'");
    });

    for (const [flavor, query, text] of [
      ['java', 'g.V(ids)', 'ids'],
      ['groovy', 'g.V(ids)', 'ids'],
      ['groovy', 'g.io(someInputFile).read()', 'someInputFile'],
      ['groovy', 'g.V().to(v2)', 'v2'],
      ['java', 'g.inject(x, 2).toList()', 'x'],
      ['python', 'g.V().has_key(k).out()', 'k'],
      ['java', 'g.V(g).out()', 'g'],
      ['groovy', 'g.V(in)', 'in'],
      ['python', 'g.V(match, type)', 'match'],
    ]) {
      it(`gives ${flavor} ${query} a host-variable stand-in instead of an error`, () => {
        const result = validate(query, flavor);
        assert.strictEqual(result.status, 'partial');
        assert.deepStrictEqual(result.errors, []);
        assert.deepStrictEqual(unchecked(query, result), [['host-variable', text]]);
      });
    }

    for (const [query, reason, start, end] of [
      ["g.V().local(values('name'))", 'host-expression', 12, 26],
      ['g.inject(uuid.uuid4())', 'host-expression', 9, 21],
      ['g.V(*ids).out()', 'host-spread', 4, 8],
    ]) {
      it(`is partial for python ${query} with one ${reason} item`, () => {
        const result = validate(query, 'python');
        assert.strictEqual(result.status, 'partial');
        assert.deepStrictEqual(result.errors, []);
        assert.deepStrictEqual(result.unchecked, [{ span: { start, end }, reason }]);
      });
    }

    it('keeps keywords the grammar accepts as short forms valid', () => {
      assert.strictEqual(validate('g.V().select(values).by("x", desc).sack(sum)', 'groovy').status, 'valid');
    });

    it('copies a variable that is no grammar keyword', () => {
      assert.strictEqual(validate('g.V().has("a", type)', 'python').status, 'valid');
      assert.strictEqual(validate('g.V(x).has("a", y).limit(n)', 'java').status, 'valid');
    });

    for (const [query, text, start] of [
      ['g.V(ids)', 'ids', 4],
      ['g.inject(x)', 'x', 9],
    ]) {
      it(`reports canonical ${query} as invalid at the variable`, () => {
        const result = validate(query, 'canonical');
        assert.strictEqual(result.status, 'invalid');
        assert.deepStrictEqual(result.errors[0].span, { start, end: start + text.length });
        assert.match(result.errors[0].message, new RegExp(`^Gremlin does not accept \`${text}\` here`));
      });
    }

    describe('when the check itself fails', () => {
      afterEach(() => setParseForTests());

      it('throws GremlinCheckError when the parser throws', () => {
        const failure = new Error('parser failed');
        setParseForTests(() => {
          throw failure;
        });
        assert.throws(
          () => validate('g.V().out()', 'java'),
          (e) => e instanceof GremlinCheckError && e.cause === failure && e.canonicalText === 'g.V().out()',
        );
      });

      it('throws GremlinCheckError when the canonical text has a lexer error', () => {
        const lexerError = {
          source: 'lexer',
          line: 1,
          column: 4,
          offset: 4,
          text: '#',
          message: "token recognition error at: '#'",
          expected: [],
          reported: true,
        };
        setParseForTests(() => ({ tree: null, errors: [lexerError], tokens: [], tokenTypes: {}, ruleNames: [] }));
        assert.throws(
          () => validate('g.V().out()', 'java'),
          (e) => e instanceof GremlinCheckError && e.cause === lexerError && e.canonicalText === 'g.V().out()',
        );
      });

      it('parses with the real parser again once restored', () => {
        setParseForTests(() => {
          throw new Error('parser failed');
        });
        setParseForTests();
        assert.strictEqual(validate('g.V().out()', 'java').status, 'valid');
      });
    });
  });

  describe('positions', () => {
    for (const [name, flavor, query, start, end] of [
      ['right after property sugar', 'python', 'g.V().name.is_()', 15, 16],
      ['right after slice sugar', 'python', 'g.V().name[1:3].is_()', 20, 21],
      ['at the end of the input', 'canonical', 'g.tx()', 6, 6],
      ['after a stand-in', 'groovy', 'g.V().map{ it }.is()', 19, 20],
      ['after non-BMP input', 'java', 'g.V().has("name", "😀").is()', 27, 28],
      ['after a respelled step', 'python', 'g.V().out_e().is_()', 18, 19],
      ['after a respelled step with arguments', 'python', 'g.V().out_e("knows").is_()', 25, 26],
      ['on respelled tokens', 'dotnet', 'g.V().Has("name", "x").Is().Count()', 26, 27],
      ['inside a respelled predicate', 'go', 'g.V().Has("age", gremlingo.P.Gt()).Count()', 32, 33],
    ]) {
      it(`reports an error ${name} (${flavor} ${query})`, () => {
        const result = validate(query, flavor);
        assert.strictEqual(result.status, 'invalid');
        const [error] = result.errors;
        assert.deepStrictEqual(error.span, { start, end });
        if (end > start) assert.strictEqual(query.slice(start, end), ')');
      });
    }

    it('names the end of the input in the message of a zero-width error there', () => {
      const [error] = validate('g.tx()', 'canonical').errors;
      assert.strictEqual(error.message, "The query ends before Gremlin expects it to; expected one of: 'tx'");
      assert.strictEqual(error.line, 1);
      assert.strictEqual(error.column, 7);
    });

    it('keeps the unchecked spans of an invalid query', () => {
      const query = 'g.V().name.is_()';
      assert.deepStrictEqual(unchecked(query, validate(query, 'python')), [['sugar', '.name']]);
    });
  });

  describe('escapes the grammar accepts', () => {
    for (const [name, literal] of [
      ['an octal escape', '"\\101"'],
      ['a one-digit octal escape', '"\\7"'],
      ['a unicode escape with two u', '"\\uu0041"'],
      ['a backslash before a line break', '"a\\\nb"'],
    ]) {
      it(`is valid for ${name}`, () => {
        assert.strictEqual(validate(`g.inject(${literal})`, 'canonical').status, 'valid');
      });
    }
  });
});

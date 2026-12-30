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
import { FLAVOR_SPECS } from '../../../lib/language/flavor/spec/index.js';

function lexemes(text, flavor) {
  const result = lex(text, FLAVOR_SPECS[flavor]);
  assert.ok(result.ok, `${flavor} ${JSON.stringify(text)}: ${result.ok ? '' : result.error.message}`);
  return result.lexemes;
}

function texts(text, flavor) {
  return lexemes(text, flavor)
    .filter((l) => l.type !== 'eof')
    .map((l) => l.token.text);
}

function lexError(text, flavor) {
  const result = lex(text, FLAVOR_SPECS[flavor]);
  assert.ok(!result.ok, `${flavor} ${JSON.stringify(text)} should not lex`);
  return result.error;
}

function joined(lexemes) {
  return lexemes.map((l) => [...l.token.leading, l.token, ...l.token.trailing].map((t) => t.text).join('')).join('');
}

describe('lex', function () {
  describe('string forms end where the host ends them', function () {
    // Each string holds a ')' and, where the form allows, its own quote escaped or doubled, so a lexer that ends
    // the string early or late leaves a token other than ')' after it.
    const cases = [
      ['canonical', `'a)\\'b'`, 'single', false],
      ['canonical', `"a)\\"b"`, 'double', false],
      ['canonical', `"a\n)"`, 'double', false],
      ['canonical', `"a"c`, 'char-suffix', false],
      ['canonical', `'a)'s`, 'single', false],
      ['groovy', `'a)\\'b'`, 'single', false],
      ['groovy', `"a)\\"b"`, 'double', false],
      ['groovy', `"\\$x)"`, 'double', false],
      ['groovy', `"$x)"`, 'double', true],
      ['groovy', `"a\${m(")")}b"`, 'double', true],
      ['groovy', `'''a)'\n'b'''`, 'triple-single', false],
      ['groovy', `"""a)"\n"b"""`, 'triple-double', false],
      ['groovy', `/a)\\/b/`, 'slashy', false],
      ['groovy', `/a)$x/`, 'slashy', true],
      ['groovy', `$/a)$/b/$`, 'dollar-slashy', false],
      ['groovy', `$/a)$$x/$`, 'dollar-slashy', false],
      ['groovy', `$/a)\${x}/$`, 'dollar-slashy', true],
      ['java', `"a)\\"b"`, 'double', false],
      ['java', `'\\''`, 'char', false],
      ['java', `""" \n  a)"b\\"""\n  """`, 'text-block', false],
      ['python', `'a)\\'b'`, 'single', false],
      ['python', `"a)'b"`, 'double', false],
      ['python', `'''a)'\n'b'''`, 'triple-single', false],
      ['python', `"""a)"\n"b"""`, 'triple-double', false],
      ['python', `r'a)\\'b'`, 'single', false],
      ['python', `Rb"a)"`, 'double', false],
      ['python', `u'a)'`, 'single', false],
      ['python', `f'{x[")"]})'`, 'single', true],
      ['python', `F'{{)'`, 'single', true],
      ['javascript', `'a)\\'b'`, 'single', false],
      ['javascript', `"a)\\"b"`, 'double', false],
      ['javascript', '`a)\n`', 'template', false],
      ['javascript', '`a)${f(`)`)}b`', 'template', true],
      ['dotnet', `"a)\\"b"`, 'double', false],
      ['dotnet', `@"a)""b\\"`, 'verbatim', false],
      ['dotnet', `$"a{f(")")}b)"`, 'interpolated', true],
      ['dotnet', `$"{{)"`, 'interpolated', true],
      ['dotnet', `$@"a)""{x}"`, 'interpolated-verbatim', true],
      ['dotnet', `@$"a)\\"`, 'interpolated-verbatim', true],
      ['dotnet', `"""a)""b"""`, 'raw', false],
      ['dotnet', `""""a)"""b""""`, 'raw', false],
      ['dotnet', `$$"""a{{x}})"""`, 'interpolated-raw', true],
      ['dotnet', `'\\''`, 'char', false],
      ['go', `"a)\\"b"`, 'double', false],
      ['go', '`a)\\`', 'raw-backtick', false],
      ['go', `'\\''`, 'char', false],
    ];
    for (const [flavor, string, form, interpolated] of cases) {
      it(`${flavor} ${JSON.stringify(string)}`, function () {
        const input = `g.V().has(${string}).out()`;
        const all = lexemes(input, flavor);
        const at = all.findIndex((l) => l.token.span.start === 'g.V().has('.length);
        assert.ok(at > 0, 'a token starts after the opening parenthesis');
        const str = all[at];
        assert.strictEqual(str.token.text, string);
        assert.strictEqual(str.form, form);
        assert.strictEqual(str.type, form === 'char' || form === 'char-suffix' ? 'char' : 'string');
        assert.strictEqual(str.interpolated, interpolated);
        assert.strictEqual(str.token.value, string);
        assert.deepStrictEqual(
          all.slice(at + 1).map((l) => l.token.text),
          [')', '.', 'out', '(', ')', ''],
        );
      });
    }

    it('reads a Java """ without a line break after it as two strings', function () {
      assert.deepStrictEqual(texts('x("""a")', 'java'), ['x', '(', '""', '"a"', ')']);
    });

    it('starts a Groovy slashy string only where an expression can start', function () {
      assert.deepStrictEqual(texts('g.V().limit(n / 2 / 3)', 'groovy'), [
        'g',
        '.',
        'V',
        '(',
        ')',
        '.',
        'limit',
        '(',
        'n',
        '/',
        '2',
        '/',
        '3',
        ')',
      ]);
      assert.deepStrictEqual(texts('g.V().has(k, /a/)', 'groovy').slice(-2), ['/a/', ')']);
      assert.deepStrictEqual(texts('g.V().has(k, /a/)', 'java').slice(-4), ['/', 'a', '/', ')']);
    });

    it('reads a Python prefix only directly before the quote', function () {
      assert.deepStrictEqual(texts(`g.V(rb 'a', bar'b')`, 'python'), [
        'g',
        '.',
        'V',
        '(',
        'rb',
        "'a'",
        ',',
        'bar',
        "'b'",
        ')',
      ]);
      assert.deepStrictEqual(texts(`g.V(rb'a')`, 'java').slice(3, 5), ['(', 'rb']);
    });
  });

  describe('operators and separators', function () {
    it('lexes :: as one token only in java and groovy', function () {
      assert.deepStrictEqual(texts('g.V().map(String::valueOf)', 'java').slice(-4), ['String', '::', 'valueOf', ')']);
      assert.deepStrictEqual(texts('g.V().map(String::valueOf)', 'groovy').slice(-4), ['String', '::', 'valueOf', ')']);
      assert.deepStrictEqual(texts('g.V()[::2]', 'python').slice(-5), ['[', ':', ':', '2', ']']);
      assert.deepStrictEqual(texts('g.V()[1::2]', 'python').slice(-6), ['[', '1', ':', ':', '2', ']']);
    });

    it('lexes .& as one token only in groovy', function () {
      assert.deepStrictEqual(texts('g.V().sideEffect(System.out.&println)', 'groovy').slice(-4), [
        'out',
        '.&',
        'println',
        ')',
      ]);
      assert.deepStrictEqual(texts('a.&b', 'java'), ['a', '.', '&', 'b']);
    });

    it('lexes // in python as one operator, never a comment', function () {
      const all = lexemes('g.V() // c', 'python');
      assert.deepStrictEqual(
        all.map((l) => [l.type, l.token.text]),
        [
          ['name', 'g'],
          ['punct', '.'],
          ['name', 'V'],
          ['punct', '('],
          ['punct', ')'],
          ['punct', '//'],
          ['name', 'c'],
          ['eof', ''],
        ],
      );
      assert.deepStrictEqual(texts('g.V().limit(n // 2)', 'python').slice(-4), ['n', '//', '2', ')']);
      assert.deepStrictEqual(texts('g.V() # c', 'python'), ['g', '.', 'V', '(', ')']);
      assert.deepStrictEqual(texts('g.V() // c', 'java'), ['g', '.', 'V', '(', ')']);
    });

    it('never joins a sign to a number', function () {
      assert.deepStrictEqual(texts('g.V().range(0,-1)', 'javascript').slice(-5), ['0', ',', '-', '1', ')']);
      assert.deepStrictEqual(texts('g.V().limit(n-1)', 'python').slice(-4), ['n', '-', '1', ')']);
      assert.deepStrictEqual(texts('g.V(+1.5)', 'canonical').slice(-3), ['+', '1.5', ')']);
    });

    it('lexes lambda arrows and spreads only in the flavors that have them', function () {
      assert.deepStrictEqual(texts('x -> x', 'java'), ['x', '->', 'x']);
      assert.deepStrictEqual(texts('x => x', 'javascript'), ['x', '=>', 'x']);
      assert.deepStrictEqual(texts('x => x', 'java'), ['x', '=', '>', 'x']);
      assert.deepStrictEqual(texts('g.V(...ids)', 'javascript').slice(-3), ['...', 'ids', ')']);
      assert.deepStrictEqual(texts('g.V(ids...)', 'go').slice(-3), ['ids', '...', ')']);
      assert.deepStrictEqual(texts('g.V()[1..<3]', 'groovy').slice(-5), ['[', '1', '..<', '3', ']']);
    });

    it('keeps every > of nested type arguments a token of its own', function () {
      assert.deepStrictEqual(texts('g.V().<List<Map<K,V>>>values()', 'java').slice(6, 17), [
        '<',
        'List',
        '<',
        'Map',
        '<',
        'K',
        ',',
        'V',
        '>',
        '>',
        '>',
      ]);
    });
  });

  describe('numbers', function () {
    const cases = [
      ['java', '10L'],
      ['java', '1.5e-3f'],
      ['java', '0x1F'],
      ['java', '1_000'],
      ['groovy', '3.14G'],
      ['canonical', '2.5m'],
      ['dotnet', '3UL'],
      ['javascript', '9007199254740993n'],
      ['python', '1E+10'],
      ['python', '.5'],
      ['go', '1abc'],
    ];
    for (const [flavor, number] of cases) {
      it(`${flavor} ${number} is one number token`, function () {
        const all = lexemes(`g.V().limit(${number})`, flavor);
        const n = all.filter((l) => l.type === 'number');
        assert.deepStrictEqual(
          n.map((l) => l.token.text),
          [number],
        );
      });
    }

    it('ends a number before .. and before a member access', function () {
      assert.deepStrictEqual(texts('g.V()[1..3]', 'groovy').slice(-5), ['[', '1', '..', '3', ']']);
      assert.deepStrictEqual(texts('x(1.5.abs())', 'groovy').slice(1, 5), ['(', '1.5', '.', 'abs']);
    });
  });

  describe('identifiers', function () {
    it('drops the @ of a C# verbatim identifier from the value', function () {
      const name = lexemes('g.V(@class)', 'dotnet')[4];
      assert.strictEqual(name.type, 'name');
      assert.strictEqual(name.token.text, '@class');
      assert.strictEqual(name.token.value, 'class');
    });

    it('normalizes a Python name with NFKC', function () {
      const name = lexemes('g.V(\ufb01rst)', 'python')[4];
      assert.strictEqual(name.token.text, '\ufb01rst');
      assert.strictEqual(name.token.value, 'first');
      assert.strictEqual(lexemes('g.V(\ufb01rst)', 'java')[4].token.value, '\ufb01rst');
    });

    it('reads an astral identifier in go as one name of two UTF-16 units per character', function () {
      const all = lexemes('g.V(\u{1d465}y)', 'go');
      const name = all[4];
      assert.strictEqual(name.type, 'name');
      assert.strictEqual(name.token.text, '\u{1d465}y');
      assert.deepStrictEqual(name.token.span, { start: 4, end: 7 });
      assert.strictEqual(all[5].token.text, ')');
    });

    it('rejects a lone surrogate as an unexpected character', function () {
      for (const surrogate of ['\ud835', '\udc65']) {
        const error = lexError(`g.V(${surrogate})`, 'go');
        assert.strictEqual(error.code, 'unexpected-character');
        assert.deepStrictEqual(error.span, { start: 4, end: 5 });
        assert.match(error.message, /U\+D[8C]/);
      }
    });

    it('takes $ and _ as identifier characters, and ZWNJ only after the start', function () {
      assert.deepStrictEqual(texts('g.V($x_1, a\u200cb)', 'python').slice(4, 7), ['$x_1', ',', 'a\u200cb']);
      assert.strictEqual(lexError('g.V(\u200cb)', 'python').code, 'unexpected-character');
    });
  });

  describe('errors', function () {
    const rows = [
      ['canonical', 'g.V().out() /* c */', 'unexpected-character', { start: 12, end: 13 }],
      ['java', 'g.V(#)', 'unexpected-character', { start: 4, end: 5 }],
      ['java', 'g.V(\\u0061)', 'unexpected-character', { start: 4, end: 5 }],
      ['groovy', 'g.V().has("a', 'unterminated-string', { start: 10, end: 12 }],
      ['java', 'g.V().has("a\n")', 'unterminated-string', { start: 10, end: 15 }],
      ['python', "g.V().has('''a)", 'unterminated-string', { start: 10, end: 15 }],
      ['dotnet', 'g.V().has(@"a"")', 'unterminated-string', { start: 10, end: 16 }],
      ['javascript', 'g.V().has(`a${f(`)`)', 'unterminated-string', { start: 10, end: 20 }],
      ['java', 'g.V() /* x', 'unterminated-comment', { start: 6, end: 10 }],
      ['go', 'g.V()\n  /* x', 'unterminated-comment', { start: 8, end: 12 }],
    ];
    for (const [flavor, input, code, span] of rows) {
      it(`${flavor} ${JSON.stringify(input)} is ${code} at ${span.start}`, function () {
        const error = lexError(input, flavor);
        assert.strictEqual(error.code, code);
        assert.deepStrictEqual(error.span, span);
        const before = input.slice(0, span.start);
        assert.strictEqual(error.line, before.split('\n').length);
        assert.strictEqual(error.column, span.start - before.lastIndexOf('\n'));
        assert.ok(error.message.length > 0);
      });
    }

    it('accepts a Python \\ line continuation and rejects a \\ anywhere else outside a string', function () {
      assert.deepStrictEqual(texts('g.V() \\\n  .out()', 'python'), ['g', '.', 'V', '(', ')', '.', 'out', '(', ')']);
      assert.strictEqual(lexError('g.V() \\ \n  .out()', 'python').code, 'unexpected-character');
      assert.strictEqual(lexError('g.V() \\\n  .out()', 'groovy').code, 'unexpected-character');
    });
  });

  describe('trivia', function () {
    it('trails the previous token up to and including the line break, and leads the next with the rest', function () {
      const all = lexemes('g.V() // c\n  /* d */ .out()', 'java');
      const close = all[4];
      assert.deepStrictEqual(
        close.token.trailing.map((t) => [t.kind, t.text]),
        [
          ['whitespace', ' '],
          ['comment', '// c'],
          ['newline', '\n'],
        ],
      );
      const dot = all[5];
      assert.deepStrictEqual(
        dot.token.leading.map((t) => [t.kind, t.text]),
        [
          ['whitespace', '  '],
          ['comment', '/* d */'],
          ['whitespace', ' '],
        ],
      );
      assert.strictEqual(dot.token.gapBefore, 'space');
      assert.strictEqual(all[6].token.gapBefore, 'none');
    });

    it('gives the end-of-input token the final leading trivia', function () {
      const all = lexemes('g.V() \r\n# done\n', 'python');
      const eof = all[all.length - 1];
      assert.strictEqual(eof.type, 'eof');
      assert.deepStrictEqual(eof.token.span, { start: 15, end: 15 });
      assert.deepStrictEqual(
        all[4].token.trailing.map((t) => [t.kind, t.text]),
        [
          ['whitespace', ' '],
          ['newline', '\r\n'],
        ],
      );
      assert.deepStrictEqual(
        eof.token.leading.map((t) => [t.kind, t.text]),
        [
          ['comment', '# done'],
          ['newline', '\n'],
        ],
      );
      assert.strictEqual(eof.token.gapBefore, 'space');
    });

    it('keeps a Python \\ continuation as trivia that ends the trailing run', function () {
      const all = lexemes('g.V() \\\n  .out()', 'python');
      assert.deepStrictEqual(
        all[4].token.trailing.map((t) => [t.kind, t.text]),
        [
          ['whitespace', ' '],
          ['line-continuation', '\\\n'],
        ],
      );
      assert.deepStrictEqual(
        all[5].token.leading.map((t) => t.text),
        ['  '],
      );
    });

    it('gives the first token its leading trivia', function () {
      const all = lexemes('  // x\ng', 'groovy');
      assert.deepStrictEqual(
        all[0].token.leading.map((t) => t.kind),
        ['whitespace', 'comment', 'newline'],
      );
      assert.strictEqual(all[0].token.gapBefore, 'space');
      assert.strictEqual(lexemes('g', 'groovy')[0].token.gapBefore, 'none');
    });
  });

  describe('losslessness', function () {
    const inputs = [
      ['canonical', 'g.V().has("name", \'marko\').out("knows")  // friends\n.values("age")'],
      ['canonical', '  g.inject(1, 2.5d, -3L, "a"c, [1..3], [a:1], {1, 2})\n'],
      ['canonical', 'g.V().has("a\nb").toString()'],
      ['groovy', 'g.V().map{ it.get().value("x") }.as("a")\n  .select("a")'],
      ['groovy', 'g.V().has("name", /mar.*ko/).has("x", $/a$/b/$)  /* c */ ;'],
      ['groovy', 'g.inject([a:1, (T.id):2], [1, 2] as Set, [:]).sideEffect(System.out.&println)'],
      ['groovy', 'g.V()[0..<2].values("n")\r\n  .fold()'],
      ['groovy', '"""a\n${x.y}\nb""" + \'\'\'c\'\'\''],
      ['java', 'g.V().map(String::valueOf).<Integer>values("age")'],
      ['java', 'g.V().has("text", """\n    a "b" c\n    """)\n    .toList();'],
      ['java', "g.withSack(1.0f).V().sack(Operator.sum).by(__.constant('a'))"],
      ['java', 'g.V().filter(t -> t.get().value("age") > 30) /* multi\nline */.count()'],
      ['python', 'g.V().has(\'name\', "marko").out(*ids)  # end'],
      ['python', '(g.V()\n  .has(f"{x[\'k\']}")\n  .limit(n // 2))'],
      ['python', 'g.V() \\\n  .values(r\'\\d+\', b"x", u"y")[1:3]'],
      ['python', 'g.V().map(lambda: ("it.get()", "gremlin-groovy")).to_list()'],
      ['python', 'g.V(\ufb01rst, \u03b1\u03b2).limit(1E+10)'],
      ['javascript', 'await g.V().has(`a${b}c`).range(0,-1).toList();'],
      ['javascript', 'g.V(...ids).map(x => x * 2)\n\t.next()'],
      ['javascript', '// leading\ng.V().has("k", 12345678901234567890n)'],
      ['dotnet', 'await g.V().Has(@"a""b", $"x{y}z").Values<int>("age").Promise(t => t.ToList());'],
      ['dotnet', 'g.V(@class).Has("""raw "quoted" text""", $$"""{{x}}""").Limit(3UL)'],
      ['dotnet', 'g.Inject(new List<object> { 1, "a" }).Has(\'c\')'],
      ['go', 'g.V().Has("name", `raw\nstring`).Out(\'r\').\n\tValues("age")'],
      ['go', 'g.V(ids...).Has("\u{1d465}", gremlingo.P.Gt(1)) /* c */'],
      ['go', 'gremlingo.T__.Out().In() // anon\n'],
      ['groovy', 'g.V().has("k", "$x and ${y}")\n\n\n'],
      ['java', '\t\tg.V()\r\n\t\t\t.out()\r\n'],
      ['canonical', ''],
      ['python', '   \n  # only a comment\n'],
    ];
    for (const [flavor, input] of inputs) {
      it(`${flavor} ${JSON.stringify(input)}`, function () {
        const all = lexemes(input, flavor);
        assert.strictEqual(joined(all), input);
        let offset = 0;
        for (const { token } of all) {
          for (const t of [...token.leading, token, ...token.trailing]) {
            assert.strictEqual(t.span.start, offset);
            assert.strictEqual(input.slice(t.span.start, t.span.end), t.text);
            offset = t.span.end;
          }
        }
        assert.strictEqual(all[all.length - 1].type, 'eof');
      });
    }
  });
});

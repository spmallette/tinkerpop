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

import { FlavorName, GremlinTree, readGremlin, Token } from 'gremlin/language/flavor';
import { layoutQuery, LayoutOptions } from '../build.js';
import { readComments, tokensOf } from '../comments.js';

const read = (flavor: FlavorName, text: string): GremlinTree => {
  const result = readGremlin(text, flavor);
  if (!result.ok) throw new Error(`${flavor} did not read ${text}: ${result.error.message}`);
  return result.tree;
};

/**
 * Each comment with its kind and anchor. The end of the query, Python's closing wrapper included, is ''; Python's
 * opening wrapper stands for the token after it.
 */
const kinds = (flavor: FlavorName, text: string) => {
  const tree = read(flavor, text);
  const tokens = tokensOf(tree);
  const end = new Set([tree.root.eof, ...tree.root.suffix.map((w) => w.token)]);
  const open = new Set(tree.root.prefix.filter((w) => w.wrapper === 'open-paren').map((w) => w.token));
  const anchor = (t: Token): string => (end.has(t) ? '' : open.has(t) ? anchor(tokens[tokens.indexOf(t) + 1]) : t.text);
  return readComments(tree).map((c) => [c.text, c.kind, anchor(c.anchor)]);
};

/** The same, with the spaces at the start of each comment line dropped, which the margin rule may change. */
const unindented = (flavor: FlavorName, text: string) =>
  kinds(flavor, text).map(([t, kind, anchor]) => [t.replace(/\n */g, '\n'), kind, anchor]);

/**
 * Lays the query out, and checks that the output lays out to itself and that every comment comes back with its kind
 * and its anchor.
 */
const lay = (flavor: FlavorName, text: string, options: Partial<LayoutOptions> = {}): string => {
  const all: LayoutOptions = { maxLineLength: 80, indentation: 0, shouldPlaceDotsAfterLineBreaks: false, ...options };
  const out = layoutQuery(read(flavor, text), all);
  expect(layoutQuery(read(flavor, out), all)).toBe(out);
  expect(unindented(flavor, out)).toEqual(unindented(flavor, text));
  return out;
};

const lines = (...l: string[]) => l.join('\n');

describe('readComments', () => {
  test('gives each comment its kind and the first token after it that is not a separator', () => {
    expect(kinds('groovy', 'g.V() /* a */ .out() // b\n// c\n.in(/* d\n */ 1, /* e */) // f')).toEqual([
      ['/* a */', 'inline', 'out'],
      ['// b', 'trailing', 'in'],
      ['// c', 'own-line', 'in'],
      ['/* d\n */', 'trailing', '1'],
      ['/* e */', 'inline', ')'],
      ['// f', 'trailing', ''],
    ]);
  });

  test('leaves out comments inside an opaque body', () => {
    expect(kinds('groovy', 'g.V().map{ it /* a */ }.out() // b')).toEqual([['// b', 'trailing', '']]);
    expect(kinds('python', 'g.V().filter_(lambda x: x  # a\n)')).toEqual([['# a', 'trailing', ')']]);
  });
});

describe('comments', () => {
  describe('an inline comment', () => {
    test('prints where it was, with one space before it and one after, and forces no break', () => {
      expect(lay('groovy', "g.V().has('a')./*c*/out()")).toBe("g.V().has('a'). /*c*/ out()");
      expect(lay('groovy', "g.V().has('a').  /* c */  out()")).toBe("g.V().has('a'). /* c */ out()");
      expect(lay('go', 'g.V().Has("a"). /* c */ Out()')).toBe('g.V().Has("a"). /* c */ Out()');
    });

    test('prints after the separator the formatter moved', () => {
      expect(lay('groovy', "g.V().has('a') /* c */ .out()")).toBe("g.V().has('a'). /* c */ out()");
      expect(lay('go', 'g.V().Has("a", /* c */ "b")')).toBe('g.V().Has("a", /* c */ "b")');
      expect(lay('groovy', "g.V().has('a' /* c */, 'b')")).toBe("g.V().has('a', /* c */ 'b')");
    });

    test('stays at the end of its line when the line breaks after it', () => {
      expect(lay('groovy', "g.V().has('a'). /* c */ out().in()", { maxLineLength: 20 })).toBe(
        lines("g.V().has('a'). /* c */", '  out().', '  in()'),
      );
      expect(lay('go', 'g.V().Has("a"). /* c */ Out().In()', { maxLineLength: 20 })).toBe(
        lines('g.V().Has("a"). /* c */', '  Out().', '  In()'),
      );
    });

    test('has no space after it before a closing bracket', () => {
      expect(lay('go', 'g.V().Has("name", "a" /* c */)')).toBe('g.V().Has("name", "a" /* c */)');
      expect(lay('groovy', "g.V().has('name', 'a'/* c */)")).toBe("g.V().has('name', 'a' /* c */)");
    });
  });

  describe('a trailing comment', () => {
    test('prints at the end of the line before its anchor, after the separator, and breaks the line', () => {
      expect(lay('groovy', "g.V().has('a') // c\n.out()")).toBe(lines("g.V().has('a'). // c", '  out()'));
      expect(lay('groovy', 'g.V() // c\n.out()')).toBe(lines('g.V(). // c', '  out()'));
      expect(lay('go', 'g.V(). // c\nOut()')).toBe(lines('g.V(). // c', '  Out()'));
      expect(lay('python', '(g.V() # c\n.out())')).toBe(lines('(g.V().  # c', '  out())'));
    });

    test('before an argument breaks the argument list', () => {
      expect(lay('groovy', "g.V().has('name', // c\n'a')")).toBe(lines("g.V().has('name', // c", "          'a')"));
      expect(lay('go', 'g.V().Has("name", // c\n"a")')).toBe(lines('g.V().Has("name", // c', '          "a")'));
      expect(lay('python', "g.V().has('name',  # c\n'a')")).toBe(lines("g.V().has('name',  # c", "          'a')"));
    });

    test('breaks before a modulator', () => {
      expect(lay('groovy', "g.V().group().by('a') // c\n.by('b')")).toBe(
        lines('g.V().', '  group().', "    by('a'). // c", "    by('b')"),
      );
      expect(lay('python', "(g.V().group().by('a')  # c\n.by('b'))")).toBe(
        lines('(g.V().', '  group().', "    by('a').  # c", "    by('b'))"),
      );
    });

    test('in a nested traversal breaks it at its own alignment', () => {
      expect(lay('groovy', 'g.V().where(__.out() // c\n.in()).count()')).toBe(
        lines('g.V().where(__.out(). // c', '            in()).', '  count()'),
      );
    });

    test('before a leading dot stays on the line before it', () => {
      expect(lay('groovy', "g.V().has('a'). // c\nout()", { shouldPlaceDotsAfterLineBreaks: true })).toBe(
        lines("g.V().has('a') // c", '  .out()'),
      );
    });
  });

  describe('an own-line comment', () => {
    test('prints on its own line at the indentation of its anchor', () => {
      expect(lay('groovy', "g.V().has('a').\n      // c\nout()")).toBe(lines("g.V().has('a').", '  // c', '  out()'));
      expect(lay('go', 'g.V().Has("a").\n// c\nOut()')).toBe(lines('g.V().Has("a").', '  // c', '  Out()'));
      expect(lay('python', "(g.V().has('a')\n# c\n.out())")).toBe(lines("(g.V().has('a').", '  # c', '  out())'));
    });

    test('follows a trailing comment of the same anchor', () => {
      expect(lay('groovy', 'g.V().\n  out() // one\n  // two\n  .in()')).toBe(
        lines('g.V().out(). // one', '  // two', '  in()'),
      );
    });

    test('before a leading dot goes before the dot', () => {
      expect(lay('groovy', "g.V().has('a').\n// c\nout()", { shouldPlaceDotsAfterLineBreaks: true })).toBe(
        lines("g.V().has('a')", '  // c', '  .out()'),
      );
    });

    test('before the first argument breaks after the opening bracket', () => {
      expect(lay('groovy', "g.V().has(\n// c\n'name', 'a')")).toBe(
        lines('g.V().has(', '          // c', "          'name',", "          'a')"),
      );
    });
  });

  describe('a comment before a closing bracket', () => {
    test('stays after the last item and puts the bracket on the next line', () => {
      expect(lay('groovy', "g.V().has('name', 'a', // c\n).out('knows')")).toBe(
        lines("g.V().has('name',", "          'a' // c", ').', "  out('knows')"),
      );
      expect(lay('groovy', "g.V().has('name', 'a'\n// c\n).out('knows')")).toBe(
        lines("g.V().has('name',", "          'a'", '          // c', ').', "  out('knows')"),
      );
    });

    test('in Go gets a comma after the last item', () => {
      expect(lay('go', 'g.V().Has("name", "a", // c\n).Out("knows")')).toBe(
        lines('g.V().Has("name",', '          "a", // c', ').', '  Out("knows")'),
      );
      expect(lay('go', 'g.V().Has("name", "a",\n// c\n).Out("knows")')).toBe(
        lines('g.V().Has("name",', '          "a",', '          // c', ').', '  Out("knows")'),
      );
    });

    test('in Python gets no comma', () => {
      expect(lay('python', "g.V().has('name', 'a'  # c\n).out('knows')")).toBe(
        lines("(g.V().has('name',", "           'a'  # c", ').', "  out('knows'))"),
      );
    });

    test('puts the bracket at the indentation of the line that opens the list', () => {
      expect(lay('groovy', "g.V().out().in().has('name', 'a' // c\n)")).toBe(
        lines('g.V().out().', '  in().', "  has('name',", "      'a' // c", '  )'),
      );
    });
  });

  describe('a comment before the query', () => {
    test('prints before the query on its own line and breaks nothing in it', () => {
      expect(lay('groovy', "// c\ng.V().out('knows')")).toBe(lines('// c', "g.V().out('knows')"));
      expect(lay('go', '// c\ng.V().Out("knows")')).toBe(lines('// c', 'g.V().Out("knows")'));
      expect(lay('python', '# c\ng.V().out()')).toBe(lines('# c', 'g.V().out()'));
      expect(lay('groovy', '/* c */ g.V().out()')).toBe(lines('/* c */', 'g.V().out()'));
    });

    test('prints before the wrapper', () => {
      expect(lay('python', '# c\ng.V().out().in_()', { maxLineLength: 10 })).toBe(
        lines('# c', '(g.V().out().', '  in_())'),
      );
      expect(lay('javascript', '// c\nawait g.V().toList();')).toBe(lines('// c', 'await g.V().toList();'));
    });
  });

  test('after an opening wrapper parenthesis that is dropped prints on its own line before the query', () => {
    const options = { maxLineLength: 80, indentation: 0, shouldPlaceDotsAfterLineBreaks: false };
    const out = layoutQuery(read('python', '# a\n(  # b\ng.V().out())'), options);
    expect(out).toBe(lines('# a', '# b', 'g.V().out()'));
    expect(layoutQuery(read('python', out), options)).toBe(out);
  });

  describe('a comment at the end', () => {
    test('prints after the query on its last line when inline or trailing', () => {
      expect(lay('groovy', "g.V().out('knows') // c")).toBe("g.V().out('knows') // c");
      expect(lay('groovy', "g.V().out('knows')/* c */")).toBe("g.V().out('knows') /* c */");
      expect(lay('go', 'g.V().Out("knows") // c')).toBe('g.V().Out("knows") // c');
      expect(lay('javascript', 'await g.V().toList(); // c')).toBe('await g.V().toList(); // c');
    });

    test('prints on a new line when on its own line', () => {
      expect(lay('groovy', "g.V().out('knows')\n// c")).toBe(lines("g.V().out('knows')", '// c'));
      expect(lay('go', 'g.V().Out("knows")\n// c')).toBe(lines('g.V().Out("knows")', '// c'));
      expect(lay('python', 'g.V().out()\n# c')).toBe(lines('g.V().out()', '# c'));
    });

    test('in Python gets two spaces, keeps the query unwrapped and prints after the wrapper', () => {
      expect(lay('python', 'g.V().out() # c')).toBe('g.V().out()  # c');
      expect(lay('python', '(g.V().out() # c\n)')).toBe('g.V().out()  # c');
      expect(lay('python', 'g.V().out().in_() # c', { maxLineLength: 10 })).toBe(
        lines('(g.V().out().', '  in_())  # c'),
      );
    });
  });

  describe('a multi-line block comment', () => {
    test('follows the margin rule', () => {
      expect(lay('groovy', 'g.V().out().\n  /* a\n     b */\n  in()', { indentation: 6 })).toBe(
        lines('      g.V().out().', '        /* a', '           b */', '        in()'),
      );
      expect(lay('go', 'g.V().Out(). /* a\n   b */\nIn()', { indentation: 6 })).toBe(
        lines('      g.V().Out(). /* a', '         b */', '        In()'),
      );
    });

    test('between a name and its bracket adds no line break of its own', () => {
      expect(lay('groovy', "g.V().values /* a\n   b */('age')")).toBe(lines('g.V().values /* a', "   b */ ('age')"));
    });

    test('before the query keeps its lines relative to the query', () => {
      expect(lay('groovy', '/* a\n     b */\ng.V()', { indentation: 6 })).toBe(
        lines('      /* a', '           b */', '      g.V()'),
      );
    });
  });

  test('inside an opaque body is part of the body', () => {
    expect(lay('groovy', 'g.V().map{ it /* a */ }.out() // b')).toBe('g.V().map{ it /* a */ }.out() // b');
    expect(lay('python', 'g.V().filter_(lambda x: x  # a\n)')).toBe(lines('g.V().filter_(lambda x: x  # a', ')'));
  });

  test('in a map key and value keeps its place', () => {
    expect(lay('groovy', 'g.inject([a /* k */ : /* v */ 1])')).toBe('g.inject([a /* k */ : /* v */ 1])');
  });
});

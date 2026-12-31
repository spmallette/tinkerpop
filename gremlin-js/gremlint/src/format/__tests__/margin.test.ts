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

import { FlavorName, readGremlin } from 'gremlin/language/flavor';
import { layoutQuery, LayoutOptions } from '../build.js';
import { inputMargin, reindent } from '../margin.js';

/** Lays the query out and checks that the output lays out to itself. */
const lay = (flavor: FlavorName, text: string, options: Partial<LayoutOptions> = {}): string => {
  const all: LayoutOptions = { maxLineLength: 80, indentation: 0, shouldPlaceDotsAfterLineBreaks: false, ...options };
  const format = (t: string) => {
    const read = readGremlin(t, flavor);
    if (!read.ok) throw new Error(`${flavor} did not read ${t}: ${read.error.message}`);
    return layoutQuery(read.tree, all);
  };
  const out = format(text);
  expect(format(out)).toBe(out);
  return out;
};

const lines = (...l: string[]) => l.join('\n');

describe('inputMargin', () => {
  test('counts the spaces and tabs before the first non-whitespace character on its line', () => {
    expect(inputMargin('g.V()')).toBe(0);
    expect(inputMargin('\n\n    g.V()')).toBe(4);
    expect(inputMargin('  \t g.V()')).toBe(4);
    expect(inputMargin('   ')).toBe(0);
  });
});

describe('reindent', () => {
  test('is the identity at indentation 0 for unindented input', () => {
    expect(reindent('{ a\n    b\n}', 0, 0)).toBe('{ a\n    b\n}');
  });

  test('moves each continuation line by the indentation less the margin, keeping none below the margin', () => {
    expect(reindent('{ a\n      b\n    c\n  d\n}', 4, 6)).toBe('{ a\n        b\n      c\n      d\n      }');
  });

  test('replaces only the leading spaces, so a tab ends the run and stays', () => {
    expect(reindent('{\n\tb\n  \t c\n}', 0, 6)).toBe('{\n      \tb\n        \t c\n      }');
  });

  test('leaves newlines inside the kept spans and the spaces after them alone', () => {
    const body = '{ """a\n   b"""\n  }';
    expect(reindent(body, 0, 6, [{ start: 12, end: 23 }], 10)).toBe('{ """a\n   b"""\n        }');
  });

  test('keeps CRLF line breaks', () => {
    expect(reindent('{ a\r\n  b\r\n}', 0, 2)).toBe('{ a\r\n    b\r\n  }');
  });

  test('maps its own output to itself when the margin is the indentation', () => {
    const once = reindent('{ a\n      b\n  c\n}', 4, 6);
    expect(reindent(once, 6, 6)).toBe(once);
  });
});

describe('the margin rule', () => {
  const closure = lines(
    'g.V().',
    "has('sell_price').",
    "has('buy_price').",
    "project('product', 'profit').",
    "by('name').",
    "by{ it.get().value('sell_price') -",
    "    it.get().value('buy_price') };",
  );

  test('keeps a closure body where its author put it, relative to the query', () => {
    expect(lay('groovy', closure, { maxLineLength: 70 })).toBe(
      lines(
        "g.V().has('sell_price').",
        "  has('buy_price').",
        "  project('product', 'profit').",
        "    by('name').",
        "    by{ it.get().value('sell_price') -",
        "    it.get().value('buy_price') };",
      ),
    );
    expect(lay('groovy', closure, { maxLineLength: 70, indentation: 20 })).toBe(
      lines(
        "                    g.V().has('sell_price').",
        "                      has('buy_price').",
        "                      project('product', 'profit').",
        "                        by('name').",
        "                        by{ it.get().value('sell_price') -",
        "                        it.get().value('buy_price') };",
      ),
    );
  });

  test('moves the body of an indented input left with its first line', () => {
    const input = lines('    g.V().map{', '      it.get()', '    }.out()');
    expect(lay('groovy', input)).toBe(lines('g.V().map{', '  it.get()', '}.', '  out()'));
    expect(lay('groovy', input, { indentation: 6 })).toBe(
      lines('      g.V().map{', '        it.get()', '      }.', '        out()'),
    );
  });

  test('leaves the lines of a multi-line string in a body unchanged', () => {
    const input = lines('g.V().map{', '  """a', '   b"""', '}');
    expect(lay('groovy', input)).toBe(input);
    expect(lay('groovy', input, { indentation: 6 })).toBe(
      lines('      g.V().map{', '        """a', '   b"""', '      }'),
    );
  });

  test('keeps the tabs of a tab-indented body', () => {
    const input = lines('g.V().map{', '\tit.get()', '}');
    expect(lay('groovy', input)).toBe(input);
    expect(lay('groovy', input, { indentation: 6 })).toBe(lines('      g.V().map{', '      \tit.get()', '      }'));
  });

  test('applies to lambdas in every flavor that has them', () => {
    expect(lay('java', lines('g.V().map(t ->', '    t.get())'), { indentation: 6 })).toBe(
      lines('      g.V().map(t ->', '          t.get())'),
    );
    expect(lay('javascript', lines('g.V().map(t =>', '    t.get())'), { indentation: 6 })).toBe(
      lines('      g.V().map(t =>', '          t.get())'),
    );
    expect(lay('python', lines('g.V().map(lambda t:', '    t.get())'), { indentation: 6 })).toBe(
      lines('      g.V().map(lambda t:', '          t.get())'),
    );
  });
});

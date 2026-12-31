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

import { canonicalize, FlavorName, readGremlin, SourceSpan } from 'gremlin/language/flavor';
import { layoutQuery, LayoutOptions } from '../build.js';
import { CheckedText, checkMeaning, MeaningCheckMode, MeaningCheckStep } from '../meaningCheck.js';

const input = (flavor: FlavorName, text: string, sourceName?: string): CheckedText => {
  const read = readGremlin(text, flavor, sourceName === undefined ? undefined : { sourceName });
  if (!read.ok) throw new Error(`${flavor} did not read ${text}: ${read.error.message}`);
  return { tree: read.tree, canonical: canonicalize(read.tree) };
};

/** The span of the `nth` occurrence of `part` in `text`. */
const at = (text: string, part: string, nth = 0): SourceSpan => {
  let start = text.indexOf(part);
  for (let i = 0; i < nth; i++) start = text.indexOf(part, start + 1);
  if (start < 0) throw new Error(`${part} is not in ${text}`);
  return { start, end: start + part.length };
};

const failure = (flavor: FlavorName, text: string, output: string, mode: MeaningCheckMode = 'format') => {
  const result = checkMeaning(input(flavor, text), output, mode);
  if (result.ok) throw new Error(`the check accepted ${JSON.stringify(output)}`);
  return result.failure;
};

const expectFailure = (
  flavor: FlavorName,
  text: string,
  output: string,
  step: MeaningCheckStep,
  span: SourceSpan,
  mode: MeaningCheckMode = 'format',
) => {
  const f = failure(flavor, text, output, mode);
  expect([f.step, f.span]).toEqual([step, span]);
  expect(f.message).toContain(`(${step}: `);
  expect(f.message).toContain('This is a gremlint bug; please report it.');
};

const expectPass = (flavor: FlavorName, text: string, output: string, mode: MeaningCheckMode = 'format') => {
  const result = checkMeaning(input(flavor, text), output, mode);
  if (!result.ok) throw new Error(result.failure.message);
  expect(result.tree.text).toBe(output);
  expect(result.canonical.text).toBe(canonicalize(result.tree).text);
};

const lay = (flavor: FlavorName, text: string, options: Partial<LayoutOptions> = {}): string =>
  layoutQuery(input(flavor, text).tree, {
    maxLineLength: 80,
    indentation: 0,
    shouldPlaceDotsAfterLineBreaks: false,
    ...options,
  });

describe('checkMeaning', () => {
  describe("accepts the formatter's output", () => {
    test.each<[FlavorName, string]>([
      ['canonical', "g.V().has('person', 'name', 'marko').out('knows').values('name')"],
      ['groovy', "g.V().map{ x ->\n    x.get() /* a */ }.\n  has('a', 1,) // b\n  // c\n  .out()"],
      ['java', 'g.V().map(x -> x.get().value("age")).has("a", P.gt(1)).count()'],
      ['python', "g.V().has('a', 1,).out('knows')  # c\n"],
      ['python', "(g.V().\n  has('person', 'name', 'marko'). # c\n  out('knows'))"],
      ['javascript', "await g.V().has('a', 1).out('knows').toList();"],
      ['dotnet', 'g.V().Has("a", new List<object> { 1, 2 }).Out("knows")'],
      ['go', 'g.V().Has("name", "a", // c\n).Out("knows")'],
    ])('%s %j at every width and indentation', (flavor, text) => {
      for (const maxLineLength of [80, 40, 20, 1]) {
        for (const indentation of [0, 6]) {
          for (const shouldPlaceDotsAfterLineBreaks of [false, true]) {
            const options = { maxLineLength, indentation, shouldPlaceDotsAfterLineBreaks };
            expectPass(flavor, text, lay(flavor, text, options));
          }
        }
      }
    });

    test('returns the read and canonical text of the output', () => {
      const result = checkMeaning(input('groovy', 'g.V().out()'), 'g.V().\n  out()');
      expect(result.ok && [result.tree.flavor, result.canonical.text]).toEqual(['groovy', 'g.V().out()']);
    });

    test("re-reads with the input's source name", () => {
      const result = checkMeaning(input('groovy', 'h.V().out()', 'h'), 'h.V().\n  out()');
      expect(result.ok && result.tree.sourceName).toBe('h');
    });

    test("ignores Python's wrapper parentheses and a comma before a closing bracket", () => {
      expectPass('python', "g.V().has('a', 1,).values('b', 'c',)", "(g.V().\n  has('a', 1).\n  values('b', 'c'))");
      expectPass('groovy', "g.V().has('a', [1, 2,],)", "g.V().has('a', [1, 2])");
      expectPass('go', 'g.V().Has("a", "b").Out()', 'g.V().Has("a",\n  "b",\n).\n  Out()');
    });

    test('compares opaque bodies and block comments after each side has its own margin removed', () => {
      expectPass('groovy', '    g.V().map{ x ->\n      x.get() }', 'g.V().map{ x ->\n  x.get() }');
      expectPass('groovy', 'g.V().map{ x ->\n  x.get() }', '      g.V().map{ x ->\n        x.get() }');
      expectPass('groovy', '  g.V() /* a\n    b */ .out()', 'g.V(). /* a\n  b */ out()');
    });
  });

  describe('fails a changed meaning with its step and the input position', () => {
    test('a dropped token', () => {
      const text = 'g.V().limit(-1)';
      expectFailure('groovy', text, 'g.V().limit(1)', 'tokens', at(text, '-'));
    });

    test('two swapped arguments', () => {
      const text = "g.V().has('a', 'b')";
      expectFailure('groovy', text, "g.V().has('b', 'a')", 'tokens', at(text, "'a'"));
    });

    test('an added token at the end', () => {
      const text = 'g.V().out()';
      expectFailure('groovy', text, 'g.V().out().count()', 'tokens', { start: 11, end: 11 });
    });

    test('a changed opaque byte', () => {
      const text = 'g.V().map{ it.get() /* a */ }';
      expectFailure('groovy', text, 'g.V().map{ it.get() /* b */ }', 'opaque', { start: 9, end: text.length });
    });

    test('a body line shifted by a wrong amount', () => {
      const text = 'g.V().map{ x ->\n  x.get() }';
      expectFailure('groovy', text, 'g.V().\n  map{ x ->\n    x.get() }', 'opaque', { start: 9, end: text.length });
    });

    test('a line inside a string in a body moved by the margin rule', () => {
      const text = "g.V().map{ '''a\n  b''' }";
      expectFailure('groovy', text, "g.V().\n  map{ '''a\n    b''' }", 'tokens', at(text, "'''a\n  b'''"));
    });

    test('a comment moved past a token', () => {
      const text = 'g.V(). /* c */ out().in()';
      expectFailure('groovy', text, 'g.V().out(). /* c */ in()', 'comments', at(text, '/* c */'));
    });

    test('a changed comment', () => {
      const text = 'g.V().out() // c';
      expectFailure('groovy', text, 'g.V().out() // d', 'comments', at(text, '// c'));
    });

    test('a Go leading dot', () => {
      const text = 'g.V().Out()';
      expectFailure('go', text, 'g.V()\n  .Out()', 're-read', at(text, '.', 1));
    });

    test('a Python break at depth 0 without parentheses', () => {
      const text = 'g.V().out()';
      expectFailure('python', text, 'g.V().\n  out()', 're-read', at(text, 'out'));
    });

    test('output that does not lex', () => {
      expectFailure('groovy', "g.V().out('a')", "g.V().out('a)", 're-read', { start: 0, end: 0 });
    });

    test('a respelled step', () => {
      const text = "g.V().has_label('a')";
      expectFailure('python', text, "g.V().hasLabel('a')", 'tokens', at(text, 'has_label'));
    });

    test('the message names the re-read error', () => {
      expect(failure('go', 'g.V().Out()', 'g.V()\n.Out()').message).toContain("The line break before '.'");
    });
  });

  describe('for a fix', () => {
    test('accepts a respelling that keeps the canonical Gremlin', () => {
      expectPass('python', "g.V().hasLabel('a')", "g.V().has_label('a')", 'fix');
    });

    test('fails a respelling that changes the canonical Gremlin at its first differing character', () => {
      const text = 'g.V().out()';
      expectFailure('python', text, 'g.V().in_()', 'canonical', at(text, 'o'), 'fix');
    });

    test('fails a changed token inside an unchecked span', () => {
      const text = "g.V().map{ it }.hasLabel('a')";
      expectFailure('groovy', text, "g.V().map{ that }.hasLabel('a')", 'tokens', at(text, '{ it }'), 'fix');
    });

    test('still checks re-reading, opaque bodies and comments', () => {
      expectFailure('python', 'g.V().out()', 'g.V().\nout()', 're-read', { start: 6, end: 9 }, 'fix');
      const body = 'g.V().map{ it /* a */ }';
      expectFailure('groovy', body, 'g.V().map{ it /* b */ }', 'opaque', { start: 9, end: body.length }, 'fix');
      const text = "g.V().hasLabel('a')  # c";
      expectFailure('python', text, "g.V().has_label('a')  # d", 'comments', at(text, '# c'), 'fix');
    });
  });
});

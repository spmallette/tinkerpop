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

import { FLAVOR_NAMES, FlavorName } from 'gremlin/language/flavor';
import * as build from '../../format/build.js';
import * as gremlint from '../../index.js';
import { format } from '../format.js';

const span = (text: string, part: string, nth = 0) => {
  let start = text.indexOf(part);
  for (let i = 0; i < nth; i++) start = text.indexOf(part, start + 1);
  if (start < 0) throw new Error(`${part} is not in ${text}`);
  return { start, end: start + part.length };
};

const formatted = (text: string, flavor: FlavorName, options = {}): string => {
  const result = format(text, flavor, options);
  if (result.formatted === null) throw new Error(result.diagnostics.map((d) => d.message).join('\n'));
  return result.formatted;
};

describe('format', () => {
  test('the main entry exports format and FLAVOR_NAMES beside formatQuery', () => {
    expect(gremlint.format).toBe(format);
    expect(gremlint.FLAVOR_NAMES).toBe(FLAVOR_NAMES);
    expect(typeof gremlint.formatQuery).toBe('function');
    expect(gremlint.formatQuery("g.V().out('knows')")).toBe("g.V().out('knows')");
  });

  test.each<[FlavorName, string, string]>([
    [
      'canonical',
      "g.V().has('person', 'name', 'marko').out('knows').values('name')",
      "g.V().has('person', 'name', 'marko').\n  out('knows').\n  values('name')",
    ],
    [
      'groovy',
      "g.V().has('person', 'name', 'marko').out('knows').values('name')",
      "g.V().has('person', 'name', 'marko').\n  out('knows').\n  values('name')",
    ],
    [
      'java',
      'g.V().has("person", "name", "marko").out("knows").values("name").toList()',
      'g.V().has("person", "name", "marko").\n  out("knows").\n  values("name").\n  toList()',
    ],
    [
      'python',
      "g.V().has('person', 'name', 'marko').out('knows').values('name').to_list()",
      "(g.V().has('person', 'name', 'marko').\n  out('knows').\n  values('name').\n  to_list())",
    ],
    [
      'dotnet',
      'g.V().Has("person", "name", "marko").Out("knows").Values<string>("name").ToList()',
      'g.V().Has("person", "name", "marko").\n  Out("knows").\n  Values<string>("name").\n  ToList()',
    ],
    [
      'go',
      'g.V().Has("person", "name", "marko").Out("knows").Values("name").ToList()',
      'g.V().Has("person", "name", "marko").\n  Out("knows").\n  Values("name").\n  ToList()',
    ],
  ])('formats %s', (flavor, text, expected) => {
    const result = format(text, flavor, { maxLineLength: 40 });
    expect(result).toEqual({ formatted: expected, status: 'not-run', diagnostics: [], checked: false });
    expect(formatted(expected, flavor, { maxLineLength: 40 })).toBe(expected);
  });

  test('the defaults are width 80, indentation 0, trailing dots and source g', () => {
    const text = "g.V().hasLabel('person').has('name', 'marko').out('knows').out('created').values('name')";
    expect(formatted(text, 'groovy')).toBe(
      "g.V().hasLabel('person').\n  has('name', 'marko').\n  out('knows').\n  out('created').\n  values('name')",
    );
    expect(
      formatted(text, 'groovy', {
        maxLineLength: 80,
        indentation: 0,
        shouldPlaceDotsAfterLineBreaks: false,
        sourceName: 'g',
      }),
    ).toBe(formatted(text, 'groovy'));
  });

  test('passes indentation and leading dots to the layout', () => {
    expect(
      formatted("g.V().out('knows').values('name')", 'groovy', {
        maxLineLength: 20,
        indentation: 2,
        shouldPlaceDotsAfterLineBreaks: true,
      }),
    ).toBe("  g.V().out('knows')\n    .values('name')");
  });

  test('a query it cannot read gives no text and the positioned reader error', () => {
    const text = 'g.V().\n  has(1 2)';
    expect(format(text, 'groovy')).toEqual({
      formatted: null,
      status: 'invalid',
      diagnostics: [
        {
          source: 'reader',
          code: 'unexpected-token',
          severity: 'error',
          message: "Unexpected '2'.",
          span: span(text, '2'),
          line: 2,
          column: 9,
        },
      ],
      checked: false,
    });
  });

  test('lists unchecked spans as info diagnostics and keeps their text', () => {
    const text = 'g.V().map{ it.get() }.out().filter{ it.get() }';
    const result = format(text, 'groovy');
    expect(result.formatted).toBe(text);
    expect(result.diagnostics.map((d) => [d.source, d.code, d.severity, d.reason, d.span])).toEqual([
      ['check', 'unchecked', 'info', 'opaque', span(text, '{ it.get() }')],
      ['check', 'unchecked', 'info', 'opaque', span(text, '{ it.get() }', 1)],
    ]);
    expect(result.diagnostics.map((d) => d.column)).toEqual([10, 35]);
    expect(result.checked).toBe(false);
  });

  describe('a leading-dot request in go', () => {
    const text = 'g.V().Has("person", "name", "marko").Out("knows")';

    test('keeps trailing dots and adds one option-not-applicable info diagnostic at offset 0', () => {
      const result = format(text, 'go', { maxLineLength: 20, shouldPlaceDotsAfterLineBreaks: true });
      expect(result.formatted).toBe(formatted(text, 'go', { maxLineLength: 20 }));
      expect(result.formatted).not.toMatch(/\n\s*\./);
      expect(result.diagnostics).toEqual([
        {
          source: 'format',
          code: 'option-not-applicable',
          severity: 'info',
          message: 'Go output always puts dots at the end of a line, so shouldPlaceDotsAfterLineBreaks does not apply.',
          span: { start: 0, end: 0 },
          line: 1,
          column: 1,
        },
      ]);
    });

    test('is the only case of option-not-applicable', () => {
      expect(format(text, 'go', { shouldPlaceDotsAfterLineBreaks: false }).diagnostics).toEqual([]);
      for (const flavor of FLAVOR_NAMES.filter((f) => f !== 'go')) {
        const result = format('g.V()', flavor, { shouldPlaceDotsAfterLineBreaks: true });
        expect(result.diagnostics).toEqual([]);
      }
    });
  });

  test('formats its own output to itself', () => {
    const cases: [FlavorName, string][] = [
      ['groovy', "g.V().map{ x ->\n    x.get() /* a */ }.\n  has('a', 1,) // b\n  // c\n  .out()"],
      ['python', "g.V().has('a', 1,).out('knows').values('name')  # c\n"],
      ['javascript', "await g.V().has('a', 1).out('knows').toList();"],
      ['go', 'g.V().Has("name", "a", // c\n).Out("knows")'],
    ];
    for (const [flavor, text] of cases) {
      for (const maxLineLength of [80, 20]) {
        const once = formatted(text, flavor, { maxLineLength });
        expect(formatted(once, flavor, { maxLineLength })).toBe(once);
      }
    }
  });

  describe('when the layout fails', () => {
    afterEach(() => jest.restoreAllMocks());

    test('a layout that throws gives no text and format-failed at offset 0', () => {
      jest.spyOn(build, 'layoutQuery').mockImplementation(() => {
        throw new Error('no layout');
      });
      const result = format('g.V().map{ it }', 'groovy');
      expect(result.formatted).toBeNull();
      expect(result.status).toBe('not-run');
      expect(result.diagnostics.map((d) => [d.source, d.code, d.severity, d.span])).toEqual([
        ['format', 'format-failed', 'error', { start: 0, end: 0 }],
        ['check', 'unchecked', 'info', { start: 9, end: 15 }],
      ]);
      expect(result.diagnostics[0].message).toContain('no layout');
      expect(result.diagnostics[0].message).toContain('This is a gremlint bug; please report it.');
    });

    test('output that changes the meaning is never returned', () => {
      const text = "g.V().has('a', 1).out('b')";
      jest.spyOn(build, 'layoutQuery').mockReturnValue("g.V().has('a', 2).out('b')");
      const result = format(text, 'groovy');
      expect(result.formatted).toBeNull();
      expect(result.status).toBe('not-run');
      expect(result.checked).toBe(false);
      expect(result.diagnostics.map((d) => [d.source, d.code, d.severity, d.span, d.line, d.column])).toEqual([
        ['format', 'format-changed-meaning', 'error', span(text, '1'), 1, 16],
      ]);
      expect(result.diagnostics[0].message).toContain('(tokens: ');
      expect(result.diagnostics[0].message).toContain('This is a gremlint bug; please report it.');
    });

    test('output that does not read again is never returned', () => {
      jest.spyOn(build, 'layoutQuery').mockReturnValue("g.V().has('a', 1)\n.out('b')");
      const result = format("g.V().has('a', 1).out('b')", 'python');
      expect(result.formatted).toBeNull();
      expect(result.diagnostics.map((d) => d.code)).toEqual(['format-changed-meaning']);
      expect(result.diagnostics[0].message).toContain('(re-read: ');
    });
  });
});

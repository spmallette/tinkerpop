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

import { align, group, hard, indent, line, raw, suffix } from '../doc.js';
import { firstLineBreak, render } from '../render.js';

describe('render', () => {
  const chain = group(['g.V().', indent(2, [line(), 'out().', line(), 'count()'])]);

  describe('fit and break', () => {
    test('prints a group flat when it fits', () => {
      expect(render(chain, { width: 80 })).toBe('g.V().out().count()');
    });

    test('breaks every line of a group that does not fit', () => {
      expect(render(chain, { width: 10 })).toBe('g.V().\n  out().\n  count()');
    });

    test('fits a group exactly at the width', () => {
      expect(render(chain, { width: 19 })).toBe('g.V().out().count()');
      expect(render(chain, { width: 18 })).toBe('g.V().\n  out().\n  count()');
    });

    test('prints the flat text of a line in a flat group and none when it breaks', () => {
      const doc = group(['a,', line(' '), 'b']);
      expect(render(doc, { width: 4 })).toBe('a, b');
      expect(render(doc, { width: 3 })).toBe('a,\nb');
    });

    test('counts the rest of the line up to the next possible break', () => {
      const doc = [group(['f(', line(), 'x)']), 'yyyy', line(), 'z'];
      expect(render(group(doc), { width: 80 })).toBe('f(x)yyyyz');
      expect(render(doc, { width: 8 })).toBe('f(x)yyyy\nz');
      expect(render(doc, { width: 7 })).toBe('f(\nx)yyyy\nz');
    });

    test('decides inner groups on their own once the outer group breaks', () => {
      const doc = group(['a(', group(['b(', line(), 'c)']), ',', line(' '), 'dddddddd)']);
      expect(render(doc, { width: 12 })).toBe('a(b(c),\ndddddddd)');
    });

    test('breaks every group at width 0 and leaves text without break points whole', () => {
      expect(render(chain, { width: 0 })).toBe('g.V().\n  out().\n  count()');
      expect(render(group('g.V()'), { width: 0 })).toBe('g.V()');
    });
  });

  describe('indent and align', () => {
    test('adds to the indentation of broken lines', () => {
      const doc = group(['a', indent(2, [line(), 'b', indent(2, [line(), 'c'])])]);
      expect(render(doc, { width: 1 })).toBe('a\n  b\n    c');
    });

    test('aligns broken lines with the column where the aligned part starts', () => {
      const doc = group(['filter(', align(['select(values).', line(), 'count(local))'])]);
      expect(render(doc, { width: 20 })).toBe('filter(select(values).\n       count(local))');
    });

    test('aligns relative to the current column, not the indentation', () => {
      const doc = indent(2, ['x', hard, 'by(', align(group(['a,', line(' '), 'b)']))]);
      expect(render(doc, { width: 6 })).toBe('x\n  by(a,\n     b)');
    });
  });

  describe('hard', () => {
    test('breaks every enclosing group', () => {
      const doc = group(['a', line(), group(['b', line(), 'c', hard, 'd'])]);
      expect(render(doc, { width: 80 })).toBe('a\nb\nc\nd');
    });

    test('leaves a sibling group free to print flat', () => {
      const doc = [group(['a', line(' '), 'b']), hard, 'c'];
      expect(render(doc, { width: 80 })).toBe('a b\nc');
    });

    test('writes no indentation on an empty line', () => {
      const doc = indent(4, ['a', hard, hard, 'b']);
      expect(render(doc, { width: 80 })).toBe('a\n\n    b');
    });
  });

  describe('suffix', () => {
    test('prints just before the next newline and breaks every enclosing group', () => {
      const doc = group(['has(a).', suffix(' // c'), indent(2, [line(), 'out()'])]);
      expect(render(doc, { width: 80 })).toBe('has(a). // c\n  out()');
    });

    test('prints at the end of the output when no newline follows', () => {
      expect(render(['g.V().out()', suffix('  # c')], { width: 80 })).toBe('g.V().out()  # c');
    });

    test('drops generated spaces before the suffix', () => {
      expect(render(['a, ', suffix(' // c'), hard, 'b'], { width: 80 })).toBe('a, // c\nb');
    });
  });

  describe('raw', () => {
    test('keeps trailing spaces and CRLF line breaks unchanged', () => {
      const body = '{ it  \r\n    .get()  }  ';
      const doc = group(['map', raw(body), line(), 'x']);
      expect(render(doc, { width: 80, newline: '\r\n' })).toBe('map' + body + '\r\nx');
    });

    test('breaks every enclosing group when it holds a newline', () => {
      const doc = group(['a', line(), raw('b\nc')]);
      expect(render(doc, { width: 80 })).toBe('a\nb\nc');
    });

    test('lets a group without a newline in it print flat', () => {
      expect(render(group(['a', line(' '), raw('b  ')]), { width: 80 })).toBe('a b  ');
    });

    test('continues the column after its last line', () => {
      const doc = [raw('{ x\n  y }'), group(['.', line(), 'zz'])];
      expect(render(doc, { width: 8 })).toBe('{ x\n  y }.zz');
      expect(render(doc, { width: 7 })).toBe('{ x\n  y }.\nzz');
    });
  });

  describe('width', () => {
    test('counts an astral character as 2', () => {
      const doc = group(['a', line(), '😀']);
      expect(render(doc, { width: 3 })).toBe('a😀');
      expect(render(doc, { width: 2 })).toBe('a\n😀');
    });

    test('writes no space before a generated newline', () => {
      const doc = group(['a,', line(' '), 'b, ', line(), 'c']);
      expect(render(doc, { width: 3 })).toBe('a,\nb,\nc');
    });
  });

  describe('line breaks', () => {
    test('writes the line break it is given', () => {
      expect(render(chain, { width: 10, newline: '\r\n' })).toBe('g.V().\r\n  out().\r\n  count()');
    });

    test('finds the first line break the input uses', () => {
      expect(firstLineBreak('a\r\nb\nc')).toBe('\r\n');
      expect(firstLineBreak('a\nb\r\nc')).toBe('\n');
      expect(firstLineBreak('\r\n')).toBe('\r\n');
      expect(firstLineBreak('a')).toBe('\n');
    });
  });

  // The fit and width cases of the old printer's layout utilities, on the document renderer.
  describe('fit and width cases carried over from the old printer', () => {
    const simple = group(['g.', line(), 'V()']);
    const long = group(['veryLongTraversal', line(), 'Definition']);

    test('prints a query that fits flat', () => {
      expect(render(simple, { width: 20 })).toBe('g.V()');
    });

    test('breaks a query that exceeds the width', () => {
      expect(render(long, { width: 20 })).toBe('veryLongTraversal\nDefinition');
    });

    test('counts the indentation against the width', () => {
      expect(render(simple, { width: 20, indentation: 15 })).toBe('               g.V()');
      expect(render(simple, { width: 20, indentation: 16 })).toBe('                g.\n                V()');
    });

    test('counts the column where the group starts against the width', () => {
      const before = 'x'.repeat(16);
      expect(render([before, simple], { width: 21 })).toBe(before + 'g.V()');
      expect(render([before, simple], { width: 20 })).toBe(before + 'g.\nV()');
    });

    test('measures the flat width of a group without surrounding spaces', () => {
      expect(render(simple, { width: 5 })).toBe('g.V()');
      expect(render(simple, { width: 4 })).toBe('g.\nV()');
      expect(render(['x'.repeat(10), simple], { width: 15 })).toBe('x'.repeat(10) + 'g.V()');
    });
  });
});

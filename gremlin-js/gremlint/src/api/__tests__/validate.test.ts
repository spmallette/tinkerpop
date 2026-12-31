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

import { format } from '../format.js';
import { lint } from '../lint.js';
import * as checked from '../check.js';

const query = 'g.V().out()';

const call =
  (...args: unknown[]) =>
  () =>
    (format as (...a: unknown[]) => unknown)(...args);

describe('format input validation', () => {
  describe('text', () => {
    test.each([undefined, null, 1, ['g.V()'], { query }])('%j is a TypeError', (text) => {
      expect(call(text, 'groovy')).toThrow(
        new TypeError(
          `text must be a string, not ${text === null ? 'null' : Array.isArray(text) ? 'an array' : typeof text}`,
        ),
      );
    });

    test('an empty text is the reader error empty-query', () => {
      const result = format('', 'groovy');
      expect(result.formatted).toBeNull();
      expect(result.status).toBe('invalid');
      expect(result.diagnostics.map((d) => [d.source, d.code])).toEqual([['reader', 'empty-query']]);
    });
  });

  describe('flavor', () => {
    test.each([undefined, null, 1, true])('%j is a TypeError listing the flavors', (flavor) => {
      expect(call(query, flavor)).toThrow(TypeError);
      expect(call(query, flavor)).toThrow(
        'flavor must be one of canonical, groovy, java, python, javascript, dotnet, go',
      );
      expect(call(query, flavor)).not.toThrow('second argument');
    });

    test('an options object in the flavor position is a TypeError saying the second argument is now the flavor', () => {
      expect(call(query, { maxLineLength: 40 })).toThrow(TypeError);
      expect(call(query, { maxLineLength: 40 })).toThrow(
        'The second argument is now the flavor: formatQuery(query, options) became format(query, flavor, options)',
      );
    });

    test.each(['gremlin', 'Groovy', 'csharp', ''])('%j is a RangeError listing the flavors', (flavor) => {
      expect(call(query, flavor)).toThrow(
        new RangeError(
          `flavor must be one of canonical, groovy, java, python, javascript, dotnet, go; got ${JSON.stringify(flavor)}`,
        ),
      );
    });
  });

  describe('options', () => {
    test('undefined and an empty object take the defaults', () => {
      expect(format(query, 'groovy', undefined)).toEqual(format(query, 'groovy', {}));
      expect(format(query, 'groovy', Object.create(null))).toEqual(format(query, 'groovy'));
    });

    test.each([null, 1, 'x', [1], new Date(0), new Map()])('%p is a TypeError', (options) => {
      expect(call(query, 'groovy', options)).toThrow(TypeError);
      expect(call(query, 'groovy', options)).toThrow('options must be a plain object');
    });

    test.each(['maxLinelength', 'indent', 'rules', 'fix'])(
      'the unknown key %s is a RangeError naming the accepted keys',
      (key) => {
        expect(call(query, 'groovy', { [key]: 1 })).toThrow(
          new RangeError(
            `Unknown option ${JSON.stringify(key)}; the options are indentation, maxLineLength, shouldPlaceDotsAfterLineBreaks, sourceName`,
          ),
        );
      },
    );

    test('an option given as undefined is omitted', () => {
      const options = {
        indentation: undefined,
        maxLineLength: undefined,
        shouldPlaceDotsAfterLineBreaks: undefined,
        sourceName: undefined,
      };
      expect(format(query, 'groovy', options)).toEqual(format(query, 'groovy'));
    });
  });

  describe('indentation', () => {
    test.each(['2', true, null, 2n])('%p is a TypeError', (indentation) => {
      expect(call(query, 'groovy', { indentation })).toThrow(TypeError);
      expect(call(query, 'groovy', { indentation })).toThrow('indentation must be an integer from 0 to 1000');
    });

    test.each([-1, 1001, 1.5, NaN, Infinity, 1e9])('%p is a RangeError naming the limits', (indentation) => {
      expect(call(query, 'groovy', { indentation })).toThrow(
        new RangeError(`indentation must be an integer from 0 to 1000; got ${indentation}`),
      );
    });

    test.each([0, 1000])('%p is accepted', (indentation) => {
      expect(format(query, 'groovy', { indentation }).formatted).toBe(' '.repeat(indentation) + query);
    });
  });

  describe('maxLineLength', () => {
    test.each(['80', false, null])('%p is a TypeError', (maxLineLength) => {
      expect(call(query, 'groovy', { maxLineLength })).toThrow(TypeError);
      expect(call(query, 'groovy', { maxLineLength })).toThrow('maxLineLength must be an integer of at least 0');
    });

    test.each([-1, 0.5, NaN, Infinity])('%p is a RangeError naming the limit', (maxLineLength) => {
      expect(call(query, 'groovy', { maxLineLength })).toThrow(
        new RangeError(`maxLineLength must be an integer of at least 0; got ${maxLineLength}`),
      );
    });

    test('0 and a large value are accepted', () => {
      expect(format('g.V()', 'groovy', { maxLineLength: 0 }).formatted).toBe('g.V()');
      expect(format(query, 'groovy', { maxLineLength: Number.MAX_SAFE_INTEGER }).formatted).toBe(query);
    });
  });

  describe('shouldPlaceDotsAfterLineBreaks', () => {
    test.each(['true', 1, null])('%p is a TypeError', (shouldPlaceDotsAfterLineBreaks) => {
      expect(call(query, 'groovy', { shouldPlaceDotsAfterLineBreaks })).toThrow(
        new TypeError(
          `shouldPlaceDotsAfterLineBreaks must be a boolean, not ${shouldPlaceDotsAfterLineBreaks === null ? 'null' : typeof shouldPlaceDotsAfterLineBreaks}`,
        ),
      );
    });
  });

  describe('sourceName', () => {
    test.each([1, null, ['g']])('%p is a RangeError', (sourceName) => {
      expect(call(query, 'groovy', { sourceName })).toThrow(RangeError);
      expect(call(query, 'groovy', { sourceName })).toThrow('sourceName must be one identifier');
    });

    test.each<[string, string]>([
      ['groovy', ''],
      ['groovy', 'a b'],
      ['groovy', '1g'],
      ['groovy', '__'],
      ['groovy', 'null'],
      ['python', 'None'],
      ['go', 'gremlingo'],
      ['go', 'nil'],
    ])('%s rejects %j with a RangeError naming the rule', (flavor, sourceName) => {
      expect(call(`${sourceName}.V()`, flavor, { sourceName })).toThrow(RangeError);
      expect(call(`${sourceName}.V()`, flavor, { sourceName })).toThrow(/^The source name (must|cannot)/);
    });

    test.each<[string, string]>([
      ['python', 'def'],
      ['python', 'lambda'],
      ['java', 'class'],
      ['javascript', 'await'],
      ['go', 'func'],
      ['dotnet', 'new'],
    ])('%s returns a positioned reader error for the keyword %j as the source name', (flavor, sourceName) => {
      const text = `${sourceName}.V()`;
      const expected = {
        source: 'reader',
        code: 'not-a-query',
        severity: 'error',
        span: { start: 0, end: sourceName.length },
        line: 1,
        column: 1,
      };
      const results = [
        format(text, flavor as never, { sourceName }),
        checked.format(text, flavor as never, { sourceName }),
        lint(text, flavor as never, { sourceName }),
        checked.lint(text, flavor as never, { sourceName }),
      ];
      for (const result of results) {
        expect(result.status).toBe('invalid');
        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]).toMatchObject(expected);
        expect(result.diagnostics[0].message).toContain(`reserves as a keyword`);
      }
      expect(results[0]).toHaveProperty('formatted', null);
      expect(results[1]).toHaveProperty('formatted', null);
      expect(results[2]).toHaveProperty('fixed', null);
      expect(results[3]).toHaveProperty('fixed', null);
    });

    test('a valid name is the source the query starts from', () => {
      expect(format('social.V().out()', 'groovy', { sourceName: 'social' }).formatted).toBe('social.V().out()');
      expect(format('g.V()', 'groovy', { sourceName: 'social' }).diagnostics[0].source).toBe('reader');
    });
  });

  test('arguments are checked in order, before the query is read', () => {
    expect(call(1, 2, 3)).toThrow('text must be a string');
    expect(call('g.V(', 'groovy', { indentation: -1 })).toThrow(RangeError);
    expect(call('g.V(', 'nope', { indentation: -1 })).toThrow('flavor must be one of');
  });
});

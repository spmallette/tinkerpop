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

jest.mock('gremlin/language', () => {
  const actual = jest.requireActual('gremlin/language');
  return { ...actual, validateGremlin: jest.fn(actual.validateGremlin) };
});

import { GremlinCheckError, validateGremlin } from 'gremlin/language';
import { format, lint } from '../check.js';

const throwCheckError = () => {
  throw new GremlinCheckError('The Gremlin parser failed on the canonical text', "g.V().out('knows')", new Error());
};

describe('the grammar check of the check entry', () => {
  test('a groovy query the grammar accepts is valid and checked', () => {
    const text = "g.V().out('knows')";
    expect(format(text, 'groovy')).toEqual({ formatted: text, status: 'valid', diagnostics: [], checked: true });
    expect(lint(text, 'groovy')).toEqual({ fixed: text, status: 'valid', diagnostics: [], checked: true });
  });

  test('a query the grammar rejects is invalid with a gremlin-syntax error at the offending text, and keeps its text', () => {
    const text = 'g.V().out(1)';
    const start = text.indexOf('1');
    for (const result of [format(text, 'groovy'), lint(text, 'groovy')]) {
      expect(result.status).toBe('invalid');
      expect(result.checked).toBe(false);
      expect(result.diagnostics).toEqual([
        expect.objectContaining({
          source: 'check',
          code: 'gremlin-syntax',
          severity: 'error',
          span: { start, end: start + 1 },
          line: 1,
          column: start + 1,
        }),
      ]);
    }
    expect(format(text, 'groovy').formatted).toBe(text);
    expect(lint(text, 'groovy').fixed).toBe(text);
  });

  test('a closure query is partial with its unchecked span', () => {
    const text = 'g.V().map{ it.get() }';
    const closure = { start: text.indexOf('{'), end: text.length };
    for (const result of [format(text, 'groovy'), lint(text, 'groovy')]) {
      expect(result.status).toBe('partial');
      expect(result.checked).toBe(false);
      expect(result.diagnostics.map(({ code, span, reason }) => ({ code, span, reason }))).toEqual([
        { code: 'unchecked', span: closure, reason: 'opaque' },
      ]);
    }
  });

  test('a host variable the grammar cannot take is partial with its unchecked span', () => {
    const text = 'g.V(g).out()';
    const result = format(text, 'java');
    expect(result.status).toBe('partial');
    expect(result.diagnostics.map(({ code, span, reason }) => ({ code, span, reason }))).toEqual([
      { code: 'unchecked', span: { start: 4, end: 5 }, reason: 'host-variable' },
    ]);
  });

  test('a check that throws gives a check-failed error, not-run and the formatted text', () => {
    const text = "g.V().out('knows')";
    jest.mocked(validateGremlin).mockImplementationOnce(throwCheckError);
    const formatted = format(text, 'groovy');
    jest.mocked(validateGremlin).mockImplementationOnce(throwCheckError);
    const linted = lint(text, 'groovy');
    expect(formatted.formatted).toBe(text);
    expect(linted.fixed).toBe(text);
    for (const result of [formatted, linted]) {
      expect(result.status).toBe('not-run');
      expect(result.checked).toBe(false);
      expect(result.diagnostics).toEqual([
        expect.objectContaining({
          source: 'check',
          code: 'check-failed',
          severity: 'error',
          span: { start: 0, end: 0 },
          line: 1,
          column: 1,
        }),
      ]);
    }
  });
});

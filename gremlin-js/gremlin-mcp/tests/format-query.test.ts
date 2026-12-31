/*
 *  Licensed to the Apache Software Foundation (ASF) under one
 *  or more contributor license agreements.  See the NOTICE file
 *  distributed with this work for additional information
 *  regarding copyright ownership.  The ASF licenses this file
 *  to you under the Apache License, Version 2.0 (the
 *  "License"); you may not use this file except in compliance
 *  with the License.  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing,
 *  software distributed under the License is distributed on an
 *  "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 *  KIND, either express or implied.  See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

import { describe, it, expect } from '@jest/globals';
import { FLAVOR_NAMES } from 'gremlint/check';
import {
  FORMAT_FLAVORS,
  formatGremlinQuery,
  formatQueryInputSchema,
  type FormatQueryInput,
} from '../src/handlers/format-query.js';

const PERSON_NAMES = `g.V().hasLabel('person').has('name','marko').out('knows').values('name')`;
const PYTHON_QUERY = `g.V().has_label('person').out('knows').values('name')`;

const run = (input: FormatQueryInput) => formatGremlinQuery(formatQueryInputSchema.parse(input));

describe('formatGremlinQuery', () => {
  it('formats a valid groovy query and reports it valid', () => {
    const result = run({ query: PERSON_NAMES, flavor: 'groovy', maxLineLength: 40 });
    expect(result.success).toBe(true);
    if (!('formattedQuery' in result)) throw new Error('expected a formatted query');
    expect(result.formattedQuery.split('\n').length).toBeGreaterThan(1);
    expect(result.status).toBe('valid');
  });

  it('wraps a broken python query in parentheses, and the result formats to itself', () => {
    const result = run({ query: PYTHON_QUERY, flavor: 'python', maxLineLength: 40 });
    if (!('formattedQuery' in result)) throw new Error('expected a formatted query');
    const formatted = result.formattedQuery;
    expect(formatted.startsWith('(')).toBe(true);
    expect(formatted.endsWith(')')).toBe(true);
    expect(formatted.split('\n').length).toBeGreaterThan(1);
    const again = run({ query: formatted, flavor: 'python', maxLineLength: 40 });
    expect(again).toMatchObject({ success: true, formattedQuery: formatted });
  });

  it('adds no parentheses to a python query that fits the default width', () => {
    const result = run({ query: PYTHON_QUERY, flavor: 'python' });
    if (!('formattedQuery' in result)) throw new Error('expected a formatted query');
    expect(result.formattedQuery).not.toContain('(g');
    expect(result.formattedQuery.startsWith('g.')).toBe(true);
  });

  it('reports a statement as a reader error on line 1', () => {
    const result = run({ query: 'x = g.V()', flavor: 'groovy' });
    expect(result.success).toBe(false);
    if (!('diagnostics' in result)) throw new Error('expected diagnostics');
    const errors = result.diagnostics.filter(d => d.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ source: 'reader', line: 1 });
    expect(result.error.message).toBe(
      `${errors[0].message} (line ${errors[0].line}, column ${errors[0].column})`
    );
    expect(result).not.toHaveProperty('formattedQuery');
  });

  it('reports a groovy closure as partial with an unchecked span', () => {
    const result = run({ query: `g.V().filter{ it.get().value('age') > 30 }`, flavor: 'groovy' });
    expect(result.success).toBe(true);
    if (!('status' in result)) throw new Error('expected a status');
    expect(result.status).toBe('partial');
    expect(result.diagnostics.some(d => d.code === 'unchecked')).toBe(true);
  });

  it.each([
    ['groovy', '__'],
    ['go', 'gremlingo'],
  ] as const)('rejects traversalSource %s/%s with a message naming the rule', (flavor, name) => {
    const result = run({ query: 'g.V()', flavor, traversalSource: name });
    expect(result.success).toBe(false);
    expect(result).not.toHaveProperty('status');
    if (!('error' in result)) throw new Error('expected an error');
    expect(result.error.message).toContain(`The source name cannot be ${name}`);
    expect(result.error).not.toHaveProperty('stack');
    expect(result.error).not.toHaveProperty('name');
  });
});

describe('formatQueryInputSchema', () => {
  it('requires a flavor', () => {
    expect(formatQueryInputSchema.safeParse({ query: 'g.V()' }).success).toBe(false);
  });

  it('rejects a flavor it does not know', () => {
    expect(formatQueryInputSchema.safeParse({ query: 'g.V()', flavor: 'auto' }).success).toBe(
      false
    );
  });

  it('accepts an indentation of at most 1000', () => {
    const parse = (indentation: number) =>
      formatQueryInputSchema.safeParse({ query: 'g.V()', flavor: 'groovy', indentation }).success;
    expect(parse(1000)).toBe(true);
    expect(parse(1001)).toBe(false);
  });

  it('lists the flavors of gremlint in its order', () => {
    expect([...FORMAT_FLAVORS]).toEqual([...FLAVOR_NAMES]);
  });
});

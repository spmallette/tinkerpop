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

import fs from 'fs';
import path from 'path';
import type { FlavorName } from 'gremlin/language/flavor';
import { lint } from '../../../api/lint.js';
import { ruleCases } from '../../__tests__/ruleCases.js';
import { DEPRECATED_STEP_FORMS, deprecatedStep } from '../deprecated-step.js';

const GRAMMAR = path.join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  '..',
  '..',
  'gremlin-language',
  'src',
  'main',
  'antlr4',
  'Gremlin.g4',
);

ruleCases(deprecatedStep, {
  valid: [
    { flavor: 'canonical', query: "g.V().match('a').select('a')" },
    { flavor: 'canonical', query: 'g.V().match()' },
    { flavor: 'groovy', query: "g.V().match('a', [x: 1])" },
    { flavor: 'groovy', query: 'g.V().match(x)' },
    { flavor: 'java', query: 'g.V().match("a")' },
    { flavor: 'python', query: "g.V().match('a')" },
    { flavor: 'javascript', query: "g.V().match('a')" },
    { flavor: 'dotnet', query: 'g.V().Match<object>("a")' },
    { flavor: 'go', query: 'g.V().Match("a")' },
  ],
  invalid: [
    {
      flavor: 'canonical',
      query: "g.V().match(__.as('a').out().as('b'), __.as('b').in().as('c')).select('a')",
      diagnostics: [{ line: 1, column: 7, endColumn: 12 }],
    },
    {
      flavor: 'canonical',
      query: "g.V().where(__.match(__.as('a').out()))",
      diagnostics: [{ line: 1, column: 16, endColumn: 21 }],
    },
    {
      flavor: 'groovy',
      query: "g.V().match(as('a').out().as('b'))",
      diagnostics: [{ line: 1, column: 7, endColumn: 12 }],
    },
    {
      flavor: 'groovy',
      query: 'g.V().where(match(out()))',
      diagnostics: [{ line: 1, column: 13, endColumn: 18 }],
    },
    {
      flavor: 'java',
      query: 'g.V().\n  match(__.as("a").out().as("b"))',
      diagnostics: [{ line: 2, column: 3, endColumn: 8 }],
    },
    {
      flavor: 'python',
      query: "g.V().match(__.as_('a').out().as_('b'))",
      diagnostics: [{ line: 1, column: 7, endColumn: 12 }],
    },
    {
      flavor: 'python',
      query: 'g.V().where(match(out()))',
      diagnostics: [{ line: 1, column: 13, endColumn: 18 }],
    },
    {
      flavor: 'javascript',
      query: "g.V().match(__.as('a').out().as('b'))",
      diagnostics: [{ line: 1, column: 7, endColumn: 12 }],
    },
    {
      flavor: 'dotnet',
      query: 'g.V().Match<object>(__.As("a").Out(), __.In())',
      diagnostics: [{ line: 1, column: 7, endColumn: 12 }],
    },
    {
      flavor: 'go',
      query: 'g.V().Match(gremlingo.T__.As("a").Out())',
      diagnostics: [{ line: 1, column: 7, endColumn: 12 }],
    },
  ],
});

describe('deprecated-step messages', () => {
  const cases: [FlavorName, string, string][] = [
    [
      'canonical',
      'g.V().match(__.out())',
      '`match()` with traversal arguments is deprecated since 4.0; use `match(String)`',
    ],
    ['groovy', 'g.V().match(out())', '`match()` with traversal arguments is deprecated since 4.0; use `match(String)`'],
    [
      'java',
      'g.V().match(__.out())',
      '`match()` with traversal arguments is deprecated since 4.0; use `match(String)`',
    ],
    ['python', 'g.V().match(__.out())', '`match()` with traversal arguments is deprecated since 4.0; use `match(str)`'],
    [
      'javascript',
      'g.V().match(__.out())',
      '`match()` with traversal arguments is deprecated since 4.0; use `match(String)`',
    ],
    [
      'dotnet',
      'g.V().Match<object>(__.Out())',
      '`Match()` with traversal arguments is deprecated since 4.0; use `Match(string)`',
    ],
    [
      'go',
      'g.V().Match(gremlingo.T__.Out())',
      '`Match()` with traversal arguments is deprecated since 4.0; use `Match(string)`',
    ],
  ];

  test.each(cases)('%s: %s', (flavor, query, message) => {
    const found = lint(query, flavor).diagnostics.filter((d) => d.code === 'deprecated-step');
    expect(found.map((d) => ({ severity: d.severity, message: d.message, fix: d.fix }))).toEqual([
      { severity: 'warning', message, fix: undefined },
    ]);
  });
});

describe('the deprecated step forms', () => {
  test('have one entry per alternative that Gremlin.g4 marks deprecated', () => {
    const marked = fs
      .readFileSync(GRAMMAR, 'utf8')
      .split(/\r?\n/)
      .filter((line) => /\/\/\s*deprecated\s*$/.test(line))
      .map((line) => {
        const label = /#\s*(\w+)/.exec(line);
        if (!label) throw new Error(`A deprecated Gremlin.g4 alternative has no label: ${line.trim()}`);
        return label[1];
      });
    expect(marked.length).toBeGreaterThan(0);
    expect(DEPRECATED_STEP_FORMS.map((form) => form.alternative).sort()).toEqual(marked.sort());
  });
});

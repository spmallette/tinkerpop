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

import { lint } from '../../../api/lint.js';
import { ruleCases } from '../../__tests__/ruleCases.js';
import { stringQuotes } from '../string-quotes.js';

const single = { prefer: 'single' };

ruleCases(stringQuotes, {
  valid: [
    { flavor: 'canonical', query: 'g.V().has("name", "marko")' },
    { flavor: 'canonical', query: "g.V().has('name', 'marko')", options: single },
    { flavor: 'canonical', query: "g.V().has(\"name\", 'it\\'s')" },
    { flavor: 'groovy', query: 'g.V().has("name", "marko")' },
    { flavor: 'groovy', query: 'g.V().has("price", \'$5\')' },
    { flavor: 'groovy', query: "g.V().has('name', \"don't\")", options: single },
    { flavor: 'groovy', query: "g.V().has(\"name\", '''marko''')" },
    { flavor: 'python', query: 'g.V().has("name", "marko")' },
    { flavor: 'python', query: "g.V().has(r'name', u'marko', 'a' 'b')" },
    { flavor: 'python', query: "g.V().has('''name''', 'a\\nb')" },
    { flavor: 'javascript', query: 'g.V().has("name", `marko`)' },
    { flavor: 'javascript', query: "g.V().has('name', 'marko')", options: single },
    { flavor: 'java', query: 'g.V().has("name", "marko").is(\'a\')', options: single },
    { flavor: 'dotnet', query: 'g.V().Has("name", "marko").Is(\'a\')', options: single },
    { flavor: 'go', query: 'g.V().Has("name", "marko").Is(\'a\')', options: single },
  ],
  invalid: [
    {
      flavor: 'canonical',
      query: "g.V().has('name', 'marko')",
      diagnostics: [
        { line: 1, column: 11, endColumn: 17 },
        { line: 1, column: 19, endColumn: 26 },
      ],
      output: 'g.V().has("name", "marko")',
    },
    {
      flavor: 'groovy',
      query: "g.V().has('name', \"marko\").values('$')",
      options: single,
      diagnostics: [{ line: 1, column: 19, endColumn: 26 }],
      output: "g.V().has('name', 'marko').values('$')",
    },
    {
      flavor: 'groovy',
      query: "g.V().has('name', '$')",
      diagnostics: [{ line: 1, column: 11, endColumn: 17 }],
      output: 'g.V().has("name", \'$\')',
    },
    {
      flavor: 'python',
      query: "g.V().has('name', 'marko').to_list()",
      diagnostics: [
        { line: 1, column: 11, endColumn: 17 },
        { line: 1, column: 19, endColumn: 26 },
      ],
      output: 'g.V().has("name", "marko").to_list()',
    },
    {
      flavor: 'javascript',
      query: 'g.V().has("name", `marko`).values("age")',
      options: single,
      diagnostics: [
        { line: 1, column: 11, endColumn: 17 },
        { line: 1, column: 35, endColumn: 40 },
      ],
      output: "g.V().has('name', `marko`).values('age')",
    },
  ],
});

describe('string-quotes', () => {
  test('is off by default', () => {
    expect(lint("g.V().has('name', 'marko')", 'groovy').diagnostics.filter((d) => d.code === 'string-quotes')).toEqual(
      [],
    );
  });

  test('names the string as written and carries a safe fix that requotes it', () => {
    const found = lint("g.V('a')", 'javascript', { rules: { 'string-quotes': 'info' } }).diagnostics.filter(
      (d) => d.code === 'string-quotes',
    );
    expect(found.map((d) => ({ severity: d.severity, message: d.message, fix: d.fix }))).toEqual([
      {
        severity: 'info',
        message: "`'a'` is single-quoted; use double quotes",
        fix: {
          kind: 'safe',
          description: 'Replace `\'a\'` with `"a"`',
          edits: [{ span: { start: 4, end: 7 }, text: '"a"' }],
        },
      },
    ]);
  });

  test.each([
    [{ prefer: 'backtick' }, /"string-quotes".*"prefer"/],
    [{ quotes: 'single' }, /"string-quotes".*"quotes"/],
    ['single', /"string-quotes"/],
  ])('rejects the options %j', (options, message) => {
    expect(() => lint('g.V()', 'groovy', { rules: { 'string-quotes': ['warning', options] } })).toThrow(RangeError);
    expect(() => lint('g.V()', 'groovy', { rules: { 'string-quotes': ['warning', options] } })).toThrow(message);
  });
});

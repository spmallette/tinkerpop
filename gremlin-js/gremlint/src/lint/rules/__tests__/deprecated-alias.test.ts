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

import { canonicalize, readGremlin } from 'gremlin/language/flavor';
import { lint } from '../../../api/lint.js';
import { ruleCases } from '../../__tests__/ruleCases.js';
import { deprecatedAlias } from '../deprecated-alias.js';

ruleCases(deprecatedAlias, {
  valid: [
    { flavor: 'python', query: "g.V().has_label('person').to_list()" },
    { flavor: 'python', query: "g.V().has('name', TextP.starting_with('ma'))" },
    { flavor: 'python', query: "g.with_side_effect('a', 1).add_v('person')" },
    { flavor: 'javascript', query: "g.V().hasLabel('person').toList()" },
    { flavor: 'java', query: 'g.V().hasLabel("person").toList()' },
  ],
  invalid: [
    {
      flavor: 'python',
      query: "g.V().hasLabel('person')",
      diagnostics: [{ line: 1, column: 7, endColumn: 15 }],
      output: "g.V().has_label('person')",
    },
    {
      flavor: 'python',
      query: "g.V().has_key_('name').toList()",
      diagnostics: [
        { line: 1, column: 7, endColumn: 15 },
        { line: 1, column: 24, endColumn: 30 },
      ],
      output: "g.V().has_key('name').to_list()",
    },
    {
      flavor: 'python',
      query: "g.V().has('name', TextP.startingWith('ma'))",
      diagnostics: [{ line: 1, column: 25, endColumn: 37 }],
      output: "g.V().has('name', TextP.starting_with('ma'))",
    },
    {
      flavor: 'python',
      query: "g.withSideEffect('a', 1).addV('person')",
      diagnostics: [
        { line: 1, column: 3, endColumn: 17 },
        { line: 1, column: 26, endColumn: 30 },
      ],
      output: "g.with_side_effect('a', 1).add_v('person')",
    },
    {
      flavor: 'python',
      query: "g.V().where(__.outE('knows'))",
      diagnostics: [{ line: 1, column: 16, endColumn: 20 }],
      output: "g.V().where(__.out_e('knows'))",
    },
  ],
});

const canonicalText = (query: string): string => {
  const read = readGremlin(query, 'python');
  if (!read.ok) throw new Error(read.error.message);
  return canonicalize(read.tree).text;
};

describe('deprecated-alias findings', () => {
  test('name the spelling as written, warn and carry a safe fix to the current spelling', () => {
    const found = lint("g.V().hasLabel('person')", 'python').diagnostics.filter((d) => d.code === 'deprecated-alias');
    expect(found.map((d) => ({ severity: d.severity, message: d.message, fix: d.fix }))).toEqual([
      {
        severity: 'warning',
        message: '`hasLabel` is deprecated in gremlin-python; use `has_label`',
        fix: {
          kind: 'safe',
          description: 'Replace `hasLabel` with `has_label`',
          edits: [{ span: { start: 6, end: 14 }, text: 'has_label' }],
        },
      },
    ]);
  });

  test('have fixes that keep the canonical Gremlin of the query', () => {
    const query = "g.withSideEffect('a', 1).V().hasLabel('person').where(__.outE('knows')).toList()";
    const edits = lint(query, 'python')
      .diagnostics.filter((d) => d.code === 'deprecated-alias')
      .flatMap((d) => d.fix!.edits)
      .sort((a, b) => b.span.start - a.span.start);
    const fixed = edits.reduce((out, e) => out.slice(0, e.span.start) + e.text + out.slice(e.span.end), query);
    expect(fixed).toBe("g.with_side_effect('a', 1).V().has_label('person').where(__.out_e('knows')).to_list()");
    expect(canonicalText(fixed)).toBe(canonicalText(query));
  });
});

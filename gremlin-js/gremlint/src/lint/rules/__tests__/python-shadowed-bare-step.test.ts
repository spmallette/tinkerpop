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
import { pythonShadowedBareStep } from '../python-shadowed-bare-step.js';

ruleCases(pythonShadowedBareStep, {
  valid: [
    { flavor: 'python', query: "g.V().where(__.values('name'))" },
    { flavor: 'python', query: "g.V().where(out('knows')).values('name').local(__.limit(2))" },
    { flavor: 'python', query: 'g.V().group().by(T.label).by(Column.values)' },
    { flavor: 'javascript', query: "g.V().where(values('name'))" },
    { flavor: 'groovy', query: "g.V().where(values('name'))" },
  ],
  invalid: [
    {
      flavor: 'python',
      query: "g.V().where(values('name'))",
      diagnostics: [{ line: 1, column: 13, endColumn: 19 }],
      output: "g.V().where(values('name'))",
    },
    {
      flavor: 'python',
      query: "g.V().where(and_(out('a'), in_v()))",
      diagnostics: [
        { line: 1, column: 13, endColumn: 17 },
        { line: 1, column: 28, endColumn: 32 },
      ],
    },
    {
      flavor: 'python',
      query: "g.V().\\\n  local(label().is_('person'))",
      diagnostics: [{ line: 2, column: 9, endColumn: 14 }],
    },
  ],
});

const canonicalText = (query: string): string => {
  const read = readGremlin(query, 'python');
  if (!read.ok) throw new Error(read.error.message);
  return canonicalize(read.tree).text;
};

describe('python-shadowed-bare-step findings', () => {
  test('are errors that name the call and suggest the anonymous traversal prefix', () => {
    const found = lint("g.V().where(values('name'))", 'python').diagnostics.filter(
      (d) => d.code === 'python-shadowed-bare-step',
    );
    expect(found.map((d) => ({ severity: d.severity, message: d.message, fix: d.fix }))).toEqual([
      {
        severity: 'error',
        message:
          '`values()` does not call the step in gremlin-python, because `load_statics` binds `values` to an enum ' +
          'member; use `__.values()`',
        fix: {
          kind: 'suggestion',
          description: 'Insert `__.`',
          edits: [{ span: { start: 12, end: 12 }, text: '__.' }],
        },
      },
    ]);
  });

  test('are never applied by fix', () => {
    const query = "g.V().where(values('name'))";
    expect(lint(query, 'python', { fix: true }).fixed).toBe(query);
  });

  test('have suggestions that turn the call into the step', () => {
    const query = "g.V().where(values('name'))";
    const [edit] = lint(query, 'python').diagnostics.find((d) => d.code === 'python-shadowed-bare-step')!.fix!.edits;
    const suggested = query.slice(0, edit.span.start) + edit.text + query.slice(edit.span.end);
    expect(suggested).toBe("g.V().where(__.values('name'))");
    expect(canonicalText(suggested)).not.toBe(canonicalText(query));
  });
});

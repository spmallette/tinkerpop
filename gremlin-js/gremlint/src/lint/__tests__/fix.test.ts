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

// Adds a rule whose safe fix changes the query, which the fix check must reject.
jest.mock('../rules/index.js', () => {
  const actual = jest.requireActual('../rules/index.js');
  return {
    RULES: [
      ...actual.RULES,
      {
        id: 'wrong-fix',
        description: 'Replaces the label person with software, which changes the query.',
        defaultSetting: 'off',
        flavors: 'all',
        fix: 'safe',
        check: (tree: { text: string }, context: { report: (r: unknown) => void }) => {
          const start = tree.text.indexOf("'person'");
          if (start < 0) return;
          const span = { start, end: start + "'person'".length };
          context.report({ span, message: 'The label is person.', fix: [{ span, text: "'software'" }] });
        },
      },
    ],
  };
});

import { lint } from '../../api/lint.js';

const query = "g.V().hasLabel('person')";
const aliasFixed = "g.V().has_label('person')";

describe('lint with fix', () => {
  test('applies a safe fix and returns the diagnostics of a fresh lint of the fixed text', () => {
    const result = lint(query, 'python', { fix: true });
    expect(result.fixed).toBe(aliasFixed);
    expect(result.diagnostics).toEqual(lint(aliasFixed, 'python').diagnostics);
    expect(result.diagnostics.filter((d) => d.code === 'deprecated-alias')).toEqual([]);
  });

  test('without fix returns the input and the fix in the diagnostic', () => {
    const result = lint(query, 'python');
    expect(result.fixed).toBe(query);
    const finding = result.diagnostics.find((d) => d.code === 'deprecated-alias');
    expect(finding?.fix).toEqual({
      kind: 'safe',
      description: 'Replace `hasLabel` with `has_label`',
      edits: [{ span: { start: 6, end: 14 }, text: 'has_label' }],
    });
  });

  test('a fix that changes the canonical Gremlin is not applied', () => {
    const result = lint(query, 'canonical', { fix: true, rules: { 'wrong-fix': 'warning' } });
    expect(result.fixed).toBe(query);
    expect(result.checked).toBe(false);
    const failed = result.diagnostics.filter((d) => d.code === 'fix-changed-meaning');
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ source: 'lint', severity: 'error' });
    expect(failed[0].message).toContain('wrong-fix');
    const finding = result.diagnostics.find((d) => d.code === 'wrong-fix');
    expect(finding).toMatchObject({ span: { start: 15, end: 23 } });
    expect(finding?.fix).toBeUndefined();
  });

  test('a rejected fix leaves the passing fixes applied and its diagnostic without the fix', () => {
    const result = lint(query, 'python', { fix: true, rules: { 'wrong-fix': 'warning' } });
    expect(result.fixed).toBe(aliasFixed);
    const finding = result.diagnostics.find((d) => d.code === 'wrong-fix');
    expect(finding).toMatchObject({ span: { start: 16, end: 24 }, column: 17 });
    expect(finding?.fix).toBeUndefined();
    const failed = result.diagnostics.filter((d) => d.code === 'fix-changed-meaning');
    expect(failed).toHaveLength(1);
    expect(failed[0].message).toContain('wrong-fix');
    expect(failed[0].span.start).toBeGreaterThanOrEqual(16);
    expect(failed[0].span.end).toBeLessThanOrEqual(24);
  });

  test('never applies a suggestion', () => {
    const shadowed = "g.V().map(values('name'))";
    const result = lint(shadowed, 'python', { fix: true });
    expect(result.fixed).toBe(shadowed);
    expect(result.diagnostics.find((d) => d.code === 'python-shadowed-bare-step')?.fix?.kind).toBe('suggestion');
  });
});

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

jest.mock('../../lint/rules/index.js', () => {
  const start = { start: 0, end: 1 };
  return {
    RULES: [
      {
        id: 'flags-source',
        description: 'Reports the first character.',
        defaultSetting: 'warning',
        flavors: 'all',
        check: (_tree: unknown, context: { report: (r: unknown) => void }) =>
          context.report({ span: start, message: 'The source is flagged.' }),
      },
      {
        id: 'always-throws',
        description: 'Throws.',
        defaultSetting: 'off',
        flavors: 'all',
        check: (_tree: unknown, context: { report: (r: unknown) => void }) => {
          context.report({ span: start, message: 'Dropped.' });
          throw new Error('broken');
        },
      },
      {
        id: 'python-only',
        description: 'Reports in Python.',
        defaultSetting: 'info',
        flavors: ['python'],
        check: (_tree: unknown, context: { report: (r: unknown) => void }) =>
          context.report({ span: start, message: 'Python is flagged.' }),
      },
      {
        id: 'with-options',
        description: 'Takes options.',
        defaultSetting: 'off',
        flavors: 'all',
        options: {
          defaults: { word: 'default' },
          parse: (raw: unknown) => {
            const word = (raw as { word?: unknown } | undefined)?.word;
            if (typeof word !== 'string') throw new RangeError('Rule with-options: word must be a string');
            return { word };
          },
        },
        check: (_tree: unknown, context: { options: { word: string }; report: (r: unknown) => void }) =>
          context.report({ span: start, message: `The word is ${context.options.word}.` }),
      },
    ],
  };
});

import { lint } from '../lint.js';
import type { LintOptions } from '../types.js';

const query = "g.V().has('name', 'marko')";

const call = (text: unknown, flavor: unknown, options?: unknown) => () =>
  lint(text as string, flavor as never, options as LintOptions);

const lintCodes = (options?: LintOptions, flavor: 'canonical' | 'python' = 'canonical') =>
  lint(query, flavor, options)
    .diagnostics.filter((d) => d.source === 'lint')
    .map((d) => [d.code, d.severity]);

describe('lint', () => {
  describe('fixed', () => {
    test.each<[string, LintOptions | undefined]>([
      ['fix omitted', undefined],
      ['fix: false', { fix: false }],
      ['fix: true with no applicable fix', { fix: true }],
    ])('is the input for a readable query with %s', (_name, options) => {
      expect(lint(query, 'canonical', options).fixed).toBe(query);
    });

    test('is null for a query that cannot be read', () => {
      const result = lint('x = g.V()', 'groovy');
      expect(result.fixed).toBeNull();
      expect(result.status).toBe('invalid');
      expect(result.checked).toBe(false);
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0]).toMatchObject({ source: 'reader', severity: 'error' });
    });
  });

  describe('rules', () => {
    test('run at their default settings', () => {
      expect(lintCodes()).toEqual([['flags-source', 'warning']]);
    });

    test('report positioned diagnostics', () => {
      const finding = lint(query, 'canonical').diagnostics.find((d) => d.code === 'flags-source');
      expect(finding).toEqual({
        source: 'lint',
        code: 'flags-source',
        severity: 'warning',
        message: 'The source is flagged.',
        span: { start: 0, end: 1 },
        line: 1,
        column: 1,
      });
    });

    test('take the configured setting as the severity', () => {
      expect(lintCodes({ rules: { 'flags-source': 'error' } })).toEqual([['flags-source', 'error']]);
      expect(lintCodes({ rules: { 'flags-source': ['info', undefined] } })).toEqual([['flags-source', 'info']]);
      expect(lintCodes({ rules: { 'flags-source': 'off' } })).toEqual([]);
    });

    test('skip a rule configured for a flavor it does not apply to', () => {
      expect(lintCodes({ rules: { 'python-only': 'error' } })).toEqual([['flags-source', 'warning']]);
      expect(lintCodes({ rules: { 'python-only': 'error' } }, 'python')).toEqual([
        ['flags-source', 'warning'],
        ['python-only', 'error'],
      ]);
    });

    test('use their default options or the parsed ones', () => {
      const message = (options: LintOptions) =>
        lint(query, 'canonical', options).diagnostics.find((d) => d.code === 'with-options')?.message;
      expect(message({ rules: { 'with-options': 'info' } })).toBe('The word is default.');
      expect(message({ rules: { 'with-options': ['info', { word: 'given' }] } })).toBe('The word is given.');
    });

    test('a rule that throws gives rule-failed and the other rules still run', () => {
      const result = lint(query, 'canonical', { rules: { 'always-throws': 'warning' } });
      const lintDiagnostics = result.diagnostics.filter((d) => d.source === 'lint');
      expect(lintDiagnostics.map((d) => d.code)).toEqual(['flags-source', 'rule-failed']);
      const failed = lintDiagnostics[1];
      expect(failed).toMatchObject({ severity: 'error', span: { start: 0, end: 0 }, line: 1, column: 1 });
      expect(failed.message).toContain('always-throws');
      expect(failed.message).toContain('broken');
      expect(result.fixed).toBe(query);
    });
  });

  test('lists the spans the grammar check cannot cover', () => {
    const result = lint('g.V().map{ it.get() }', 'groovy');
    expect(result.diagnostics.filter((d) => d.code === 'unchecked').map((d) => d.severity)).toEqual(['info']);
    expect(result.status).toBe('not-run');
    expect(result.checked).toBe(false);
  });

  describe('validation', () => {
    test('an unknown rule id is a RangeError listing the rules', () => {
      expect(call(query, 'canonical', { rules: { 'no-such-rule': 'error' } })).toThrow(
        new RangeError(
          'Unknown lint rule "no-such-rule"; the rules are flags-source, always-throws, python-only, with-options',
        ),
      );
    });

    test.each<[string, unknown]>([
      ['an unknown setting', 'warn'],
      ['an array of one', ['error']],
      ['an array of three', ['error', {}, {}]],
      ['an array with an unknown setting', ['warn', {}]],
      ['a number', 1],
    ])('%s is a RangeError naming the rule', (_name, setting) => {
      expect(call(query, 'canonical', { rules: { 'flags-source': setting } })).toThrow(RangeError);
      expect(call(query, 'canonical', { rules: { 'flags-source': setting } })).toThrow('"flags-source"');
    });

    test('options for a rule that takes none are a RangeError naming the rule', () => {
      expect(call(query, 'canonical', { rules: { 'flags-source': ['error', {}] } })).toThrow(
        new RangeError('Rule "flags-source" takes no options'),
      );
    });

    test("options the rule rejects throw the rule's RangeError", () => {
      expect(call(query, 'canonical', { rules: { 'with-options': ['error', { word: 1 }] } })).toThrow(
        new RangeError('Rule with-options: word must be a string'),
      );
    });

    test('a rule configured for another flavor is still validated', () => {
      expect(call(query, 'canonical', { rules: { 'python-only': 'warn' } })).toThrow(RangeError);
    });

    test.each([[[]], ['error'], [null]])('rules of %p is a TypeError', (rules) => {
      expect(call(query, 'canonical', { rules })).toThrow(TypeError);
    });

    test.each(['true', 1, null])('fix of %p is a TypeError', (fix) => {
      expect(call(query, 'canonical', { fix })).toThrow(
        new TypeError(`fix must be a boolean, not ${fix === null ? 'null' : typeof fix}`),
      );
    });

    test('a format option is a RangeError naming the accepted keys', () => {
      expect(call(query, 'canonical', { maxLineLength: 40 })).toThrow(
        new RangeError('Unknown option "maxLineLength"; the options are sourceName, rules, fix'),
      );
    });

    test('a text that is not a string is a TypeError', () => {
      expect(call(1, 'canonical')).toThrow(new TypeError('text must be a string, not number'));
    });

    test('a validation error comes before reading', () => {
      expect(call('x = g.V()', 'groovy', { rules: { 'no-such-rule': 'off' } })).toThrow(RangeError);
    });
  });
});

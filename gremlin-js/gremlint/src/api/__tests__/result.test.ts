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

import { buildFormatResult, diagnosticAt } from '../result.js';
import type { CheckStatus, GremlintDiagnostic, Severity } from '../types.js';

const text = 'g.V().\n  out()';

const diag = (source: GremlintDiagnostic['source'], code: string, severity: Severity, start = 0): GremlintDiagnostic =>
  diagnosticAt(text, { source, code, severity, message: code, span: { start, end: start } });

describe('buildFormatResult', () => {
  describe('checked', () => {
    test('a valid result with no diagnostics is checked', () => {
      expect(buildFormatResult(text, 'valid', []).checked).toBe(true);
    });

    test.each<Severity>(['info', 'warning', 'error'])(
      'a rule finding at %s leaves a valid result checked',
      (severity) => {
        expect(buildFormatResult(text, 'valid', [diag('lint', 'deprecated-step', severity)]).checked).toBe(true);
      },
    );

    test.each(['rule-failed', 'fix-changed-meaning'])('%s makes a valid result unchecked', (code) => {
      expect(buildFormatResult(text, 'valid', [diag('lint', code, 'error')]).checked).toBe(false);
    });

    test.each<CheckStatus>(['partial', 'invalid', 'not-run'])('%s with no rule findings is unchecked', (status) => {
      expect(buildFormatResult(text, status, []).checked).toBe(false);
    });

    test('not-run with check-failed is unchecked', () => {
      expect(buildFormatResult(text, 'not-run', [diag('check', 'check-failed', 'error')]).checked).toBe(false);
    });

    test.each<[GremlintDiagnostic['source'], string]>([
      ['check', 'gremlin-syntax'],
      ['format', 'format-changed-meaning'],
    ])('an error from %s with code %s makes a valid result unchecked', (source, code) => {
      expect(buildFormatResult(text, 'valid', [diag(source, code, 'error')]).checked).toBe(false);
    });

    test('info diagnostics leave a valid result checked', () => {
      const infos = [diag('check', 'unchecked', 'info'), diag('format', 'option-not-applicable', 'info')];
      expect(buildFormatResult(text, 'valid', infos).checked).toBe(true);
    });
  });

  describe('formatted', () => {
    test.each<[GremlintDiagnostic['source'], string]>([
      ['reader', 'unexpected-token'],
      ['format', 'format-failed'],
      ['format', 'format-changed-meaning'],
    ])('is null after an error from %s', (source, code) => {
      expect(buildFormatResult(text, 'not-run', [diag(source, code, 'error')]).formatted).toBeNull();
      expect(buildFormatResult(null, 'invalid', [diag(source, code, 'error')]).formatted).toBeNull();
    });

    test('is kept after errors from other sources and after info diagnostics', () => {
      const diagnostics = [
        diag('check', 'gremlin-syntax', 'error'),
        diag('check', 'check-failed', 'error'),
        diag('lint', 'deprecated-step', 'error'),
        diag('format', 'option-not-applicable', 'info'),
      ];
      expect(buildFormatResult(text, 'invalid', diagnostics).formatted).toBe(text);
    });

    test('no output without a reader or format error is a gremlint bug', () => {
      expect(() => buildFormatResult(null, 'not-run', [])).toThrow(Error);
    });
  });

  test('diagnostics are sorted by span start, then source, then code', () => {
    const diagnostics = [
      diag('format', 'option-not-applicable', 'info', 0),
      diag('check', 'unchecked', 'info', 9),
      diag('lint', 'string-quotes', 'warning', 0),
      diag('lint', 'deprecated-step', 'warning', 0),
      diag('reader', 'unexpected-token', 'error', 9),
      diag('check', 'gremlin-syntax', 'error', 0),
    ];
    const sorted = buildFormatResult(null, 'invalid', diagnostics).diagnostics;
    expect(sorted.map((d) => [d.span.start, d.source, d.code])).toEqual([
      [0, 'check', 'gremlin-syntax'],
      [0, 'lint', 'deprecated-step'],
      [0, 'lint', 'string-quotes'],
      [0, 'format', 'option-not-applicable'],
      [9, 'reader', 'unexpected-token'],
      [9, 'check', 'unchecked'],
    ]);
    expect(diagnostics[0].code).toBe('option-not-applicable');
  });

  test('a diagnostic has the 1-based line and column of its span start', () => {
    expect([diag('check', 'unchecked', 'info', 0)].map((d) => [d.line, d.column])).toEqual([[1, 1]]);
    expect([diag('check', 'unchecked', 'info', 9)].map((d) => [d.line, d.column])).toEqual([[2, 3]]);
  });
});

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

/**
 * The cases of gremlint's earlier formatter tests, run through `format` in the groovy flavor. A case gremlint reads
 * must format to its expected output (which passed the meaning check) and format to itself again; a case it cannot
 * read must fail with the reader error at the expected position. Each case names the old test file and line it
 * comes from.
 */

import fs from 'fs';
import path from 'path';
import { format } from '../api/format.js';
import type { FormatOptions } from '../api/types.js';

interface ExpectedError {
  readonly code: string;
  readonly line: number;
  readonly column: number;
}

interface LegacyCase {
  /** The old test file, relative to the repository root. */
  readonly file: string;
  /** The line of the old assertion. */
  readonly line: number;
  readonly input: string;
  readonly options?: FormatOptions;
  readonly expected?: string;
  readonly error?: ExpectedError;
}

const CASES: readonly LegacyCase[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'legacy-cases.json'), 'utf8'),
);

const OPTION_KEYS = new Set(['indentation', 'maxLineLength', 'shouldPlaceDotsAfterLineBreaks']);

const name = (c: LegacyCase) => `${path.basename(c.file)}:${c.line}`;

describe('the earlier formatter test cases', () => {
  test('every case has a source, an input and either an expected output or an error', () => {
    const problems = CASES.flatMap((c) => {
      const found: string[] = [];
      if (typeof c.file !== 'string' || !c.file.endsWith('.test.ts')) found.push('file is not a test file');
      if (!Number.isInteger(c.line) || c.line < 1) found.push('line is not a positive integer');
      if (typeof c.input !== 'string') found.push('input is not a string');
      if ((c.expected === undefined) === (c.error === undefined)) found.push('needs exactly one of expected and error');
      const unknown = Object.keys(c.options ?? {}).filter((k) => !OPTION_KEYS.has(k));
      if (unknown.length > 0) found.push(`unknown options: ${unknown.join(', ')}`);
      return found.map((p) => `${name(c)}: ${p}`);
    });
    expect(problems).toEqual([]);
    const names = CASES.map(name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  const formatted = CASES.filter((c) => c.expected !== undefined).map((c) => [name(c), c] as const);
  const failing = CASES.filter((c) => c.error !== undefined).map((c) => [name(c), c] as const);

  test.each(formatted)('%s formats to its expected output and to itself again', (_, c) => {
    const result = format(c.input, 'groovy', c.options);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(result.formatted).toBe(c.expected);

    const again = format(result.formatted!, 'groovy', c.options);
    expect(again.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(again.formatted).toBe(result.formatted);
  });

  test.each(failing)('%s is a reader error at its position', (_, c) => {
    const result = format(c.input, 'groovy', c.options);
    expect(result.formatted).toBeNull();
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    expect(errors.map((d) => ({ source: d.source, code: d.code, line: d.line, column: d.column }))).toEqual([
      { source: 'reader', ...c.error },
    ]);
  });
});

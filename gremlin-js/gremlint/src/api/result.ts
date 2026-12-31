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

import { positionOf } from 'gremlin/language/flavor';
import type { CheckStatus, FormatResult, GremlintDiagnostic, LintResult } from './types.js';

/** Lint diagnostics that report a gremlint failure rather than a rule finding. */
const OPERATIONAL_LINT_CODES: ReadonlySet<string> = new Set(['rule-failed', 'fix-changed-meaning']);

const SOURCE_ORDER: Readonly<Record<GremlintDiagnostic['source'], number>> = {
  reader: 0,
  check: 1,
  lint: 2,
  format: 3,
};

const isRuleFinding = (d: GremlintDiagnostic): boolean => d.source === 'lint' && !OPERATIONAL_LINT_CODES.has(d.code);

/** Whether the query was read and checked by every check that ran. Rule findings never change it. */
const isChecked = (status: CheckStatus, diagnostics: readonly GremlintDiagnostic[]): boolean =>
  status === 'valid' && diagnostics.every((d) => d.severity !== 'error' || isRuleFinding(d));

const compare = (a: GremlintDiagnostic, b: GremlintDiagnostic): number =>
  a.span.start - b.span.start ||
  SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] ||
  (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);

/** A diagnostic on `text`, with the line and column of its span's start. */
export const diagnosticAt = (text: string, d: Omit<GremlintDiagnostic, 'line' | 'column'>): GremlintDiagnostic => {
  const { line, column } = positionOf(text, d.span.start);
  return { ...d, line, column };
};

/**
 * Builds a format result, the only place one is made: drops the output when the query could not be read or
 * formatted, sorts the diagnostics and decides `checked`.
 */
export const buildFormatResult = (
  output: string | null,
  status: CheckStatus,
  diagnostics: readonly GremlintDiagnostic[],
): FormatResult => {
  const failed = diagnostics.some((d) => d.severity === 'error' && (d.source === 'reader' || d.source === 'format'));
  if (output === null && !failed) throw new Error('A format result without output needs a reader or format error');
  return {
    formatted: failed ? null : output,
    status,
    diagnostics: [...diagnostics].sort(compare),
    checked: isChecked(status, diagnostics),
  };
};

/**
 * Builds a lint result, the only place one is made: drops the text when the query could not be read, sorts the
 * diagnostics and decides `checked`.
 *
 * @param fixed the input text, or the text after the applied safe fixes; null when the query could not be read
 */
export const buildLintResult = (
  fixed: string | null,
  status: CheckStatus,
  diagnostics: readonly GremlintDiagnostic[],
): LintResult => {
  const unread = diagnostics.some((d) => d.severity === 'error' && d.source === 'reader');
  if (fixed === null && !unread) throw new Error('A lint result without text needs a reader error');
  return {
    fixed: unread ? null : fixed,
    status,
    diagnostics: [...diagnostics].sort(compare),
    checked: isChecked(status, diagnostics),
  };
};

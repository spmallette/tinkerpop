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

import { canonicalize, FlavorName, GremlinTree, readGremlin } from 'gremlin/language/flavor';
import { layoutQuery } from '../format/build.js';
import { checkMeaning } from '../format/meaningCheck.js';
import { buildFormatResult, diagnosticAt } from './result.js';
import type { CheckStatus, FormatOptions, FormatResult, GremlintDiagnostic } from './types.js';
import { uncheckedDiagnostics } from './unchecked.js';
import { FORMAT_OPTIONS, validateInputs } from './validate.js';

const START = { start: 0, end: 0 };

/** What a format call found, before the result is built, with the read tree when the query could be read. */
export interface FormatRun {
  readonly output: string | null;
  readonly status: CheckStatus;
  readonly diagnostics: GremlintDiagnostic[];
  readonly tree: GremlinTree | null;
}

/**
 * Formats one Gremlin query written in `flavor`. The output is checked to have the same meaning as the input; when
 * the query cannot be read, or the output fails that check, the result has no text and an error diagnostic says why.
 * Spans the Gremlin grammar check cannot cover are listed as `info` diagnostics with code `unchecked`.
 *
 * @throws TypeError or RangeError when an argument or option has the wrong type or is out of range
 */
export function format(text: string, flavor: FlavorName, options?: FormatOptions): FormatResult {
  const run = runFormat(text, flavor, options);
  return buildFormatResult(run.output, run.status, run.diagnostics);
}

/** The work of {@link format}, shared by both entries, which build the result from it. */
export function runFormat(text: string, flavor: FlavorName, options?: FormatOptions): FormatRun {
  validateInputs(text, flavor, options, FORMAT_OPTIONS);
  const layoutOptions = {
    indentation: options?.indentation ?? 0,
    maxLineLength: options?.maxLineLength ?? 80,
    shouldPlaceDotsAfterLineBreaks: options?.shouldPlaceDotsAfterLineBreaks ?? false,
  };

  const read = readGremlin(text, flavor, { sourceName: options?.sourceName ?? 'g' });
  if (!read.ok) {
    const { code, message, span } = read.error;
    const diagnostics = [diagnosticAt(text, { source: 'reader', code, severity: 'error', message, span })];
    return { output: null, status: 'invalid', diagnostics, tree: null };
  }
  const { tree } = read;
  const canonical = canonicalize(tree);
  const diagnostics: GremlintDiagnostic[] = uncheckedDiagnostics(text, tree, canonical);
  if (flavor === 'go' && layoutOptions.shouldPlaceDotsAfterLineBreaks) {
    diagnostics.push(
      diagnosticAt(text, {
        source: 'format',
        code: 'option-not-applicable',
        severity: 'info',
        message: 'Go output always puts dots at the end of a line, so shouldPlaceDotsAfterLineBreaks does not apply.',
        span: START,
      }),
    );
  }

  let output: string;
  try {
    output = layoutQuery(tree, layoutOptions, canonical.unchecked);
  } catch (e) {
    const message = `gremlint failed to format the query: ${e instanceof Error ? e.message : String(e)}. This is a gremlint bug; please report it.`;
    diagnostics.push(
      diagnosticAt(text, { source: 'format', code: 'format-failed', severity: 'error', message, span: START }),
    );
    return { output: null, status: 'not-run', diagnostics, tree };
  }

  const check = checkMeaning({ tree, canonical }, output);
  if (!check.ok) {
    const { message, span } = check.failure;
    diagnostics.push(
      diagnosticAt(text, { source: 'format', code: 'format-changed-meaning', severity: 'error', message, span }),
    );
    return { output: null, status: 'not-run', diagnostics, tree };
  }
  return { output, status: 'not-run', diagnostics, tree };
}

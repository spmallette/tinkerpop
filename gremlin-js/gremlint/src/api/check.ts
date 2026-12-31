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

// The only module of gremlint that imports gremlin/language, which loads the ANTLR parser.
import type { FlavorName, GremlinTree } from 'gremlin/language/flavor';
import { GremlinCheckError, validateGremlin } from 'gremlin/language';
import { runFormat } from './format.js';
import { runLint } from './lint.js';
import { buildFormatResult, buildLintResult, diagnosticAt } from './result.js';
import type { CheckStatus, FormatOptions, FormatResult, GremlintDiagnostic, LintOptions, LintResult } from './types.js';
import { uncheckedDiagnostics } from './unchecked.js';

const START = { start: 0, end: 0 };

interface Run {
  readonly status: CheckStatus;
  readonly diagnostics: readonly GremlintDiagnostic[];
  readonly tree: GremlinTree | null;
}

const isUnchecked = (d: GremlintDiagnostic): boolean => d.source === 'check' && d.code === 'unchecked';

/**
 * The status and diagnostics of a run after the Gremlin grammar check of its read tree. A `partial` or `invalid`
 * query lists the check's unchecked spans, which can include host variables the grammar could not take; an
 * `invalid` one adds its `gremlin-syntax` errors. When the check itself fails, the status is `not-run` with one
 * `check-failed` error. A query that could not be read keeps the status and diagnostics the run gave it.
 */
const checkRun = (run: Run): { status: CheckStatus; diagnostics: GremlintDiagnostic[] } => {
  const { tree } = run;
  if (tree === null) return { status: run.status, diagnostics: [...run.diagnostics] };
  let result;
  try {
    result = validateGremlin(tree);
  } catch (e) {
    if (!(e instanceof GremlinCheckError)) throw e;
    const message = `The Gremlin grammar check failed: ${e.message}. This is a bug; please report it.`;
    const failed = diagnosticAt(tree.text, {
      source: 'check',
      code: 'check-failed',
      severity: 'error',
      message,
      span: START,
    });
    return { status: 'not-run', diagnostics: [...run.diagnostics, failed] };
  }
  const errors = result.errors.map(({ code, message, span }) =>
    diagnosticAt(tree.text, { source: 'check', code, severity: 'error', message, span }),
  );
  return {
    status: result.status,
    diagnostics: [
      ...run.diagnostics.filter((d) => !isUnchecked(d)),
      ...uncheckedDiagnostics(tree.text, tree, result),
      ...errors,
    ],
  };
};

/**
 * Formats one Gremlin query written in `flavor`, as the main entry's `format` does, and checks the read query
 * against the Gremlin grammar. The check never changes the formatted text.
 *
 * @throws TypeError or RangeError when an argument or option has the wrong type or is out of range
 */
export function format(text: string, flavor: FlavorName, options?: FormatOptions): FormatResult {
  const run = runFormat(text, flavor, options);
  const { status, diagnostics } = checkRun(run);
  return buildFormatResult(run.output, status, diagnostics);
}

/**
 * Lints one Gremlin query written in `flavor`, as the main entry's `lint` does, and checks the query, after any
 * applied fixes, against the Gremlin grammar. The check never changes the text.
 *
 * @throws TypeError or RangeError when an argument or option has the wrong type or is out of range, or names an
 *   unknown rule or options a rule rejects
 */
export function lint(text: string, flavor: FlavorName, options?: LintOptions): LintResult {
  const run = runLint(text, flavor, options);
  const { status, diagnostics } = checkRun(run);
  return buildLintResult(run.fixed, status, diagnostics);
}

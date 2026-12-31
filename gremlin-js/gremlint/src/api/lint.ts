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
import type { CheckedText } from '../format/meaningCheck.js';
import { applySafeFixes } from '../lint/fix.js';
import { resolveRules, runRules } from '../lint/run.js';
import { buildLintResult, diagnosticAt } from './result.js';
import type { CheckStatus, GremlintDiagnostic, LintOptions, LintResult } from './types.js';
import { uncheckedDiagnostics } from './unchecked.js';
import { LINT_OPTIONS, validateInputs } from './validate.js';

/**
 * Lints one Gremlin query written in `flavor` with gremlint's rules, configured by `options.rules`. The result lists
 * the rule findings with the reader's error, when the query cannot be read, and the spans the Gremlin grammar check
 * cannot cover. A rule that throws gives a `rule-failed` error diagnostic and the other rules still run. With
 * `options.fix`, the safe fixes that keep the query's canonical Gremlin are applied and `fixed` is the fixed text; a
 * fix that would change it is not applied and gives a `fix-changed-meaning` error diagnostic.
 *
 * @throws TypeError or RangeError when an argument or option has the wrong type or is out of range, or names an
 *   unknown rule or options a rule rejects
 */
export function lint(text: string, flavor: FlavorName, options?: LintOptions): LintResult {
  const run = runLint(text, flavor, options);
  return buildLintResult(run.fixed, run.status, run.diagnostics);
}

/** What a lint call found, before the result is built, with the tree of `fixed` when the query could be read. */
export interface LintRun {
  readonly fixed: string | null;
  readonly status: CheckStatus;
  readonly diagnostics: GremlintDiagnostic[];
  readonly tree: GremlinTree | null;
}

/** The work of {@link lint}, shared by both entries, which build the result from it. */
export function runLint(text: string, flavor: FlavorName, options?: LintOptions): LintRun {
  validateInputs(text, flavor, options, LINT_OPTIONS);
  const enabled = resolveRules(options?.rules, flavor);

  const read = readGremlin(text, flavor, { sourceName: options?.sourceName ?? 'g' });
  if (!read.ok) {
    const { code, message, span } = read.error;
    const diagnostics = [diagnosticAt(text, { source: 'reader', code, severity: 'error', message, span })];
    return { fixed: null, status: 'invalid', diagnostics, tree: null };
  }
  const { tree } = read;
  const lintRead = (source: string, checked: CheckedText) => [
    ...uncheckedDiagnostics(source, checked.tree, checked.canonical),
    ...runRules(source, checked.tree, checked.canonical, flavor, enabled),
  ];
  const input = { tree, canonical: canonicalize(tree) };
  const diagnostics = lintRead(text, input);
  if (!options?.fix) return { fixed: text, status: 'not-run', diagnostics, tree };
  const outcome = applySafeFixes(text, input, diagnostics, lintRead);
  return { fixed: outcome.fixed, status: 'not-run', diagnostics: outcome.diagnostics, tree: outcome.tree };
}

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
import { validateGremlin } from 'gremlin/language';
import { runFormat } from './format.js';
import { runLint } from './lint.js';
import { buildFormatResult, buildLintResult } from './result.js';
import type { CheckStatus, FormatOptions, FormatResult, LintOptions, LintResult } from './types.js';

/** The grammar status of a read query; a query that could not be read keeps the status the run gave it. */
const statusOf = (run: { readonly status: CheckStatus; readonly tree: GremlinTree | null }): CheckStatus =>
  run.tree === null ? run.status : validateGremlin(run.tree).status;

/**
 * Formats one Gremlin query written in `flavor`, as the main entry's `format` does, and checks the read query
 * against the Gremlin grammar. The check never changes the formatted text.
 *
 * @throws TypeError or RangeError when an argument or option has the wrong type or is out of range
 */
export function format(text: string, flavor: FlavorName, options?: FormatOptions): FormatResult {
  const run = runFormat(text, flavor, options);
  return buildFormatResult(run.output, statusOf(run), run.diagnostics);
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
  return buildLintResult(run.fixed, statusOf(run), run.diagnostics);
}

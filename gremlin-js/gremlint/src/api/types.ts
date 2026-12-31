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

import type { SourceSpan, UncheckedReason } from 'gremlin/language/flavor';

export type { FlavorName, SourceSpan, UncheckedReason } from 'gremlin/language/flavor';

export type Severity = 'error' | 'warning' | 'info';
export type RuleSetting = Severity | 'off';
export type RuleConfig = Readonly<Record<string, RuleSetting | readonly [RuleSetting, unknown]>>;

/**
 * How much of the query the Gremlin grammar check covered: `valid` and `partial` (some spans unchecked) when it ran,
 * `invalid` when the query is not Gremlin, and `not-run` when the check did not run or failed.
 */
export type CheckStatus = 'valid' | 'partial' | 'invalid' | 'not-run';

export interface FormatOptions {
  /** Spaces that start every line; an integer from 0 to 1000. Defaults to 0. */
  readonly indentation?: number;
  /** The line width, in UTF-16 code units; a non-negative integer. Defaults to 80. */
  readonly maxLineLength?: number;
  /** Put the dots of broken chains at the start of the next line. Defaults to false. Go always uses trailing dots. */
  readonly shouldPlaceDotsAfterLineBreaks?: boolean;
  /** The name of the traversal source. Defaults to `g`. */
  readonly sourceName?: string;
}

export interface LintOptions {
  readonly sourceName?: string;
  /** Rule id -> setting or [setting, options]; omitted rules keep their default. */
  readonly rules?: RuleConfig;
  /** Default false; true applies the safe fixes. */
  readonly fix?: boolean;
}

export interface FixEdit {
  readonly span: SourceSpan;
  readonly text: string;
}

export interface GremlintFix {
  readonly kind: 'safe' | 'suggestion';
  readonly description: string;
  readonly edits: readonly FixEdit[];
}

export interface GremlintDiagnostic {
  readonly source: 'reader' | 'check' | 'lint' | 'format';
  readonly code: string;
  readonly severity: Severity;
  readonly message: string;
  /** UTF-16 code units, 0-based, half-open. A zero-width span marks an insertion point. */
  readonly span: SourceSpan;
  /** The line of span.start, 1-based. */
  readonly line: number;
  /** The column of span.start, 1-based, in UTF-16 code units. */
  readonly column: number;
  /** Why a span is unchecked; only for code `unchecked`. */
  readonly reason?: UncheckedReason;
  /** A fix for a lint finding; only for source `lint`. */
  readonly fix?: GremlintFix;
}

export interface FormatResult {
  /** The formatted query; null exactly when a diagnostic with source 'reader' or 'format' has severity 'error'. */
  readonly formatted: string | null;
  readonly status: CheckStatus;
  /** Sorted by span start, then by source (reader, check, lint, format), then by code. */
  readonly diagnostics: readonly GremlintDiagnostic[];
  /**
   * Checking coverage only: the whole query was read and checked by every check that ran.
   * checked === (status === 'valid' && no diagnostic with severity 'error' is anything but a rule finding),
   * where a rule finding is a diagnostic with source 'lint' whose code is a rule id. Rule findings never change it,
   * at any severity. From the main entry it is always false, since its status is 'not-run'.
   */
  readonly checked: boolean;
}

export interface LintResult {
  /** The input text when the query was read and no safe fix was applied (fix omitted or false, or fix: true
   *  with no fix applied); the text after the applied safe fixes when some were applied; null only when the
   *  query could not be read (a diagnostic with source 'reader' and severity 'error'). */
  readonly fixed: string | null;
  readonly status: CheckStatus;
  /** After applied fixes, those of a fresh lint of `fixed`. */
  readonly diagnostics: readonly GremlintDiagnostic[];
  /** Same rule as FormatResult.checked. It does not mean "no lint findings": a checked result can carry any
   *  number of rule findings, error-severity ones included. It is false when a rule threw ('rule-failed') or a
   *  fix failed its check ('fix-changed-meaning'), since those are gremlint failures, not findings. */
  readonly checked: boolean;
}

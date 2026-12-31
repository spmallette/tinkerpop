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

import type { GremlinTree, SourceSpan } from 'gremlin/language/flavor';
import { diagnosticAt } from '../api/result.js';
import type { FixEdit, GremlintDiagnostic } from '../api/types.js';
import { CheckedText, checkMeaning, MeaningFailure } from '../format/meaningCheck.js';

/** Lints a read text, reusing its tree and canonical text. */
export type LintRead = (text: string, checked: CheckedText) => GremlintDiagnostic[];

export interface FixOutcome {
  /** The text after the applied safe fixes, or the input text when none was applied. */
  readonly fixed: string;
  /** The diagnostics of `fixed`. */
  readonly diagnostics: GremlintDiagnostic[];
  /** The read tree of `fixed`. */
  readonly tree: GremlinTree;
}

/** The part of the text a fix's edits cover, from the start of the first edit to the end of the last. */
const extent = (edits: readonly FixEdit[]): SourceSpan => ({
  start: Math.min(...edits.map((e) => e.span.start)),
  end: Math.max(...edits.map((e) => e.span.end)),
});

const applyEdits = (text: string, edits: readonly FixEdit[]): string =>
  [...edits]
    .sort((a, b) => b.span.start - a.span.start)
    .reduce((out, edit) => out.slice(0, edit.span.start) + edit.text + out.slice(edit.span.end), text);

/** Maps an offset of the input to the text after `edits`; an offset inside an edit goes to the edit's start. */
const mapOffset = (edits: readonly FixEdit[], offset: number): number => {
  let shift = 0;
  for (const { span, text } of edits) {
    if (span.end <= offset) shift += text.length - (span.end - span.start);
    else if (span.start < offset) return span.start + shift;
  }
  return offset + shift;
};

const mapSpan = (edits: readonly FixEdit[], span: SourceSpan): SourceSpan => ({
  start: mapOffset(edits, span.start),
  end: mapOffset(edits, span.end),
});

const withoutFix = (d: GremlintDiagnostic): GremlintDiagnostic => {
  const copy = { ...d };
  delete (copy as { fix?: unknown }).fix;
  return copy;
};

const changedMeaning = (text: string, rule: string, failure: MeaningFailure, span: SourceSpan): GremlintDiagnostic =>
  diagnosticAt(text, {
    source: 'lint',
    code: 'fix-changed-meaning',
    severity: 'error',
    message: `The safe fix of lint rule ${rule} was not applied: ${failure.message}`,
    span,
  });

/**
 * Applies the safe fixes of `diagnostics`, the lint of the read `input`. The fixes are taken in span order, skipping
 * any that overlaps an earlier one; each is checked alone with the fix check, and the passing ones are applied
 * together and checked once more. A fix that fails is not applied: its diagnostic stays without the fix and a
 * `fix-changed-meaning` error names its rule. When the combined text fails, no fix is applied and each rule with a
 * fix in the batch gets that error. After applied fixes, the diagnostics are those of a fresh lint of the fixed text,
 * which reuses the combined check's read and canonical text. Suggestions are never applied.
 */
export function applySafeFixes(
  text: string,
  input: CheckedText,
  diagnostics: readonly GremlintDiagnostic[],
  lintRead: LintRead,
): FixOutcome {
  const candidates = diagnostics
    .filter((d) => d.fix?.kind === 'safe' && d.fix.edits.length > 0)
    .map((d) => ({ d, span: extent(d.fix!.edits) }))
    .sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);

  const batch: GremlintDiagnostic[] = [];
  let last: SourceSpan | undefined;
  for (const { d, span } of candidates) {
    if (last && (span.start < last.end || span.start === last.start)) continue;
    batch.push(d);
    last = span;
  }

  const passing: GremlintDiagnostic[] = [];
  const failed: { d: GremlintDiagnostic; failure: MeaningFailure }[] = [];
  for (const d of batch) {
    const check = checkMeaning(input, applyEdits(text, d.fix!.edits), 'fix');
    if (check.ok) passing.push(d);
    else failed.push({ d, failure: check.failure });
  }

  const unfixed = (rejected: ReadonlySet<GremlintDiagnostic>, errors: GremlintDiagnostic[]): FixOutcome => ({
    fixed: text,
    diagnostics: [...diagnostics.map((d) => (rejected.has(d) ? withoutFix(d) : d)), ...errors],
    tree: input.tree,
  });
  const singleErrors = failed.map(({ d, failure }) => changedMeaning(text, d.code, failure, failure.span));
  if (passing.length === 0) return unfixed(new Set(failed.map((f) => f.d)), singleErrors);

  const edits = passing.flatMap((d) => d.fix!.edits).sort((a, b) => a.span.start - b.span.start);
  const fixed = applyEdits(text, edits);
  const combined = checkMeaning(input, fixed, 'fix');
  if (!combined.ok) {
    const { failure } = combined;
    return unfixed(new Set(batch), [
      ...singleErrors,
      ...[...new Set(passing.map((d) => d.code))].map((rule) => changedMeaning(text, rule, failure, failure.span)),
    ]);
  }

  const rejected = failed.map(({ d }) => ({ code: d.code, span: mapSpan(edits, d.span) }));
  const isRejected = (d: GremlintDiagnostic) =>
    rejected.some((r) => r.code === d.code && r.span.start === d.span.start && r.span.end === d.span.end);
  const fresh = lintRead(fixed, { tree: combined.tree, canonical: combined.canonical });
  return {
    fixed,
    diagnostics: [
      ...fresh.map((d) => (d.fix && isRejected(d) ? withoutFix(d) : d)),
      ...failed.map(({ d, failure }) => changedMeaning(fixed, d.code, failure, mapSpan(edits, failure.span))),
    ],
    tree: combined.tree,
  };
}

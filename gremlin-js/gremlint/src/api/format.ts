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

import {
  canonicalize,
  CstNode,
  FlavorName,
  GremlinTree,
  readGremlin,
  SourceSpan,
  Token,
  UncheckedReason,
} from 'gremlin/language/flavor';
import { layoutQuery } from '../format/build.js';
import { checkMeaning } from '../format/meaningCheck.js';
import { buildFormatResult, diagnosticAt } from './result.js';
import type { FormatOptions, FormatResult, GremlintDiagnostic } from './types.js';
import { FORMAT_OPTIONS, validateInputs } from './validate.js';

const UNCHECKED_TEXT: Readonly<Record<UncheckedReason, string>> = {
  opaque: 'a lambda, closure or other host code body',
  sugar: 'Groovy or Python sugar',
  'interpolated-string': 'an interpolated string',
  'host-expression': 'a host language expression',
  'host-variable': 'a host language variable',
  'host-spread': 'a host language spread',
  'unsigned-number': 'an unsigned number',
  'host-terminal': 'a host language terminal call',
  'host-source-method': 'a host language source method',
  'string-escape': 'a string escape',
  'string-form': 'a host language string form',
};

const START = { start: 0, end: 0 };

const isToken = (x: CstNode | Token): x is Token => !('kind' in x);

/**
 * The callbacks of each host terminal call (a lambda, closure or method reference among its arguments, or a Groovy
 * trailing closure), by the call's span as `start:end`. The call is unchecked as a whole; its callbacks are kept as
 * written and get unchecked spans of their own.
 */
const terminalCallbacks = (tree: GremlinTree): Map<string, SourceSpan[]> => {
  const found = new Map<string, SourceSpan[]>();
  const walk = (node: CstNode): void => {
    if (node.kind === 'Link' && node.role === 'host-terminal') {
      const bodies = [...(node.args?.items ?? []), ...(node.closure ? [node.closure] : [])]
        .filter((item) => item.kind === 'Opaque')
        .map((item) => ({ ...item.span }));
      if (bodies.length > 0) found.set(`${node.span.start}:${node.span.end}`, bodies);
    }
    for (const child of node.children) if (!isToken(child)) walk(child);
  };
  walk(tree.root);
  return found;
};

/**
 * Formats one Gremlin query written in `flavor`. The output is checked to have the same meaning as the input; when
 * the query cannot be read, or the output fails that check, the result has no text and an error diagnostic says why.
 * Spans the Gremlin grammar check cannot cover are listed as `info` diagnostics with code `unchecked`.
 *
 * @throws TypeError or RangeError when an argument or option has the wrong type or is out of range
 */
export function format(text: string, flavor: FlavorName, options?: FormatOptions): FormatResult {
  validateInputs(text, flavor, options, FORMAT_OPTIONS);
  const layoutOptions = {
    indentation: options?.indentation ?? 0,
    maxLineLength: options?.maxLineLength ?? 80,
    shouldPlaceDotsAfterLineBreaks: options?.shouldPlaceDotsAfterLineBreaks ?? false,
  };

  const read = readGremlin(text, flavor, { sourceName: options?.sourceName ?? 'g' });
  if (!read.ok) {
    const { code, message, span } = read.error;
    return buildFormatResult(null, 'invalid', [
      diagnosticAt(text, { source: 'reader', code, severity: 'error', message, span }),
    ]);
  }
  const { tree } = read;
  const canonical = canonicalize(tree);
  const callbacks = terminalCallbacks(tree);
  const diagnostics: GremlintDiagnostic[] = canonical.unchecked
    .flatMap(({ span, reason }) => [
      { span, reason },
      ...(reason === 'host-terminal' ? (callbacks.get(`${span.start}:${span.end}`) ?? []) : []).map((s) => ({
        span: s,
        reason: 'opaque' as const,
      })),
    ])
    .map(({ span, reason }) =>
      diagnosticAt(text, {
        source: 'check',
        code: 'unchecked',
        severity: 'info',
        message: `The Gremlin grammar check does not cover ${UNCHECKED_TEXT[reason]}.`,
        span,
        reason,
      }),
    );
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
    return buildFormatResult(null, 'not-run', diagnostics);
  }

  const check = checkMeaning({ tree, canonical }, output);
  if (!check.ok) {
    const { message, span } = check.failure;
    diagnostics.push(
      diagnosticAt(text, { source: 'format', code: 'format-changed-meaning', severity: 'error', message, span }),
    );
    return buildFormatResult(null, 'not-run', diagnostics);
  }
  return buildFormatResult(output, 'not-run', diagnostics);
}

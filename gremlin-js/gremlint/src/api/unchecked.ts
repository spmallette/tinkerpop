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

import type {
  CanonicalResult,
  CstNode,
  GremlinTree,
  SourceSpan,
  Token,
  UncheckedReason,
} from 'gremlin/language/flavor';
import { diagnosticAt } from './result.js';
import type { GremlintDiagnostic } from './types.js';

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

/** The `info` diagnostics, code `unchecked`, of the spans the Gremlin grammar check cannot cover. */
export const uncheckedDiagnostics = (
  text: string,
  tree: GremlinTree,
  canonical: Pick<CanonicalResult, 'unchecked'>,
): GremlintDiagnostic[] => {
  const callbacks = terminalCallbacks(tree);
  return canonical.unchecked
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
};

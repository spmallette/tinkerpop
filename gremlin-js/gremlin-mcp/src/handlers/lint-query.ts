/*
 *  Licensed to the Apache Software Foundation (ASF) under one
 *  or more contributor license agreements.  See the NOTICE file
 *  distributed with this work for additional information
 *  regarding copyright ownership.  The ASF licenses this file
 *  to you under the Apache License, Version 2.0 (the
 *  "License"); you may not use this file except in compliance
 *  with the License.  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing,
 *  software distributed under the License is distributed on an
 *  "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 *  KIND, either express or implied.  See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

/**
 * @fileoverview The lint_gremlin_query tool: lints one Gremlin query in a named flavor with gremlint, without
 * running it, and returns the check status and positioned diagnostics with their fixes.
 */

import { z } from 'zod';
import { lint } from 'gremlint/check';
import type { CheckStatus, GremlintDiagnostic } from 'gremlint/check';
import {
  FLAVOR_DESCRIPTION,
  FORMAT_FLAVORS,
  QUERY_IN_FLAVOR,
  TRAVERSAL_SOURCE_DESCRIPTION,
} from './format-query.js';

export const LINT_TOOL_DESCRIPTION =
  'Lint one Gremlin query in the named flavor with Gremlint, without running it. Returns a check status and positioned diagnostics: syntax errors, parts it cannot check, and rule findings with fixes.';

export const lintQueryInputSchema = z
  .object({
    query: z.string().describe(QUERY_IN_FLAVOR),
    flavor: z.enum(FORMAT_FLAVORS).describe(FLAVOR_DESCRIPTION),
    traversalSource: z.string().optional().describe(TRAVERSAL_SOURCE_DESCRIPTION),
  })
  .strict();

export type LintQueryInput = z.infer<typeof lintQueryInputSchema>;

/** A gremlint diagnostic, with the fix of a lint finding when it has one. */
export type LintDiagnostic = GremlintDiagnostic;

export type LintToolResponse =
  | { success: true; status: CheckStatus; diagnostics: LintDiagnostic[] }
  | {
      success: false;
      status: CheckStatus;
      diagnostics: LintDiagnostic[];
      error: { message: string };
    }
  | { success: false; error: { message: string } };

const toLintDiagnostic = ({
  severity,
  source,
  code,
  message,
  line,
  column,
  span,
  reason,
  fix,
}: GremlintDiagnostic): LintDiagnostic => ({
  severity,
  source,
  code,
  message,
  line,
  column,
  span,
  ...(reason !== undefined && { reason }),
  ...(fix !== undefined && { fix }),
});

const isReaderError = (d: LintDiagnostic): boolean =>
  d.source === 'reader' && d.severity === 'error';

/** The first error diagnostic's message and position, for the error of a query that could not be read. */
const firstErrorMessage = (diagnostics: readonly LintDiagnostic[]): string => {
  const error = diagnostics.find(d => d.severity === 'error');
  return error === undefined
    ? 'The query could not be read'
    : `${error.message} (line ${error.line}, column ${error.column})`;
};

/**
 * Lints the query with gremlint/check's lint, with the default rule settings and no fixes applied. A TypeError or
 * RangeError from gremlint, which in practice is a traversal source name the flavor rejects, becomes an error
 * response with gremlint's message; any other throw propagates.
 */
export function lintGremlinQuery(input: LintQueryInput): LintToolResponse {
  const { query, flavor, traversalSource } = input;
  let result;
  try {
    result = lint(query, flavor, { sourceName: traversalSource });
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) {
      return { success: false, error: { message: error.message } };
    }
    throw error;
  }
  const { status } = result;
  const diagnostics = result.diagnostics.map(toLintDiagnostic);
  if (diagnostics.some(isReaderError)) {
    return {
      success: false,
      status,
      diagnostics,
      error: { message: firstErrorMessage(diagnostics) },
    };
  }
  return { success: true, status, diagnostics };
}

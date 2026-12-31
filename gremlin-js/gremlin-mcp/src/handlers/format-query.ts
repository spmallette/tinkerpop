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
 * @fileoverview The format_gremlin_query tool: formats one Gremlin query in a named flavor with gremlint and
 * returns the check status and positioned diagnostics.
 */

import { z } from 'zod';
import { format } from 'gremlint/check';
import type { CheckStatus, GremlintDiagnostic } from 'gremlint/check';

/** The flavors the tool accepts, in the order of gremlint's FLAVOR_NAMES. */
export const FORMAT_FLAVORS = [
  'canonical',
  'groovy',
  'java',
  'python',
  'javascript',
  'dotnet',
  'go',
] as const;

export const QUERY_IN_FLAVOR = 'One Gremlin query in the given flavor';
export const FLAVOR_DESCRIPTION =
  'The flavor the query is written in; canonical is gremlin-lang, javascript includes TypeScript, dotnet is C#';
export const TRAVERSAL_SOURCE_DESCRIPTION = 'The traversal source variable name (default: "g")';

export const FORMAT_TOOL_DESCRIPTION =
  'Format one Gremlin query in the named flavor with Gremlint. Returns the formatted query, a check status and positioned diagnostics; only status "valid" means the whole query was checked.';

export const formatQueryInputSchema = z
  .object({
    query: z.string().describe(QUERY_IN_FLAVOR),
    flavor: z.enum(FORMAT_FLAVORS).describe(FLAVOR_DESCRIPTION),
    traversalSource: z.string().optional().describe(TRAVERSAL_SOURCE_DESCRIPTION),
    indentation: z.number().int().nonnegative().max(1000).optional(),
    maxLineLength: z.number().int().positive().optional(),
    shouldPlaceDotsAfterLineBreaks: z.boolean().optional(),
  })
  .strict();

export type FormatQueryInput = z.infer<typeof formatQueryInputSchema>;

/** A gremlint diagnostic without its fix, which format never sets. */
export type FormatDiagnostic = Omit<GremlintDiagnostic, 'fix'>;

export type FormatToolResponse =
  | {
      success: true;
      formattedQuery: string;
      status: CheckStatus;
      diagnostics: FormatDiagnostic[];
    }
  | {
      success: false;
      status: CheckStatus;
      diagnostics: FormatDiagnostic[];
      error: { message: string };
    }
  | { success: false; error: { message: string } };

const toFormatDiagnostic = ({
  severity,
  source,
  code,
  message,
  line,
  column,
  span,
  reason,
}: GremlintDiagnostic): FormatDiagnostic => ({
  severity,
  source,
  code,
  message,
  line,
  column,
  span,
  ...(reason !== undefined && { reason }),
});

/** The first error diagnostic's message and position, for the error of a query that was not formatted. */
const firstErrorMessage = (diagnostics: readonly FormatDiagnostic[]): string => {
  const error = diagnostics.find(d => d.severity === 'error');
  return error === undefined
    ? 'The query could not be formatted'
    : `${error.message} (line ${error.line}, column ${error.column})`;
};

/**
 * Formats the query with gremlint/check's format. A TypeError or RangeError from gremlint, which in practice is a
 * traversal source name the flavor rejects, becomes an error response with gremlint's message; any other throw
 * propagates.
 */
export function formatGremlinQuery(input: FormatQueryInput): FormatToolResponse {
  const {
    query,
    flavor,
    traversalSource,
    indentation,
    maxLineLength,
    shouldPlaceDotsAfterLineBreaks,
  } = input;
  let result;
  try {
    result = format(query, flavor, {
      indentation,
      maxLineLength,
      shouldPlaceDotsAfterLineBreaks,
      sourceName: traversalSource,
    });
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) {
      return { success: false, error: { message: error.message } };
    }
    throw error;
  }
  const { formatted, status } = result;
  const diagnostics = result.diagnostics.map(toFormatDiagnostic);
  if (formatted === null) {
    return {
      success: false,
      status,
      diagnostics,
      error: { message: firstErrorMessage(diagnostics) },
    };
  }
  return { success: true, formattedQuery: formatted, status, diagnostics };
}

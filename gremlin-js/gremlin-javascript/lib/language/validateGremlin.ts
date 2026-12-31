/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * The grammar check of a read query: its canonical text is parsed with Gremlin.g4, and every error is mapped back
 * to the source the user wrote.
 */

import { canonicalize, positionOf, toSourceSpan } from './flavor/index.js';
import type { CanonicalResult, Diagnostic, GremlinTree, NameNode, UncheckedSpan } from './flavor/index.js';
import { parseGremlinRule } from './translator/parseGremlin.js';
import type { GremlinParseResult, GremlinSyntaxError } from './translator/parseGremlin.js';

/** The result of the grammar check. */
export type CheckStatus = 'valid' | 'partial' | 'invalid';

/** What {@link validateGremlin} found. */
export interface GremlinValidationResult {
  /** `valid` when the parse succeeded and nothing is unchecked, `partial` when something is, `invalid` on errors. */
  status: CheckStatus;
  /** The grammar errors at their source positions, code `gremlin-syntax`; non-empty exactly when `invalid`. */
  errors: readonly Diagnostic[];
  /** The parts of the query the grammar did not check, with their reasons. */
  unchecked: readonly UncheckedSpan[];
}

/** Thrown when the check itself fails, so that its result cannot be taken for a clean one. */
export class GremlinCheckError extends Error {
  /** The canonical text that failed, for a bug report. */
  readonly canonicalText: string;
  /** What the parser threw, or the lexer error in the canonical text. */
  override readonly cause: unknown;

  constructor(message: string, canonicalText: string, cause: unknown) {
    super(message);
    this.name = 'GremlinCheckError';
    this.canonicalText = canonicalText;
    this.cause = cause;
  }
}

type StartRule = 'queryList' | 'nestedTraversal';
type ParseFunction = (query: string, startRule: StartRule) => GremlinParseResult;

let parse: ParseFunction = parseGremlinRule;

/**
 * Replaces the parse function the check calls, or restores the real one when called with no argument. For tests
 * only; not exported from the `gremlin/language` entry point.
 */
export function setParseForTests(replacement?: ParseFunction): void {
  parse = replacement ?? parseGremlinRule;
}

/** The most expected token names a message lists. */
const MAX_EXPECTED = 8;

/**
 * Checks a read query against Gremlin.g4. The query is canonicalized and the text parsed, from `queryList` for a
 * query on the traversal source and from `nestedTraversal`, to the end of the input, for an anonymous traversal.
 *
 * In a host flavor, a first error on a variable the grammar cannot take where it stands (or, for a variable that
 * lexes as a grammar keyword, on the token right after it) is valid host code, not a wrong query: the variable's
 * enclosing construct gets its stand-in, with the reason `host-variable`, and the text is parsed again.
 *
 * @param tree a query read by readGremlin
 * @returns the status, the errors at their source positions and the unchecked spans
 * @throws GremlinCheckError when the parser throws or the canonical text does not lex
 * @throws TypeError when the argument is not a tree returned by readGremlin
 */
export function validateGremlin(tree: GremlinTree): GremlinValidationResult {
  const standIn = new Set<NameNode>();
  const startRule: StartRule = tree?.anonymous === true ? 'nestedTraversal' : 'queryList';
  for (;;) {
    const canonical = canonicalize(tree, { standIn });
    let result: GremlinParseResult;
    try {
      result = parse(canonical.text, startRule);
    } catch (e) {
      throw new GremlinCheckError('The Gremlin parser failed on the canonical text', canonical.text, e);
    }
    const lexerError = result.errors.find((error) => error.source === 'lexer');
    if (lexerError !== undefined) {
      throw new GremlinCheckError('The canonical text does not lex as Gremlin', canonical.text, lexerError);
    }
    if (result.errors.length === 0) {
      return {
        status: canonical.unchecked.length === 0 ? 'valid' : 'partial',
        errors: [],
        unchecked: canonical.unchecked,
      };
    }
    const variable = tree.flavor === 'canonical' ? undefined : variableAt(canonical, result, result.errors[0]);
    if (variable !== undefined && !standIn.has(variable)) {
      standIn.add(variable);
      continue;
    }
    return {
      status: 'invalid',
      errors: result.errors.map((error) => diagnostic(tree, canonical, error)),
      unchecked: canonical.unchecked,
    };
  }
}

/** The UTF-16 offset of a code-point index into a text. */
function u16(text: string, codePoints: number): number {
  let offset = 0;
  for (let i = 0; i < codePoints && offset < text.length; i++) {
    offset += (text.codePointAt(offset) as number) > 0xffff ? 2 : 1;
  }
  return offset;
}

/** The canonical range of an error's offending text, zero-width at the end of input or for a guessed position. */
function canonicalRange(text: string, error: GremlinSyntaxError): [number, number] {
  const start = u16(text, error.offset);
  if (error.text === '<EOF>' || !error.reported) return [start, start];
  return [start, Math.min(start + error.text.length, text.length)];
}

/**
 * The copied variable an error is on: its offending token is inside the variable, or, when the variable lexes as a
 * grammar keyword, is the first token after it.
 */
function variableAt(
  canonical: CanonicalResult,
  result: GremlinParseResult,
  error: GremlinSyntaxError,
): NameNode | undefined {
  const text = canonical.text;
  const at = u16(text, error.offset);
  const tokens = result.tokens.map((token) => ({ ...token, start: u16(text, token.start) }));
  for (const variable of canonical.variables) {
    if (at >= variable.cStart && at < variable.cEnd) return variable.node;
    const own = tokens.find((token) => token.start === variable.cStart);
    if (own === undefined || own.type === result.tokenTypes.Identifier) continue;
    const next = tokens.find((token) => token.start >= variable.cEnd);
    if (next !== undefined && next.start === at) return variable.node;
  }
  return undefined;
}

/** A parser error as a diagnostic on the source the user wrote. */
function diagnostic(tree: GremlinTree, canonical: CanonicalResult, error: GremlinSyntaxError): Diagnostic {
  const [cStart, cEnd] = canonicalRange(canonical.text, error);
  const span = toSourceSpan(tree, canonical, cStart, cEnd);
  let message: string;
  if (span.end > span.start) message = `Gremlin does not accept \`${tree.text.slice(span.start, span.end)}\` here`;
  else if (cStart === canonical.text.length) message = 'The query ends before Gremlin expects it to';
  else message = 'Gremlin does not accept the query here';
  if (error.expected.length >= 1 && error.expected.length <= MAX_EXPECTED) {
    message += `; expected one of: ${error.expected.join(', ')}`;
  }
  const { line, column } = positionOf(tree.text, span.start);
  return { code: 'gremlin-syntax', message, span, line, column };
}

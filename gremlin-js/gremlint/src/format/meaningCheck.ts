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
  CanonicalResult,
  CstNode,
  GremlinTree,
  OpaqueNode,
  readGremlin,
  SourceSpan,
  toSourceSpan,
  Token,
} from 'gremlin/language/flavor';
import { Comment, readComments } from './comments.js';
import { inputMargin, reindent } from './margin.js';

/** A read query with its canonical text, so a caller that already has both does not compute them again. */
export interface CheckedText {
  readonly tree: GremlinTree;
  readonly canonical: CanonicalResult;
}

/**
 * The step of the check that failed:
 * - `re-read`: the output does not read in the flavor;
 * - `tokens`: the significant tokens differ (for a fix, the tokens inside an unchecked span);
 * - `canonical`: the canonical Gremlin or the ordered unchecked reasons differ;
 * - `opaque`: the text of an opaque body differs beyond its margin;
 * - `comments`: a comment's text or anchor differs.
 */
export type MeaningCheckStep = 're-read' | 'tokens' | 'canonical' | 'opaque' | 'comments';

export interface MeaningFailure {
  readonly step: MeaningCheckStep;
  /** Names the step and says that this is a gremlint bug to report. */
  readonly message: string;
  /** Where the input first differs, in input offsets. */
  readonly span: SourceSpan;
}

/** On success, the output's read and canonical text, for reuse. */
export type MeaningCheckResult = ({ ok: true } & CheckedText) | { ok: false; failure: MeaningFailure };

/**
 * `format` checks a layout: every significant token is kept. `fix` checks a lint fix, which changes tokens on purpose:
 * only the tokens inside each unchecked span must be kept, and the canonical Gremlin proves the fix safe.
 */
export type MeaningCheckMode = 'format' | 'fix';

const SEPARATORS: ReadonlySet<string> = new Set(['.', '?.', ',']);

const isToken = (x: CstNode | Token): x is Token => !('kind' in x);

interface Parts {
  /** The significant tokens in source order, without the end-of-input token and the edits a layout may make. */
  readonly tokens: Token[];
  /** The tokens of `tokens` that are not separators, by position, for comment anchors. */
  readonly anchors: Token[];
  readonly opaque: OpaqueNode[];
  readonly comments: Comment[];
  readonly margin: number;
}

/**
 * Splits a read query into what the check compares. The layout may add or drop Python's wrapper parentheses and a
 * comma directly before the closing bracket of an argument list, collection or initializer, so neither counts.
 */
const partsOf = (tree: GremlinTree): Parts => {
  const { root } = tree;
  const skipped = new Set<Token>(
    [...root.prefix, ...root.suffix]
      .filter((w) => w.wrapper === 'open-paren' || w.wrapper === 'close-paren')
      .map((w) => w.token),
  );
  skipped.add(root.eof);
  const tokens: Token[] = [];
  const opaque: OpaqueNode[] = [];
  const walk = (node: CstNode, inOpaque: boolean): void => {
    if (node.kind === 'Opaque' && !inOpaque) opaque.push(node);
    if ((node.kind === 'Args' || node.kind === 'Collection' || node.kind === 'Braces') && node.trailingComma) {
      skipped.add(node.trailingComma);
    }
    for (const child of node.children) {
      if (!isToken(child)) walk(child, inOpaque || node.kind === 'Opaque');
      else if (!skipped.has(child)) tokens.push(child);
    }
  };
  walk(root, false);
  return {
    tokens,
    anchors: tokens.filter((t) => !SEPARATORS.has(t.text)),
    opaque,
    comments: readComments(tree),
    margin: inputMargin(tree.text),
  };
};

/** The margin rule at indentation 0, with the side's own margin; newlines inside a body's string tokens are kept. */
const normalized = (tree: GremlinTree, margin: number, span: SourceSpan, strings: readonly SourceSpan[] = []) =>
  reindent(tree.text.slice(span.start, span.end), margin, 0, strings, span.start);

const opaqueText = (tree: GremlinTree, parts: Parts, node: OpaqueNode): string =>
  normalized(
    tree,
    parts.margin,
    { start: node.first.span.start, end: node.last.span.end },
    node.children.filter((c): c is Token => isToken(c) && c.text.includes('\n')).map((t) => t.span),
  );

/**
 * A comment's anchor as an index among the tokens that are not separators. An anchor the check does not count
 * (Python's wrapper parentheses, the end of input) stands for the first counted token after it, or the end.
 */
const anchorIndex = (parts: Parts, comment: Comment): number => {
  const i = parts.anchors.indexOf(comment.anchor);
  if (i >= 0) return i;
  const after = parts.anchors.findIndex((t) => t.span.start >= comment.anchor.span.end);
  return after < 0 ? parts.anchors.length : after;
};

const endOf = (tree: GremlinTree): SourceSpan => ({ start: tree.root.body.span.end, end: tree.root.body.span.end });

const START: SourceSpan = { start: 0, end: 0 };

const firstDifference = <T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean): number => {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (!same(a[i], b[i])) return i;
  return a.length === b.length ? -1 : n;
};

const STEP_TEXT: Readonly<Record<MeaningCheckStep, string>> = {
  're-read': 'the output does not read as a query in the same flavor',
  tokens: 'the output does not keep the tokens of the input',
  canonical: 'the output does not have the same canonical Gremlin',
  opaque: 'the output does not keep the text of a lambda, closure or other opaque body',
  comments: 'the output does not keep a comment or its place',
};

const fail = (mode: MeaningCheckMode, step: MeaningCheckStep, span: SourceSpan, detail = ''): MeaningCheckResult => ({
  ok: false,
  failure: {
    step,
    span,
    message:
      `gremlint changed the meaning of the query while ${mode === 'format' ? 'formatting' : 'fixing'} it ` +
      `(${step}: ${STEP_TEXT[step]}${detail}). This is a gremlint bug; please report it.`,
  },
});

/**
 * The input token at the index of the output token where the output stopped reading. The printer writes the input's
 * tokens in order, so the input tokens are found in the output one after another.
 */
const tokenAt = (input: Parts, output: string, offset: number): SourceSpan => {
  let cursor = 0;
  let i = 0;
  for (; i < input.tokens.length; i++) {
    const at = output.indexOf(input.tokens[i].text, cursor);
    if (at < 0 || at >= offset) break;
    cursor = at + input.tokens[i].text.length;
  }
  return i < input.tokens.length ? input.tokens[i].span : START;
};

const LEXER_ERRORS: ReadonlySet<string> = new Set([
  'unexpected-character',
  'unterminated-string',
  'unterminated-comment',
]);

/** The tokens inside each unchecked span, as texts. */
const uncheckedTokens = (parts: Parts, canonical: CanonicalResult): string[][] =>
  canonical.unchecked.map((u) =>
    parts.tokens.filter((t) => u.span.start <= t.span.start && t.span.end <= u.span.end).map((t) => t.text),
  );

const sameTexts = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((t, i) => t === b[i]);

/**
 * Checks that `output`, which gremlint made from the read `input`, means the same query: it re-reads in the input's
 * flavor and source name, keeps the significant tokens (for a fix, those inside each unchecked span), the canonical
 * Gremlin with the same unchecked reasons in order, the opaque bodies and the comments with their anchors. Opaque and
 * comment text is compared after the margin rule with each side's own margin and indentation 0.
 */
export const checkMeaning = (
  input: CheckedText,
  output: string,
  mode: MeaningCheckMode = 'format',
): MeaningCheckResult => {
  const inTree = input.tree;
  const inParts = partsOf(inTree);

  const read = readGremlin(output, inTree.flavor, { sourceName: inTree.sourceName });
  if (!read.ok) {
    const span = LEXER_ERRORS.has(read.error.code) ? START : tokenAt(inParts, output, read.error.span.start);
    return fail(mode, 're-read', span, `: ${read.error.message}`);
  }
  const outTree = read.tree;
  const outParts = partsOf(outTree);
  const canonical = canonicalize(outTree);

  if (mode === 'format') {
    const i = firstDifference(inParts.tokens, outParts.tokens, (a, b) => a.text === b.text);
    if (i >= 0) return fail(mode, 'tokens', i < inParts.tokens.length ? inParts.tokens[i].span : endOf(inTree));
  } else {
    const before = uncheckedTokens(inParts, input.canonical);
    const i = firstDifference(before, uncheckedTokens(outParts, canonical), sameTexts);
    if (i >= 0) return fail(mode, 'tokens', i < before.length ? input.canonical.unchecked[i].span : START);
  }

  const inText = input.canonical.text;
  if (inText !== canonical.text) {
    let at = 0;
    while (at < inText.length && inText[at] === canonical.text[at]) at++;
    const end = at < inText.length ? at + 1 : at;
    return fail(mode, 'canonical', toSourceSpan(inTree, input.canonical, at, end));
  }
  const inReasons = input.canonical.unchecked;
  const r = firstDifference(inReasons, canonical.unchecked, (a, b) => a.reason === b.reason);
  if (r >= 0) return fail(mode, 'canonical', r < inReasons.length ? inReasons[r].span : START);

  const o = firstDifference(
    inParts.opaque.map((n) => opaqueText(inTree, inParts, n)),
    outParts.opaque.map((n) => opaqueText(outTree, outParts, n)),
    (a, b) => a === b,
  );
  if (o >= 0) return fail(mode, 'opaque', o < inParts.opaque.length ? inParts.opaque[o].span : START);

  const comment = (tree: GremlinTree, parts: Parts) =>
    parts.comments.map((cm) => ({ text: normalized(tree, parts.margin, cm.span), anchor: anchorIndex(parts, cm) }));
  const m = firstDifference(
    comment(inTree, inParts),
    comment(outTree, outParts),
    (a, b) => a.text === b.text && a.anchor === b.anchor,
  );
  if (m >= 0) return fail(mode, 'comments', m < inParts.comments.length ? inParts.comments[m].span : START);

  return { ok: true, tree: outTree, canonical };
};

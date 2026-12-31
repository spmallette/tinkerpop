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

import type { CstNode, GremlinTree, SourceSpan, Token } from 'gremlin/language/flavor';

/**
 * - `inline`: a block comment with no newline in it, on the same input line as the token before it.
 * - `trailing`: any other comment with a token before it on the same input line.
 * - `own-line`: a comment with no token before it on its input line.
 */
export type CommentKind = 'inline' | 'trailing' | 'own-line';

export interface Comment {
  /** As written. */
  readonly text: string;
  readonly span: SourceSpan;
  readonly kind: CommentKind;
  /**
   * The first significant token after the comment that is not a separator (`.`, `?.` or `,`). At the end of the
   * query it is the end-of-input token.
   */
  readonly anchor: Token;
}

/** Where the formatter prints the comments of a query. */
export interface CommentPlacement {
  /** Comments before the first printed token: they print before the query and any wrapper. */
  readonly leading: readonly Comment[];
  /** Comments after the last printed token: they print after the query and its wrapper. */
  readonly end: readonly Comment[];
  /** Every other comment, by its anchor, in source order. */
  readonly byAnchor: Map<Token, Comment[]>;
}

const SEPARATORS: ReadonlySet<string> = new Set(['.', '?.', ',']);

const isToken = (x: CstNode | Token): x is Token => !('kind' in x);

/** Every token of `node` in source order, and the spans of its opaque nodes. */
const walk = (node: CstNode, tokens: Token[], opaque: SourceSpan[]): void => {
  if (node.kind === 'Opaque') opaque.push({ start: node.first.span.start, end: node.last.span.end });
  for (const child of node.children) {
    if (isToken(child)) tokens.push(child);
    else walk(child, tokens, opaque);
  }
};

/** The tokens of a read query in source order, the end-of-input token last. */
export const tokensOf = (tree: GremlinTree): Token[] => {
  const tokens: Token[] = [];
  walk(tree.root, tokens, []);
  return tokens;
};

/**
 * The comments of a read query in source order, with their kinds and anchors. A comment inside an opaque body is part
 * of the body and is not listed.
 */
export const readComments = (tree: GremlinTree): Comment[] => {
  const tokens: Token[] = [];
  const opaque: SourceSpan[] = [];
  walk(tree.root, tokens, opaque);
  const { text } = tree;
  const comments: Comment[] = [];
  const add = (span: SourceSpan, prev: Token | undefined, next: number) => {
    if (opaque.some((o) => o.start <= span.start && span.end <= o.end)) return;
    let a = next;
    while (a < tokens.length - 1 && SEPARATORS.has(tokens[a].text)) a++;
    const commentText = text.slice(span.start, span.end);
    const sameLine = prev !== undefined && !text.slice(prev.span.end, span.start).includes('\n');
    const kind: CommentKind = !sameLine
      ? 'own-line'
      : commentText.startsWith('/*') && !commentText.includes('\n')
        ? 'inline'
        : 'trailing';
    comments.push({ text: commentText, span, kind, anchor: tokens[a] });
  };
  tokens.forEach((token, i) => {
    for (const t of token.leading) if (t.kind === 'comment') add(t.span, tokens[i - 1], i);
    for (const t of token.trailing) if (t.kind === 'comment') add(t.span, token, i + 1);
  });
  return comments;
};

/**
 * Splits the comments of a query by where they print, given the tokens the formatter prints (every token but the
 * end-of-input token and the wrapper tokens the flavor does not print).
 */
export const placeComments = (comments: readonly Comment[], printed: readonly Token[]): CommentPlacement => {
  const leading: Comment[] = [];
  const end: Comment[] = [];
  const byAnchor = new Map<Token, Comment[]>();
  const first = printed[0].span.start;
  const last = printed[printed.length - 1].span.end;
  for (const comment of comments) {
    if (comment.span.end <= first) leading.push(comment);
    else if (comment.span.start >= last) end.push(comment);
    else {
      const list = byAnchor.get(comment.anchor);
      if (list) list.push(comment);
      else byAnchor.set(comment.anchor, [comment]);
    }
  }
  return { leading, end, byAnchor };
};

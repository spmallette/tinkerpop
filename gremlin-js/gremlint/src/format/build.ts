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
  ArgsNode,
  BracesNode,
  ChainNode,
  CollectionNode,
  CstNode,
  GremlinTree,
  IndexNode,
  KeyedNode,
  LinkNode,
  NewNode,
  OpaqueNode,
  SourceSpan,
  Token,
} from 'gremlin/language/flavor';
import { canonicalize } from 'gremlin/language/flavor';
import { align, Doc, group, hard, indent, line, raw, suffix } from '../layout/doc.js';
import { firstLineBreak, render } from '../layout/render.js';
import { Comment, placeComments, readComments, tokensOf } from './comments.js';
import { DotPosition, dotPosition, FLAVOR_LAYOUTS, FlavorLayout } from './flavorLayout.js';
import { inputMargin, reindent } from './margin.js';

export interface LayoutOptions {
  /** The line width, in UTF-16 code units. */
  maxLineLength: number;
  /** Spaces that start every line. They count against the width. */
  indentation: number;
  /** Put the dots of broken chains at the start of the next line, where the flavor allows it. */
  shouldPlaceDotsAfterLineBreaks: boolean;
}

/** The steps that modulate the step before them, by their Gremlin.g4 name, so every flavor's spelling matches. */
const MODULATORS: ReadonlySet<string> = new Set([
  'as',
  'by',
  'emit',
  'option',
  'from',
  'to',
  'read',
  'times',
  'until',
  'with',
  'write',
]);

/** Link roles that start a step group. Uncalled enum and predicate links, and Go's qualifiers, never do. */
const STARTERS: ReadonlySet<string> = new Set([
  'source-method',
  'host-source-method',
  'spawn',
  'tx',
  'step',
  'sugar',
  'terminal',
  'host-terminal',
  'to-string',
  'host-call',
]);

const SOURCE_METHODS: ReadonlySet<string> = new Set(['source-method', 'host-source-method']);

const SPAWNS: ReadonlySet<string> = new Set(['spawn', 'sugar', 'tx']);

/** Step lines of a query are this much deeper than its first line; modulators this much deeper than their step. */
const STEP_INDENT = 2;

interface Context {
  readonly layout: FlavorLayout;
  readonly dots: DotPosition;
  readonly text: string;
  /** The input's margin and the indentation, for the margin rule. */
  readonly margin: number;
  readonly indentation: number;
  /** The comments not printed yet, by anchor. A comment leaves the map when the builder places it. */
  readonly comments: Map<Token, Comment[]>;
  /** The spans `canonicalize` reports as sugar or host expressions, as `start:end`. */
  readonly asWritten: ReadonlySet<string>;
}

/** A link, or the head of a chain, with the uncalled and index links that follow it. */
interface Unit {
  readonly link?: LinkNode;
  /** The comments anchored to the link, placed around the break before it. */
  readonly comments: readonly Comment[];
  readonly doc: Doc[];
}

/** A step and the modulators after it. */
interface StepGroup {
  readonly first: Unit;
  readonly modulators: Unit[];
}

const isToken = (x: CstNode | Token): x is Token => !('kind' in x);

const firstToken = (x: CstNode | Token): Token => (isToken(x) ? x : firstToken(x.children[0]));

const CLOSERS: ReadonlySet<string> = new Set([')', ']', '}']);

/** Takes the comments anchored to `t` that are not printed yet, so the caller places them. */
const claim = (ctx: Context, t: Token): readonly Comment[] => {
  const comments = ctx.comments.get(t);
  if (comments === undefined) return [];
  ctx.comments.delete(t);
  return comments;
};

/** Whether comments anchored to `t` are still to be printed before it; they bring their own spaces. */
const pending = (ctx: Context, t: Token): boolean => ctx.comments.has(t);

/**
 * One ASCII space where the input separated a token from the one before it, none otherwise, and none when comments
 * printed before the token bring their own.
 */
const gap = (ctx: Context, x: CstNode | Token): string => {
  const t = firstToken(x);
  return t.gapBefore === 'space' && !pending(ctx, t) ? ' ' : '';
};

const isBlock = (c: Comment): boolean => c.text.startsWith('/*');

/** A comment's text, as `raw`; a multi-line block comment follows the margin rule. */
const commentText = (ctx: Context, c: Comment): string =>
  isBlock(c) && c.text.includes('\n') ? reindent(c.text, ctx.margin, ctx.indentation, [], c.span.start) : c.text;

/** A trailing comment, printed at the end of its line. */
const trailing = (ctx: Context, c: Comment): Doc => suffix(ctx.layout.lineCommentGap + commentText(ctx, c));

/** The inline and trailing comments of a break point, printed before it: on the line of the token before them. */
const beforeBreak = (ctx: Context, comments: readonly Comment[]): Doc[] =>
  comments
    .filter((c) => c.kind !== 'own-line')
    .map((c) => (c.kind === 'inline' ? [' ', raw(commentText(ctx, c))] : trailing(ctx, c)));

/** The own-line comments of a break point, printed after it, each on its own line. */
const afterBreak = (ctx: Context, comments: readonly Comment[]): Doc[] =>
  comments.filter((c) => c.kind === 'own-line').map((c) => [raw(commentText(ctx, c)), hard]);

/** A break point before a token, with the comments anchored to that token around it. */
const breakWith = (ctx: Context, comments: readonly Comment[], flat: '' | ' '): Doc =>
  comments.length === 0
    ? line(flat)
    : [
        beforeBreak(ctx, comments),
        line(comments.some((c) => c.kind === 'inline') ? ' ' : flat),
        afterBreak(ctx, comments),
      ];

/**
 * Comments printed right before their anchor where the layout has no break point: an inline comment, or a trailing
 * block comment, with one space before it and one after (none before a closing bracket), a trailing line comment at
 * the end of the line, followed by a newline, and an own-line comment on a line of its own.
 */
const beforeToken = (ctx: Context, comments: readonly Comment[], closing: boolean): Doc[] => {
  const out: Doc[] = [];
  let lineStart = false;
  for (const c of comments) {
    if (c.kind === 'inline' || (c.kind === 'trailing' && isBlock(c))) {
      // A trailing block comment's line break is inside it, so it adds none of its own: a name keeps its bracket on
      // the comment's last line.
      out.push(' ', raw(commentText(ctx, c)), closing ? '' : ' ');
    } else if (c.kind === 'trailing') {
      out.push(trailing(ctx, c), hard);
      lineStart = true;
    } else {
      out.push(lineStart ? '' : hard, raw(commentText(ctx, c)), hard);
      lineStart = true;
    }
  }
  return out;
};

/**
 * A token as written, after the comments anchored to it that are still to be printed. Text holds no newline, so a
 * token that spans lines (a multi-line string) is printed raw.
 */
const tok = (ctx: Context, t: Token): Doc => {
  const text = t.text.includes('\n') ? raw(t.text) : t.text;
  const comments = claim(ctx, t);
  return comments.length === 0 ? text : [beforeToken(ctx, comments, CLOSERS.has(t.text)), text];
};

const isModulator = (link: LinkNode): boolean =>
  link.role === 'step' && link.canonical !== undefined && MODULATORS.has(link.canonical);

const isStarter = (link: LinkNode): boolean => !isModulator(link) && STARTERS.has(link.role);

/** Tokens and nodes in source order, each token with one space where its `gapBefore` is `space`. */
const sequence = (ctx: Context, children: readonly (CstNode | Token)[]): Doc[] =>
  children.map((child, i) => [i > 0 ? gap(ctx, child) : '', isToken(child) ? tok(ctx, child) : build(ctx, child)]);

/** Every token of a node, in source order. */
const tokensIn = (x: CstNode | Token, out: Token[] = []): Token[] => {
  if (isToken(x)) out.push(x);
  else for (const child of x.children) tokensIn(child, out);
  return out;
};

const spanKey = (span: SourceSpan): string => `${span.start}:${span.end}`;

/**
 * Tokens printed as written, from the first to the last, with the margin rule applied outside their string tokens
 * (the tokens that span lines). The comments before the first token print before it; the comments between the
 * tokens are part of the text, so they leave the map.
 */
const asWritten = (ctx: Context, tokens: readonly Token[]): Doc => {
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  const comments = claim(ctx, first);
  const { start } = first.span;
  const { end } = last.span;
  for (const [anchor, list] of ctx.comments) {
    const outside = list.filter((c) => c.span.start < start || c.span.end > end);
    if (outside.length === 0) ctx.comments.delete(anchor);
    else if (outside.length < list.length) ctx.comments.set(anchor, outside);
  }
  const strings = tokens.filter((t) => t.text.includes('\n')).map((t) => t.span);
  const body = reindent(ctx.text.slice(start, end), ctx.margin, ctx.indentation, strings, start);
  return [beforeToken(ctx, comments, false), raw(body)];
};

/** An opaque body as written, from its first token to its last. */
const opaque = (ctx: Context, node: OpaqueNode): Doc => asWritten(ctx, tokensIn(node));

/** The host expressions that print as written: host calls, `new` of an unknown type and operator expressions. */
const HOST_AS_WRITTEN: ReadonlySet<string> = new Set(['Chain', 'Link', 'BareCall', 'New', 'Opaque']);

/**
 * Sugar and host calls print as written: the grammar check covers none of their tokens, so the formatter keeps their
 * spacing too. Python keyword arguments, coercions and casts are host expressions as well, but their spacing follows
 * the layout rules.
 */
const printedAsWritten = (ctx: Context, node: CstNode): boolean =>
  node.kind === 'Index' ||
  node.kind === 'SugarOperator' ||
  (node.kind === 'Link' && node.role === 'sugar') ||
  (HOST_AS_WRITTEN.has(node.kind) && ctx.asWritten.has(spanKey(node.span)));

/**
 * An argument list, collection or initializer: flat with `, ` between items, or one item per line aligned after the
 * opening bracket (and after `{ ` when padded), with the closing bracket on the last item's line. A trailing comma is
 * dropped.
 *
 * When a trailing or own-line comment comes right before the closing bracket, the comment stays after the last item
 * and the bracket goes on the next line, at the indentation of the line that holds the opening bracket; where the
 * flavor needs it (Go), a comma follows the last item.
 */
const list = (ctx: Context, open: Token, items: readonly (CstNode | Token)[], close: Token, padded: boolean): Doc => {
  if (items.length === 0) {
    const openDoc = tok(ctx, open);
    return [openDoc, padded ? gapless(ctx, close, ' ') : '', tok(ctx, close)];
  }
  const openDoc = tok(ctx, open);
  const pad = padded ? gapless(ctx, firstToken(items[0]), ' ') : '';
  const body = items.map((item, i) => [
    i > 0 ? [',', breakWith(ctx, claim(ctx, firstToken(item)), ' ')] : '',
    isToken(item) ? tok(ctx, item) : build(ctx, item),
  ]);
  const closing = claim(ctx, close);
  if (closing.some((c) => c.kind !== 'inline')) {
    const own = closing.filter((c) => c.kind === 'own-line').map((c) => [hard, raw(commentText(ctx, c))]);
    const comma = ctx.layout.commaBeforeLoneBracket ? ',' : '';
    return group([openDoc, pad, align([body, comma, beforeBreak(ctx, closing), own]), hard, tok(ctx, close)]);
  }
  const closeDoc = [beforeBreak(ctx, closing), padded ? ' ' : '', tok(ctx, close)];
  return group([openDoc, pad, align(body), closeDoc]);
};

/** `space`, unless comments printed before `t` bring their own spaces. */
const gapless = (ctx: Context, t: Token, space: string): string => (pending(ctx, t) ? '' : space);

const args = (ctx: Context, node: ArgsNode): Doc => list(ctx, node.open, node.items, node.close, false);

const collection = (ctx: Context, node: CollectionNode): Doc => {
  const type = node.type ? build(ctx, node.type) : '';
  // An empty collection keeps its tokens, tight: `[]`, `[:]`, `{}`, `[]int{}`.
  if (node.items.length === 0) {
    const tokens = node.children.filter((c): c is Token => isToken(c)).map((t) => tok(ctx, t));
    return [type, ...tokens];
  }
  return [type, list(ctx, node.open, node.items, node.close, false)];
};

const braces = (ctx: Context, node: BracesNode): Doc =>
  list(ctx, node.open, node.items, node.close, ctx.layout.paddedInitializer);

const keyed = (ctx: Context, node: KeyedNode): Doc => {
  let separator =
    node.separator.text === '=' ? ctx.layout.keyedEquals : node.separator.text === ':' ? ': ' : node.separator.text;
  const key = build(ctx, node.key);
  const comments = claim(ctx, node.separator);
  if (comments.length > 0) separator = separator.trimStart();
  if (node.value && pending(ctx, firstToken(node.value))) separator = separator.trimEnd();
  return [key, beforeToken(ctx, comments, false), separator, node.value ? build(ctx, node.value) : ''];
};

const newNode = (ctx: Context, node: NewNode): Doc => [
  tok(ctx, node.keyword),
  gapless(ctx, firstToken(node.type), ' '),
  build(ctx, node.type),
  node.args ? args(ctx, node.args) : '',
  node.initializer ? [gap(ctx, node.initializer), build(ctx, node.initializer)] : '',
];

/**
 * A link without its dot: the name tight with its type arguments, arguments and closure. Sugar and a host call print
 * as written from the name on.
 */
const linkBody = (ctx: Context, link: LinkNode): Doc[] =>
  printedAsWritten(ctx, link)
    ? [
        asWritten(
          ctx,
          link.children.slice(1).flatMap((c) => tokensIn(c)),
        ),
      ]
    : link.children.slice(1).map((c) => (isToken(c) ? tok(ctx, c) : build(ctx, c)));

/** A link printed inline, after the one before it: its dot and its body. Index links have no dot. */
const inline = (ctx: Context, link: LinkNode | IndexNode): Doc =>
  link.kind === 'Index' ? build(ctx, link) : [tok(ctx, link.dot), linkBody(ctx, link)];

/** The first token after a link's dot: the comments before the link are anchored to it. */
const anchorOf = (link: LinkNode): Token => firstToken(link.children[1]);

/** A unit that starts a step group or a modulator, with the comments anchored to its link taken out of the map. */
const unit = (ctx: Context, link: LinkNode): Unit => {
  const comments = claim(ctx, anchorOf(link));
  return { link, comments, doc: [linkBody(ctx, link)] };
};

/** Whether a unit's comments force a line break before it. */
const breaksBefore = (u: Unit): boolean => u.comments.some((c) => c.kind !== 'inline');

const separator = (ctx: Context, u: Unit): Doc => {
  const brk = breakWith(ctx, u.comments, '');
  return ctx.dots === 'trailing' ? [tok(ctx, u.link!.dot), brk] : [brk, tok(ctx, u.link!.dot)];
};

const stepGroup = (ctx: Context, g: StepGroup, depth: number): Doc =>
  g.modulators.length === 0
    ? g.first.doc
    : group([
        g.first.doc,
        indent(
          depth,
          g.modulators.map((m) => [separator(ctx, m), m.doc]),
        ),
      ]);

/**
 * The head of a chain with the links that follow it, split into step groups. A bare step at the head is a step group
 * of its own; any other head takes only the uncalled and index links after it.
 */
const splitChain = (ctx: Context, chain: ChainNode): { head: StepGroup; groups: StepGroup[]; headIsStep: boolean } => {
  const head: StepGroup = { first: { comments: [], doc: [build(ctx, chain.head)] }, modulators: [] };
  const headIsStep = chain.head.kind === 'BareCall' && chain.head.role === 'bare-step';
  const groups: StepGroup[] = [];
  let current: StepGroup | undefined = headIsStep ? head : undefined;
  let last: Unit = head.first;
  for (const link of chain.links) {
    if (link.kind === 'Link' && (isStarter(link) || (isModulator(link) && current === undefined))) {
      last = unit(ctx, link);
      current = { first: last, modulators: [] };
      groups.push(current);
    } else if (link.kind === 'Link' && isModulator(link)) {
      last = unit(ctx, link);
      current!.modulators.push(last);
    } else {
      last.doc.push(inline(ctx, link));
    }
  }
  return { head, groups, headIsStep };
};

/** A step group printed inline after the one before it, with its dot and its inline comments. */
const joined = (ctx: Context, g: StepGroup, depth: number): Doc[] => [
  tok(ctx, g.first.link!.dot),
  beforeToken(ctx, g.first.comments, false),
  stepGroup(ctx, g, depth),
];

/**
 * A query chain, or a nested chain.
 *
 * Its first line starts with the lead: the head with the first link after it (the source with its first source method
 * or its spawn, or an anonymous root with its first step group), or a bare step at the head. When it fits, the first
 * line also holds the other source methods, the spawn and the first step group after the spawn, unless the spawn or
 * that group has modulators or a comment that breaks the line before it; otherwise each of them starts a step line.
 * A link after a trailing or own-line comment always starts a line, the first link after the head included. The
 * lead's modulators are 2 deeper than the step lines, since its line is the first.
 *
 * A query chain's step lines are 2 deeper than its first line. A nested chain lines its step lines up with its own
 * first token.
 */
const traversal = (ctx: Context, chain: ChainNode, nested: boolean): Doc => {
  const { head, groups, headIsStep } = splitChain(ctx, chain);
  const stepDepth = nested ? 0 : STEP_INDENT;
  let rest = groups;
  const stepLine = (g: StepGroup) => [separator(ctx, g.first), stepGroup(ctx, g, STEP_INDENT)];
  let lead: Doc = head.first.doc;
  if (headIsStep) {
    lead = stepGroup(ctx, head, stepDepth + STEP_INDENT);
  } else if (rest.length > 0) {
    lead = breaksBefore(rest[0].first)
      ? [head.first.doc, indent(stepDepth, stepLine(rest[0]))]
      : [head.first.doc, joined(ctx, rest[0], stepDepth + STEP_INDENT)];
    rest = rest.slice(1);
  }
  const isSource = chain.head.kind === 'Name' && chain.head.role === 'source';
  const extras: StepGroup[] = [];
  if (isSource && groups.length > 0 && SOURCE_METHODS.has(groups[0].first.link!.role)) {
    while (rest.length > 0 && SOURCE_METHODS.has(rest[0].first.link!.role)) extras.push(rest.shift()!);
  }
  let spawn: StepGroup | undefined;
  if (isSource && groups.length > 0) {
    spawn = SPAWNS.has(groups[0].first.link!.role) ? groups[0] : undefined;
    if (spawn === undefined && rest.length > 0 && SPAWNS.has(rest[0].first.link!.role)) {
      spawn = rest.shift()!;
      extras.push(spawn);
    }
  }
  const after: Doc[] = extras.map(stepLine);
  if (
    spawn !== undefined &&
    spawn.modulators.length === 0 &&
    rest.length > 0 &&
    rest[0].modulators.length === 0 &&
    !breaksBefore(rest[0].first)
  ) {
    after.push(joined(ctx, rest.shift()!, STEP_INDENT));
  }
  const firstLine = extras.length === 0 ? [lead, after] : group([lead, indent(stepDepth, after)]);
  const lines = rest.map(stepLine);
  if (nested) return align(group([firstLine, lines]));
  return group([firstLine, indent(STEP_INDENT, lines)]);
};

/** A chain the formatter does not break between links: enum members, predicates and host expressions. */
const flatChain = (ctx: Context, chain: ChainNode): Doc => [
  build(ctx, chain.head),
  chain.links.map((link) => inline(ctx, link)),
];

const build = (ctx: Context, node: CstNode): Doc => {
  if (node.kind !== 'Link' && printedAsWritten(ctx, node)) return asWritten(ctx, tokensIn(node));
  switch (node.kind) {
    case 'Chain':
      if (node.role === 'query') return traversal(ctx, node, false);
      if (node.role === 'nested-traversal') return traversal(ctx, node, true);
      return flatChain(ctx, node);
    case 'BareCall':
      return [
        tok(ctx, node.name),
        node.args ? args(ctx, node.args) : '',
        node.closure ? opaque(ctx, node.closure) : '',
      ];
    case 'Args':
      return args(ctx, node);
    case 'Collection':
      return collection(ctx, node);
    case 'Braces':
      return braces(ctx, node);
    case 'Keyed':
      return keyed(ctx, node);
    case 'New':
      return newNode(ctx, node);
    case 'Opaque':
      return opaque(ctx, node);
    case 'Link':
      return inline(ctx, node);
    default:
      // Literals, names, types, casts, coercions, unary signs, ranges, parentheses and Java initializers print their
      // tokens as the input spaced them; lists and chains inside are still laid out.
      return sequence(ctx, node.children);
  }
};

const BRACKETS = /[()[\]{}]/g;

/**
 * The same document with every bracket that is not a bracket token replaced by `x`. Widths are unchanged, so it
 * renders with the same breaks, and its output shows the bracket depth of every newline.
 */
const maskBrackets = (doc: Doc): Doc => {
  if (typeof doc === 'string') return doc.length === 1 ? doc : doc.replace(BRACKETS, 'x');
  if (Array.isArray(doc)) return doc.map(maskBrackets);
  switch (doc.kind) {
    case 'raw':
      return raw(doc.text.replace(BRACKETS, 'x'));
    case 'suffix':
      return { kind: 'suffix', text: doc.text.replace(BRACKETS, 'x') };
    case 'group':
      return group(maskBrackets(doc.doc));
    case 'indent':
      return indent(doc.n, maskBrackets(doc.doc));
    case 'align':
      return align(maskBrackets(doc.doc));
    default:
      return doc;
  }
};

const breaksAtDepthZero = (masked: string): boolean => {
  let depth = 0;
  for (const c of masked) {
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === '\n' && depth === 0) return true;
  }
  return false;
};

/** The wrapper tokens a flavor prints: `await` and `;` where they are printed as written, none otherwise. */
const printedWrappers = (layout: FlavorLayout, root: GremlinTree['root']) =>
  layout.wrapper === 'as-written'
    ? {
        prefix: root.prefix.filter((w) => w.wrapper === 'await').map((w) => w.token),
        suffix: root.suffix.filter((w) => w.wrapper === 'semicolon').map((w) => w.token),
      }
    : { prefix: [], suffix: [] };

const AS_WRITTEN_REASONS: ReadonlySet<string> = new Set(['sugar', 'host-expression']);

/**
 * Lays out a read query by the shared rules and its flavor's rules, and prints it. Sugar and host calls, found
 * among the spans `canonicalize` reports as unchecked with reason `sugar` or `host-expression` (`unchecked`,
 * computed when not given), print as written; the layout breaks only at the dots around them.
 *
 * Comments before the first printed token print before the query and any wrapper, each on its own line; comments after
 * the last printed token print after the query and its wrapper, on its last line when inline or trailing. Both are
 * outside the query's root group, so they break no group of the query, and in Python they never make a break at
 * bracket depth 0.
 */
export const layoutQuery = (
  tree: GremlinTree,
  options: LayoutOptions,
  unchecked: readonly { readonly span: SourceSpan; readonly reason: string }[] = canonicalize(tree).unchecked,
): string => {
  const layout = FLAVOR_LAYOUTS[tree.flavor];
  const { root } = tree;
  const wrappers = printedWrappers(layout, root);
  const skipped = new Set(
    [...root.prefix, ...root.suffix]
      .map((w) => w.token)
      .filter((t) => ![...wrappers.prefix, ...wrappers.suffix].includes(t)),
  );
  const printed = tokensOf(tree).filter((t) => t !== root.eof && !skipped.has(t));
  const placement = placeComments(readComments(tree), printed);
  const ctx: Context = {
    layout,
    dots: dotPosition(layout, options.shouldPlaceDotsAfterLineBreaks),
    text: tree.text,
    margin: inputMargin(tree.text),
    indentation: options.indentation,
    comments: placement.byAnchor,
    asWritten: new Set(unchecked.filter((u) => AS_WRITTEN_REASONS.has(u.reason)).map((u) => spanKey(u.span))),
  };
  const renderOptions = {
    width: options.maxLineLength,
    indentation: options.indentation,
    newline: firstLineBreak(tree.text),
  };

  const leading = placement.leading.map((c) => [raw(commentText(ctx, c)), hard]);
  const end = placement.end.map((c) =>
    c.kind === 'inline'
      ? [' ', raw(commentText(ctx, c))]
      : c.kind === 'trailing'
        ? trailing(ctx, c)
        : [hard, raw(commentText(ctx, c))],
  );
  const print = (query: Doc) => render([leading, query, end], renderOptions);

  const prefix = wrappers.prefix.map((t) => [tok(ctx, t), gapless(ctx, firstToken(root.body), ' ')]);
  const body = build(ctx, root.body);

  if (layout.wrapper === 'parens-on-root-break') {
    const unwrapped = render(body, renderOptions);
    if (!unwrapped.includes('\n')) return print(body);
    if (!breaksAtDepthZero(render(maskBrackets(body), { ...renderOptions, newline: '\n' }))) return print(body);
    return print(['(', body, ')']);
  }

  const suffixes = wrappers.suffix.map((t) => tok(ctx, t));
  return print([prefix, body, suffixes]);
};

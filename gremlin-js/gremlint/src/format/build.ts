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
  Token,
} from 'gremlin/language/flavor';
import { align, Doc, group, indent, line, raw } from '../layout/doc.js';
import { firstLineBreak, render } from '../layout/render.js';
import { DotPosition, dotPosition, FLAVOR_LAYOUTS, FlavorLayout } from './flavorLayout.js';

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
}

/** A link, or the head of a chain, with the uncalled and index links that follow it. */
interface Unit {
  readonly link?: LinkNode;
  readonly doc: Doc[];
}

/** A step and the modulators after it. */
interface StepGroup {
  readonly first: Unit;
  readonly modulators: Unit[];
}

const isToken = (x: CstNode | Token): x is Token => !('kind' in x);

const firstToken = (x: CstNode | Token): Token => (isToken(x) ? x : firstToken(x.children[0]));

/** One ASCII space where the input separated a token from the one before it, none otherwise. */
const gap = (x: CstNode | Token): string => (firstToken(x).gapBefore === 'space' ? ' ' : '');

/** A token as written. Text holds no newline, so a token that spans lines (a multi-line string) is printed raw. */
const tok = (t: Token): Doc => (t.text.includes('\n') ? raw(t.text) : t.text);

const isModulator = (link: LinkNode): boolean =>
  link.role === 'step' && link.canonical !== undefined && MODULATORS.has(link.canonical);

const isStarter = (link: LinkNode): boolean => !isModulator(link) && STARTERS.has(link.role);

/** Tokens and nodes in source order, each token with one space where its `gapBefore` is `space`. */
const sequence = (ctx: Context, children: readonly (CstNode | Token)[]): Doc[] =>
  children.map((child, i) => [i > 0 ? gap(child) : '', isToken(child) ? tok(child) : build(ctx, child)]);

const opaque = (ctx: Context, node: OpaqueNode): Doc => raw(ctx.text.slice(node.first.span.start, node.last.span.end));

/**
 * An argument list, collection or initializer: flat with `, ` between items, or one item per line aligned after the
 * opening bracket (and after `{ ` when padded), with the closing bracket on the last item's line. A trailing comma is
 * dropped.
 */
const list = (ctx: Context, open: Token, items: readonly (CstNode | Token)[], close: Token, padded: boolean): Doc => {
  if (items.length === 0) return padded ? [tok(open), ' ', tok(close)] : [tok(open), tok(close)];
  const body = items.map((item, i) => [i > 0 ? [',', line(' ')] : '', isToken(item) ? tok(item) : build(ctx, item)]);
  return group([tok(open), padded ? ' ' : '', align(body), padded ? ' ' : '', tok(close)]);
};

const args = (ctx: Context, node: ArgsNode): Doc => list(ctx, node.open, node.items, node.close, false);

const collection = (ctx: Context, node: CollectionNode): Doc => {
  const type = node.type ? build(ctx, node.type) : '';
  // An empty collection keeps its tokens, tight: `[]`, `[:]`, `{}`, `[]int{}`.
  if (node.items.length === 0) {
    const tokens = node.children.filter((c): c is Token => isToken(c)).map(tok);
    return [type, ...tokens];
  }
  return [type, list(ctx, node.open, node.items, node.close, false)];
};

const braces = (ctx: Context, node: BracesNode): Doc =>
  list(ctx, node.open, node.items, node.close, ctx.layout.paddedInitializer);

const keyed = (ctx: Context, node: KeyedNode): Doc => {
  const separator =
    node.separator.text === '=' ? ctx.layout.keyedEquals : node.separator.text === ':' ? ': ' : node.separator.text;
  return [build(ctx, node.key), separator, node.value ? build(ctx, node.value) : ''];
};

const newNode = (ctx: Context, node: NewNode): Doc => [
  tok(node.keyword),
  ' ',
  build(ctx, node.type),
  node.args ? args(ctx, node.args) : '',
  node.initializer ? [gap(node.initializer), build(ctx, node.initializer)] : '',
];

/** A link without its dot: the name tight with its type arguments, arguments and closure. */
const linkBody = (ctx: Context, link: LinkNode): Doc[] =>
  link.children.slice(1).map((c) => (isToken(c) ? tok(c) : build(ctx, c)));

/** A link printed inline, after the one before it: its dot and its body. Index links have no dot. */
const inline = (ctx: Context, link: LinkNode | IndexNode): Doc =>
  link.kind === 'Index' ? build(ctx, link) : [tok(link.dot), linkBody(ctx, link)];

const separator = (ctx: Context, link: LinkNode): Doc =>
  ctx.dots === 'trailing' ? [tok(link.dot), line()] : [line(), tok(link.dot)];

const stepGroup = (ctx: Context, g: StepGroup, depth: number): Doc =>
  g.modulators.length === 0
    ? g.first.doc
    : group([
        g.first.doc,
        indent(
          depth,
          g.modulators.map((m) => [separator(ctx, m.link!), m.doc]),
        ),
      ]);

/**
 * The head of a chain with the links that follow it, split into step groups. A bare step at the head is a step group
 * of its own; any other head takes only the uncalled and index links after it.
 */
const splitChain = (ctx: Context, chain: ChainNode): { head: StepGroup; groups: StepGroup[]; headIsStep: boolean } => {
  const head: StepGroup = { first: { doc: [build(ctx, chain.head)] }, modulators: [] };
  const headIsStep = chain.head.kind === 'BareCall' && chain.head.role === 'bare-step';
  const groups: StepGroup[] = [];
  let current: StepGroup | undefined = headIsStep ? head : undefined;
  let last: Unit = head.first;
  for (const link of chain.links) {
    if (link.kind === 'Link' && (isStarter(link) || (isModulator(link) && current === undefined))) {
      last = { link, doc: [linkBody(ctx, link)] };
      current = { first: last, modulators: [] };
      groups.push(current);
    } else if (link.kind === 'Link' && isModulator(link)) {
      last = { link, doc: [linkBody(ctx, link)] };
      current!.modulators.push(last);
    } else {
      last.doc.push(inline(ctx, link));
    }
  }
  return { head, groups, headIsStep };
};

/** A step group printed inline after the one before it, with its dot. */
const joined = (ctx: Context, g: StepGroup, depth: number): Doc[] => [tok(g.first.link!.dot), stepGroup(ctx, g, depth)];

/**
 * A query chain, or a nested chain.
 *
 * Its first line starts with the lead: the head with the first link after it (the source with its first source method
 * or its spawn, or an anonymous root with its first step group), or a bare step at the head. When it fits, the first
 * line also holds the other source methods, the spawn and the first step group after the spawn, unless the spawn or
 * that group has modulators; otherwise each of them starts a step line. The lead's modulators are 2 deeper than the
 * step lines, since its line is the first.
 *
 * A query chain's step lines are 2 deeper than its first line. A nested chain lines its step lines up with its own
 * first token.
 */
const traversal = (ctx: Context, chain: ChainNode, nested: boolean): Doc => {
  const { head, groups, headIsStep } = splitChain(ctx, chain);
  const stepDepth = nested ? 0 : STEP_INDENT;
  let rest = groups;
  let lead: Doc = head.first.doc;
  if (headIsStep) {
    lead = stepGroup(ctx, head, stepDepth + STEP_INDENT);
  } else if (rest.length > 0) {
    lead = [head.first.doc, joined(ctx, rest[0], stepDepth + STEP_INDENT)];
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
  const stepLine = (g: StepGroup) => [separator(ctx, g.first.link!), stepGroup(ctx, g, STEP_INDENT)];
  const after: Doc[] = extras.map(stepLine);
  if (spawn !== undefined && spawn.modulators.length === 0 && rest.length > 0 && rest[0].modulators.length === 0) {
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
  switch (node.kind) {
    case 'Chain':
      if (node.role === 'query') return traversal(ctx, node, false);
      if (node.role === 'nested-traversal') return traversal(ctx, node, true);
      return flatChain(ctx, node);
    case 'BareCall':
      return [tok(node.name), node.args ? args(ctx, node.args) : '', node.closure ? opaque(ctx, node.closure) : ''];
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
      // Literals, names, types, casts, coercions, unary signs, ranges, indexes, Groovy `&` and `|`, parentheses and
      // Java initializers print their tokens as the input spaced them; lists and chains inside are still laid out.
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

/** Lays out a read query by the shared rules and its flavor's rules, and prints it. */
export const layoutQuery = (tree: GremlinTree, options: LayoutOptions): string => {
  const layout = FLAVOR_LAYOUTS[tree.flavor];
  const ctx: Context = {
    layout,
    dots: dotPosition(layout, options.shouldPlaceDotsAfterLineBreaks),
    text: tree.text,
  };
  const renderOptions = {
    width: options.maxLineLength,
    indentation: options.indentation,
    newline: firstLineBreak(tree.text),
  };
  const { root } = tree;
  const body = build(ctx, root.body);

  if (layout.wrapper === 'parens-on-root-break') {
    const unwrapped = render(body, renderOptions);
    if (!unwrapped.includes('\n')) return unwrapped;
    if (!breaksAtDepthZero(render(maskBrackets(body), { ...renderOptions, newline: '\n' }))) return unwrapped;
    return render(['(', body, ')'], renderOptions);
  }

  if (layout.wrapper === 'as-written') {
    const prefix = root.prefix.filter((w) => w.wrapper === 'await').map((w) => [tok(w.token), ' ']);
    const suffix = root.suffix.filter((w) => w.wrapper === 'semicolon').map((w) => tok(w.token));
    return render([prefix, body, suffix], renderOptions);
  }

  return render(body, renderOptions);
};

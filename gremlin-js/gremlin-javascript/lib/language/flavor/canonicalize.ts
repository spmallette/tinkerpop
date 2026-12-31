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
 * Canonicalization: the canonical Gremlin text a read query stands for, as far as the reader can know it
 * statically. Steps, members and predicates are written by their grammar name, and the literals each flavor's
 * translator writes are read back through the flavor's literal table. Type arguments, casts that only select an
 * overload, `await`, `;`, Python's enclosing parentheses and trailing commas are dropped.
 *
 * A construct with no canonical form (a host expression, a string the grammar cannot hold with the same value, a
 * lambda, a spread, sugar) is unchecked: it is recorded with its reason, and the smallest enclosing construct that
 * the grammar accepts in its place stands in for it. Inside a step's arguments the step becomes `identity()`,
 * inside a spawn's arguments the spawn becomes `V()`, and a source method or terminal is dropped.
 *
 * A host variable is copied by its value, except where the grammar cannot take it: a variable named `g` or `__`
 * (which lex as the roots), one that is no grammar identifier, and the variables a caller names in
 * `options.standIn` get the stand-in of their enclosing construct, with the reason `host-variable`.
 */

import type {
  ArgsNode,
  BareCallNode,
  BracesNode,
  CanonicalizeOptions,
  CanonicalResult,
  CanonicalVariable,
  CastNode,
  ChainNode,
  CoercionNode,
  CollectionNode,
  CstNode,
  Expression,
  GremlinTree,
  IndexNode,
  InitializerNode,
  KeyedNode,
  LinkNode,
  LiteralNode,
  MapSegment,
  NameNode,
  NewNode,
  SourceSpan,
  SpreadNode,
  Token,
  UncheckedReason,
  UncheckedSpan,
  UnaryNode,
} from './types.js';
import { flavorSpec } from './spec/index.js';
import type { EscapeRules, FlavorSpec, LiteralForm, LiteralTable } from './spec/index.js';
import { toFlavor } from './spelling.js';
import { vocabulary } from './generated/vocabulary.js';
import type { CodeRange } from './generated/vocabulary.js';

/**
 * Turns a read query into canonical Gremlin.
 *
 * @param tree a query read by readGremlin
 * @param options canonicalization options
 * @returns the canonical text, its map to the source, the unchecked spans and the variables copied into the text
 * @throws TypeError when `options.standIn` holds a node that is not a variable of this tree
 */
export function canonicalize(tree: GremlinTree, options?: CanonicalizeOptions): CanonicalResult {
  const spec = flavorSpec(tree.flavor);
  if (spec === undefined) throw new RangeError(`canonicalize does not know the flavor ${String(tree.flavor)}`);
  const standIn = options?.standIn ?? new Set<NameNode>();
  if (standIn.size > 0) {
    const variables = variablesOf(tree);
    for (const node of standIn) {
      if (!variables.has(node)) throw new TypeError('options.standIn holds a node that is not a variable of this tree');
    }
  }
  return new Canonicalizer(tree, spec, standIn).run();
}

/** Every variable of a tree. */
function variablesOf(tree: GremlinTree): Set<NameNode> {
  const variables = new Set<NameNode>();
  const walk = (n: CstNode | Token) => {
    if (!('kind' in n)) return;
    if (n.kind === 'Name' && n.role === 'variable') variables.add(n);
    n.children.forEach(walk);
  };
  walk(tree.root);
  return variables;
}

function inRanges(code: number, ranges: readonly CodeRange[]): boolean {
  return ranges.some(([low, high]) => code >= low && code <= high);
}

/** Whether a text lexes as one Gremlin.g4 `Identifier`, whose ranges hold no character outside the BMP. */
function isGrammarIdentifier(text: string): boolean {
  let first = true;
  for (const ch of text) {
    const code = ch.codePointAt(0) as number;
    if (!inRanges(code, first ? vocabulary.identifierStart : vocabulary.identifierPart)) return false;
    first = false;
  }
  return !first;
}

/** Thrown while writing a construct that has no canonical form; caught where a stand-in can replace it. */
class Unmappable {
  constructor(readonly spans: readonly UncheckedSpan[]) {}
}

function unmappable(span: SourceSpan, reason: UncheckedReason): never {
  throw new Unmappable([{ span: { start: span.start, end: span.end }, reason }]);
}

type ArgumentItem = Expression | KeyedNode | SpreadNode;

/** Where an argument stands, when that decides how it reads. */
type ArgumentContext = 'none' | 'strategies' | 'class-types';

interface Mark {
  readonly text: number;
  readonly map: number;
  readonly last: MapSegment | undefined;
  readonly variables: number;
}

/** The canonical text being written, with its segments over the source. */
class Output {
  text = '';
  readonly map: MapSegment[] = [];
  readonly variables: CanonicalVariable[] = [];

  /** Text that respells a source token; `copy` when it is the token as written. */
  token(token: Token, text: string = token.text): void {
    this.write(text, token.span, text === token.text ? 'copy' : 'token');
  }

  /** Text generated for a source node. */
  synth(text: string, span: SourceSpan): void {
    this.write(text, span, 'synth');
  }

  variable(node: NameNode): void {
    const cStart = this.text.length;
    this.token(node.token, node.token.value);
    this.variables.push({ node, cStart, cEnd: this.text.length });
  }

  mark(): Mark {
    const last = this.map[this.map.length - 1];
    return {
      text: this.text.length,
      map: this.map.length,
      last: last && { ...last },
      variables: this.variables.length,
    };
  }

  reset(mark: Mark): void {
    this.text = this.text.slice(0, mark.text);
    this.map.length = mark.map;
    if (mark.last !== undefined) this.map[mark.map - 1] = mark.last;
    this.variables.length = mark.variables;
  }

  private write(text: string, span: SourceSpan, kind: MapSegment['kind']): void {
    if (text.length === 0) return;
    const cStart = this.text.length;
    this.text += text;
    const cEnd = this.text.length;
    const last = this.map[this.map.length - 1];
    if (last !== undefined && last.kind === kind && last.cEnd === cStart) {
      if (kind === 'copy' && last.sEnd === span.start && span.end - span.start === cEnd - cStart) {
        last.cEnd = cEnd;
        last.sEnd = span.end;
        return;
      }
      if (kind !== 'copy' && last.sStart === span.start && last.sEnd === span.end) {
        last.cEnd = cEnd;
        return;
      }
    }
    this.map.push({ cStart, cEnd, sStart: span.start, sEnd: span.end, kind });
  }
}

/** How a link that cannot be written is replaced. */
type StandIn = 'identity' | 'spawn' | 'drop';

/** Whether a chain is on the source before its spawn, or past it. */
type LinkState = 'source' | 'traversal';

const SIMPLE_ESCAPES = new Set(['b', 't', 'n', 'f', 'r', '"', "'", '\\']);
const SIMPLE_ESCAPE_VALUES: Readonly<Record<string, number>> = {
  b: 8,
  t: 9,
  n: 10,
  f: 12,
  r: 13,
  '"': 34,
  "'": 39,
  '\\': 92,
};

/** A Gremlin configuration key or naked map key. */
const KEY = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** A number token: its body, its host suffix and whether it is a decimal. */
interface HostNumber {
  readonly body: string;
  readonly suffix: string;
  readonly decimal: boolean;
}

class Canonicalizer {
  private readonly out = new Output();
  private readonly unchecked: UncheckedSpan[] = [];
  private readonly table: LiteralTable;

  constructor(
    private readonly tree: GremlinTree,
    private readonly spec: FlavorSpec,
    private readonly standIn: ReadonlySet<NameNode>,
  ) {
    this.table = spec.literals;
  }

  run(): CanonicalResult {
    const body = this.tree.root.body;
    if (body.kind === 'Name') this.out.token(body.token, 'g');
    else if (body.kind === 'Literal') this.out.token(body.token);
    else this.traversal(body);
    const unchecked = [...this.unchecked].sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);
    return { text: this.out.text, map: this.out.map, unchecked, variables: this.out.variables };
  }

  private record(spans: readonly UncheckedSpan[]): void {
    this.unchecked.push(...spans);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Traversals

  /** A traversal from the source, the anonymous root or a bare step, with its links. */
  private traversal(chain: ChainNode): void {
    const { head, links } = chain;
    let from = 0;
    let state: LinkState = 'traversal';
    if (head.kind === 'Name' && head.role === 'source') {
      this.out.token(head.token, 'g');
      state = 'source';
    } else if (head.kind === 'Name' && head.role === 'anonymous-root') {
      this.out.token(head.token, '__');
    } else if (head.kind === 'Name' && head.role === 'package' && links[0]?.kind === 'Link') {
      // Go's gremlingo.T__
      this.out.synth('__', { start: head.span.start, end: links[0].span.end });
      from = 1;
    } else if (head.kind === 'Literal') {
      // canonical Gremlin's empty query, followed by toString()
      this.out.token(head.token);
    } else if (head.kind === 'BareCall' && head.role === 'bare-step') {
      this.bareStep(head);
    } else {
      unmappable(chain.span, 'host-expression');
    }
    for (let i = from; i < links.length; i++) {
      state = this.link(links[i], state);
    }
  }

  private link(link: LinkNode | IndexNode, state: LinkState): LinkState {
    if (link.kind === 'Index') {
      this.out.synth('.identity()', link.span);
      this.record([{ span: { ...link.span }, reason: 'sugar' }]);
      return 'traversal';
    }
    switch (link.role) {
      case 'source-method': {
        const context: ArgumentContext =
          link.canonical === 'withStrategies'
            ? 'strategies'
            : link.canonical === 'withoutStrategies'
              ? 'class-types'
              : 'none';
        this.call(link, 'drop', context);
        return state;
      }
      case 'host-source-method':
        this.record([{ span: { ...link.span }, reason: 'host-source-method' }]);
        return state;
      case 'spawn':
        this.call(link, 'spawn', 'none');
        return 'traversal';
      case 'sugar':
        if (state === 'source') {
          // Groovy spawn sugar, g.V or g.E
          this.out.synth(link.name.value === 'E' ? '.E()' : '.V()', link.span);
        } else {
          this.out.synth('.identity()', link.span);
        }
        this.record([{ span: { ...link.span }, reason: 'sugar' }]);
        return 'traversal';
      case 'step':
      case 'predicate-operator':
        this.call(link, 'identity', 'none');
        return 'traversal';
      case 'terminal':
      case 'tx':
        this.call(link, 'drop', 'none');
        return 'traversal';
      case 'host-terminal':
        this.record([{ span: { ...link.span }, reason: 'host-terminal' }]);
        return 'traversal';
      case 'to-string':
        this.call(link, 'drop', 'none');
        return 'traversal';
      default:
        unmappable(link.span, 'host-expression');
    }
  }

  private dot(link: LinkNode): void {
    this.out.token(link.dot, '.');
  }

  /** A link with a grammar name and its arguments; when they cannot be written, its stand-in. */
  private call(link: LinkNode, standIn: StandIn, context: ArgumentContext): void {
    const mark = this.out.mark();
    try {
      if (link.closure !== undefined) unmappable(link.closure.span, 'opaque');
      this.dot(link);
      this.out.token(link.name, link.role === 'to-string' ? 'toString' : (link.canonical ?? link.name.value));
      if (link.args !== undefined) this.args(link.args, context);
      else this.out.synth('()', link.span);
    } catch (e) {
      if (!(e instanceof Unmappable)) throw e;
      this.out.reset(mark);
      this.record(e.spans);
      if (standIn === 'identity') this.out.synth('.identity()', link.span);
      else if (standIn === 'spawn') this.out.synth('.V()', link.span);
    }
  }

  /** A bare step (static import) as a traversal of its own; `identity()` stands in when it cannot be written. */
  private bareStep(b: BareCallNode): void {
    const mark = this.out.mark();
    try {
      if (b.closure !== undefined) unmappable(b.closure.span, 'opaque');
      this.out.token(b.name, b.canonical ?? b.name.value);
      if (b.args !== undefined) this.args(b.args, 'none');
      else this.out.synth('()', b.span);
    } catch (e) {
      if (!(e instanceof Unmappable)) throw e;
      this.out.reset(mark);
      this.record(e.spans);
      this.out.synth('identity()', b.span);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Arguments

  /** An argument list in parentheses; every item that cannot be written is reported together. */
  private args(args: ArgsNode, context: ArgumentContext): void {
    this.out.token(args.open);
    this.items(
      args.items,
      (i) => this.out.token(args.separators[i - 1], ', '),
      (item) => this.argument(item, context),
    );
    this.out.token(args.close);
  }

  /**
   * Items joined by `, ` (written by `separator` before item i), each written by `write`. Throws for all the items
   * that cannot be written.
   */
  private items<T>(items: readonly T[], separator: (i: number) => void, write: (item: T) => void): void {
    const failed: UncheckedSpan[] = [];
    items.forEach((item, i) => {
      if (i > 0) separator(i);
      try {
        write(item);
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        failed.push(...e.spans);
      }
    });
    if (failed.length > 0) throw new Unmappable(failed);
  }

  private argument(item: ArgumentItem, context: ArgumentContext): void {
    if (item.kind === 'Spread') unmappable(item.span, 'host-spread');
    if (item.kind === 'Keyed') unmappable(item.span, 'host-expression');
    if (context === 'strategies') this.strategy(item);
    else if (context === 'class-types') this.classType(item);
    else this.expression(item);
  }

  /** An element of a collection or a literal form's argument, which is never a spread or keyed. */
  private element(item: ArgumentItem): void {
    if (item.kind === 'Spread') unmappable(item.span, 'host-spread');
    if (item.kind === 'Keyed') unmappable(item.span, 'host-expression');
    this.expression(item);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Expressions

  private expression(e: Expression): void {
    switch (e.kind) {
      case 'Literal':
        this.literal(e);
        return;
      case 'Name':
        this.name(e);
        return;
      case 'BareCall':
        this.bareCall(e);
        return;
      case 'Chain':
        this.chain(e);
        return;
      case 'New':
        this.newExpression(e);
        return;
      case 'Cast':
        this.cast(e);
        return;
      case 'Coercion':
        this.coercion(e);
        return;
      case 'Collection':
        this.collection(e);
        return;
      case 'Unary':
        this.unary(e);
        return;
      case 'Paren':
        this.expression(e.expression);
        return;
      case 'SugarOperator':
        unmappable(e.span, 'sugar');
        break;
      case 'Range':
        unmappable(e.span, 'host-expression');
        break;
      case 'Opaque':
        unmappable(e.span, e.opaque === 'operator-expression' ? 'host-expression' : 'opaque');
    }
  }

  private name(n: NameNode): void {
    switch (n.role) {
      case 'variable':
      case 'source': {
        const form = this.table.values[n.token.value];
        if (form !== undefined) this.form(form, n, [], false);
        else if (this.standsIn(n)) unmappable(n.span, 'host-variable');
        else this.out.variable(n);
        return;
      }
      case 'bare-enum':
      case 'class':
        this.out.token(n.token, n.canonical ?? n.token.value);
        return;
      default:
        unmappable(n.span, 'host-expression');
    }
  }

  /**
   * Whether a variable gets the stand-in of its enclosing construct: when the caller asks for it, or, in a host
   * flavor, when its value is a root word (`g`, `__`) or no grammar identifier, which the grammar cannot take.
   */
  private standsIn(n: NameNode): boolean {
    if (this.standIn.has(n)) return true;
    if (this.tree.flavor === 'canonical') return false;
    const value = n.token.value;
    return value === 'g' || value === '__' || !isGrammarIdentifier(value);
  }

  private bareCall(b: BareCallNode): void {
    switch (b.role) {
      case 'bare-step':
        this.bareStep(b);
        return;
      case 'bare-predicate':
        this.out.token(b.name, b.canonical ?? b.name.value);
        this.args(b.args as ArgsNode, 'none');
        return;
      case 'literal-constructor': {
        const form = this.table.calls[b.name.value];
        if (form !== undefined) {
          this.form(form, b, b.args?.items ?? [], false);
        } else {
          // a grammar literal constructor or enum call written bare, as datetime("..") or single(x)
          this.out.token(b.name, b.canonical ?? b.name.value);
          this.args(b.args as ArgsNode, 'none');
        }
        return;
      }
      case 'strategy':
        this.strategy(b);
        return;
      default:
        unmappable(b.span, 'host-expression');
    }
  }

  private chain(c: ChainNode): void {
    switch (c.role) {
      case 'query':
      case 'nested-traversal':
        this.traversal(c);
        return;
      case 'enum-member':
      case 'predicate':
        this.member(c);
        return;
      default:
        this.hostChain(c);
    }
  }

  /** An enum or predicate member with its class, as `T.id` or `P.gt(1).and(P.lt(5))`, or a bare predicate. */
  private member(c: ChainNode): void {
    const { head, links } = c;
    let from = 0;
    if (head.kind === 'Name' && head.role === 'class') {
      this.out.token(head.token, head.canonical ?? head.token.value);
    } else if (head.kind === 'Name' && head.role === 'package' && links[0]?.kind === 'Link') {
      // Go's gremlingo.P, written as its class
      this.out.synth(links[0].canonical ?? links[0].name.value, { start: head.span.start, end: links[0].span.end });
      from = 1;
    } else if (head.kind === 'BareCall') {
      this.bareCall(head);
    } else {
      unmappable(c.span, 'host-expression');
    }
    for (let i = from; i < links.length; i++) {
      const link = links[i];
      if (link.kind === 'Index') unmappable(link.span, 'sugar');
      this.dot(link);
      this.out.token(link.name, link.canonical ?? link.name.value);
      if (link.args !== undefined) this.args(link.args, 'none');
    }
  }

  private newExpression(n: NewNode): void {
    if (n.role === 'strategy') {
      this.strategy(n);
      return;
    }
    const form = n.role === 'host-expression' ? undefined : this.table.news[simpleTypeName(n.type.text)];
    if (form === undefined) unmappable(n.span, 'host-expression');
    if (form.form === 'list' || form.form === 'set' || form.form === 'map') {
      if (n.args !== undefined && n.args.items.length > 0) unmappable(n.span, 'host-expression');
      this.initializer(form.form, n);
      return;
    }
    if (n.initializer !== undefined) unmappable(n.span, 'host-expression');
    this.form(form, n, n.args?.items ?? [], false);
  }

  /** A collection built by an initializer: Java's `{{ add(x); put(k, v); }}` or C#'s `{ x }` and `{ {k, v} }`. */
  private initializer(collection: 'list' | 'set' | 'map', n: NewNode): void {
    const init = n.initializer;
    if (init === undefined) {
      this.out.synth(collection === 'list' ? '[]' : collection === 'set' ? '{}' : '[:]', n.span);
      return;
    }
    if (init.kind === 'Opaque') unmappable(n.span, 'host-expression');
    const entries =
      init.kind === 'Initializer' ? initializerEntries(init, collection) : bracesEntries(init, collection);
    if (entries === undefined) unmappable(n.span, 'host-expression');
    this.collectionOf(collection, entries, n.span);
  }

  /** Writes a collection of the given elements, or of key and value pairs for a map. */
  private collectionOf(
    collection: 'list' | 'set' | 'map',
    entries: readonly (readonly ArgumentItem[])[],
    span: SourceSpan,
  ): void {
    if (collection === 'map' && entries.length === 0) {
      this.out.synth('[:]', span);
      return;
    }
    this.out.synth(collection === 'set' ? '{' : '[', span);
    this.items(
      entries,
      () => this.out.synth(', ', span),
      (entry) => {
        if (collection === 'map') {
          this.key(entry[0], true);
          this.out.synth(': ', span);
          this.element(entry[1]);
        } else {
          this.element(entry[0]);
        }
      },
    );
    this.out.synth(collection === 'set' ? '}' : ']', span);
  }

  private cast(c: CastNode): void {
    const suffix = this.table.numberCasts[c.type.text];
    const operand = c.operand;
    if (suffix !== undefined && operand.kind === 'Literal' && operand.literal === 'number') {
      this.number(operand, suffix);
      return;
    }
    // a cast that selects an overload, (String) null or (ITraversal) __.out(), adds nothing to the value
    this.expression(operand);
  }

  private coercion(c: CoercionNode): void {
    const form = this.table.coercions[c.type.text];
    if (form === undefined) unmappable(c.span, 'host-expression');
    this.form(form, c, [c.operand], false);
  }

  private collection(c: CollectionNode): void {
    if (c.collection === 'object') {
      const form = c.type !== undefined ? this.table.composites[c.type.text] : undefined;
      if (form === undefined) unmappable(c.span, 'host-expression');
      this.form(form, c, c.items, false);
      return;
    }
    const separator = (i: number) => this.out.token(c.separators[i - 1], ', ');
    if (c.collection === 'map') {
      if (c.items.length === 0) {
        this.out.synth('[:]', c.span);
        return;
      }
      // a Python dict and a Go map take expressions as keys; Groovy and canonical maps take names
      const expressionKeys =
        (c.syntax === 'brace' && this.spec.braceCollections === 'set-or-dict') || c.syntax === 'go-composite';
      this.out.token(c.open, '[');
      this.items(c.items, separator, (item) => {
        if (item.kind !== 'Keyed' || item.value === undefined) unmappable(item.span, 'host-expression');
        this.key(item.key, expressionKeys);
        this.out.token(item.separator, ': ');
        this.element(item.value);
      });
      this.out.token(c.close, ']');
      return;
    }
    const set = c.collection === 'set';
    this.out.token(c.open, set ? '{' : '[');
    this.items(c.items, separator, (item) => this.element(item));
    this.out.token(c.close, set ? '}' : ']');
  }

  /**
   * A map key. A name is a naked key where the flavor's maps take names as keys (Groovy, canonical); elsewhere it
   * is an expression. An enum member written bare is put in parentheses, as the grammar's map keys require.
   */
  private key(key: ArgumentItem, expressionKey: boolean): void {
    if (key.kind === 'Name' && !expressionKey) {
      if (!KEY.test(key.token.value)) unmappable(key.span, 'host-expression');
      this.out.token(key.token, key.token.value);
    } else if (key.kind === 'Name' && key.role === 'bare-enum') {
      this.out.synth('(', key.span);
      this.name(key);
      this.out.synth(')', key.span);
    } else if (key.kind === 'Paren') {
      this.out.token(key.open);
      this.expression(key.expression);
      this.out.token(key.close);
    } else {
      this.element(key);
    }
  }

  private unary(u: UnaryNode): void {
    const sign = u.operator.text;
    const value = sign === '-' || sign === '+' ? this.constantOf(u.operand) : undefined;
    if (value === undefined) unmappable(u.span, 'host-expression');
    let text: string = value;
    if (sign === '-' && value !== 'NaN') text = value === 'Infinity' ? '-Infinity' : 'Infinity';
    else if (sign === '+' && value === 'Infinity' && this.table.asWritten) text = '+Infinity';
    this.out.synth(text, u.span);
  }

  /** The Gremlin constant a name or member path stands for (`Double.NaN`), if any. */
  private constantOf(e: Expression): 'NaN' | 'Infinity' | '-Infinity' | undefined {
    let path: string | undefined;
    if (e.kind === 'Name') path = e.token.value;
    else if (e.kind === 'Chain' && e.role === 'host-expression') path = valuePath(e);
    const form = path !== undefined ? this.table.values[path] : undefined;
    return form?.form === 'constant' ? form.text : undefined;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Host expressions and the literal table

  private hostChain(c: ChainNode): void {
    const value = valuePath(c);
    if (value !== undefined) {
      const form = this.table.values[value];
      if (form === undefined) unmappable(c.span, 'host-expression');
      this.form(form, c, [], false);
      return;
    }
    const call = this.literalCall(c);
    if (call === undefined) unmappable(c.span, 'host-expression');
    this.form(call.form, c, call.args, call.negated);
  }

  /** The literal table call a host chain is, with its arguments and whether a negation follows it. */
  private literalCall(
    c: ChainNode,
  ): { form: LiteralForm; args: readonly ArgumentItem[]; negated: boolean } | undefined {
    const head = headName(c);
    if (head === undefined) return undefined;
    let path = head;
    for (let i = 0; i < c.links.length; i++) {
      const link = c.links[i];
      if (link.kind === 'Index') return undefined;
      path += '.' + link.name.value;
      if (link.args === undefined) continue;
      const form = this.table.calls[path];
      const rest = c.links.slice(i + 1);
      if (form !== undefined) {
        if (rest.length === 0) return { form, args: link.args.items, negated: false };
        const negation = this.table.durationNegation;
        const last = rest[0];
        if (
          rest.length === 1 &&
          negation !== null &&
          last.kind === 'Link' &&
          last.name.value === negation &&
          last.args !== undefined &&
          last.args.items.length === 0 &&
          isDuration(form)
        ) {
          return { form, args: link.args.items, negated: true };
        }
      }
      if (link.args.items.length > 0) return undefined;
      path += '()';
    }
    return undefined;
  }

  /** Writes a host form the literal table names as the Gremlin literal it stands for. */
  private form(
    form: LiteralForm,
    node: { readonly span: SourceSpan },
    args: readonly ArgumentItem[],
    negated: boolean,
  ): void {
    const span = node.span;
    const fail: () => never = () => unmappable(span, 'host-expression');
    switch (form.form) {
      case 'constant':
        if (args.length > 0) fail();
        this.out.synth(form.text, span);
        return;
      case 'infinity-sign': {
        const n = args.length === 1 ? integerValue(args[0], this.spec) : undefined;
        if (n === undefined) fail();
        this.out.synth(n < 0n ? '-Infinity' : 'Infinity', span);
        return;
      }
      case 'float-word': {
        const word = args.length === 1 ? plainString(args[0], this.spec)?.toLowerCase() : undefined;
        const text =
          word === 'nan'
            ? 'NaN'
            : word === 'inf' || word === '+inf' || word === 'infinity' || word === '+infinity'
              ? 'Infinity'
              : word === '-inf' || word === '-infinity'
                ? '-Infinity'
                : fail();
        this.out.synth(text, span);
        return;
      }
      case 'number': {
        const arg = args.length === 1 ? args[0] : undefined;
        if (arg === undefined || arg.kind !== 'Literal' || arg.literal !== 'number') fail();
        this.number(arg, form.suffix, span);
        return;
      }
      case 'number-string': {
        const text = args.length === 1 ? plainString(args[0], this.spec) : undefined;
        const pattern = form.suffix === 'm' ? /^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/ : /^[+-]?\d+$/;
        if (text === undefined || !pattern.test(text)) fail();
        this.out.synth(text + form.suffix, span);
        return;
      }
      case 'datetime':
      case 'uuid':
      case 'binary': {
        let inner = args;
        if (form.via !== undefined) {
          const wrapped = args.length === 1 ? args[0] : undefined;
          const call = wrapped?.kind === 'Chain' ? callOf(wrapped) : undefined;
          if (call === undefined || call.path !== form.via) fail();
          inner = call.args;
        }
        const extra = form.extra ?? [];
        if (inner.length !== 1 + extra.length) fail();
        extra.forEach((word, i) => {
          if (plainString(inner[i + 1], this.spec) !== word) fail();
        });
        const str = inner[0];
        if (str.kind !== 'Literal' || str.literal !== 'string') fail();
        this.out.synth(form.form === 'datetime' ? 'datetime(' : form.form === 'uuid' ? 'UUID(' : 'Binary(', span);
        this.string(str);
        this.out.synth(')', span);
        return;
      }
      case 'char': {
        const arg = args.length === 1 ? args[0] : undefined;
        if (arg?.kind === 'Literal' && (arg.literal === 'string' || arg.literal === 'char')) {
          this.char(arg, 'char');
          return;
        }
        const code = arg !== undefined ? integerValue(arg, this.spec) : undefined;
        if (code === undefined || code < 0n || code > 0xffffn || (code >= 0xd800n && code <= 0xdfffn)) fail();
        this.out.synth(`"\\u${code.toString(16).toUpperCase().padStart(4, '0')}"c`, span);
        return;
      }
      case 'duration-seconds': {
        const seconds = args.length === 2 ? integerValue(args[0], this.spec) : undefined;
        const nanos = args.length === 2 ? integerValue(args[1], this.spec) : undefined;
        if (seconds === undefined || nanos === undefined) fail();
        this.out.synth(duration(seconds, nanos, negated), span);
        return;
      }
      case 'duration-ticks':
      case 'duration-nanoseconds': {
        const n = args.length === 1 ? integerValue(args[0], this.spec, true) : undefined;
        if (n === undefined) fail();
        const perSecond = form.form === 'duration-ticks' ? 10_000_000n : 1_000_000_000n;
        const scale = form.form === 'duration-ticks' ? 100n : 1n;
        const magnitude = n < 0n ? -n : n;
        const text = duration(magnitude / perSecond, (magnitude % perSecond) * scale, negated !== n < 0n);
        this.out.synth(text, span);
        return;
      }
      case 'timedelta': {
        let seconds: bigint | undefined;
        let micros = 0n;
        for (const arg of args) {
          if (arg.kind !== 'Keyed' || arg.key.kind !== 'Name' || arg.value === undefined) fail();
          const value = integerValue(arg.value, this.spec);
          if (value === undefined) fail();
          if (arg.key.token.value === 'seconds' && seconds === undefined) seconds = value;
          else if (arg.key.token.value === 'microseconds') micros = value;
          else fail();
        }
        if (seconds === undefined || (seconds < 0n && micros > 0n) || (seconds > 0n && micros < 0n)) fail();
        const negative = seconds < 0n || micros < 0n;
        const abs = (v: bigint) => (v < 0n ? -v : v);
        this.out.synth(duration(abs(seconds), abs(micros) * 1000n, negative), span);
        return;
      }
      case 'go-date':
        this.out.synth(goDate(form, args, this.spec) ?? fail(), span);
        return;
      case 'go-bytes': {
        const entry = args.length === 1 ? args[0] : undefined;
        if (entry?.kind !== 'Keyed' || entry.key.kind !== 'Name' || entry.key.token.value !== form.field) fail();
        const list = entry.value;
        if (list?.kind !== 'Collection' || list.collection !== 'list') fail();
        const bytes: number[] = [];
        for (const item of list.items) {
          const b = item.kind === 'Keyed' ? undefined : integerValue(item, this.spec);
          if (b === undefined || b < 0n || b > 255n) fail();
          bytes.push(Number(b));
        }
        this.out.synth(`Binary("${base64(bytes)}")`, span);
        return;
      }
      case 'null': {
        const operand = args.length === 1 ? args[0] : undefined;
        if (operand?.kind !== 'Literal' || operand.literal !== 'null') fail();
        this.out.token(operand.token, 'null');
        return;
      }
      case 'empty-set':
        if (args.length > 0) fail();
        this.out.synth('{}', span);
        return;
      case 'elements-set':
        this.collectionOf(
          'set',
          args.map((a) => [a]),
          span,
        );
        return;
      case 'set-of-list': {
        if (args.length === 0) {
          this.out.synth('{}', span);
          return;
        }
        const list = args.length === 1 ? args[0] : undefined;
        if (list?.kind !== 'Collection' || list.collection !== 'list') fail();
        this.collectionOf(
          'set',
          list.items.map((a) => [a]),
          span,
        );
        return;
      }
      case 'map-of-pairs': {
        const list = args.length === 1 ? args[0] : undefined;
        if (args.length > 1 || (list !== undefined && (list.kind !== 'Collection' || list.collection !== 'list'))) {
          fail();
        }
        const pairs: ArgumentItem[][] = [];
        for (const pair of list?.kind === 'Collection' ? list.items : []) {
          if (pair.kind !== 'Collection' || pair.collection !== 'list' || pair.items.length !== 2) fail();
          pairs.push([...pair.items]);
        }
        this.collectionOf('map', pairs, span);
        return;
      }
      case 'list':
      case 'set':
      case 'map':
        fail();
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Strategies and class names

  /** A strategy in withStrategies: `S`, or `new S(key: value, ..)` when it has a configuration. */
  private strategy(e: Expression): void {
    const found = this.strategyOf(e);
    if (found === undefined) unmappable(e.span, 'host-expression');
    const { name, config } = found;
    if (config.length === 0) {
      this.out.synth(name, e.span);
      return;
    }
    // canonical Gremlin's own strategies keep the form they are written in, with or without `new`
    const keyword = this.table.asWritten && e.kind === 'BareCall' ? '' : 'new ';
    this.out.synth(`${keyword}${name}(`, e.span);
    this.items(
      config,
      () => this.out.synth(', ', e.span),
      ([key, value]) => {
        const canonicalKey = configurationKey(this.spec, key);
        if (canonicalKey === undefined) unmappable(e.span, 'host-expression');
        this.out.synth(`${canonicalKey}: `, e.span);
        this.element(value);
      },
    );
    this.out.synth(')', e.span);
  }

  /** The strategy class and its configuration entries, by the forms the flavors write. */
  private strategyOf(e: Expression): { name: string; config: [string, ArgumentItem][] } | undefined {
    if (e.kind === 'Name') return { name: e.canonical ?? e.token.value, config: [] };
    if (e.kind === 'New' || (e.kind === 'BareCall' && e.role === 'strategy')) {
      const name = e.kind === 'New' ? simpleTypeName(e.type.text) : (e.canonical ?? e.name.value);
      if (e.kind === 'New' && e.initializer !== undefined) return undefined;
      const config = configurationOf(e.args?.items ?? [], this.spec);
      return config && { name, config };
    }
    if (e.kind !== 'Chain') return undefined;
    const head = e.head;
    const links = e.links.filter((l): l is LinkNode => l.kind === 'Link');
    if (links.length !== e.links.length || head.kind !== 'Name') return undefined;
    const forms = this.table.strategies;
    if (forms.includes('builder') && head.role !== 'package') {
      const name = head.token.value;
      const [first, ...rest] = links;
      if (links.length === 1 && first.name.value === 'instance' && first.args?.items.length === 0) {
        return { name, config: [] };
      }
      const last = rest.pop();
      if (first?.name.value !== 'build' || first.args?.items.length !== 0) return undefined;
      if (last?.name.value !== 'create' || last.args?.items.length !== 0) return undefined;
      const config: [string, ArgumentItem][] = [];
      for (const link of rest) {
        const items = link.args?.items ?? [];
        if (link.name.value === 'with' && items.length === 2) {
          // OptionsStrategy.build().with("key", value)
          const key = plainString(items[0], this.spec);
          if (key === undefined) return undefined;
          config.push([key, items[1]]);
        } else if (items.length === 1) {
          config.push([link.name.value, items[0]]);
        } else {
          return undefined;
        }
      }
      return { name, config };
    }
    if (forms.includes('package-call') && head.role === 'package' && links.length === 1) {
      const link = links[0];
      const name = link.name.value;
      const items = link.args?.items;
      if (items === undefined || !name.endsWith('Strategy')) return undefined;
      const config: [string, ArgumentItem][] = [];
      for (const item of items) {
        if (item.kind !== 'Collection' || item.syntax !== 'go-composite') return undefined;
        const struct = item.collection === 'object' && item.type?.text === `${head.token.value}.${name}Config`;
        if (!struct && item.collection !== 'map') return undefined;
        for (const entry of item.items) {
          if (entry.kind !== 'Keyed' || entry.value === undefined) return undefined;
          const key = struct
            ? entry.key.kind === 'Name'
              ? entry.key.token.value
              : undefined
            : plainString(entry.key, this.spec);
          if (key === undefined) return undefined;
          config.push([key, entry.value]);
        }
      }
      return { name, config };
    }
    return undefined;
  }

  /** A class named in withoutStrategies: `S`, Java `S.class`, C# `typeof(S)` or Go `gremlingo.S()`. */
  private classType(e: Expression): void {
    let name: string | undefined;
    if (e.kind === 'Name') name = e.canonical ?? e.token.value;
    else if (e.kind === 'BareCall' && e.role === 'strategy') {
      const items = e.args?.items ?? [];
      const arg = items[0];
      if (e.canonical === undefined && items.length === 1 && arg.kind === 'Name') {
        // C#'s typeof(S)
        name = arg.canonical ?? arg.token.value;
      } else if (e.canonical !== undefined && items.length === 0) {
        name = e.canonical;
      }
    } else if (e.kind === 'Chain' && e.head.kind === 'Name' && e.links.length === 1 && e.links[0].kind === 'Link') {
      const link = e.links[0];
      if (e.head.role === 'class' && link.args === undefined) name = e.head.canonical;
      else if (
        e.head.role === 'package' &&
        link.args?.items.length === 0 &&
        this.table.strategies.includes('package-call')
      ) {
        name = link.name.value;
      }
    }
    if (name === undefined) unmappable(e.span, 'host-expression');
    this.out.synth(name, e.span);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Literals

  private literal(l: LiteralNode): void {
    if (this.table.asWritten) {
      if (l.sign !== undefined) this.out.token(l.sign);
      this.out.token(l.token);
      return;
    }
    switch (l.literal) {
      case 'boolean':
        this.out.token(l.token, l.token.value === this.spec.literalWords.true ? 'true' : 'false');
        return;
      case 'null':
        this.out.token(l.token, 'null');
        return;
      case 'number':
        this.number(l);
        return;
      case 'string':
        this.string(l);
        return;
      case 'char':
        this.char(l, this.table.charLiteral);
    }
  }

  /**
   * A number, its suffix respelled; with `suffix`, the type a host form gives it, whose argument may only be a plain
   * number or a long (`new Long(5L)`, Groovy `new BigDecimal(5L)`).
   */
  private number(l: LiteralNode, suffix?: string, span: SourceSpan = l.span): void {
    if (this.table.asWritten && suffix === undefined) {
      this.literal(l);
      return;
    }
    const n = hostNumber(l.token.text, this.spec);
    if (n === undefined) unmappable(l.span, 'host-expression');
    let gremlinSuffix = this.suffixOf(n, l);
    if (suffix !== undefined) {
      const decimalSuffix = suffix === 'f' || suffix === 'd' || suffix === 'm';
      if ((gremlinSuffix !== '' && gremlinSuffix !== 'l') || (n.decimal && !decimalSuffix)) {
        unmappable(span, 'host-expression');
      }
      gremlinSuffix = suffix;
    }
    if (l.sign !== undefined) this.out.token(l.sign);
    this.out.token(l.token, n.body + gremlinSuffix);
  }

  /** The Gremlin suffix of a number token by the flavor's suffixes. */
  private suffixOf(n: HostNumber, l: LiteralNode): string {
    const { spec, table } = this;
    const s = n.suffix;
    if (s === '') return n.decimal && spec.unsuffixedDecimal === 'bigdecimal' ? 'm' : '';
    if (!n.decimal && spec.integerSuffixes.includes(s)) return table.integerSuffixRenames[s] ?? s.toLowerCase();
    if (spec.floatSuffixes.includes(s)) return table.floatSuffixRenames[s] ?? s.toLowerCase();
    if (spec.unsignedIntegerSuffixes.includes(s)) unmappable(l.span, 'unsigned-number');
    unmappable(l.span, 'host-expression');
  }

  /** A string, as a double-quoted Gremlin string with the same value. */
  private string(l: LiteralNode): void {
    if (this.table.asWritten) {
      this.out.token(l.token);
      return;
    }
    if (l.undecoded !== undefined) unmappable(l.span, l.undecoded);
    if (l.interpolated) unmappable(l.span, 'interpolated-string');
    const content = stringContent(l.token.text, this.spec);
    if (typeof content !== 'string') unmappable(l.span, content.reason);
    this.out.token(l.token, `"${content}"`);
  }

  /** A char or a one-character string, as the Gremlin char `"a"c`, or as its code point (a Go rune). */
  private char(l: LiteralNode, as: 'char' | 'code-point'): void {
    if (this.table.asWritten && l.literal === 'char') {
      this.out.token(l.token);
      return;
    }
    if (l.undecoded !== undefined) unmappable(l.span, l.undecoded);
    if (l.interpolated) unmappable(l.span, 'interpolated-string');
    let body: string | { reason: UncheckedReason };
    if (l.literal === 'char') {
      body = l.token.text.slice(1, -1);
    } else {
      body = stringContent(l.token.text, this.spec);
    }
    if (typeof body !== 'string') unmappable(l.span, body.reason);
    const single = singleCharacter(body, this.table.escapes);
    if (single === undefined) unmappable(l.span, body.startsWith('\\') ? 'string-escape' : 'string-form');
    if (as === 'code-point') {
      this.out.token(l.token, String(single.code));
    } else {
      this.out.token(l.token, `"${single.text}"c`);
    }
  }
}

// -----------------------------------------------------------------------------------------------------------------
// Helpers

/** A type's name without its package and type arguments (`java.util.HashMap<K, V>` is `HashMap`). */
function simpleTypeName(text: string): string {
  const name = text.replace(/<.*$/s, '');
  return name.slice(name.lastIndexOf('.') + 1);
}

/** The head of a host chain as written: a name, or Go's package. */
function headName(c: ChainNode): string | undefined {
  return c.head.kind === 'Name' ? c.head.token.value : undefined;
}

/** The dotted path of a chain of uncalled links (`Double.NaN`), or undefined when a link is called. */
function valuePath(c: ChainNode): string | undefined {
  const head = headName(c);
  if (head === undefined) return undefined;
  let path = head;
  for (const link of c.links) {
    if (link.kind === 'Index' || link.args !== undefined || link.closure !== undefined) return undefined;
    path += '.' + link.name.value;
  }
  return path;
}

/** A chain that is one call: its callee path and arguments (`Base64.getDecoder().decode("s")`). */
function callOf(c: ChainNode): { path: string; args: readonly ArgumentItem[] } | undefined {
  const head = headName(c);
  if (head === undefined) return undefined;
  let path = head;
  for (let i = 0; i < c.links.length; i++) {
    const link = c.links[i];
    if (link.kind === 'Index') return undefined;
    path += '.' + link.name.value;
    if (i === c.links.length - 1) return link.args !== undefined ? { path, args: link.args.items } : undefined;
    if (link.args === undefined) continue;
    if (link.args.items.length > 0) return undefined;
    path += '()';
  }
  return undefined;
}

function isDuration(form: LiteralForm): boolean {
  return form.form === 'duration-seconds' || form.form === 'duration-ticks';
}

function duration(seconds: bigint, nanos: bigint, negative: boolean): string {
  return `Duration(${seconds}, ${nanos}${negative ? ', false' : ''})`;
}

/**
 * The entries of a configuration written as arguments: keyed arguments (`seed: 1`, Python `seed=1`), one object
 * (JavaScript `{seed: 1}`), or one dictionary of string keys (C# `new Dictionary<string, object> {{"k", v}}`).
 */
function configurationOf(items: readonly ArgumentItem[], spec: FlavorSpec): [string, ArgumentItem][] | undefined {
  const config: [string, ArgumentItem][] = [];
  if (items.length === 1 && items[0].kind === 'Collection' && items[0].collection === 'object') {
    return configurationOf(items[0].items, spec);
  }
  if (items.length === 1 && items[0].kind === 'New' && items[0].role === 'collection') {
    const init = items[0].initializer;
    const entries = init?.kind === 'Braces' ? bracesEntries(init, 'map') : undefined;
    if (entries === undefined) return undefined;
    for (const [key, value] of entries) {
      const name = plainString(key, spec);
      if (name === undefined) return undefined;
      config.push([name, value]);
    }
    return config;
  }
  for (const item of items) {
    if (item.kind !== 'Keyed' || item.key.kind !== 'Name' || item.value === undefined) return undefined;
    config.push([item.key.token.value, item.value]);
  }
  return config;
}

/**
 * A configuration key as the grammar writes it: the name whose flavor spelling is the written key (Python
 * `partition_key` is `partitionKey`, Go `Seed` is `seed`), or the key as written.
 */
function configurationKey(spec: FlavorSpec, written: string): string | undefined {
  const candidates = [
    written.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase()),
    written.endsWith('_') ? written.slice(0, -1) : written,
    written.charAt(0).toLowerCase() + written.slice(1),
  ];
  const key = candidates.find((c) => c !== written && toFlavor(spec.name, c) === written) ?? written;
  return KEY.test(key) ? key : undefined;
}

/** The elements of a Java double-brace initializer: `add(x)` for a list or set, `put(k, v)` for a map. */
function initializerEntries(
  init: InitializerNode,
  collection: 'list' | 'set' | 'map',
): (readonly ArgumentItem[])[] | undefined {
  const entries: (readonly ArgumentItem[])[] = [];
  const method = collection === 'map' ? 'put' : 'add';
  const count = collection === 'map' ? 2 : 1;
  for (const call of init.calls) {
    if (call.name.value !== method || call.args.items.length !== count) return undefined;
    entries.push(call.args.items);
  }
  return entries;
}

/** The elements of a C# collection initializer: `{ x, y }`, or `{ {k, v}, .. }` for a map. */
function bracesEntries(init: BracesNode, collection: 'list' | 'set' | 'map'): (readonly ArgumentItem[])[] | undefined {
  const entries: (readonly ArgumentItem[])[] = [];
  for (const item of init.items) {
    if (collection === 'map') {
      if (item.kind !== 'Braces' || item.items.length !== 2) return undefined;
      const [key, value] = item.items;
      if (key.kind === 'Braces' || value.kind === 'Braces') return undefined;
      entries.push([key, value]);
    } else {
      if (item.kind === 'Braces') return undefined;
      entries.push([item]);
    }
  }
  return entries;
}

/** The content of a string literal with no escapes and no host form, or undefined. */
function plainString(e: ArgumentItem | undefined, spec: FlavorSpec): string | undefined {
  if (e?.kind !== 'Literal' || e.literal !== 'string' || e.interpolated || e.undecoded !== undefined) return undefined;
  const content = stringContent(e.token.text, spec);
  return typeof content === 'string' && !content.includes('\\') ? content : undefined;
}

/** Splits a number token into its body, written as Gremlin.g4 writes it, and its host suffix. */
function hostNumber(text: string, spec: FlavorSpec): HostNumber | undefined {
  const plain = (body: string) => body.replace(/_/g, '');
  let m = /^(0[xX][0-9a-fA-F_]+)([lLuU]*)$/.exec(text);
  if (m) return { body: plain(m[1]), suffix: m[2], decimal: false };
  m = /^(0[oObB][0-9_]+)([a-zA-Z]*)$/.exec(text);
  if (m) {
    const digits = plain(m[1]);
    const valid = /[oO]/.test(digits[1]) ? /^0[oO][0-7]+$/ : /^0[bB][01]+$/;
    return valid.test(digits) ? { body: BigInt(digits).toString(), suffix: m[2], decimal: false } : undefined;
  }
  m = /^((?:\d[\d_]*)?(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?)([a-zA-Z]*)$/.exec(text);
  if (!m || !/\d/.test(m[1])) return undefined;
  let body = plain(m[1]);
  const decimal = /[.eE]/.test(body);
  if (!decimal && /^0\d/.test(body)) {
    if (spec.literals.leadingZero === 'decimal') body = BigInt(body).toString();
    else if (!/^0[0-7]+$/.test(body)) return undefined;
  }
  return { body, suffix: m[2], decimal };
}

/**
 * The value of an integer literal, signed, with no suffix (or, with `long`, the flavor's long suffix), or
 * undefined.
 */
function integerValue(e: ArgumentItem, spec: FlavorSpec, long = false): bigint | undefined {
  if (e.kind !== 'Literal' || e.literal !== 'number') return undefined;
  const n = hostNumber(e.token.text, spec);
  if (n === undefined || n.decimal) return undefined;
  if (n.suffix !== '' && !(long && spec.integerSuffixes.includes(n.suffix) && n.suffix.toLowerCase() === 'l')) {
    return undefined;
  }
  let body = n.body;
  if (/^0\d/.test(body)) body = '0o' + body.slice(1);
  const value = BigInt(body);
  return e.sign?.text === '-' ? -value : value;
}

/** The parts of a string token: its form, prefix letters and the text between its delimiters. */
interface StringParts {
  readonly raw: boolean;
  readonly bytes: boolean;
  readonly template: boolean;
  readonly body: string;
}

function stringParts(text: string, spec: FlavorSpec): StringParts {
  let i = 0;
  let prefix = '';
  if (spec.stringPrefixLetters !== '') {
    while (i < text.length && spec.stringPrefixLetters.includes(text[i].toLowerCase())) i++;
    prefix = text.slice(0, i).toLowerCase();
  }
  const rest = text.slice(i);
  const raw = prefix.includes('r');
  const bytes = prefix.includes('b');
  const run = (q: string) => {
    let n = 0;
    while (rest[n] === q) n++;
    return n;
  };
  if (rest.startsWith('@"')) {
    // a C# verbatim string doubles its quotes
    return { raw: true, bytes, template: false, body: rest.slice(2, -1).replace(/""/g, '"') };
  }
  if (rest.startsWith('$/')) return { raw: true, bytes, template: false, body: rest.slice(2, -2) };
  if (rest.startsWith('/')) return { raw: true, bytes, template: false, body: rest.slice(1, -1) };
  if (rest.startsWith('`')) {
    const template = spec.strings.includes('template');
    return { raw: !template, bytes, template, body: rest.slice(1, -1) };
  }
  const q = rest[0];
  const quotes = run(q);
  if (quotes >= 3 && rest.length >= quotes * 2) {
    // a triple-quoted string, a Java text block or a C# raw string
    return { raw: true, bytes, template: false, body: rest.slice(quotes, rest.length - quotes) };
  }
  return { raw, bytes, template: false, body: rest.slice(1, -1) };
}

/**
 * The content of a string as it is written between double quotes in Gremlin.g4, with the same value, or the
 * reason it cannot be: an escape the host reads differently (`string-escape`), or a form whose content is not
 * copied (`string-form`).
 */
function stringContent(text: string, spec: FlavorSpec): string | { reason: UncheckedReason } {
  const parts = stringParts(text, spec);
  if (parts.bytes) return { reason: 'string-form' };
  const { body } = parts;
  const lineBreak = /[\r\n\u2028\u2029]/.test(body);
  if (parts.raw || parts.template) {
    if (body.includes('\\')) return { reason: parts.template ? 'string-escape' : 'string-form' };
    if (lineBreak) return { reason: 'string-form' };
    return body.replace(/"/g, '\\"');
  }
  let out = '';
  for (let i = 0; i < body.length;) {
    const c = body[i];
    if (c === '\\') {
      const length = escapeLength(body, i, spec.literals.escapes);
      if (length === undefined) return { reason: 'string-escape' };
      out += body.slice(i, i + length);
      i += length;
    } else if (c === '\r' || c === '\n') {
      return { reason: 'string-form' };
    } else {
      out += c === '"' ? '\\"' : c;
      i++;
    }
  }
  return out;
}

/** The length of the escape at `i` where the flavor gives it the value Gremlin.g4 gives it, or undefined. */
function escapeLength(body: string, i: number, rules: EscapeRules): number | undefined {
  const next = body[i + 1];
  if (next === undefined) return undefined;
  if (SIMPLE_ESCAPES.has(next)) return 2;
  if (next === 'u') {
    let j = i + 1;
    while (body[j] === 'u') j++;
    if (!/^[0-9a-fA-F]{4}/.test(body.slice(j, j + 4))) return undefined;
    return j - (i + 1) === 1 || rules.multipleU ? j + 4 - i : undefined;
  }
  if (/[0-7]/.test(next)) {
    // Gremlin.g4's OctalEscape: \[0-3][0-7][0-7], or one or two octal digits
    const digits = /^[0-3][0-7]{2}|^[0-7]{1,2}/.exec(body.slice(i + 1))?.[0] ?? '';
    switch (rules.octal) {
      case 'all':
        return 1 + digits.length;
      case 'python':
        return /^[4-7][0-7]{2}/.test(body.slice(i + 1)) ? undefined : 1 + digits.length;
      case 'zero':
        return next === '0' && !/\d/.test(body[i + 2] ?? '') ? 2 : undefined;
      case 'three':
        return digits.length === 3 ? 4 : undefined;
    }
  }
  if (next === '\r' || next === '\n') {
    if (!rules.joinLine) return undefined;
    return next === '\r' && body[i + 2] === '\n' ? 3 : 2;
  }
  return undefined;
}

/** A char's body when it is one character or one copied escape: its Gremlin text and code point. */
function singleCharacter(body: string, rules: EscapeRules): { text: string; code: number } | undefined {
  if (body.startsWith('\\')) {
    const length = escapeLength(body, 0, rules);
    if (length === undefined || length !== body.length) return undefined;
    const next = body[1];
    let code: number;
    if (SIMPLE_ESCAPES.has(next)) code = SIMPLE_ESCAPE_VALUES[next];
    else if (next === 'u') code = parseInt(body.slice(-4), 16);
    else code = parseInt(body.slice(1), 8);
    return { text: body, code };
  }
  const code = body.codePointAt(0);
  if (code === undefined || String.fromCodePoint(code) !== body || body === '\r' || body === '\n') return undefined;
  return { text: body === '"' ? '\\"' : body, code };
}

/** Go's time.Date(y, mo, d, h, mi, s, ns, zone) as a Gremlin datetime literal, or undefined. */
function goDate(
  form: { readonly zone: string; readonly utc: string },
  args: readonly ArgumentItem[],
  spec: FlavorSpec,
): string | undefined {
  if (args.length !== 8) return undefined;
  const fields: bigint[] = [];
  for (let i = 0; i < 7; i++) {
    const v = integerValue(args[i], spec);
    if (v === undefined || v < 0n) return undefined;
    fields.push(v);
  }
  const zone = args[7];
  if (zone.kind !== 'Chain') return undefined;
  let offset: bigint | undefined;
  if (valuePath(zone) === form.utc) {
    offset = 0n;
  } else {
    const call = callOf(zone);
    if (call === undefined || call.path !== form.zone || call.args.length !== 2) return undefined;
    if (plainString(call.args[0], spec) === undefined) return undefined;
    offset = integerValue(call.args[1], spec);
  }
  if (offset === undefined || offset % 60n !== 0n) return undefined;
  const [year, month, day, hour, minute, second, nanos] = fields;
  const pad = (v: bigint, width = 2) => v.toString().padStart(width, '0');
  let text = `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}`;
  if (nanos > 0n) text += '.' + pad(nanos, 9).replace(/0+$/, '');
  if (offset === 0n) {
    text += 'Z';
  } else {
    const minutes = (offset < 0n ? -offset : offset) / 60n;
    text += `${offset < 0n ? '-' : '+'}${pad(minutes / 60n)}:${pad(minutes % 60n)}`;
  }
  return `datetime("${text}")`;
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 with padding. */
function base64(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63];
    out += b === undefined ? '=' : BASE64[(n >> 6) & 63];
    out += c === undefined ? '=' : BASE64[n & 63];
  }
  return out;
}

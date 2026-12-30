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
 * The types of gremlin/language/flavor: the tree a query is read into, the positioned diagnostics of the reader, and
 * the canonical text a read query turns into. This module imports nothing from antlr4ng, the generated grammar or
 * the translators.
 */

/** A Gremlin flavor: canonical Gremlin or the language of one Gremlin Language Variant. */
export type { FlavorName } from './spelling.js';
import type { FlavorName } from './spelling.js';

/** Offsets into the input string in UTF-16 code units (the JavaScript string index), 0-based, half-open. */
export interface SourceSpan {
  start: number;
  end: number;
}

export type ReaderErrorCode =
  // lexer
  | 'unexpected-character'
  | 'unterminated-string'
  | 'unterminated-comment'
  // syntax
  | 'empty-query'
  | 'unexpected-token'
  | 'unbalanced-bracket'
  | 'not-a-query'
  | 'second-query'
  | 'unexpected-operator'
  | 'host-code-after-terminal'
  | 'unsupported-expression'
  | 'line-break-ends-statement'
  | 'sugar-not-in-flavor'
  | 'nesting-too-deep'
  // classification
  | 'unknown-step'
  | 'unknown-spawn'
  | 'unknown-member'
  | 'uncalled-method'
  | 'not-gremlin';

/** One positioned problem. The reader and validateGremlin both produce it, with the same conventions. */
export interface Diagnostic {
  code: ReaderErrorCode | 'gremlin-syntax';
  /** One sentence, in English, that names the offending text. */
  message: string;
  /** A zero-width span (start === end) marks an insertion point, such as the end of the input. */
  span: SourceSpan;
  /** The line of span.start, 1-based. */
  line: number;
  /** The column of span.start, 1-based, counted in UTF-16 code units. */
  column: number;
}

export type TriviaKind = 'whitespace' | 'newline' | 'comment' | 'line-continuation';

export interface Trivia {
  readonly kind: TriviaKind;
  readonly text: string;
  readonly span: SourceSpan;
}

export interface Token {
  /** Exactly as written. */
  readonly text: string;
  /**
   * A name as the host sees it (C# without '@', Python after NFKC normalization). For every other token, strings
   * and chars included, it equals text.
   */
  readonly value: string;
  /** 'space' when any trivia separates the token from the previous significant token. */
  readonly gapBefore: 'none' | 'space';
  readonly span: SourceSpan;
  readonly leading: readonly Trivia[];
  readonly trailing: readonly Trivia[];
}

/**
 * Common to every node. `children` is in source order, and walking it yields every token once. The named fields of
 * each node interface point at objects in `children`; they add nothing and drop nothing.
 */
interface NodeBase<K extends string> {
  readonly kind: K;
  readonly span: SourceSpan;
  readonly children: readonly (CstNode | Token)[];
}

export type CstNode =
  | QueryNode
  | WrapperNode
  | ChainNode
  | LinkNode
  | IndexNode
  | ArgsNode
  | LiteralNode
  | NameNode
  | BareCallNode
  | NewNode
  | CastNode
  | CoercionNode
  | CollectionNode
  | BracesNode
  | InitializerNode
  | KeyedNode
  | RangeNode
  | SugarOperatorNode
  | UnaryNode
  | ParenNode
  | SpreadNode
  | TypeNode
  | OpaqueNode;
export type NodeKind = CstNode['kind'];

/** What may stand as an argument, an element, an index bound or an operand. */
export type Expression =
  | LiteralNode
  | NameNode
  | BareCallNode
  | ChainNode
  | NewNode
  | CastNode
  | CoercionNode
  | CollectionNode
  | RangeNode
  | SugarOperatorNode
  | UnaryNode
  | ParenNode
  | OpaqueNode;

export interface QueryNode extends NodeBase<'Query'> {
  /** 'await'; Python's opening '('. */
  readonly prefix: readonly WrapperNode[];
  /**
   * A NameNode only for a lone source, `g`. A LiteralNode only in the canonical flavor, for Gremlin's empty query
   * (`""` or `''`); `"".toString()` is a ChainNode whose head is that LiteralNode.
   */
  readonly body: ChainNode | NameNode | LiteralNode;
  /** Python's closing ')'; ';'. */
  readonly suffix: readonly WrapperNode[];
  /** Carries the final leading trivia. */
  readonly eof: Token;
}

export interface WrapperNode extends NodeBase<'Wrapper'> {
  readonly wrapper: 'await' | 'open-paren' | 'close-paren' | 'semicolon';
  readonly token: Token;
}

export type ChainRole = 'query' | 'nested-traversal' | 'enum-member' | 'predicate' | 'host-expression';

export interface ChainNode extends NodeBase<'Chain'> {
  readonly role: ChainRole;
  /** A source or anonymous root is a NameNode. */
  readonly head: Expression;
  /** A method reference is an OpaqueNode expression, not a link. */
  readonly links: readonly (LinkNode | IndexNode)[];
}

export type LinkRole =
  | 'source-method'
  | 'host-source-method'
  | 'spawn'
  | 'tx'
  | 'step'
  | 'sugar' // kept as written, unchecked
  | 'terminal'
  | 'host-terminal'
  | 'to-string'
  | 'anonymous-root' // Go: gremlingo.T__
  | 'package-qualifier' // Go: gremlingo.P
  | 'member' // T.id
  | 'predicate-operator' // P.gt(1).and(..)
  | 'host-call'; // a link of a host expression

export interface LinkNode extends NodeBase<'Link'> {
  readonly role: LinkRole;
  /** '.' or '?.'. */
  readonly dot: Token;
  /** Java .<T>name(. */
  readonly typeWitness?: OpaqueNode;
  readonly name: Token;
  /** C# and TypeScript name<T>(. */
  readonly typeArguments?: OpaqueNode;
  readonly args?: ArgsNode;
  /** A Groovy trailing closure. */
  readonly closure?: OpaqueNode;
  /** The Gremlin grammar name; absent for the host roles and 'sugar'. */
  readonly canonical?: string;
  /** Present for a spelling the flavor spec lists as deprecated. */
  readonly deprecated?: { readonly current: string };
}

/** Every IndexNode is sugar, kept as written and unchecked. */
export type IndexNode = ElementIndexNode | RangeIndexNode | SliceIndexNode;

interface IndexBase<F extends string> extends NodeBase<'Index'> {
  readonly form: F;
  readonly open: Token;
  readonly close: Token;
}

/** [i] */
export interface ElementIndexNode extends IndexBase<'element'> {
  readonly value: Expression;
}

/** Groovy [a..b] */
export interface RangeIndexNode extends IndexBase<'range'> {
  readonly range: RangeNode;
}

/** Python [a:b:c] */
export interface SliceIndexNode extends IndexBase<'slice'> {
  readonly start?: Expression;
  readonly stop?: Expression;
  readonly step?: Expression;
  /** One or two. */
  readonly colons: readonly Token[];
}

export interface ArgsNode extends NodeBase<'Args'> {
  readonly open: Token;
  readonly close: Token;
  /** A KeyedNode is a C# named argument or a strategy configuration entry. */
  readonly items: readonly (Expression | KeyedNode | SpreadNode)[];
  /** The commas between items, in order. */
  readonly separators: readonly Token[];
  readonly trailingComma?: Token;
}

/** Python and Groovy *x, JavaScript ...x, Go x... */
export interface SpreadNode extends NodeBase<'Spread'> {
  /** '*' or '...'. */
  readonly operator: Token;
  /** 'suffix' only in Go. */
  readonly position: 'prefix' | 'suffix';
  readonly operand: Expression;
}

export type LiteralType = 'string' | 'number' | 'boolean' | 'null' | 'char';

export interface LiteralNode extends NodeBase<'Literal'> {
  /** The flavor's true, True, nil and so on are 'boolean' or 'null'. */
  readonly literal: LiteralType;
  readonly token: Token;
  /** A prefix '-' or '+' the parser attaches to a number; the lexer never joins a sign to a number. */
  readonly sign?: Token;
  /** Strings: a Groovy GString, a Python f-string, a JavaScript template or a C# $ string. */
  readonly interpolated: boolean;
  /** Strings and chars: why canonicalize cannot copy it; absent when it is copied. */
  readonly undecoded?: 'interpolated-string' | 'string-escape' | 'string-form';
  /**
   * Python only: the further string tokens of an implicit concatenation (`'a' 'b'`), in order; such a literal is
   * always undecoded 'string-form'. Absent otherwise.
   */
  readonly continued?: readonly Token[];
}

export type NameRole = 'source' | 'anonymous-root' | 'variable' | 'bare-enum' | 'class' | 'package';

export interface NameNode extends NodeBase<'Name'> {
  readonly role: NameRole;
  readonly token: Token;
  /** For 'bare-enum' and 'class'. */
  readonly canonical?: string;
}

export type BareCallRole =
  'bare-step' | 'bare-predicate' | 'literal-constructor' | 'strategy' | 'host-call' | 'shadowed-step'; // a Python bare call that load_statics binds to an enum

export interface BareCallNode extends NodeBase<'BareCall'> {
  readonly role: BareCallRole;
  readonly name: Token;
  readonly args?: ArgsNode;
  /** Groovy map{ .. } as a bare step. */
  readonly closure?: OpaqueNode;
  readonly canonical?: string;
}

export type NewRole = 'strategy' | 'collection' | 'value' | 'host-expression';

export interface NewNode extends NodeBase<'New'> {
  readonly role: NewRole;
  readonly keyword: Token;
  readonly type: TypeNode;
  readonly args?: ArgsNode;
  /** A C# { }, a Java {{ }}, or opaque. */
  readonly initializer?: BracesNode | InitializerNode | OpaqueNode;
}

export interface CastNode extends NodeBase<'Cast'> {
  readonly open: Token;
  readonly type: TypeNode;
  readonly close: Token;
  readonly operand: Expression;
}

/** Groovy `x as T`. */
export interface CoercionNode extends NodeBase<'Coercion'> {
  readonly operand: Expression;
  readonly as: Token;
  readonly type: TypeNode;
}

/** 'object' is a JavaScript object literal. */
export type CollectionType = 'list' | 'map' | 'set' | 'object';

export interface CollectionNode extends NodeBase<'Collection'> {
  readonly collection: CollectionType;
  readonly syntax: 'bracket' | 'brace' | 'go-composite';
  /** The Go composite's type. */
  readonly type?: TypeNode;
  readonly open: Token;
  /** The ':' of the empty map `[:]` (Groovy and canonical); absent otherwise. */
  readonly colon?: Token;
  readonly close: Token;
  readonly items: readonly (Expression | KeyedNode)[];
  readonly separators: readonly Token[];
  readonly trailingComma?: Token;
}

/** A C# collection initializer. */
export interface BracesNode extends NodeBase<'Braces'> {
  readonly open: Token;
  readonly close: Token;
  /** A BracesNode item is a C# {k, v} pair. */
  readonly items: readonly (Expression | KeyedNode | BracesNode)[];
  readonly separators: readonly Token[];
  readonly trailingComma?: Token;
}

export interface InitializerCall {
  readonly name: Token;
  readonly args: ArgsNode;
  readonly semicolon: Token;
}

/** Java {{ add(x); put(k, v); }} */
export interface InitializerNode extends NodeBase<'Initializer'> {
  readonly open: readonly [Token, Token];
  readonly close: readonly [Token, Token];
  /** 'add' or 'put' only; anything else is an OpaqueNode. */
  readonly calls: readonly InitializerCall[];
}

export interface KeyedNode extends NodeBase<'Keyed'> {
  readonly key: Expression;
  readonly separator: Token;
  readonly value?: Expression;
}

/** Groovy a..b, a..<b */
export interface RangeNode extends NodeBase<'Range'> {
  readonly from: Expression;
  readonly operator: Token;
  readonly inclusive: boolean;
  readonly to: Expression;
}

/** Groovy t1 & t2, t1 | t2 */
export interface SugarOperatorNode extends NodeBase<'SugarOperator'> {
  readonly left: Expression;
  readonly operator: Token;
  readonly op: '&' | '|';
  readonly right: Expression;
}

export interface UnaryNode extends NodeBase<'Unary'> {
  readonly operator: Token;
  readonly operand: Expression;
}

export interface ParenNode extends NodeBase<'Paren'> {
  readonly open: Token;
  readonly expression: Expression;
  readonly close: Token;
}

/** Its tokens are its children. */
export interface TypeNode extends NodeBase<'Type'> {
  readonly text: string;
}

export type OpaqueKind =
  | 'closure'
  | 'lambda'
  | 'method-reference'
  | 'java-initializer'
  | 'type-arguments'
  | 'type-witness'
  | 'operator-expression'; // an argument that holds a host operator

export interface OpaqueNode extends NodeBase<'Opaque'> {
  readonly opaque: OpaqueKind;
  /** The source slice from first.span.start to last.span.end is kept as written. */
  readonly first: Token;
  readonly last: Token;
}

/** A read and classified query. It carries its flavor and source name, so later functions take the tree alone. */
export interface GremlinTree {
  readonly flavor: FlavorName;
  /** The traversal source name, 'g' by default. */
  readonly sourceName: string;
  /** The input, unchanged. */
  readonly text: string;
  /** True when the query starts at the flavor's anonymous root. */
  readonly anonymous: boolean;
  readonly root: QueryNode;
}

export interface ReadOptions {
  sourceName?: string;
}

export type ReadResult = { ok: true; tree: GremlinTree } | { ok: false; error: Diagnostic };

export type UncheckedReason =
  | 'opaque'
  | 'sugar'
  | 'interpolated-string'
  | 'host-expression'
  | 'host-variable'
  | 'host-spread'
  | 'unsigned-number'
  | 'host-terminal'
  | 'host-source-method'
  | 'string-escape'
  | 'string-form';

export interface UncheckedSpan {
  span: SourceSpan;
  reason: UncheckedReason;
}

export interface MapSegment {
  cStart: number;
  cEnd: number;
  sStart: number;
  sEnd: number;
  kind: 'copy' | 'token' | 'synth';
}

/** A variable copied into the canonical text as written. */
export interface CanonicalVariable {
  node: NameNode;
  cStart: number;
  cEnd: number;
}

export interface CanonicalResult {
  /** Canonical Gremlin. */
  text: string;
  /** Covers the whole of text. */
  map: readonly MapSegment[];
  unchecked: readonly UncheckedSpan[];
  variables: readonly CanonicalVariable[];
}

export interface CanonicalizeOptions {
  /** Variables whose enclosing construct gets its stand-in, with the reason 'host-variable'. */
  standIn?: ReadonlySet<NameNode>;
}

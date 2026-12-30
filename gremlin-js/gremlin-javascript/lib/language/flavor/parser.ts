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
 * The parser of the flavor reader: recursive descent over one grammar with the flavor's syntax switches, building
 * the concrete syntax tree from the lexer's tokens. It enforces the host line rules and the query forms (what may
 * start a query, what may follow a terminal, one query per input), and keeps what it does not read structurally as
 * `Opaque` nodes: closures, lambdas, method references and pointers, type arguments and witnesses, Java
 * initializers it cannot read, and arguments whose top level holds a host operator.
 *
 * Every token of the input is a child of exactly one node, in source order. The parser sets the roles that the
 * query form decides (the source, the anonymous root, terminals, host terminals and `toString()`); every other role
 * is a placeholder that classification replaces.
 */

import type {
  ArgsNode,
  BareCallNode,
  BracesNode,
  CastNode,
  ChainNode,
  CoercionNode,
  CollectionNode,
  CollectionType,
  CstNode,
  Diagnostic,
  Expression,
  IndexNode,
  InitializerCall,
  InitializerNode,
  KeyedNode,
  LinkNode,
  LiteralNode,
  NameNode,
  NewNode,
  OpaqueKind,
  OpaqueNode,
  ParenNode,
  QueryNode,
  RangeNode,
  ReaderErrorCode,
  SourceSpan,
  SpreadNode,
  SugarOperatorNode,
  Token,
  TypeNode,
  UnaryNode,
  WrapperNode,
} from './types.js';
import type { FlavorSpec } from './spec/index.js';
import type { Lexeme } from './lexer.js';
import { positionOf } from './position.js';
import { toFlavor } from './spelling.js';
import { vocabulary } from './generated/vocabulary.js';

export interface ParseOptions {
  /** The traversal source name, default `g`. */
  readonly sourceName?: string;
}

/** The query tree, and whether it starts at the anonymous root; or the first syntax error. */
export type ParseResult = { ok: true; root: QueryNode; anonymous: boolean } | { ok: false; error: Diagnostic };

/** The deepest that brackets and expressions may nest. */
export const MAX_NESTING = 256;

/** Parses the lexer's tokens of a query in a flavor. */
export function parse(text: string, lexemes: readonly Lexeme[], spec: FlavorSpec, options?: ParseOptions): ParseResult {
  try {
    const parser = new Parser(lexemes, spec, options?.sourceName ?? 'g');
    const root = parser.query();
    return { ok: true, root, anonymous: parser.anonymous };
  } catch (e) {
    if (e instanceof ParseFailure) {
      const { line, column } = positionOf(text, e.span.start);
      return { ok: false, error: { code: e.code, message: e.message, span: e.span, line, column } };
    }
    throw e;
  }
}

class ParseFailure extends Error {
  constructor(
    readonly code: ReaderErrorCode,
    message: string,
    readonly span: SourceSpan,
  ) {
    super(message);
  }
}

type Child = CstNode | Token;
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const OPENERS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
const CLOSERS = new Set([')', ']', '}']);
const ELEMENT_END = new Set([',', ')', ']', '}']);
const NO_STOPS: ReadonlySet<string> = new Set();
const KEYED_STOPS: ReadonlySet<string> = new Set([':', '=']);
const SLICE_STOPS: ReadonlySet<string> = new Set([':']);
const RANGE_STOPS: ReadonlySet<string> = new Set(['..', '..<']);

/** The binary and ternary host operators of every flavor but Python (and of canonical, where they are errors). */
const HOST_OPERATORS = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '^',
  '==',
  '!=',
  '===',
  '!==',
  '<',
  '>',
  '<=',
  '>=',
  '&&',
  '||',
  '<<',
  '**',
  '??',
  '?',
  '?:',
  '&^',
]);
const PYTHON_OPERATORS = new Set([
  '+',
  '-',
  '*',
  '/',
  '//',
  '%',
  '**',
  '@',
  '^',
  '==',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
  '<<',
]);
const PYTHON_OPERATOR_WORDS = new Set(['and', 'or', 'not', 'in', 'is', 'if', 'else']);

/** Cast types after which a sign starts the operand, as in `(sbyte) -1`. */
const PRIMITIVE_TYPES = new Set([
  'byte',
  'sbyte',
  'short',
  'ushort',
  'int',
  'uint',
  'long',
  'ulong',
  'float',
  'double',
  'decimal',
  'char',
]);

function isToken(c: Child): c is Token {
  return !('kind' in c);
}

function firstToken(c: Child): Token {
  return isToken(c) ? c : firstToken(c.children[0]);
}

function lastToken(c: Child): Token {
  return isToken(c) ? c : lastToken(c.children[c.children.length - 1]);
}

function spanOf(children: readonly Child[]): SourceSpan {
  return { start: firstToken(children[0]).span.start, end: lastToken(children[children.length - 1]).span.end };
}

function hasLineBreak(t: Token, go: boolean, side: 'leading' | 'trailing'): boolean {
  return t[side].some(
    (tr) =>
      tr.kind === 'newline' || (go && tr.kind === 'comment' && tr.text.startsWith('/*') && /[\r\n]/.test(tr.text)),
  );
}

class Parser {
  private pos = 0;
  private depth = 0;
  private nesting = 0;
  private bodyStart = 0;
  anonymous = false;
  private readonly operators: ReadonlySet<string>;
  private readonly terminalNames: ReadonlySet<string>;
  private readonly hostTerminals: ReadonlySet<string>;
  private readonly toStringName: string;
  private readonly hasNew: boolean;
  private readonly hasCasts: boolean;
  private readonly hasTypeArgumentScan: boolean;

  constructor(
    private readonly lexemes: readonly Lexeme[],
    private readonly spec: FlavorSpec,
    private readonly sourceName: string,
  ) {
    const flavor = spec.name;
    this.operators = flavor === 'python' ? PYTHON_OPERATORS : HOST_OPERATORS;
    const terminals = new Set<string>();
    for (const { keyword } of vocabulary.terminals) {
      for (let n = 0; n <= 1; n++) terminals.add(toFlavor(flavor, keyword, 'terminal', n));
    }
    for (const alias of spec.deprecatedAliases) {
      if (alias.owner === 'Traversal' && terminals.has(alias.current)) terminals.add(alias.name);
    }
    this.terminalNames = terminals;
    this.hostTerminals = new Set(spec.hostTerminals);
    // spelled here rather than through toFlavor, whose spelling tables would look the name up on Object.prototype
    this.toStringName =
      flavor === 'python' ? 'to_string' : flavor === 'dotnet' || flavor === 'go' ? 'ToString' : 'toString';
    this.hasNew = flavor !== 'python' && flavor !== 'go';
    this.hasCasts = flavor === 'java' || flavor === 'groovy' || flavor === 'dotnet';
    this.hasTypeArgumentScan =
      flavor === 'java' || flavor === 'groovy' || flavor === 'javascript' || flavor === 'dotnet';
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Tokens

  private at(i: number): Lexeme {
    return this.lexemes[Math.min(i, this.lexemes.length - 1)];
  }

  private peek(k = 0): Lexeme {
    return this.at(this.pos + k);
  }

  /** The text of a punctuation token at i, or undefined for any other token. */
  private punctAt(i: number): string | undefined {
    const lx = this.at(i);
    return lx.type === 'punct' ? lx.token.text : undefined;
  }

  private isPunct(text: string, k = 0): boolean {
    return this.punctAt(this.pos + k) === text;
  }

  private isName(value?: string, k = 0): boolean {
    const lx = this.peek(k);
    return lx.type === 'name' && (value === undefined || lx.token.value === value);
  }

  private advance(): Token {
    const lx = this.peek();
    if (lx.type === 'eof') this.unexpected(lx);
    this.checkLineRule(this.pos);
    if (lx.type === 'punct') {
      const t = lx.token.text;
      if (OPENERS[t] !== undefined) {
        if (++this.depth > MAX_NESTING) {
          this.fail('nesting-too-deep', `Brackets nest more than ${MAX_NESTING} deep at '${t}'.`, lx.token.span);
        }
      } else if (CLOSERS.has(t)) {
        this.depth--;
      }
    }
    this.pos++;
    return lx.token;
  }

  private expect(text: string): Token {
    if (!this.isPunct(text)) this.unexpected(this.peek());
    return this.advance();
  }

  /** Rejects a line break the host reads as the end of the statement, before the token at i. */
  private checkLineRule(i: number): void {
    const rule = this.spec.lineRule;
    if (rule === 'none' || i === 0) return;
    const cur = this.at(i);
    if (cur.type === 'eof') return;
    const prev = this.at(i - 1);
    const go = rule === 'go';
    if (!hasLineBreak(prev.token, go, 'trailing') && !hasLineBreak(cur.token, go, 'leading')) return;
    let breaks = false;
    if (rule === 'python') {
      breaks = this.depth === 0;
    } else if (rule === 'go') {
      breaks =
        prev.type === 'name' ||
        prev.type === 'number' ||
        prev.type === 'string' ||
        prev.type === 'char' ||
        (prev.type === 'punct' && CLOSERS.has(prev.token.text));
    } else {
      breaks = prev.type === 'name' && cur.type === 'punct' && (cur.token.text === '(' || cur.token.text === '{');
    }
    if (breaks) {
      this.fail(
        'line-break-ends-statement',
        `The line break before '${cur.token.text}' ends the statement in ${this.spec.name}.`,
        cur.token.span,
      );
    }
  }

  private fail(code: ReaderErrorCode, message: string, span: SourceSpan): never {
    throw new ParseFailure(code, message, span);
  }

  private unexpected(lx: Lexeme): never {
    if (lx.type === 'eof') {
      const at = lx.token.span.start;
      this.fail('unexpected-token', 'The query ends where more was expected.', { start: at, end: at });
    }
    this.fail('unexpected-token', `Unexpected '${lx.token.text}'.`, lx.token.span);
  }

  private enter(): void {
    if (++this.nesting > MAX_NESTING) {
      const t = this.peek().token;
      this.fail('nesting-too-deep', `Expressions nest more than ${MAX_NESTING} deep at '${t.text}'.`, t.span);
    }
  }

  private leave(): void {
    this.nesting--;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Query

  query(): QueryNode {
    const { spec } = this;
    if (this.peek().type === 'eof') this.fail('empty-query', 'The query is empty.', { start: 0, end: 0 });
    this.rejectStatementBeforeQuery();
    const children: Child[] = [];
    const prefix: WrapperNode[] = [];
    const suffix: WrapperNode[] = [];
    if (spec.wrappers.await && this.isName('await') && this.peek(1).type === 'name') {
      prefix.push(this.wrapper('await'));
    }
    const parenthesized = spec.wrappers.parentheses && this.isPunct('(');
    if (parenthesized) prefix.push(this.wrapper('open-paren'));
    children.push(...prefix);

    const body = this.body();
    children.push(body);

    if (parenthesized) {
      if (!this.isPunct(')')) this.afterBody();
      suffix.push(this.wrapper('close-paren'));
    }
    if (spec.wrappers.semicolon && this.isPunct(';')) {
      suffix.push(this.wrapper('semicolon'));
      const next = this.peek();
      if (next.type !== 'eof') this.fail('second-query', 'Only one query may be read.', next.token.span);
    }
    if (this.peek().type !== 'eof') this.afterBody();
    children.push(...suffix);
    const eof = this.peek().token;
    children.push(eof);
    const end = eof.span.start;
    return {
      kind: 'Query',
      span: { start: 0, end },
      children,
      prefix,
      body,
      suffix,
      eof,
    };
  }

  private wrapper(wrapper: WrapperNode['wrapper']): WrapperNode {
    const token = this.advance();
    return { kind: 'Wrapper', span: token.span, children: [token], wrapper, token };
  }

  /** Rejects declarations and assignments before the query, at their first token. */
  private rejectStatementBeforeQuery(): void {
    const first = this.at(0);
    const awaitWrapper = this.spec.wrappers.await && first.type === 'name' && first.token.value === 'await';
    if (first.type === 'name' && this.at(1).type === 'name' && !awaitWrapper) {
      this.fail(
        'unexpected-token',
        `A statement before the query is not read: '${first.token.text}'.`,
        first.token.span,
      );
    }
    let depth = 0;
    for (let i = 0; this.at(i).type !== 'eof'; i++) {
      const t = this.punctAt(i);
      if (t === undefined) continue;
      if (OPENERS[t] !== undefined) depth++;
      else if (CLOSERS.has(t)) depth--;
      else if (depth === 0 && t === ';') return;
      else if (depth === 0 && t === '=') {
        this.fail(
          'unexpected-token',
          `A statement before the query is not read: '${first.token.text}'.`,
          first.token.span,
        );
      }
    }
  }

  /** Reports the token after the query: a host operator, a second statement or a stray token. */
  private afterBody(): never {
    this.checkLineRule(this.pos);
    const lx = this.peek();
    if (lx.type === 'eof') this.unexpected(lx);
    const t = lx.type === 'punct' ? lx.token.text : undefined;
    if (t === '&' || t === '|') {
      if (this.spec.name !== 'groovy') {
        this.fail('unsupported-expression', `'${t}' between traversals is not ${this.spec.name}.`, {
          start: this.bodyStart,
          end: lx.token.span.end,
        });
      }
      this.unexpected(lx);
    }
    if (t !== undefined && this.operators.has(t)) {
      this.fail('unexpected-operator', `The operator '${t}' cannot follow the query.`, lx.token.span);
    }
    if (t === ';') {
      if (this.peek(1).type !== 'eof') {
        this.fail('second-query', 'Only one query may be read.', lx.token.span);
      }
      this.unexpected(lx);
    }
    const prev = this.at(this.pos - 1);
    const startsStatement = lx.type !== 'punct' || t === '(' || t === '[';
    if (startsStatement && (hasLineBreak(prev.token, true, 'trailing') || hasLineBreak(lx.token, true, 'leading'))) {
      this.fail('second-query', 'Only one query may be read.', lx.token.span);
    }
    this.unexpected(lx);
  }

  /** The query body: a chain from the source or the anonymous root, or canonical Gremlin's empty query. */
  private body(): ChainNode | NameNode | LiteralNode {
    this.bodyStart = this.peek().token.span.start;
    const head = this.primary();
    const flavor = this.spec.name;
    let emptyQuery = false;
    if (head.kind === 'Name' && head.token.value === this.sourceName) {
      (head as Mutable<NameNode>).role = 'source';
    } else if (head.kind === 'Name' && this.spec.anonymousRoots.includes(head.token.value)) {
      (head as Mutable<NameNode>).role = 'anonymous-root';
      this.anonymous = true;
    } else if (
      head.kind === 'Name' &&
      this.spec.classQualifier !== null &&
      head.token.value === this.spec.classQualifier &&
      this.isPunct('.') &&
      this.peek(1).type === 'name' &&
      this.spec.anonymousRoots.includes(`${head.token.value}.${this.peek(1).token.value}`) &&
      !this.isPunct('(', 2)
    ) {
      (head as Mutable<NameNode>).role = 'package';
      this.anonymous = true;
    } else if (
      flavor === 'canonical' &&
      head.kind === 'Literal' &&
      head.sign === undefined &&
      (head.token.text === '""' || head.token.text === "''")
    ) {
      emptyQuery = true;
    } else {
      this.fail('not-a-query', `The query does not start at '${this.sourceName}' or the anonymous root.`, head.span);
    }
    const chain = this.links(head);
    if (chain.kind !== 'Chain') return chain as NameNode | LiteralNode;
    (chain as Mutable<ChainNode>).role = 'query';
    this.queryLinks(chain, emptyQuery);
    return chain;
  }

  /** Sets the roles the query form decides on the body's links and enforces what may follow a terminal. */
  private queryLinks(chain: ChainNode, emptyQuery: boolean): void {
    let after: 'none' | 'terminal' | 'host-terminal' | 'to-string' = 'none';
    chain.links.forEach((link, index) => {
      const called = link.kind === 'Link' && (link.args !== undefined || link.closure !== undefined);
      const name = link.kind === 'Link' ? link.name.value : undefined;
      if (after === 'host-terminal') {
        this.fail('host-code-after-terminal', 'Nothing may follow a host terminal method.', link.span);
      }
      if (link.kind === 'Link' && index === 0 && this.anonymous && chain.head.kind === 'Name') {
        if (chain.head.role === 'package') {
          (link as Mutable<LinkNode>).role = 'anonymous-root';
          return;
        }
      }
      let role: 'terminal' | 'host-terminal' | 'to-string' | undefined;
      if (link.kind === 'Link' && link.args !== undefined && name === this.toStringName) role = 'to-string';
      else if (called && name !== undefined && this.terminalNames.has(name) && this.isTerminalCall(link as LinkNode)) {
        role = 'terminal';
      } else if (called && name !== undefined && this.hostTerminals.has(name)) role = 'host-terminal';
      if (emptyQuery && role !== 'to-string') {
        this.unexpected({ type: 'punct', token: link.kind === 'Link' ? link.dot : link.open });
      }
      if ((after === 'terminal' || after === 'to-string') && role !== 'to-string') {
        this.fail('host-code-after-terminal', 'Only toString() may follow a terminal method.', link.span);
      }
      if (role !== undefined) {
        (link as Mutable<LinkNode>).role = role;
        after = role;
      }
    });
  }

  /** Whether a link named like a terminal is that terminal: in Go the spelling depends on the argument count. */
  private isTerminalCall(link: LinkNode): boolean {
    if (this.spec.name !== 'go') return true;
    const count = link.args?.items.length ?? 0;
    return vocabulary.terminals.some(({ keyword }) => toFlavor('go', keyword, 'terminal', count) === link.name.value);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Look-ahead scans (they never consume)

  /** The index of the closer matching the opener at i, or -1. */
  private matching(i: number): number {
    let depth = 0;
    for (let j = i; this.at(j).type !== 'eof'; j++) {
      const t = this.punctAt(j);
      if (t === undefined) continue;
      if (OPENERS[t] !== undefined) depth++;
      else if (CLOSERS.has(t) && --depth === 0) return j;
    }
    return -1;
  }

  /** The index of the `>` closing type arguments that open with the `<` at i, or -1 when it is no type list. */
  private angleEnd(i: number): number {
    let angle = 0;
    for (let j = i; ; j++) {
      const lx = this.at(j);
      if (lx.type === 'name') continue;
      if (lx.type !== 'punct') return -1;
      const t = lx.token.text;
      if (t === '<') angle++;
      else if (t === '>') {
        if (--angle === 0) return j;
      } else if (t !== '.' && t !== ',' && t !== '?' && t !== '[' && t !== ']') return -1;
    }
  }

  /** Whether the `<` at i opens type arguments: after `.` in Java, or after a name when a call or braces follow. */
  private typeArgumentsAt(i: number): number {
    if (!this.hasTypeArgumentScan || this.punctAt(i) !== '<') return -1;
    const end = this.angleEnd(i);
    if (end < 0) return -1;
    if (this.spec.typeArguments === 'witness' && this.punctAt(i - 1) === '.') return end;
    if (this.at(i - 1).type !== 'name') return -1;
    const after = this.punctAt(end + 1);
    return after === '(' || after === '{' || after === '[' ? end : -1;
  }

  /** The index after a type starting at i (`a.b.C<T, U>[]?`), or -1. Go types are read by goTypeEnd. */
  private typeEnd(i: number): number {
    if (this.at(i).type !== 'name') return -1;
    let j = i + 1;
    while (this.punctAt(j) === '.' && this.at(j + 1).type === 'name') j += 2;
    if (this.punctAt(j) === '<') {
      const end = this.angleEnd(j);
      if (end < 0) return -1;
      j = end + 1;
    }
    while (this.punctAt(j) === '[' && this.punctAt(j + 1) === ']') j += 2;
    if (this.punctAt(j) === '?') j++;
    return j;
  }

  /** The index of the `)` of a cast starting with the `(` at i, or -1. */
  private castAt(i: number): number {
    if (!this.hasCasts || this.punctAt(i) !== '(') return -1;
    const end = this.typeEnd(i + 1);
    if (end < 0 || this.punctAt(end) !== ')') return -1;
    const next = this.at(end + 1);
    if (next.type === 'name') {
      return this.spec.name === 'groovy' && next.token.value === 'as' ? -1 : end;
    }
    if (next.type === 'number' || next.type === 'string' || next.type === 'char') return end;
    const t = next.type === 'punct' ? next.token.text : undefined;
    if (t === '(') return end;
    if ((t === '-' || t === '+') && end === i + 2 && PRIMITIVE_TYPES.has(this.at(i + 1).token.value)) return end;
    return -1;
  }

  /** Whether a lambda starts at i: `x ->`, `(..) ->`, `x =>`, `(..) =>` or Python `lambda`. */
  private lambdaAt(i: number): boolean {
    const heads = this.spec.lambdaHeads;
    const lx = this.at(i);
    if (heads.includes('python-lambda')) return lx.type === 'name' && lx.token.value === 'lambda';
    const arrow = heads.includes('arrow') ? '->' : heads.includes('fat-arrow') ? '=>' : undefined;
    if (arrow === undefined) return false;
    if (lx.type === 'name') return this.punctAt(i + 1) === arrow;
    if (this.punctAt(i) === '(') {
      const close = this.matching(i);
      return close > 0 && this.punctAt(close + 1) === arrow;
    }
    return false;
  }

  /**
   * Whether the element starting at i holds a host operator at its own bracket depth, before a `,`, a closing
   * bracket or one of `stops`. A `-` or `+` in prefix position is a sign, not an operator.
   */
  private operatorInElement(i: number, stops: ReadonlySet<string>): boolean {
    const python = this.spec.name === 'python';
    let operand = false;
    for (let j = i; ; j++) {
      const lx = this.at(j);
      if (lx.type === 'eof') return false;
      if (lx.type === 'name') {
        if (python && PYTHON_OPERATOR_WORDS.has(lx.token.value) && this.punctAt(j - 1) !== '.') return true;
        operand = true;
        continue;
      }
      if (lx.type !== 'punct') {
        operand = true;
        continue;
      }
      const t = lx.token.text;
      if (ELEMENT_END.has(t) || stops.has(t)) return false;
      if (OPENERS[t] !== undefined) {
        const close = this.matching(j);
        if (close < 0) return false;
        const cast = this.castAt(j);
        j = close;
        operand = cast < 0;
        continue;
      }
      if (t === '<') {
        const end = this.typeArgumentsAt(j);
        if (end >= 0) {
          j = end;
          operand = true;
          continue;
        }
      }
      if (this.operators.has(t)) {
        if (operand) return true;
        continue;
      }
      if (t !== '...') operand = false;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Opaque spans

  private opaque(opaque: OpaqueKind, from: number): OpaqueNode {
    const children = this.lexemes.slice(from, this.pos).map((l) => l.token);
    return {
      kind: 'Opaque',
      span: spanOf(children),
      children,
      opaque,
      first: children[0],
      last: children[children.length - 1],
    };
  }

  /** Consumes one bracketed group starting at the opener, balancing every bracket inside it. */
  private group(): void {
    const stack: Lexeme[] = [];
    do {
      const lx = this.peek();
      if (lx.type === 'eof') this.unbalanced(stack[stack.length - 1]);
      const t = lx.type === 'punct' ? lx.token.text : undefined;
      if (t !== undefined && OPENERS[t] !== undefined) stack.push(lx);
      else if (t !== undefined && CLOSERS.has(t)) {
        const open = stack.pop() as Lexeme;
        if (OPENERS[open.token.text] !== t) this.unbalanced(open);
      }
      this.advance();
    } while (stack.length > 0);
  }

  /** Consumes tokens up to a `,`, a closing bracket or one of `stops` at the current depth, balancing brackets. */
  private untilElementEnd(stops: ReadonlySet<string>): void {
    for (;;) {
      const lx = this.peek();
      if (lx.type === 'eof') return;
      const t = lx.type === 'punct' ? lx.token.text : undefined;
      if (t !== undefined && (ELEMENT_END.has(t) || stops.has(t))) return;
      if (t !== undefined && OPENERS[t] !== undefined) this.group();
      else this.advance();
    }
  }

  private unbalanced(open: Lexeme): never {
    this.fail('unbalanced-bracket', `The '${open.token.text}' is never closed.`, open.token.span);
  }

  /** A closure `{ .. }`, read by balancing. */
  private closure(): OpaqueNode {
    const from = this.pos;
    this.group();
    return this.opaque('closure', from);
  }

  /** Type arguments `<..>` or a Java type witness, read by balancing the angle brackets. */
  private angle(kind: 'type-arguments' | 'type-witness'): OpaqueNode {
    const from = this.pos;
    let angle = 0;
    do {
      const lx = this.peek();
      if (lx.type === 'eof' || (lx.type === 'punct' && ELEMENT_END.has(lx.token.text) && lx.token.text !== ',')) {
        this.unbalanced(this.lexemes[from]);
      }
      if (lx.type === 'punct' && lx.token.text === '<') angle++;
      else if (lx.type === 'punct' && lx.token.text === '>') angle--;
      this.advance();
    } while (angle > 0);
    return this.opaque(kind, from);
  }

  /** A lambda: its head, then a body that ends at the next `,` or closing bracket at its depth. */
  private lambda(): OpaqueNode {
    const from = this.pos;
    if (this.isName('lambda')) {
      this.advance();
      this.untilElementEnd(SLICE_STOPS);
      while (this.isPunct(',')) {
        this.advance();
        this.untilElementEnd(SLICE_STOPS);
      }
      this.expect(':');
    } else {
      if (this.isPunct('(')) this.group();
      else this.advance();
      this.advance();
    }
    const bodyStart = this.pos;
    this.untilElementEnd(NO_STOPS);
    if (this.pos === bodyStart) this.unexpected(this.peek());
    return this.opaque('lambda', from);
  }

  /** An element whose top level holds a host operator: one opaque node; in canonical, an error. */
  private operatorExpression(stops: ReadonlySet<string>): OpaqueNode {
    if (this.spec.name === 'canonical') {
      const t = this.peek().token;
      this.fail('not-gremlin', `Gremlin has no operators: '${t.text}' starts a host expression.`, t.span);
    }
    const from = this.pos;
    this.untilElementEnd(stops);
    return this.opaque('operator-expression', from);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Elements and expressions

  /** An argument, collection item or keyed value: a lambda, an operator expression or an expression. */
  private value(stops: ReadonlySet<string> = NO_STOPS): Expression {
    if (this.lambdaAt(this.pos)) return this.lambda();
    if (this.operatorInElement(this.pos, stops)) return this.operatorExpression(stops);
    return this.expression();
  }

  /** An element that may be keyed, `k: v` or `k = v`. */
  private element(keyed: boolean): Expression | KeyedNode {
    if (this.lambdaAt(this.pos)) return this.lambda();
    if (this.operatorInElement(this.pos, keyed ? KEYED_STOPS : NO_STOPS)) return this.operatorExpression(NO_STOPS);
    const key = this.expression();
    if (!(this.isPunct(':') || this.isPunct('='))) return key;
    if (!keyed) this.unexpected(this.peek());
    const separator = this.advance();
    const value = this.value();
    const children: Child[] = [key, separator, value];
    return { kind: 'Keyed', span: spanOf(children), children, key, separator, value };
  }

  private expression(): Expression {
    this.enter();
    try {
      if (this.lambdaAt(this.pos)) return this.lambda();
      const start = this.pos;
      let left = this.unary();
      const heads = this.spec.lambdaHeads;
      if (
        (this.isPunct('::') && heads.includes('method-reference')) ||
        (this.isPunct('.&') && heads.includes('method-pointer'))
      ) {
        this.advance();
        if (!this.isName()) this.unexpected(this.peek());
        this.advance();
        while (this.isPunct('.')) this.link();
        left = this.opaque('method-reference', start);
      }
      for (;;) {
        if (this.spec.name === 'groovy' && this.isName('as')) {
          const as = this.advance();
          const type = this.type();
          const children: Child[] = [left, as, type];
          const node: CoercionNode = { kind: 'Coercion', span: spanOf(children), children, operand: left, as, type };
          left = node;
        } else if (this.isPunct('&') || this.isPunct('|')) {
          const operator = this.peek().token;
          if (!this.spec.sugar.traversalOperators) {
            this.fail('unsupported-expression', `'${operator.text}' between traversals is not ${this.spec.name}.`, {
              start: left.span.start,
              end: operator.span.end,
            });
          }
          this.advance();
          const right = this.unary();
          const children: Child[] = [left, operator, right];
          const node: SugarOperatorNode = {
            kind: 'SugarOperator',
            span: spanOf(children),
            children,
            left,
            operator,
            op: operator.text as '&' | '|',
            right,
          };
          left = node;
        } else {
          return left;
        }
      }
    } finally {
      this.leave();
    }
  }

  private unary(): Expression {
    const lx = this.peek();
    const t = lx.type === 'punct' ? lx.token.text : undefined;
    if (t === '-' || t === '+') {
      const sign = this.advance();
      if (this.peek().type === 'number') {
        const token = this.advance();
        const children: Child[] = [sign, token];
        const node: LiteralNode = {
          kind: 'Literal',
          span: spanOf(children),
          children,
          literal: 'number',
          token,
          sign,
          interpolated: false,
        };
        return this.links(node);
      }
      return this.unaryNode(sign);
    }
    if (t === '!' && this.spec.name !== 'python') return this.unaryNode(this.advance());
    return this.chain();
  }

  private unaryNode(operator: Token): UnaryNode {
    this.enter();
    try {
      const operand = this.unary();
      const children: Child[] = [operator, operand];
      return { kind: 'Unary', span: spanOf(children), children, operator, operand };
    } finally {
      this.leave();
    }
  }

  private chain(): Expression {
    return this.links(this.primary());
  }

  /** The links after a head: calls and uncalled names after `.`, and indexes where the flavor has them. */
  private links<H extends Expression>(head: H): H | ChainNode {
    const links: (LinkNode | IndexNode)[] = [];
    for (;;) {
      if (this.isPunct('.') || (this.isPunct('?.') && this.allowsSafeNavigation())) {
        links.push(this.link());
      } else if (this.isPunct('[')) {
        links.push(this.index());
      } else {
        break;
      }
    }
    if (links.length === 0) return head;
    const children: Child[] = [head, ...links];
    return { kind: 'Chain', span: spanOf(children), children, role: 'host-expression', head, links };
  }

  private allowsSafeNavigation(): boolean {
    const flavor = this.spec.name;
    return flavor === 'groovy' || flavor === 'javascript' || flavor === 'dotnet';
  }

  private link(): LinkNode {
    const children: Child[] = [];
    const dot = this.advance();
    children.push(dot);
    let typeWitness: OpaqueNode | undefined;
    if (this.spec.typeArguments === 'witness' && this.isPunct('<')) {
      typeWitness = this.angle('type-witness');
      children.push(typeWitness);
    }
    if (!this.isName()) this.unexpected(this.peek());
    const name = this.advance();
    children.push(name);
    let typeArguments: OpaqueNode | undefined;
    if (this.spec.typeArguments === 'after-name' && this.typeArgumentsAt(this.pos) >= 0 && this.isAngleCall()) {
      typeArguments = this.angle('type-arguments');
      children.push(typeArguments);
    }
    let args: ArgsNode | undefined;
    if (this.isPunct('(')) {
      args = this.args();
      children.push(args);
    }
    let closure: OpaqueNode | undefined;
    if (this.spec.closures && this.isPunct('{')) {
      closure = this.closure();
      children.push(closure);
    }
    const node: Mutable<LinkNode> = { kind: 'Link', span: spanOf(children), children, role: 'step', dot, name };
    if (typeWitness) node.typeWitness = typeWitness;
    if (typeArguments) node.typeArguments = typeArguments;
    if (args) node.args = args;
    if (closure) node.closure = closure;
    return node;
  }

  /** Whether the type arguments at the current `<` are followed by an argument list. */
  private isAngleCall(): boolean {
    return this.punctAt(this.angleEnd(this.pos) + 1) === '(';
  }

  private index(): IndexNode {
    const { sugar } = this.spec;
    const openIndex = this.pos;
    const openLx = this.peek();
    if (!sugar.index && !sugar.range && !sugar.slice) {
      const close = this.matching(this.pos);
      const end = close >= 0 ? this.at(close).token.span.end : openLx.token.span.end;
      this.fail('sugar-not-in-flavor', `An index is not ${this.spec.name}.`, { start: openLx.token.span.start, end });
    }
    const open = this.advance();
    if (this.isPunct(']')) this.unexpected(this.peek());
    if (sugar.slice && this.sliceAhead()) return this.slice(open);
    const first = this.value(sugar.range ? RANGE_STOPS : NO_STOPS);
    if (sugar.range && (this.isPunct('..') || this.isPunct('..<'))) {
      const operator = this.advance();
      const to = this.value();
      const rangeChildren: Child[] = [first, operator, to];
      const range: RangeNode = {
        kind: 'Range',
        span: spanOf(rangeChildren),
        children: rangeChildren,
        from: first,
        operator,
        inclusive: operator.text === '..',
        to,
      };
      const close = this.expect(']');
      const children: Child[] = [open, range, close];
      return { kind: 'Index', span: spanOf(children), children, form: 'range', open, close, range };
    }
    if (this.isPunct(',')) {
      const close = this.matching(openIndex);
      const end = close >= 0 ? this.at(close).token.span.end : this.peek().token.span.end;
      this.fail('unsupported-expression', 'An index holds more than one value.', { start: open.span.start, end });
    }
    const close = this.expect(']');
    const children: Child[] = [open, first, close];
    return { kind: 'Index', span: spanOf(children), children, form: 'element', open, close, value: first };
  }

  /** Whether the index after the current `[` holds a `:` at its depth. */
  private sliceAhead(): boolean {
    let depth = 0;
    for (let j = this.pos; this.at(j).type !== 'eof'; j++) {
      const t = this.punctAt(j);
      if (t === undefined) continue;
      if (OPENERS[t] !== undefined) depth++;
      else if (CLOSERS.has(t)) {
        if (depth-- === 0) return false;
      } else if (depth === 0 && t === ':') return true;
    }
    return false;
  }

  private slice(open: Token): IndexNode {
    const children: Child[] = [open];
    const parts: (Expression | undefined)[] = [];
    const colons: Token[] = [];
    let part: Expression | undefined;
    for (;;) {
      part = undefined;
      if (!this.isPunct(':') && !this.isPunct(']')) {
        part = this.value(SLICE_STOPS);
        children.push(part);
      }
      parts.push(part);
      if (!this.isPunct(':') || colons.length === 2) break;
      const colon = this.advance();
      colons.push(colon);
      children.push(colon);
    }
    const close = this.expect(']');
    children.push(close);
    const node: Mutable<IndexNode & { form: 'slice' }> = {
      kind: 'Index',
      span: spanOf(children),
      children,
      form: 'slice',
      open,
      close,
      colons,
    };
    if (parts[0]) node.start = parts[0];
    if (parts[1]) node.stop = parts[1];
    if (parts[2]) node.step = parts[2];
    return node;
  }

  private args(): ArgsNode {
    const open = this.advance();
    const children: Child[] = [open];
    const items: (Expression | KeyedNode | SpreadNode)[] = [];
    const separators: Token[] = [];
    let trailingComma: Token | undefined;
    while (!this.isPunct(')')) {
      const item = this.argument();
      items.push(item);
      children.push(item);
      if (item.kind === 'Spread' && item.position === 'suffix') {
        const after = this.peek();
        if (!(this.isPunct(')') || (this.isPunct(',') && this.isPunct(')', 1)))) this.unexpected(after);
      }
      if (this.isPunct(',')) {
        const comma = this.advance();
        children.push(comma);
        if (this.isPunct(')')) {
          trailingComma = comma;
          break;
        }
        separators.push(comma);
      } else if (!this.isPunct(')')) {
        this.unexpected(this.peek());
      }
    }
    const close = this.advance();
    children.push(close);
    const node: Mutable<ArgsNode> = { kind: 'Args', span: spanOf(children), children, open, close, items, separators };
    if (trailingComma) node.trailingComma = trailingComma;
    return node;
  }

  private argument(): Expression | KeyedNode | SpreadNode {
    const { spread } = this.spec;
    if ((spread === 'star' && this.isPunct('*')) || (spread === 'prefix-dots' && this.isPunct('...'))) {
      const operator = this.advance();
      const operand = this.expression();
      const children: Child[] = [operator, operand];
      return { kind: 'Spread', span: spanOf(children), children, operator, position: 'prefix', operand };
    }
    const item = this.element(true);
    if (spread === 'suffix-dots' && this.isPunct('...') && item.kind !== 'Keyed') {
      const operator = this.advance();
      const children: Child[] = [item, operator];
      return { kind: 'Spread', span: spanOf(children), children, operator, position: 'suffix', operand: item };
    }
    return item;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Primaries

  private primary(): Expression {
    const lx = this.peek();
    const flavor = this.spec.name;
    switch (lx.type) {
      case 'string':
      case 'char':
        return this.stringLiteral();
      case 'number': {
        const token = this.advance();
        return { kind: 'Literal', span: token.span, children: [token], literal: 'number', token, interpolated: false };
      }
      case 'name':
        return this.namePrimary();
      case 'eof':
        return this.unexpected(lx);
      default:
        break;
    }
    const t = lx.token.text;
    if (t === '(') {
      const cast = this.castAt(this.pos);
      return cast >= 0 ? this.cast() : this.paren();
    }
    if (t === '[') {
      if (flavor === 'go') return this.goComposite();
      if (flavor === 'groovy' || flavor === 'canonical' || flavor === 'python' || flavor === 'javascript') {
        return this.collection(']', flavor === 'groovy' || flavor === 'canonical');
      }
    }
    if (t === '{') {
      if (this.spec.closures) return this.closure();
      if (flavor === 'canonical' || flavor === 'python' || flavor === 'javascript') {
        return this.collection('}', flavor !== 'canonical');
      }
    }
    return this.unexpected(lx);
  }

  private stringLiteral(): LiteralNode {
    const lx = this.peek();
    const token = this.advance();
    const children: Child[] = [token];
    const node: Mutable<LiteralNode> = {
      kind: 'Literal',
      span: token.span,
      children,
      literal: lx.type === 'char' ? 'char' : 'string',
      token,
      interpolated: lx.interpolated ?? false,
    };
    if (this.spec.name === 'python' && lx.type === 'string' && this.peek().type === 'string') {
      const continued: Token[] = [];
      while (this.peek().type === 'string') {
        const next = this.advance();
        continued.push(next);
        children.push(next);
      }
      node.continued = continued;
      node.undecoded = 'string-form';
      node.span = spanOf(children);
    }
    return node;
  }

  private namePrimary(): Expression {
    const { spec } = this;
    const lx = this.peek();
    const value = lx.token.value;
    if (spec.name === 'go' && (this.goCompositeAhead() || (value === 'map' && this.isPunct('[', 1)))) {
      return this.goComposite();
    }
    const words = spec.literalWords;
    if (value === words.true || value === words.false || value === words.null) {
      const token = this.advance();
      const literal = value === words.null ? 'null' : 'boolean';
      return { kind: 'Literal', span: token.span, children: [token], literal, token, interpolated: false };
    }
    if (value === 'new' && this.hasNew && this.peek(1).type === 'name') return this.newExpression();
    const name = this.advance();
    if (this.isPunct('(') || (spec.closures && this.isPunct('{'))) {
      const children: Child[] = [name];
      let args: ArgsNode | undefined;
      if (this.isPunct('(')) {
        args = this.args();
        children.push(args);
      }
      let closure: OpaqueNode | undefined;
      if (spec.closures && this.isPunct('{')) {
        closure = this.closure();
        children.push(closure);
      }
      const node: Mutable<BareCallNode> = {
        kind: 'BareCall',
        span: spanOf(children),
        children,
        role: 'host-call',
        name,
      };
      if (args) node.args = args;
      if (closure) node.closure = closure;
      return node;
    }
    return { kind: 'Name', span: name.span, children: [name], role: 'variable', token: name };
  }

  private cast(): CastNode {
    const open = this.advance();
    const type = this.type();
    const close = this.expect(')');
    const operand = this.unary();
    const children: Child[] = [open, type, close, operand];
    return { kind: 'Cast', span: spanOf(children), children, open, type, close, operand };
  }

  private paren(): ParenNode {
    const open = this.advance();
    const expression = this.value();
    const close = this.expect(')');
    const children: Child[] = [open, expression, close];
    return { kind: 'Paren', span: spanOf(children), children, open, expression, close };
  }

  /** A type: `a.b.C<T, U>[]?`, its tokens as written. */
  private type(): TypeNode {
    const from = this.pos;
    const end = this.typeEnd(this.pos);
    if (end < 0) this.unexpected(this.peek());
    while (this.pos < end) this.advance();
    return this.typeNode(from);
  }

  private typeNode(from: number): TypeNode {
    const children = this.lexemes.slice(from, this.pos).map((l) => l.token);
    return { kind: 'Type', span: spanOf(children), children, text: children.map((t) => t.text).join('') };
  }

  /** A list, map or set in brackets or braces, or a JavaScript object. */
  private collection(close: ']' | '}', keyed: boolean): CollectionNode {
    const flavor = this.spec.name;
    const open = this.advance();
    const children: Child[] = [open];
    if (close === ']' && keyed && this.isPunct(':') && this.isPunct(']', 1)) {
      const colon = this.advance();
      children.push(colon);
      const closeToken = this.advance();
      children.push(closeToken);
      return {
        kind: 'Collection',
        span: spanOf(children),
        children,
        collection: 'map',
        syntax: 'bracket',
        open,
        colon,
        close: closeToken,
        items: [],
        separators: [],
      };
    }
    const { items, separators, trailingComma, closeToken } = this.items(close, keyed, children);
    const hasKeys = items.some((i) => i.kind === 'Keyed');
    let collection: CollectionType;
    if (close === ']') collection = hasKeys ? 'map' : 'list';
    else if (flavor === 'javascript') collection = 'object';
    else if (flavor === 'python') collection = hasKeys || items.length === 0 ? 'map' : 'set';
    else collection = 'set';
    const node: Mutable<CollectionNode> = {
      kind: 'Collection',
      span: spanOf(children),
      children,
      collection,
      syntax: close === ']' ? 'bracket' : 'brace',
      open,
      close: closeToken,
      items,
      separators,
    };
    if (trailingComma) node.trailingComma = trailingComma;
    return node;
  }

  /** Comma-separated elements up to `close`; keyed and unkeyed elements do not mix. */
  private items(
    close: string,
    keyed: boolean,
    children: Child[],
    braces = false,
  ): { items: (Expression | KeyedNode)[]; separators: Token[]; trailingComma?: Token; closeToken: Token } {
    const items: (Expression | KeyedNode | BracesNode)[] = [];
    const separators: Token[] = [];
    let trailingComma: Token | undefined;
    while (!this.isPunct(close)) {
      const start = this.peek();
      const item = braces && this.isPunct('{') ? this.braces() : this.element(keyed);
      if (items.length > 0 && keyed && !braces && (item.kind === 'Keyed') !== (items[0].kind === 'Keyed')) {
        this.unexpected(start);
      }
      items.push(item);
      children.push(item);
      if (this.isPunct(',')) {
        const comma = this.advance();
        children.push(comma);
        if (this.isPunct(close)) {
          trailingComma = comma;
          break;
        }
        separators.push(comma);
      } else if (!this.isPunct(close)) {
        this.unexpected(this.peek());
      }
    }
    const closeToken = this.advance();
    children.push(closeToken);
    return { items: items as (Expression | KeyedNode)[], separators, trailingComma, closeToken };
  }

  /** A C# collection initializer, `{ a, b }` or `{ {k, v}, .. }`. */
  private braces(): BracesNode {
    const open = this.advance();
    const children: Child[] = [open];
    const { items, separators, trailingComma, closeToken } = this.items('}', true, children, true);
    const node: Mutable<BracesNode> = {
      kind: 'Braces',
      span: spanOf(children),
      children,
      open,
      close: closeToken,
      items,
      separators,
    };
    if (trailingComma) node.trailingComma = trailingComma;
    return node;
  }

  private newExpression(): NewNode {
    const keyword = this.advance();
    const type = this.type();
    const children: Child[] = [keyword, type];
    let args: ArgsNode | undefined;
    if (this.isPunct('(')) {
      args = this.args();
      children.push(args);
    }
    let initializer: BracesNode | InitializerNode | OpaqueNode | undefined;
    if (this.isPunct('{')) {
      if (this.spec.name === 'dotnet') initializer = this.braces();
      else if (this.spec.name === 'java') initializer = this.javaInitializer();
      if (initializer) children.push(initializer);
    }
    const node: Mutable<NewNode> = {
      kind: 'New',
      span: spanOf(children),
      children,
      role: 'host-expression',
      keyword,
      type,
    };
    if (args) node.args = args;
    if (initializer) node.initializer = initializer;
    return node;
  }

  /** Java `{{ add(x); put(k, v); }}` read structurally; any other initializer or class body is opaque. */
  private javaInitializer(): InitializerNode | OpaqueNode {
    if (!this.structuredInitializerAhead()) {
      const from = this.pos;
      this.group();
      return this.opaque('java-initializer', from);
    }
    const open: [Token, Token] = [this.advance(), this.advance()];
    const children: Child[] = [...open];
    const calls: InitializerCall[] = [];
    while (this.isName()) {
      const name = this.advance();
      const args = this.args();
      const semicolon = this.expect(';');
      calls.push({ name, args, semicolon });
      children.push(name, args, semicolon);
    }
    const close: [Token, Token] = [this.expect('}'), this.expect('}')];
    children.push(...close);
    return { kind: 'Initializer', span: spanOf(children), children, open, close, calls };
  }

  private structuredInitializerAhead(): boolean {
    if (!this.isPunct('{') || !this.isPunct('{', 1)) return false;
    let j = this.pos + 2;
    for (;;) {
      const lx = this.at(j);
      if (lx.type === 'name' && (lx.token.value === 'add' || lx.token.value === 'put') && this.punctAt(j + 1) === '(') {
        const close = this.matching(j + 1);
        if (close < 0 || this.punctAt(close + 1) !== ';') return false;
        j = close + 2;
        continue;
      }
      return this.punctAt(j) === '}' && this.punctAt(j + 1) === '}';
    }
  }

  /** Whether a Go composite with a named type starts here: `T{`, `pkg.T{`. */
  private goCompositeAhead(): boolean {
    let j = this.pos;
    if (this.at(j).type !== 'name') return false;
    j++;
    while (this.punctAt(j) === '.' && this.at(j + 1).type === 'name') j += 2;
    return this.punctAt(j) === '{';
  }

  /** A Go type: `[]T`, `map[K]V`, `interface{}`, `*T` or `pkg.T`. */
  private goType(): void {
    if (this.isPunct('[')) {
      this.advance();
      this.expect(']');
      this.goType();
    } else if (this.isName('map') && this.isPunct('[', 1)) {
      this.advance();
      this.advance();
      this.goType();
      this.expect(']');
      this.goType();
    } else if (this.isName('interface') && this.isPunct('{', 1)) {
      this.advance();
      this.advance();
      this.expect('}');
    } else if (this.isPunct('*')) {
      this.advance();
      this.goType();
    } else {
      if (!this.isName()) this.unexpected(this.peek());
      this.advance();
      while (this.isPunct('.') && this.isName(undefined, 1)) {
        this.advance();
        this.advance();
      }
    }
  }

  /** A Go composite literal: `[]T{..}`, `map[K]V{..}` or `T{..}`. */
  private goComposite(): CollectionNode {
    const from = this.pos;
    const collection: CollectionType = this.isPunct('[') ? 'list' : this.isName('map') ? 'map' : 'object';
    this.goType();
    const type = this.typeNode(from);
    if (!this.isPunct('{')) this.unexpected(this.peek());
    const open = this.advance();
    const children: Child[] = [type, open];
    const { items, separators, trailingComma, closeToken } = this.items('}', true, children);
    const node: Mutable<CollectionNode> = {
      kind: 'Collection',
      span: spanOf(children),
      children,
      collection,
      syntax: 'go-composite',
      type,
      open,
      close: closeToken,
      items,
      separators,
    };
    if (trailingComma) node.trailingComma = trailingComma;
    return node;
  }
}

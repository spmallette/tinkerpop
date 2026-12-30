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
 * Classification, the last stage of the flavor reader: it gives every link and every argument of a parsed query its
 * role and, where the name is Gremlin's, its canonical name, through the flavor's spelling and the vocabulary
 * generated from Gremlin.g4. A name that fits no role is an error, so a read query never holds an unknown step.
 *
 * Sugar is recognized by its syntax alone (Groovy and Python): an uncalled link, a Groovy zero-argument call of a
 * name that is no step, an index, or a Groovy `&` or `|`. Host code the grammar has no form for (host calls,
 * constructors, spreads) is kept with a host role, except in canonical Gremlin, where it is an error.
 */

import type {
  ArgsNode,
  BareCallNode,
  BracesNode,
  ChainNode,
  CollectionNode,
  Diagnostic,
  Expression,
  IndexNode,
  KeyedNode,
  LinkNode,
  LinkRole,
  NameNode,
  NewNode,
  QueryNode,
  ReaderErrorCode,
  SourceSpan,
  SpreadNode,
} from './types.js';
import type { FlavorSpec } from './spec/index.js';
import type { FlavorName } from './spelling.js';
import { toFlavor } from './spelling.js';
import { positionOf } from './position.js';
import { vocabulary } from './generated/vocabulary.js';

/** Classifies a parsed query in place; returns the first classification error, or undefined. */
export function classify(text: string, root: QueryNode, spec: FlavorSpec, sourceName: string): Diagnostic | undefined {
  try {
    new Classifier(spec, sourceName).query(root);
    return undefined;
  } catch (e) {
    if (e instanceof ClassifyFailure) {
      const { line, column } = positionOf(text, e.span.start);
      return { code: e.code, message: e.message, span: e.span, line, column };
    }
    throw e;
  }
}

class ClassifyFailure extends Error {
  constructor(
    readonly code: ReaderErrorCode,
    message: string,
    readonly span: SourceSpan,
  ) {
    super(message);
  }
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * The classes of Gremlin.g4's string constants (`WithOptions.tokens`, `IO.reader`), which the vocabulary does not
 * collect: each `*StringConstant` rule's class keyword and the `K_` members its `*Constants_*` rules write after it.
 */
const STRING_CONSTANTS: Readonly<Record<string, readonly string[]>> = {
  ConnectedComponent: ['component', 'edges', 'propertyName'],
  PageRank: ['edges', 'times', 'propertyName'],
  PeerPressure: ['edges', 'times', 'propertyName'],
  ShortestPath: ['target', 'edges', 'distance', 'maxDistance', 'includeEdges'],
  WithOptions: ['tokens', 'none', 'ids', 'labels', 'keys', 'values', 'all', 'indexer', 'list', 'map'],
  IO: ['reader', 'writer', 'gryo', 'graphson', 'graphml'],
};

/** The class the GLVs other than Java and Groovy write a cardinality call with, `CardinalityValue.single(x)`. */
const CARDINALITY_VALUE = 'CardinalityValue';

/** The transaction parts that may follow `tx()`. */
const TX_PARTS = ['begin', 'commit', 'rollback'];

/** Host calls written bare that the flavor's literal table maps to a Gremlin literal. */
const BARE_LITERAL_CALLS: Readonly<Record<FlavorName, readonly string[]>> = {
  canonical: [],
  groovy: [],
  java: [],
  python: ['long', 'bigint', 'bigdecimal', 'short', 'SingleByte', 'SingleChar', 'float', 'set', 'timedelta'],
  javascript: [],
  dotnet: [],
  go: ['int8', 'int16', 'int32', 'int64', 'int', 'uint8', 'float32', 'float64'],
};

/** Types whose `new` the flavor's literal table maps to a Gremlin collection. */
const NEW_COLLECTIONS: Readonly<Record<FlavorName, readonly string[]>> = {
  canonical: [],
  groovy: [],
  java: ['ArrayList', 'HashSet', 'LinkedHashSet', 'HashMap', 'LinkedHashMap'],
  python: [],
  javascript: ['Map', 'Set'],
  dotnet: ['List', 'HashSet', 'Dictionary'],
  go: [],
};

/** Types whose `new` the flavor's literal table maps to a Gremlin literal value. */
const NEW_VALUES: Readonly<Record<FlavorName, readonly string[]>> = {
  canonical: [],
  groovy: ['BigDecimal'],
  java: ['Byte', 'Short', 'Integer', 'Long', 'Float', 'Double', 'BigInteger', 'BigDecimal'],
  python: [],
  javascript: ['Date'],
  dotnet: [],
  go: [],
};

interface EnumMember {
  readonly keyword: string;
  readonly call: boolean;
}

/** A class whose members are read qualified: an enum, a predicate class or a string-constant class. */
interface MemberClass {
  readonly classKeyword: string;
  readonly kind: 'enum' | 'predicate' | 'constant';
  /** Spelling to member. */
  readonly members: ReadonlyMap<string, EnumMember>;
  /** Spelling to the current spelling, for members the GLV keeps only with a deprecation warning. */
  readonly deprecated: ReadonlyMap<string, string>;
  /** Only call forms are members (`CardinalityValue`). */
  readonly callsOnly: boolean;
}

/** The names of one flavor, each map from the flavor's spelling to the grammar's keyword. */
interface FlavorNames {
  readonly steps: ReadonlyMap<string, string>;
  readonly sourceMethods: ReadonlyMap<string, string>;
  readonly spawns: ReadonlyMap<string, string>;
  readonly terminals: ReadonlyMap<string, string>;
  /** Deprecated spelling to its current spelling, by the GLV class that defines it. */
  readonly aliases: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly classes: ReadonlyMap<string, MemberClass>;
  readonly bareEnums: ReadonlyMap<string, string>;
  readonly bareEnumCalls: ReadonlyMap<string, string>;
  readonly barePredicates: ReadonlyMap<string, string>;
  /** `and`, `or` and `negate` on a predicate. */
  readonly connectives: ReadonlyMap<string, string>;
  readonly literalCalls: ReadonlySet<string>;
  readonly tx: string;
  readonly txParts: ReadonlyMap<string, string>;
  readonly toString: string;
}

const NAMES = new Map<FlavorName, FlavorNames>();

function namesOf(spec: FlavorSpec): FlavorNames {
  let names = NAMES.get(spec.name);
  if (names === undefined) {
    names = buildNames(spec);
    NAMES.set(spec.name, names);
  }
  return names;
}

function setOnce(map: Map<string, string>, spelling: string, keyword: string): void {
  if (!map.has(spelling)) map.set(spelling, keyword);
}

function buildNames(spec: FlavorSpec): FlavorNames {
  const flavor = spec.name;
  const spell = (keyword: string, rule?: Parameters<typeof toFlavor>[2]) => toFlavor(flavor, keyword, rule);
  const byKeyword = (methods: readonly { keyword: string }[], rule?: Parameters<typeof toFlavor>[2]) => {
    const map = new Map<string, string>();
    for (const { keyword } of methods) setOnce(map, spell(keyword, rule), keyword);
    return map;
  };
  const steps = byKeyword(vocabulary.steps, 'step');
  const sourceMethods = byKeyword(vocabulary.sourceSelfMethods, 'step');
  const spawns = byKeyword(vocabulary.spawnMethods, 'step');
  const terminals = new Map<string, string>();
  for (const { keyword } of vocabulary.terminals) {
    for (let n = 0; n <= 1; n++) setOnce(terminals, toFlavor(flavor, keyword, 'terminal', n), keyword);
  }

  const aliases = new Map<string, Map<string, string>>();
  for (const alias of spec.deprecatedAliases) {
    let owned = aliases.get(alias.owner);
    if (owned === undefined) aliases.set(alias.owner, (owned = new Map()));
    owned.set(alias.name, alias.current);
  }

  const memberSpelling = (classKeyword: string, keyword: string): string => {
    if (classKeyword === 'GType') {
      if (flavor === 'python') return spell(keyword.toUpperCase());
      if (flavor === 'javascript') return spell(keyword.toLowerCase());
      if (flavor === 'dotnet' || flavor === 'go') return spell(keyword, 'gtype');
      return keyword;
    }
    return flavor === 'dotnet' ? spell(keyword, 'enum-member') : spell(keyword);
  };

  const classMembers = new Map<string, Map<string, EnumMember>>();
  const bareEnums = new Map<string, string>();
  const bareEnumCalls = new Map<string, string>();
  for (const root of vocabulary.enums) {
    let members = classMembers.get(root.classKeyword);
    if (members === undefined) classMembers.set(root.classKeyword, (members = new Map()));
    for (const member of root.members) {
      const spelling = memberSpelling(root.classKeyword, member.keyword);
      const known = members.get(spelling);
      // GType has an upper-case and a camel-case keyword for each member; the upper-case one is canonical
      if (known === undefined || member.keyword === member.keyword.toUpperCase()) {
        members.set(spelling, { keyword: member.keyword, call: member.call || (known?.call ?? false) });
      }
      if (member.bare) {
        setOnce(bareEnums, spelling, member.keyword);
        if (member.call) setOnce(bareEnumCalls, spelling, member.keyword);
      }
    }
  }

  const classes = new Map<string, MemberClass>();
  const noDeprecated: ReadonlyMap<string, string> = new Map();
  for (const [classKeyword, members] of classMembers) {
    classes.set(classKeyword, { classKeyword, kind: 'enum', members, deprecated: noDeprecated, callsOnly: false });
  }
  const cardinality = classMembers.get('Cardinality');
  if (cardinality !== undefined && flavor !== 'canonical' && flavor !== 'java' && flavor !== 'groovy') {
    const calls = new Map([...cardinality].filter(([, m]) => m.call));
    classes.set(CARDINALITY_VALUE, {
      classKeyword: 'Cardinality',
      kind: 'enum',
      members: calls,
      deprecated: noDeprecated,
      callsOnly: true,
    });
  }
  for (const alias of spec.memberAliases) {
    const members = classMembers.get(alias.classKeyword);
    const member = [...(members?.values() ?? [])].find((m) => m.keyword === alias.keyword);
    if (members !== undefined && member !== undefined) members.set(alias.name, member);
  }

  const predicateMembers = new Map<string, Map<string, EnumMember>>();
  const barePredicates = new Map<string, string>();
  const connectives = new Map<string, string>();
  for (const predicate of vocabulary.predicates) {
    const spelling = spell(predicate.keyword, 'predicate');
    if (predicate.classKeyword === null) {
      setOnce(connectives, spelling, predicate.keyword);
      continue;
    }
    let members = predicateMembers.get(predicate.classKeyword);
    if (members === undefined) predicateMembers.set(predicate.classKeyword, (members = new Map()));
    members.set(spelling, { keyword: predicate.keyword, call: true });
    setOnce(barePredicates, spelling, predicate.keyword);
  }
  for (const [classKeyword, members] of predicateMembers) {
    const deprecated = new Map<string, string>();
    for (const [name, current] of aliases.get(classKeyword) ?? []) {
      const member = members.get(current);
      if (member !== undefined) {
        deprecated.set(name, current);
        members.set(name, member);
      }
    }
    classes.set(classKeyword, { classKeyword, kind: 'predicate', members, deprecated, callsOnly: false });
  }

  for (const [classKeyword, keywords] of Object.entries(STRING_CONSTANTS)) {
    const members = new Map<string, EnumMember>();
    for (const keyword of keywords) {
      members.set(spell(keyword), { keyword, call: false });
    }
    classes.set(classKeyword, { classKeyword, kind: 'constant', members, deprecated: noDeprecated, callsOnly: false });
  }

  const literalCalls = new Set<string>(BARE_LITERAL_CALLS[flavor]);
  if (flavor === 'canonical' || flavor === 'groovy') {
    for (const { keyword } of vocabulary.literalConstructors) literalCalls.add(keyword);
  }

  const txParts = new Map<string, string>();
  for (const part of TX_PARTS) txParts.set(spell(part), part);
  return {
    steps,
    sourceMethods,
    spawns,
    terminals,
    aliases,
    classes,
    bareEnums,
    bareEnumCalls,
    barePredicates,
    connectives,
    literalCalls,
    tx: spell('tx'),
    txParts,
    // spelled here rather than through toFlavor, whose spelling tables would look the name up on Object.prototype
    toString: flavor === 'python' ? 'to_string' : flavor === 'dotnet' || flavor === 'go' ? 'ToString' : 'toString',
  };
}

/** Where an argument stands, when that decides how a name in it reads. */
type ArgumentContext = 'none' | 'strategies' | 'class-types';

/** Where a chain of links is: on the source before a spawn, after `tx()`, after its part, or in a traversal. */
type LinkState = 'source' | 'tx' | 'tx-done' | 'traversal';

class Classifier {
  private readonly names: FlavorNames;
  private readonly flavor: FlavorName;
  private readonly bareStatics: boolean;

  constructor(
    private readonly spec: FlavorSpec,
    private readonly sourceName: string,
  ) {
    this.names = namesOf(spec);
    this.flavor = spec.name;
    this.bareStatics = spec.bareStatics;
  }

  private fail(code: ReaderErrorCode, message: string, span: SourceSpan): never {
    throw new ClassifyFailure(code, message, span);
  }

  /** In canonical Gremlin a host construct is an error; elsewhere it is kept. */
  private host(span: SourceSpan, text: string): void {
    if (this.flavor === 'canonical') {
      this.fail('not-gremlin', `Gremlin has no form for the host expression '${text}'.`, span);
    }
  }

  query(root: QueryNode): void {
    const body = root.body;
    if (body.kind !== 'Chain') return;
    const head = body.head;
    if (head.kind === 'Literal') return; // canonical Gremlin's empty query, followed by toString() only
    if (head.kind === 'Name' && head.role === 'package') {
      this.traversalLinks(body, 1, 'traversal');
    } else if (head.kind === 'Name' && head.role === 'anonymous-root') {
      this.traversalLinks(body, 0, 'traversal');
    } else {
      this.traversalLinks(body, 0, 'source');
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Traversal links

  private traversalLinks(chain: ChainNode, from: number, start: LinkState): void {
    let state = start;
    for (let i = from; i < chain.links.length; i++) {
      const link = chain.links[i];
      if (link.kind === 'Index') {
        this.index(link);
        state = 'traversal';
        continue;
      }
      state = this.link(link as Mutable<LinkNode>, state);
    }
  }

  /** Classifies one link of a traversal and returns the state after it. */
  private link(link: Mutable<LinkNode>, state: LinkState): LinkState {
    const { names } = this;
    const name = link.name.value;
    const called = link.args !== undefined || link.closure !== undefined;
    // the roles the parser set from the query form
    if (link.role === 'to-string') return state;
    if (link.role === 'terminal') {
      this.terminal(link);
      return 'traversal';
    }
    if (link.role === 'host-terminal') {
      this.deprecation(link, 'Traversal');
      this.args(link.args);
      return 'traversal';
    }
    if (link.role === 'anonymous-root') return 'traversal';

    if (state === 'tx-done') {
      this.fail('host-code-after-terminal', `Nothing may follow a transaction part: '${name}'.`, link.span);
    }
    if (state === 'tx') {
      const part = names.txParts.get(name);
      if (part === undefined || link.args === undefined || link.args.items.length > 0) {
        this.fail('unknown-step', `'${name}' is no transaction part.`, link.name.span);
      }
      this.set(link, 'tx', part);
      return 'tx-done';
    }

    if (!called) return this.uncalledLink(link, state);

    if (state === 'source') {
      const method = this.sourceMethod(name);
      if (method !== undefined) {
        this.set(link, 'source-method', method.keyword);
        if (method.current !== undefined) link.deprecated = { current: method.current };
        const context: ArgumentContext =
          method.keyword === 'withStrategies'
            ? 'strategies'
            : method.keyword === 'withoutStrategies'
              ? 'class-types'
              : 'none';
        this.args(link.args, context);
        return 'source';
      }
      if (this.spec.hostSourceMethods.includes(name)) {
        link.role = 'host-source-method';
        this.args(link.args);
        return 'source';
      }
      const spawn = this.spawn(name);
      if (spawn !== undefined) {
        this.set(link, 'spawn', spawn.keyword);
        if (spawn.current !== undefined) link.deprecated = { current: spawn.current };
        this.args(link.args);
        return 'traversal';
      }
      if (name === names.tx && link.args !== undefined && link.args.items.length === 0 && !link.closure) {
        this.set(link, 'tx', 'tx');
        return 'tx';
      }
      this.fail('unknown-spawn', `'${name}' is no spawn or source method of ${this.flavor}.`, link.name.span);
    }

    const step = this.step(name);
    if (step !== undefined) {
      this.set(link, 'step', step.keyword);
      if (step.current !== undefined) link.deprecated = { current: step.current };
      this.args(link.args);
      return 'traversal';
    }
    const terminal = names.terminals.get(name);
    if (terminal !== undefined && this.terminalArity(name, link.args)) {
      link.role = 'terminal';
      this.terminal(link);
      return 'traversal';
    }
    if (
      this.spec.sugar.method &&
      link.closure === undefined &&
      link.args !== undefined &&
      link.args.items.length === 0
    ) {
      link.role = 'sugar';
      return 'traversal';
    }
    this.fail('unknown-step', `'${name}' is no step of ${this.flavor}.`, link.name.span);
  }

  /** An uncalled link: property sugar in Groovy and Python, an error elsewhere. */
  private uncalledLink(link: Mutable<LinkNode>, state: LinkState): LinkState {
    const name = link.name.value;
    const property = this.spec.sugar.property;
    if (property === 'groovy') {
      link.role = 'sugar';
      return 'traversal';
    }
    if (property === 'python') {
      if (this.isKnownMethod(name)) {
        this.fail('uncalled-method', `'${name}' is a method and must be called.`, link.name.span);
      }
      if (state === 'source') {
        this.fail('unknown-spawn', `'${name}' is no spawn of ${this.flavor}.`, link.name.span);
      }
      link.role = 'sugar';
      return 'traversal';
    }
    this.fail('sugar-not-in-flavor', `The uncalled link '.${name}' is property sugar, which ${this.flavor} has not.`, {
      start: link.span.start,
      end: link.name.span.end,
    });
  }

  /** Whether a name is a method of the GLV's traversal classes, which Python finds before any property sugar. */
  private isKnownMethod(name: string): boolean {
    const { names } = this;
    if (names.steps.has(name) || names.spawns.has(name) || names.sourceMethods.has(name)) return true;
    if (names.terminals.has(name) || this.spec.hostTerminals.includes(name) || name === names.toString) return true;
    for (const owned of names.aliases.values()) if (owned.has(name)) return true;
    return false;
  }

  private terminal(link: Mutable<LinkNode>): void {
    const name = link.name.value;
    let keyword = this.names.terminals.get(name);
    const current = this.names.aliases.get('Traversal')?.get(name);
    if (keyword === undefined && current !== undefined) keyword = this.names.terminals.get(current);
    if (keyword !== undefined) link.canonical = keyword;
    if (current !== undefined) link.deprecated = { current };
    this.args(link.args);
  }

  /** Go spells a terminal by its argument count, so `Next` takes none and `NextN` one. */
  private terminalArity(name: string, args: ArgsNode | undefined): boolean {
    if (this.flavor !== 'go') return true;
    const count = args?.items.length ?? 0;
    return vocabulary.terminals.some(({ keyword }) => toFlavor('go', keyword, 'terminal', count) === name);
  }

  private deprecation(link: Mutable<LinkNode>, owner: string): void {
    const current = this.names.aliases.get(owner)?.get(link.name.value);
    if (current !== undefined) link.deprecated = { current };
  }

  private set(link: Mutable<LinkNode>, role: LinkRole, canonical: string): void {
    link.role = role;
    link.canonical = canonical;
  }

  /** A name as a step, directly or through a deprecated alias of a traversal class. */
  private step(
    name: string,
    owners: readonly string[] = ['GraphTraversal', '__'],
  ): { keyword: string; current?: string } | undefined {
    const keyword = this.names.steps.get(name);
    if (keyword !== undefined) return { keyword };
    for (const owner of owners) {
      const current = this.names.aliases.get(owner)?.get(name);
      const resolved = current !== undefined ? this.names.steps.get(current) : undefined;
      if (resolved !== undefined) return { keyword: resolved, current };
    }
    return undefined;
  }

  private sourceMethod(name: string): { keyword: string; current?: string } | undefined {
    const keyword = this.names.sourceMethods.get(name);
    if (keyword !== undefined) return { keyword };
    const current = this.names.aliases.get('GraphTraversalSource')?.get(name);
    const resolved = current !== undefined ? this.names.sourceMethods.get(current) : undefined;
    return resolved !== undefined ? { keyword: resolved, current } : undefined;
  }

  private spawn(name: string): { keyword: string; current?: string } | undefined {
    const keyword = this.names.spawns.get(name);
    if (keyword !== undefined) return { keyword };
    const current = this.names.aliases.get('GraphTraversalSource')?.get(name);
    const resolved = current !== undefined ? this.names.spawns.get(current) : undefined;
    return resolved !== undefined ? { keyword: resolved, current } : undefined;
  }

  private index(index: IndexNode): void {
    if (index.form === 'element') this.expression(index.value);
    else if (index.form === 'range') {
      this.expression(index.range.from);
      this.expression(index.range.to);
    } else {
      if (index.start) this.expression(index.start);
      if (index.stop) this.expression(index.stop);
      if (index.step) this.expression(index.step);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Arguments and expressions

  private args(args: ArgsNode | undefined, context: ArgumentContext = 'none'): void {
    if (args === undefined) return;
    for (const item of args.items) this.argument(item, context);
  }

  private argument(item: Expression | KeyedNode | SpreadNode, context: ArgumentContext): void {
    if (item.kind === 'Spread') this.expression(item.operand);
    else if (item.kind === 'Keyed') this.keyed(item, false);
    else this.expression(item, context);
  }

  /**
   * A keyed element. Its key is a key name (a named or keyword argument, a configuration key, a Groovy map key, a
   * JavaScript property or a Go struct field), except in a Python dict and a Go map, where it is an expression.
   */
  private keyed(item: KeyedNode, expressionKey: boolean): void {
    if (item.key.kind !== 'Name' || expressionKey) this.expression(item.key);
    if (item.value !== undefined) this.expression(item.value);
  }

  private expression(e: Expression, context: ArgumentContext = 'none'): void {
    switch (e.kind) {
      case 'Literal':
      case 'Opaque':
        return;
      case 'Name':
        this.name(e as Mutable<NameNode>, context);
        return;
      case 'BareCall':
        this.bareCall(e as Mutable<BareCallNode>, context);
        return;
      case 'Chain':
        this.chain(e as Mutable<ChainNode>, context);
        return;
      case 'New':
        this.newExpression(e as Mutable<NewNode>, context);
        return;
      case 'Cast':
      case 'Coercion':
        this.expression(e.operand);
        return;
      case 'Unary':
        this.expression(e.operand);
        return;
      case 'Paren':
        this.expression(e.expression);
        return;
      case 'Collection':
        this.collection(e);
        return;
      case 'Range':
        this.expression(e.from);
        this.expression(e.to);
        return;
      case 'SugarOperator':
        this.expression(e.left);
        this.expression(e.right);
        return;
    }
  }

  private collection(c: CollectionNode): void {
    const expressionKeys =
      (this.flavor === 'python' && c.syntax === 'brace') || (c.syntax === 'go-composite' && c.collection === 'map');
    for (const item of c.items) {
      if (item.kind === 'Keyed') this.keyed(item, expressionKeys);
      else this.expression(item);
    }
  }

  private braces(b: BracesNode): void {
    for (const item of b.items) {
      if (item.kind === 'Braces') this.braces(item);
      else if (item.kind === 'Keyed') this.keyed(item, false);
      else this.expression(item);
    }
  }

  private name(n: Mutable<NameNode>, context: ArgumentContext): void {
    const value = n.token.value;
    if (context !== 'none') {
      n.role = 'class';
      n.canonical = value;
      return;
    }
    if (this.bareStatics) {
      const member = this.names.bareEnums.get(value);
      if (member !== undefined) {
        n.role = 'bare-enum';
        n.canonical = member;
        return;
      }
    }
    // the source name and every other unknown identifier in an argument position read as a variable
    n.role = 'variable';
  }

  private bareCall(b: Mutable<BareCallNode>, context: ArgumentContext): void {
    const { names, flavor } = this;
    const value = b.name.value;
    const isStrategy = value.endsWith('Strategy') && (flavor === 'python' || flavor === 'canonical');
    if (context === 'class-types' && flavor === 'dotnet' && value === 'typeof') {
      b.role = 'strategy';
      for (const item of b.args?.items ?? []) {
        if (item.kind === 'Name') this.name(item as Mutable<NameNode>, context);
        else this.argument(item, 'none');
      }
      return;
    }
    if (flavor === 'python' && this.spec.shadowedBareNames.includes(value)) {
      b.role = 'shadowed-step';
    } else if (context !== 'none' && isStrategy) {
      b.role = 'strategy';
      b.canonical = value;
    } else if (this.bareStatics && this.step(value, ['__']) !== undefined) {
      b.role = 'bare-step';
      b.canonical = this.step(value, ['__'])?.keyword;
    } else if (this.bareStatics && names.barePredicates.has(value)) {
      b.role = 'bare-predicate';
      b.canonical = names.barePredicates.get(value);
    } else if (this.bareStatics && names.bareEnumCalls.has(value)) {
      b.role = 'literal-constructor';
      b.canonical = names.bareEnumCalls.get(value);
    } else if (names.literalCalls.has(value)) {
      b.role = 'literal-constructor';
      b.canonical = value;
    } else if (isStrategy) {
      b.role = 'strategy';
      b.canonical = value;
    } else {
      this.host(b.span, value + '(..)');
      b.role = 'host-call';
    }
    this.args(b.args);
  }

  private newExpression(n: Mutable<NewNode>, context: ArgumentContext): void {
    const flavor = this.flavor;
    const typeName = n.type.text.replace(/<.*$/s, '');
    const simpleName = typeName.slice(typeName.lastIndexOf('.') + 1);
    if (context !== 'none' || simpleName.endsWith('Strategy')) n.role = 'strategy';
    else if (NEW_COLLECTIONS[flavor].includes(simpleName)) n.role = 'collection';
    else if (NEW_VALUES[flavor].includes(simpleName)) n.role = 'value';
    else {
      this.host(n.span, `new ${n.type.text}`);
      n.role = 'host-expression';
    }
    this.args(n.args);
    const init = n.initializer;
    if (init === undefined) return;
    if (init.kind === 'Braces') this.braces(init);
    else if (init.kind === 'Initializer') for (const call of init.calls) this.args(call.args);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Chains in an argument

  private chain(c: Mutable<ChainNode>, context: ArgumentContext): void {
    const head = c.head;
    const first = c.links[0];
    if (head.kind === 'Name') {
      const h = head as Mutable<NameNode>;
      const value = h.token.value;
      if (value === this.sourceName) {
        // a traversal from the source inside an argument, such as a terminated traversal
        h.role = 'source';
        c.role = 'query';
        this.traversalLinks(c, 0, 'source');
        return;
      }
      if (this.spec.anonymousRoots.includes(value)) {
        h.role = 'anonymous-root';
        c.role = 'nested-traversal';
        this.traversalLinks(c, 0, 'traversal');
        return;
      }
      if (this.spec.classQualifier !== null && value === this.spec.classQualifier) {
        h.role = 'package';
        if (first.kind === 'Link' && first.args === undefined) {
          const qualified = `${value}.${first.name.value}`;
          if (this.spec.anonymousRoots.includes(qualified)) {
            (first as Mutable<LinkNode>).role = 'anonymous-root';
            c.role = 'nested-traversal';
            this.traversalLinks(c, 1, 'traversal');
            return;
          }
          const memberClass = this.names.classes.get(first.name.value);
          if (memberClass !== undefined) {
            this.set(first as Mutable<LinkNode>, 'package-qualifier', memberClass.classKeyword);
            this.members(c, 1, memberClass);
            return;
          }
        }
        this.hostChain(c, 0);
        return;
      }
      const memberClass = this.classByName(value);
      if (memberClass !== undefined && first.kind === 'Link') {
        h.role = 'class';
        h.canonical = memberClass.classKeyword;
        this.members(c, 0, memberClass);
        return;
      }
      if (
        context === 'class-types' &&
        (this.flavor === 'java' || this.flavor === 'groovy') &&
        c.links.length === 1 &&
        first.kind === 'Link' &&
        first.args === undefined &&
        first.name.value === 'class'
      ) {
        // X.class names the class X as an argument of withoutStrategies
        h.role = 'class';
        h.canonical = value;
        c.role = 'host-expression';
        (first as Mutable<LinkNode>).role = 'host-call';
        return;
      }
      this.hostChain(c, 0);
      return;
    }
    if (head.kind === 'BareCall') {
      this.bareCall(head as Mutable<BareCallNode>, 'none');
      if (head.role === 'bare-step') {
        c.role = 'nested-traversal';
        this.traversalLinks(c, 0, 'traversal');
        return;
      }
      if (head.role === 'bare-predicate') {
        c.role = 'predicate';
        this.connectives(c, 0);
        return;
      }
      this.hostChain(c, 0);
      return;
    }
    this.expression(head);
    this.hostChain(c, 0);
  }

  /** A class written unqualified: any Gremlin class, but in Go only the ones its documentation aliases. */
  private classByName(value: string): MemberClass | undefined {
    if (this.spec.classQualifier !== null && !this.spec.classAliases.includes(value)) return undefined;
    return this.names.classes.get(value);
  }

  /** The member link at `at`, right after its class, and what may follow it. */
  private members(c: Mutable<ChainNode>, at: number, memberClass: MemberClass): void {
    const link = c.links[at];
    if (link === undefined) {
      // a Go class without a member is a host value
      c.role = 'host-expression';
      return;
    }
    if (link.kind === 'Index') {
      this.fail('unknown-member', `${memberClass.classKeyword} has no index.`, link.span);
    }
    const name = link.name.value;
    const member = memberClass.members.get(name);
    const called = link.args !== undefined;
    if (member === undefined) {
      this.fail('unknown-member', `'${name}' is no member of ${memberClass.classKeyword}.`, link.name.span);
    }
    const m = link as Mutable<LinkNode>;
    if (memberClass.kind === 'predicate') {
      if (!called) this.fail('uncalled-method', `The predicate '${name}' must be called.`, link.name.span);
      this.set(m, 'member', member.keyword);
      const current = memberClass.deprecated.get(name);
      if (current !== undefined) m.deprecated = { current };
      this.args(link.args);
      c.role = 'predicate';
      this.connectives(c, at + 1);
      return;
    }
    if (called && !member.call) {
      this.fail('unknown-member', `'${name}' of ${memberClass.classKeyword} takes no arguments.`, link.name.span);
    }
    if (!called && memberClass.callsOnly) {
      this.fail('uncalled-method', `'${name}' of ${memberClass.classKeyword} must be called.`, link.name.span);
    }
    this.set(m, 'member', member.keyword);
    this.args(link.args);
    c.role = 'enum-member';
    if (at + 1 < c.links.length) this.hostChain(c, at + 1);
  }

  /** The links after a predicate: `and`, `or` and `negate`. */
  private connectives(c: Mutable<ChainNode>, from: number): void {
    for (let i = from; i < c.links.length; i++) {
      const link = c.links[i];
      if (link.kind === 'Index') this.fail('unknown-member', 'A predicate has no index.', link.span);
      const name = link.name.value;
      const keyword = this.names.connectives.get(name);
      if (keyword === undefined) {
        this.fail('unknown-member', `'${name}' is no method of a predicate.`, link.name.span);
      }
      if (link.args === undefined) {
        this.fail('uncalled-method', `The predicate method '${name}' must be called.`, link.name.span);
      }
      this.set(link as Mutable<LinkNode>, 'predicate-operator', keyword);
      this.args(link.args);
    }
  }

  /**
   * A host expression from link `from` on: every link a host call. When it starts at the head, the head and the
   * chain are host code; after an enum member, the chain becomes host code.
   */
  private hostChain(c: Mutable<ChainNode>, from: number): void {
    if (from === 0 || c.role === 'enum-member') {
      this.host(c.span, sliceText(c));
      c.role = 'host-expression';
    }
    for (let i = from; i < c.links.length; i++) {
      const link = c.links[i];
      if (link.kind === 'Index') {
        this.index(link);
        continue;
      }
      (link as Mutable<LinkNode>).role = 'host-call';
      this.args(link.args);
    }
  }
}

function sliceText(c: ChainNode): string {
  const parts: string[] = [];
  const walk = (n: ChainNode['children'][number]) => {
    if ('kind' in n) n.children.forEach(walk);
    else parts.push(n.text);
  };
  walk(c);
  return parts.join('');
}

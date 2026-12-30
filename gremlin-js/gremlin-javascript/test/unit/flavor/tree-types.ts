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
 * Compile-time checks of the reader's typed tree, and a printer that uses only the typed fields. Each switch below
 * covers one union of the public types and ends in assertNever, so adding a member to a union without handling it
 * here fails the type check of the unit-test run. The printer re-prints a read query on one line from the named
 * fields of each node, which shows that those fields reach every token of the tree in source order.
 */

import type {
  BareCallRole,
  ChainRole,
  CollectionNode,
  CollectionType,
  CstNode,
  GremlinTree,
  IndexNode,
  LinkRole,
  LiteralNode,
  LiteralType,
  NameRole,
  NewRole,
  OpaqueKind,
  SpreadNode,
  SugarOperatorNode,
  Token,
  TriviaKind,
  WrapperNode,
} from '../../../lib/language/flavor/index.js';

export function assertNever(x: never): never {
  throw new Error(`unexpected value ${JSON.stringify(x)}`);
}

export function chainRole(role: ChainRole): string {
  switch (role) {
    case 'query':
    case 'nested-traversal':
    case 'enum-member':
    case 'predicate':
    case 'host-expression':
      return role;
    default:
      return assertNever(role);
  }
}

export function linkRole(role: LinkRole): string {
  switch (role) {
    case 'source-method':
    case 'host-source-method':
    case 'spawn':
    case 'tx':
    case 'step':
    case 'sugar':
    case 'terminal':
    case 'host-terminal':
    case 'to-string':
    case 'anonymous-root':
    case 'package-qualifier':
    case 'member':
    case 'predicate-operator':
    case 'host-call':
      return role;
    default:
      return assertNever(role);
  }
}

export function nameRole(role: NameRole): string {
  switch (role) {
    case 'source':
    case 'anonymous-root':
    case 'variable':
    case 'bare-enum':
    case 'class':
    case 'package':
      return role;
    default:
      return assertNever(role);
  }
}

export function bareCallRole(role: BareCallRole): string {
  switch (role) {
    case 'bare-step':
    case 'bare-predicate':
    case 'literal-constructor':
    case 'strategy':
    case 'host-call':
    case 'shadowed-step':
      return role;
    default:
      return assertNever(role);
  }
}

export function newRole(role: NewRole): string {
  switch (role) {
    case 'strategy':
    case 'collection':
    case 'value':
    case 'host-expression':
      return role;
    default:
      return assertNever(role);
  }
}

export function wrapperKind(wrapper: WrapperNode['wrapper']): string {
  switch (wrapper) {
    case 'await':
    case 'open-paren':
    case 'close-paren':
    case 'semicolon':
      return wrapper;
    default:
      return assertNever(wrapper);
  }
}

export function indexForm(form: IndexNode['form']): string {
  switch (form) {
    case 'element':
    case 'range':
    case 'slice':
      return form;
    default:
      return assertNever(form);
  }
}

export function literalType(literal: LiteralType): string {
  switch (literal) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'null':
    case 'char':
      return literal;
    default:
      return assertNever(literal);
  }
}

export function undecodedReason(undecoded: NonNullable<LiteralNode['undecoded']>): string {
  switch (undecoded) {
    case 'interpolated-string':
    case 'string-escape':
    case 'string-form':
      return undecoded;
    default:
      return assertNever(undecoded);
  }
}

export function collectionType(collection: CollectionType): string {
  switch (collection) {
    case 'list':
    case 'map':
    case 'set':
    case 'object':
      return collection;
    default:
      return assertNever(collection);
  }
}

export function collectionSyntax(syntax: CollectionNode['syntax']): string {
  switch (syntax) {
    case 'bracket':
    case 'brace':
    case 'go-composite':
      return syntax;
    default:
      return assertNever(syntax);
  }
}

export function spreadPosition(position: SpreadNode['position']): string {
  switch (position) {
    case 'prefix':
    case 'suffix':
      return position;
    default:
      return assertNever(position);
  }
}

export function sugarOperator(op: SugarOperatorNode['op']): string {
  switch (op) {
    case '&':
    case '|':
      return op;
    default:
      return assertNever(op);
  }
}

export function opaqueKind(opaque: OpaqueKind): string {
  switch (opaque) {
    case 'closure':
    case 'lambda':
    case 'method-reference':
    case 'java-initializer':
    case 'type-arguments':
    case 'type-witness':
    case 'operator-expression':
      return opaque;
    default:
      return assertNever(opaque);
  }
}

export function triviaKind(kind: TriviaKind): string {
  switch (kind) {
    case 'whitespace':
    case 'newline':
    case 'comment':
    case 'line-continuation':
      return kind;
    default:
      return assertNever(kind);
  }
}

/** A short label for a node: its kind and the role or subtype it carries, each read through the switches above. */
export function describeNode(node: CstNode): string {
  switch (node.kind) {
    case 'Name':
      return `Name ${nameRole(node.role)}`;
    case 'Wrapper':
      return `Wrapper ${wrapperKind(node.wrapper)}`;
    case 'Chain':
      return `Chain ${chainRole(node.role)}`;
    case 'Link':
      return `Link ${linkRole(node.role)}`;
    case 'Index':
      return `Index ${indexForm(node.form)}`;
    case 'Literal':
      return `Literal ${literalType(node.literal)}` + (node.undecoded ? ` ${undecodedReason(node.undecoded)}` : '');
    case 'BareCall':
      return `BareCall ${bareCallRole(node.role)}`;
    case 'New':
      return `New ${newRole(node.role)}`;
    case 'Collection':
      return `Collection ${collectionType(node.collection)} ${collectionSyntax(node.syntax)}`;
    case 'Spread':
      return `Spread ${spreadPosition(node.position)}`;
    case 'SugarOperator':
      return `SugarOperator ${sugarOperator(node.op)}`;
    case 'Opaque':
      return `Opaque ${opaqueKind(node.opaque)}`;
    case 'Query':
    case 'Args':
    case 'Cast':
    case 'Coercion':
    case 'Braces':
    case 'Initializer':
    case 'Keyed':
    case 'Range':
    case 'Unary':
    case 'Paren':
    case 'Type':
      return node.kind;
    default:
      return assertNever(node);
  }
}

type Part = CstNode | Token | undefined;

/** The tokens of a node, in source order, reached only through the node's named fields. */
function tokensOf(node: CstNode): Token[] {
  const out: Token[] = [];
  const add = (parts: readonly Part[]): void => {
    const present = parts.filter((p): p is CstNode | Token => p !== undefined);
    present.sort((a, b) => a.span.start - b.span.start);
    for (const p of present) {
      if ('kind' in p) out.push(...tokensOf(p));
      else out.push(p);
    }
  };
  switch (node.kind) {
    case 'Query':
      add([...node.prefix, node.body, ...node.suffix, node.eof]);
      break;
    case 'Wrapper':
      add([node.token]);
      break;
    case 'Chain':
      add([node.head, ...node.links]);
      break;
    case 'Link':
      add([node.dot, node.typeWitness, node.name, node.typeArguments, node.args, node.closure]);
      break;
    case 'Index':
      switch (node.form) {
        case 'element':
          add([node.open, node.value, node.close]);
          break;
        case 'range':
          add([node.open, node.range, node.close]);
          break;
        case 'slice':
          add([node.open, node.start, ...node.colons, node.stop, node.step, node.close]);
          break;
        default:
          assertNever(node);
      }
      break;
    case 'Args':
      add([node.open, ...node.items, ...node.separators, node.trailingComma, node.close]);
      break;
    case 'Spread':
      add([node.operator, node.operand]);
      break;
    case 'Literal':
      add([node.sign, node.token, ...(node.continued ?? [])]);
      break;
    case 'Name':
      add([node.token]);
      break;
    case 'BareCall':
      add([node.name, node.args, node.closure]);
      break;
    case 'New':
      add([node.keyword, node.type, node.args, node.initializer]);
      break;
    case 'Cast':
      add([node.open, node.type, node.close, node.operand]);
      break;
    case 'Coercion':
      add([node.operand, node.as, node.type]);
      break;
    case 'Collection':
      add([node.type, node.open, node.colon, ...node.items, ...node.separators, node.trailingComma, node.close]);
      break;
    case 'Braces':
      add([node.open, ...node.items, ...node.separators, node.trailingComma, node.close]);
      break;
    case 'Initializer':
      add([...node.open, ...node.calls.flatMap((c) => [c.name, c.args, c.semicolon]), ...node.close]);
      break;
    case 'Keyed':
      add([node.key, node.separator, node.value]);
      break;
    case 'Range':
      add([node.from, node.operator, node.to]);
      break;
    case 'SugarOperator':
      add([node.left, node.operator, node.right]);
      break;
    case 'Unary':
      add([node.operator, node.operand]);
      break;
    case 'Paren':
      add([node.open, node.expression, node.close]);
      break;
    case 'Type':
    case 'Opaque':
      // A type and an opaque span are kept as written: their tokens are their children.
      add(node.children);
      break;
    default:
      assertNever(node);
  }
  return out;
}

/**
 * Prints a read query on one line: every token's text, with one space wherever trivia separated it from the token
 * before. Comments, line breaks and runs of whitespace each become that one space.
 */
export function reprint(tree: GremlinTree): string {
  let out = '';
  for (const token of tokensOf(tree.root)) {
    if (token.text === '') continue;
    if (out !== '' && token.gapBefore === 'space') out += ' ';
    out += token.text;
  }
  return out;
}

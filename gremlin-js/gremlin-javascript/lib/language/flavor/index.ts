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

import type { FlavorName } from './types.js';

export type {
  FlavorName,
  SourceSpan,
  ReaderErrorCode,
  Diagnostic,
  TriviaKind,
  Trivia,
  Token,
  CstNode,
  NodeKind,
  Expression,
  QueryNode,
  WrapperNode,
  ChainRole,
  ChainNode,
  LinkRole,
  LinkNode,
  IndexNode,
  ElementIndexNode,
  RangeIndexNode,
  SliceIndexNode,
  ArgsNode,
  SpreadNode,
  LiteralType,
  LiteralNode,
  NameRole,
  NameNode,
  BareCallRole,
  BareCallNode,
  NewRole,
  NewNode,
  CastNode,
  CoercionNode,
  CollectionType,
  CollectionNode,
  BracesNode,
  InitializerCall,
  InitializerNode,
  KeyedNode,
  RangeNode,
  SugarOperatorNode,
  UnaryNode,
  ParenNode,
  TypeNode,
  OpaqueKind,
  OpaqueNode,
  GremlinTree,
  ReadOptions,
  ReadResult,
  UncheckedReason,
  UncheckedSpan,
  MapSegment,
  CanonicalVariable,
  CanonicalResult,
  CanonicalizeOptions,
} from './types.js';

export { canonicalize } from './canonicalize.js';
export { positionOf } from './position.js';
export { readGremlin } from './read.js';
export { toSourceSpan } from './sourceMap.js';

/** The flavor names, in a fixed order. */
export const FLAVOR_NAMES: readonly FlavorName[] = Object.freeze([
  'canonical',
  'groovy',
  'java',
  'python',
  'javascript',
  'dotnet',
  'go',
]);

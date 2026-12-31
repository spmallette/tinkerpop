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

import type { CstNode, GremlinTree, NodeKind, Token } from 'gremlin/language/flavor';

/** A callback per node kind, each typed by its kind. */
export type Visitors = { readonly [K in NodeKind]?: (node: Extract<CstNode, { kind: K }>) => void };

const isToken = (x: CstNode | Token): x is Token => !('kind' in x);

/** Visits every node of the tree in source order, a node before its children, calling the visitor of its kind. */
export function walk(tree: GremlinTree, visitors: Visitors): void {
  const visit = (node: CstNode): void => {
    (visitors[node.kind] as ((node: CstNode) => void) | undefined)?.(node);
    for (const child of node.children) if (!isToken(child)) visit(child);
  };
  visit(tree.root);
}

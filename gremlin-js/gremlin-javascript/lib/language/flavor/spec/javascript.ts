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

import type { FlavorSpec } from './index.js';

/** JavaScript and TypeScript with the anonymous steps, predicates and enums destructured. */
export const javascript: FlavorSpec = {
  name: 'javascript',
  comments: { line: '//', block: true },
  strings: ['single', 'double', 'template'],
  stringPrefixLetters: '',
  interpolation: 'template-placeholder',
  integerSuffixes: ['n'],
  unsignedIntegerSuffixes: [],
  floatSuffixes: [],
  unsuffixedDecimal: 'double',
  sugar: { property: 'none', method: false, index: false, range: false, slice: false, traversalOperators: false },
  closures: false,
  lambdaHeads: ['fat-arrow'],
  typeArguments: 'after-name',
  wrappers: { await: true, semicolon: true, parentheses: false },
  lineRule: 'none',
  literalWords: { true: 'true', false: 'false', null: 'null' },
  anonymousRoots: ['__'],
  bareStatics: true,
  spread: 'prefix-dots',
  hostTerminals: [],
  hostSourceMethods: [],
  deprecatedAliases: [],
  memberAliases: [],
  shadowedBareNames: [],
  classQualifier: null,
  classAliases: [],
};

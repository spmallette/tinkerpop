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
import { C_FAMILY_OPERATORS } from './operators.js';

/** Groovy, as the Gremlin Console reads it with its static imports. */
export const groovy: FlavorSpec = {
  name: 'groovy',
  comments: { line: '//', block: true },
  lineContinuation: false,
  extraPunctuation: ['?:'],
  operators: C_FAMILY_OPERATORS,
  operatorWords: [],
  notOperator: true,
  verbatimIdentifiers: false,
  nameNormalization: 'as-written',
  strings: ['single', 'double', 'triple-single', 'triple-double', 'slashy', 'dollar-slashy'],
  multilineStrings: false,
  adjacentStrings: false,
  stringPrefixLetters: '',
  interpolation: 'dollar',
  integerSuffixes: ['i', 'I', 'l', 'L', 'g', 'G'],
  unsignedIntegerSuffixes: [],
  floatSuffixes: ['f', 'F', 'd', 'D', 'g', 'G'],
  unsuffixedDecimal: 'bigdecimal',
  sugar: { property: 'any-link', method: true, index: true, range: true, slice: false, traversalOperators: true },
  closures: true,
  lambdaHeads: ['arrow', 'method-reference', 'method-pointer'],
  typeArguments: 'none',
  typeArgumentScan: true,
  newKeyword: true,
  initializer: 'none',
  casts: true,
  coercion: true,
  safeNavigation: true,
  bracketCollections: 'list-or-map',
  braceCollections: 'none',
  compositeLiterals: false,
  emptyQuery: false,
  hostCode: true,
  wrappers: { await: false, semicolon: true, parentheses: false },
  lineRule: 'before-call',
  literalWords: { true: 'true', false: 'false', null: 'null' },
  anonymousRoots: ['__'],
  bareStatics: true,
  spread: 'star',
  hostTerminals: ['fill', 'toStream', 'promise', 'forEachRemaining'],
  hostSourceMethods: ['withComputer', 'withRemote'],
  deprecatedAliases: [],
  memberAliases: [],
  bareLiteralConstructors: true,
  bareLiteralCalls: [],
  newCollections: [],
  newValues: ['BigDecimal'],
  bareStrategies: false,
  classLiteral: 'dot-class',
  shadowedBareNames: [],
  classQualifier: null,
  classAliases: [],
};

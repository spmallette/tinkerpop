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

/** Canonical Gremlin, as Gremlin.g4 reads it. */
export const canonical: FlavorSpec = {
  name: 'canonical',
  comments: { line: '//', block: false },
  lineContinuation: false,
  extraPunctuation: ['..'],
  operators: C_FAMILY_OPERATORS,
  operatorWords: [],
  notOperator: true,
  verbatimIdentifiers: false,
  nameNormalization: 'as-written',
  strings: ['single', 'double', 'char-suffix'],
  multilineStrings: true,
  adjacentStrings: false,
  stringPrefixLetters: '',
  interpolation: 'none',
  integerSuffixes: ['b', 'B', 's', 'S', 'n', 'N', 'i', 'I', 'l', 'L'],
  unsignedIntegerSuffixes: [],
  floatSuffixes: ['f', 'F', 'd', 'D', 'm', 'M'],
  unsuffixedDecimal: 'double',
  sugar: { property: 'none', method: false, index: false, range: false, slice: false, traversalOperators: false },
  closures: false,
  lambdaHeads: [],
  typeArguments: 'none',
  typeArgumentScan: false,
  newKeyword: true,
  initializer: 'none',
  casts: false,
  coercion: false,
  safeNavigation: false,
  bracketCollections: 'list-or-map',
  braceCollections: 'set',
  compositeLiterals: false,
  emptyQuery: true,
  hostCode: false,
  wrappers: { await: false, semicolon: false, parentheses: false },
  lineRule: 'none',
  literalWords: { true: 'true', false: 'false', null: 'null' },
  anonymousRoots: ['__'],
  bareStatics: true,
  spread: 'none',
  hostTerminals: [],
  hostSourceMethods: [],
  deprecatedAliases: [],
  memberAliases: [],
  bareLiteralConstructors: true,
  bareLiteralCalls: [],
  newCollections: [],
  newValues: [],
  bareStrategies: true,
  classLiteral: 'none',
  literals: {
    asWritten: true,
    integerSuffixRenames: {},
    floatSuffixRenames: {},
    leadingZero: 'octal',
    escapes: { multipleU: true, octal: 'all', joinLine: true },
    charLiteral: 'char',
    values: {
      NaN: { form: 'constant', text: 'NaN' },
      Infinity: { form: 'constant', text: 'Infinity' },
    },
    calls: {},
    news: {},
    numberCasts: {},
    coercions: {},
    composites: {},
    durationNegation: null,
    strategies: [],
  },
  shadowedBareNames: [],
  classQualifier: null,
  classAliases: [],
  sourceKeywords: [],
};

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

/** Java with the static imports of the Gremlin classes. */
export const java: FlavorSpec = {
  name: 'java',
  comments: { line: '//', block: true },
  lineContinuation: false,
  extraPunctuation: [],
  operators: C_FAMILY_OPERATORS,
  operatorWords: [],
  notOperator: true,
  verbatimIdentifiers: false,
  nameNormalization: 'as-written',
  strings: ['double', 'char', 'text-block'],
  multilineStrings: false,
  adjacentStrings: false,
  stringPrefixLetters: '',
  interpolation: 'none',
  integerSuffixes: ['l', 'L'],
  unsignedIntegerSuffixes: [],
  floatSuffixes: ['f', 'F', 'd', 'D'],
  unsuffixedDecimal: 'double',
  sugar: { property: 'none', method: false, index: false, range: false, slice: false, traversalOperators: false },
  closures: false,
  lambdaHeads: ['arrow', 'method-reference'],
  typeArguments: 'witness',
  typeArgumentScan: true,
  newKeyword: true,
  initializer: 'double-brace',
  casts: true,
  coercion: false,
  safeNavigation: false,
  bracketCollections: 'none',
  braceCollections: 'none',
  compositeLiterals: false,
  emptyQuery: false,
  hostCode: true,
  wrappers: { await: false, semicolon: true, parentheses: false },
  lineRule: 'none',
  literalWords: { true: 'true', false: 'false', null: 'null' },
  anonymousRoots: ['__'],
  bareStatics: true,
  spread: 'none',
  hostTerminals: ['fill', 'toStream', 'promise', 'forEachRemaining'],
  hostSourceMethods: ['withComputer', 'withRemote'],
  deprecatedAliases: [],
  memberAliases: [],
  bareLiteralConstructors: false,
  bareLiteralCalls: [],
  newCollections: ['ArrayList', 'HashSet', 'LinkedHashSet', 'HashMap', 'LinkedHashMap'],
  newValues: ['Byte', 'Short', 'Integer', 'Long', 'Float', 'Double', 'BigInteger', 'BigDecimal'],
  bareStrategies: false,
  classLiteral: 'dot-class',
  // JavaTranslateVisitor.ts
  literals: {
    asWritten: false,
    integerSuffixRenames: {},
    floatSuffixRenames: {},
    leadingZero: 'octal',
    escapes: { multipleU: true, octal: 'all', joinLine: false },
    charLiteral: 'char',
    values: {
      'Double.NaN': { form: 'constant', text: 'NaN' },
      'Double.POSITIVE_INFINITY': { form: 'constant', text: 'Infinity' },
      'Double.NEGATIVE_INFINITY': { form: 'constant', text: '-Infinity' },
    },
    calls: {
      'OffsetDateTime.parse': { form: 'datetime' },
      'UUID.fromString': { form: 'uuid' },
      'Duration.ofSeconds': { form: 'duration-seconds' },
      'ByteBuffer.wrap': { form: 'binary', via: 'Base64.getDecoder().decode' },
    },
    news: {
      Byte: { form: 'number', suffix: 'b' },
      Short: { form: 'number', suffix: 's' },
      Integer: { form: 'number', suffix: '' },
      Long: { form: 'number', suffix: 'l' },
      Float: { form: 'number', suffix: 'f' },
      Double: { form: 'number', suffix: 'd' },
      BigInteger: { form: 'number-string', suffix: 'n' },
      BigDecimal: { form: 'number-string', suffix: 'm' },
      ArrayList: { form: 'list' },
      HashSet: { form: 'set' },
      LinkedHashSet: { form: 'set' },
      HashMap: { form: 'map' },
      LinkedHashMap: { form: 'map' },
    },
    numberCasts: {},
    coercions: {},
    composites: {},
    durationNegation: 'negated',
    strategies: ['builder'],
  },
  shadowedBareNames: [],
  classQualifier: null,
  classAliases: [],
};

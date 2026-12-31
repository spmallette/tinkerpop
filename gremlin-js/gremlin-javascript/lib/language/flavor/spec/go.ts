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

/** Go with gremlin-go, which has no static imports: steps, predicates and enums are package members. */
export const go: FlavorSpec = {
  name: 'go',
  comments: { line: '//', block: true },
  lineContinuation: false,
  extraPunctuation: ['&^'],
  operators: C_FAMILY_OPERATORS,
  operatorWords: [],
  notOperator: true,
  verbatimIdentifiers: false,
  nameNormalization: 'as-written',
  strings: ['double', 'raw-backtick', 'char'],
  multilineStrings: false,
  adjacentStrings: false,
  stringPrefixLetters: '',
  interpolation: 'none',
  integerSuffixes: [],
  unsignedIntegerSuffixes: [],
  floatSuffixes: [],
  unsuffixedDecimal: 'double',
  sugar: { property: 'none', method: false, index: false, range: false, slice: false, traversalOperators: false },
  closures: false,
  lambdaHeads: [],
  typeArguments: 'none',
  typeArgumentScan: false,
  newKeyword: false,
  initializer: 'none',
  casts: false,
  coercion: false,
  safeNavigation: false,
  bracketCollections: 'none',
  braceCollections: 'none',
  compositeLiterals: true,
  emptyQuery: false,
  hostCode: true,
  wrappers: { await: false, semicolon: false, parentheses: false },
  lineRule: 'after-operand',
  literalWords: { true: 'true', false: 'false', null: 'nil' },
  // the second is the alias the gremlin-go documentation declares: var __ = gremlingo.T__
  anonymousRoots: ['gremlingo.T__', '__'],
  bareStatics: false,
  spread: 'suffix-dots',
  hostTerminals: ['GetResultSet'],
  hostSourceMethods: [],
  deprecatedAliases: [],
  memberAliases: [],
  bareLiteralConstructors: false,
  bareLiteralCalls: ['int8', 'int16', 'int32', 'int64', 'int', 'uint8', 'float32', 'float64'],
  newCollections: [],
  newValues: [],
  bareStrategies: false,
  classLiteral: 'none',
  // GoTranslateVisitor.ts
  literals: {
    asWritten: false,
    integerSuffixRenames: {},
    floatSuffixRenames: {},
    leadingZero: 'octal',
    escapes: { multipleU: false, octal: 'three', joinLine: false },
    charLiteral: 'code-point',
    values: {},
    calls: {
      int8: { form: 'number', suffix: 'b' },
      int16: { form: 'number', suffix: 's' },
      int32: { form: 'number', suffix: '' },
      int64: { form: 'number', suffix: 'l' },
      int: { form: 'number', suffix: '' },
      uint8: { form: 'number', suffix: 'b' },
      float32: { form: 'number', suffix: 'f' },
      float64: { form: 'number', suffix: 'd' },
      'gremlingo.ParseBigInt': { form: 'number-string', suffix: 'n' },
      'gremlingo.ParseBigDecimal': { form: 'number-string', suffix: 'm' },
      'math.NaN': { form: 'constant', text: 'NaN' },
      'math.Inf': { form: 'infinity-sign' },
      'time.Date': { form: 'go-date', zone: 'time.FixedZone', utc: 'time.UTC' },
      'uuid.MustParse': { form: 'uuid' },
      'gremlingo.Char': { form: 'char' },
      'time.Duration': { form: 'duration-nanoseconds' },
      'gremlingo.NewSimpleSet': { form: 'elements-set' },
    },
    news: {},
    numberCasts: {},
    coercions: {},
    composites: { 'gremlingo.ByteBuffer': { form: 'go-bytes', field: 'Data' } },
    durationNegation: null,
    strategies: ['package-call'],
  },
  shadowedBareNames: [],
  classQualifier: 'gremlingo',
  // gremlingo package variables named after a grammar class, which the gremlin-go documentation aliases by the
  // same name
  classAliases: [
    'Barrier',
    'Cardinality',
    'Column',
    'Direction',
    'Order',
    'Pick',
    'Pop',
    'Scope',
    'T',
    'DT',
    'GType',
    'Merge',
    'Operator',
    'P',
    'TextP',
    'WithOptions',
    'IO',
  ],
  // the Go specification's keywords
  sourceKeywords: [
    'break',
    'case',
    'chan',
    'const',
    'continue',
    'default',
    'defer',
    'else',
    'fallthrough',
    'for',
    'func',
    'go',
    'goto',
    'if',
    'import',
    'interface',
    'map',
    'package',
    'range',
    'return',
    'select',
    'struct',
    'switch',
    'type',
    'var',
  ],
};

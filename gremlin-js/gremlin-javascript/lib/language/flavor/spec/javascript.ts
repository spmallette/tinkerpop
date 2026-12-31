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

/** JavaScript and TypeScript with the anonymous steps, predicates and enums destructured. */
export const javascript: FlavorSpec = {
  name: 'javascript',
  comments: { line: '//', block: true },
  lineContinuation: false,
  extraPunctuation: [],
  operators: C_FAMILY_OPERATORS,
  operatorWords: [],
  notOperator: true,
  verbatimIdentifiers: false,
  nameNormalization: 'as-written',
  strings: ['single', 'double', 'template'],
  multilineStrings: false,
  adjacentStrings: false,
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
  typeArgumentScan: true,
  newKeyword: true,
  initializer: 'none',
  casts: false,
  coercion: false,
  safeNavigation: true,
  bracketCollections: 'list',
  braceCollections: 'object',
  compositeLiterals: false,
  emptyQuery: false,
  hostCode: true,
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
  bareLiteralConstructors: false,
  bareLiteralCalls: [],
  newCollections: ['Map', 'Set'],
  newValues: ['Date'],
  bareStrategies: false,
  classLiteral: 'none',
  // JavascriptTranslateVisitor.ts
  literals: {
    asWritten: false,
    integerSuffixRenames: {},
    floatSuffixRenames: {},
    leadingZero: 'octal',
    escapes: { multipleU: false, octal: 'all', joinLine: false },
    charLiteral: 'char',
    values: {
      'Number.NaN': { form: 'constant', text: 'NaN' },
      'Number.POSITIVE_INFINITY': { form: 'constant', text: 'Infinity' },
      'Number.NEGATIVE_INFINITY': { form: 'constant', text: '-Infinity' },
    },
    calls: {
      'uuid.parse': { form: 'uuid' },
      'Buffer.from': { form: 'binary', extra: ['base64'] },
    },
    news: {
      Date: { form: 'datetime' },
      Map: { form: 'map-of-pairs' },
      Set: { form: 'set-of-list' },
    },
    numberCasts: {},
    coercions: {},
    composites: {},
    durationNegation: null,
    strategies: [],
  },
  shadowedBareNames: [],
  classQualifier: null,
  classAliases: [],
  // ECMAScript's reserved words in module code
  sourceKeywords: [
    'await',
    'break',
    'case',
    'catch',
    'class',
    'const',
    'continue',
    'debugger',
    'default',
    'delete',
    'do',
    'else',
    'enum',
    'export',
    'extends',
    'false',
    'finally',
    'for',
    'function',
    'if',
    'implements',
    'import',
    'in',
    'instanceof',
    'interface',
    'let',
    'new',
    'null',
    'package',
    'private',
    'protected',
    'public',
    'return',
    'static',
    'super',
    'switch',
    'this',
    'throw',
    'true',
    'try',
    'typeof',
    'var',
    'void',
    'while',
    'with',
    'yield',
  ],
};

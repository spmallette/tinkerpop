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

/** C# with `using static` of the Gremlin classes. */
export const dotnet: FlavorSpec = {
  name: 'dotnet',
  comments: { line: '//', block: true },
  lineContinuation: false,
  extraPunctuation: [],
  operators: C_FAMILY_OPERATORS,
  operatorWords: [],
  notOperator: true,
  verbatimIdentifiers: true,
  nameNormalization: 'as-written',
  strings: ['double', 'verbatim', 'interpolated', 'interpolated-verbatim', 'raw', 'interpolated-raw', 'char'],
  multilineStrings: false,
  adjacentStrings: false,
  stringPrefixLetters: '',
  interpolation: 'dollar-prefix',
  integerSuffixes: ['l', 'L'],
  unsignedIntegerSuffixes: ['u', 'U', 'ul', 'uL', 'Ul', 'UL', 'lu', 'lU', 'Lu', 'LU'],
  floatSuffixes: ['f', 'F', 'd', 'D', 'm', 'M'],
  unsuffixedDecimal: 'double',
  sugar: { property: 'none', method: false, index: false, range: false, slice: false, traversalOperators: false },
  closures: false,
  lambdaHeads: ['fat-arrow'],
  typeArguments: 'after-name',
  typeArgumentScan: true,
  newKeyword: true,
  initializer: 'braces',
  casts: true,
  coercion: false,
  safeNavigation: true,
  bracketCollections: 'none',
  braceCollections: 'none',
  compositeLiterals: false,
  emptyQuery: false,
  hostCode: true,
  wrappers: { await: true, semicolon: true, parentheses: false },
  lineRule: 'none',
  literalWords: { true: 'true', false: 'false', null: 'null' },
  anonymousRoots: ['__'],
  bareStatics: true,
  spread: 'none',
  hostTerminals: ['IterateAsync', 'Promise', 'NextTraverser'],
  hostSourceMethods: [],
  deprecatedAliases: [],
  memberAliases: [],
  bareLiteralConstructors: false,
  bareLiteralCalls: [],
  newCollections: ['List', 'HashSet', 'Dictionary'],
  newValues: [],
  bareStrategies: false,
  classLiteral: 'typeof',
  // DotNetTranslateVisitor.ts
  literals: {
    asWritten: false,
    integerSuffixRenames: {},
    floatSuffixRenames: {},
    leadingZero: 'decimal',
    escapes: { multipleU: false, octal: 'zero', joinLine: false },
    charLiteral: 'char',
    values: {
      'Double.NaN': { form: 'constant', text: 'NaN' },
      'Double.PositiveInfinity': { form: 'constant', text: 'Infinity' },
      'Double.NegativeInfinity': { form: 'constant', text: '-Infinity' },
    },
    calls: {
      'BigInteger.Parse': { form: 'number-string', suffix: 'n' },
      'DateTimeOffset.Parse': { form: 'datetime' },
      'Guid.Parse': { form: 'uuid' },
      'TimeSpan.FromTicks': { form: 'duration-ticks' },
      'Convert.FromBase64String': { form: 'binary' },
    },
    news: {
      List: { form: 'list' },
      HashSet: { form: 'set' },
      Dictionary: { form: 'map' },
    },
    numberCasts: { sbyte: 'b', byte: 'b', short: 's', int: '', long: 'l', float: 'f', double: 'd', decimal: 'm' },
    coercions: {},
    composites: {},
    durationNegation: 'Negate',
    strategies: [],
  },
  shadowedBareNames: [],
  classQualifier: null,
  classAliases: [],
};

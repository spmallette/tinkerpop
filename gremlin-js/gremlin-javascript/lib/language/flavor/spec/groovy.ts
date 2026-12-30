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

/** Groovy, as the Gremlin Console reads it with its static imports. */
export const groovy: FlavorSpec = {
  name: 'groovy',
  comments: { line: '//', block: true },
  strings: ['single', 'double', 'triple-single', 'triple-double', 'slashy', 'dollar-slashy'],
  stringPrefixLetters: '',
  interpolation: 'dollar',
  integerSuffixes: ['i', 'I', 'l', 'L', 'g', 'G'],
  unsignedIntegerSuffixes: [],
  floatSuffixes: ['f', 'F', 'd', 'D', 'g', 'G'],
  unsuffixedDecimal: 'bigdecimal',
  sugar: { property: 'groovy', method: true, index: true, range: true, slice: false, traversalOperators: true },
  closures: true,
  lambdaHeads: ['arrow', 'method-reference', 'method-pointer'],
  typeArguments: 'none',
  wrappers: { await: false, semicolon: true, parentheses: false },
  lineRule: 'groovy',
  literalWords: { true: 'true', false: 'false', null: 'null' },
  anonymousRoots: ['__'],
  bareStatics: true,
  spread: 'star',
  hostTerminals: ['fill', 'toStream', 'promise', 'forEachRemaining'],
  hostSourceMethods: ['withComputer', 'withRemote'],
  deprecatedAliases: [],
  memberAliases: [],
  shadowedBareNames: [],
  classQualifier: null,
  classAliases: [],
};

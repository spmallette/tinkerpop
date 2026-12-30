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

import assert from 'assert';
import { toFlavor } from '../../../lib/language/flavor/spelling.js';

// Each pair is [symbol as the translator passes it, spelling in the translations.json corpus].
const PYTHON = [
  ['hasLabel', 'has_label'],
  ['valueMap', 'value_map'],
  ['as', 'as_'],
  ['in', 'in_'],
  ['from', 'from_'],
  ['with', 'with_'],
  ['is', 'is_'],
  ['not', 'not_'],
  ['and', 'and_'],
  ['sum', 'sum_'],
  ['outE', 'out_e'],
  ['groupCount', 'group_count'],
  ['sideEffect', 'side_effect'],
  ['addV', 'add_v'],
  ['asNumber', 'as_number'],
  ['id', 'id_'],
  ['all', 'all_'],
  ['BIGDECIMAL', 'BIGDECIMAL'],
  ['startingWith', 'starting_with'],
  ['typeOf', 'type_of'],
];

const JAVASCRIPT = [
  ['from', 'from_'],
  ['in', 'in_'],
  ['with', 'with_'],
  ['bigdecimal', 'bigDecimal'],
  ['bigint', 'bigInt'],
  ['hasLabel', 'hasLabel'],
  ['valueMap', 'valueMap'],
  ['as', 'as'],
  ['is', 'is'],
  ['not', 'not'],
  ['and', 'and'],
  ['sum', 'sum'],
  ['outE', 'outE'],
  ['groupCount', 'groupCount'],
  ['sideEffect', 'sideEffect'],
  ['addV', 'addV'],
  ['asNumber', 'asNumber'],
  ['id', 'id'],
  ['all', 'all'],
  ['startingWith', 'startingWith'],
];

// Go and .NET entries may name the grammar context the translator passes: [symbol, spelling, rule].
const GO = [
  ['hasLabel', 'HasLabel'],
  ['as', 'As'],
  ['in', 'In'],
  ['from', 'From'],
  ['with', 'With'],
  ['is', 'Is'],
  ['not', 'Not'],
  ['and', 'And'],
  ['outE', 'OutE'],
  ['groupCount', 'GroupCount'],
  ['sideEffect', 'SideEffect'],
  ['addV', 'AddV'],
  ['range', 'Range'],
  ['__', 'gremlingo.T__'],
  ['WithOptions', 'gremlingo.WithOptions'],
  ['OUT', 'Out', 'enum-member'],
  ['IN', 'In', 'enum-member'],
  ['desc', 'Desc', 'enum-member'],
  ['onCreate', 'OnCreate', 'enum-member'],
  ['gt', 'Gt', 'predicate'],
  ['startingWith', 'StartingWith', 'predicate'],
  ['BIGDECIMAL', 'BigDecimal', 'gtype'],
  ['UUID', 'UUID', 'gtype'],
  ['DATETIME', 'DateTime', 'gtype'],
  ['VPROPERTY', 'VProperty', 'gtype'],
];

const DOTNET = [
  ['hasLabel', 'HasLabel', 'step'],
  ['as', 'As', 'step'],
  ['in', 'In', 'step'],
  ['from', 'From', 'step'],
  ['with', 'With', 'step'],
  ['is', 'Is', 'step'],
  ['not', 'Not', 'step'],
  ['and', 'And', 'step'],
  ['outE', 'OutE', 'step'],
  ['groupCount', 'GroupCount', 'step'],
  ['sideEffect', 'SideEffect', 'step'],
  ['addV', 'AddV', 'step'],
  ['valueMap', 'ValueMap', 'step'],
  ['OUT', 'Out', 'enum-member'],
  ['IN', 'In', 'enum-member'],
  ['id', 'Id', 'enum-member'],
  ['desc', 'Desc', 'enum-member'],
  ['local', 'Local', 'enum-member'],
  ['onCreate', 'OnCreate', 'enum-member'],
  ['gt', 'Gt', 'predicate'],
  ['startingWith', 'StartingWith', 'predicate'],
  ['BIGDECIMAL', 'BigDecimal', 'gtype'],
  ['UUID', 'UUID', 'gtype'],
  ['DATETIME', 'DateTime', 'gtype'],
  ['VPROPERTY', 'VProperty', 'gtype'],
];

describe('toFlavor', function () {
  for (const [flavor, pairs] of [
    ['python', PYTHON],
    ['javascript', JAVASCRIPT],
    ['go', GO],
    ['dotnet', DOTNET],
  ]) {
    describe(flavor, function () {
      for (const [symbol, expected, rule] of pairs) {
        it(`spells ${symbol} as ${expected}${rule ? ` (${rule})` : ''}`, function () {
          assert.strictEqual(toFlavor(flavor, symbol, rule), expected);
        });
      }
    });
  }

  describe('go terminal next', function () {
    it('spells next() as Next', function () {
      assert.strictEqual(toFlavor('go', 'next', 'terminal', 0), 'Next');
    });

    it('spells next(n) as NextN', function () {
      assert.strictEqual(toFlavor('go', 'next', 'terminal', 1), 'NextN');
    });
  });

  for (const flavor of ['canonical', 'groovy', 'java']) {
    it(`keeps every name unchanged in ${flavor}`, function () {
      for (const [symbol] of PYTHON.concat(JAVASCRIPT)) {
        assert.strictEqual(toFlavor(flavor, symbol), symbol);
      }
    });
  }
});

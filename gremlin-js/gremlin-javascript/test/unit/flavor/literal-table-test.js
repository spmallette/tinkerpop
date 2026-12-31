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

import assert from 'assert';
import { FLAVOR_NAMES, canonicalize, readGremlin } from '../../../lib/language/flavor/index.js';
import { FLAVOR_SPECS } from '../../../lib/language/flavor/spec/index.js';
import { GremlinTranslator } from '../../../lib/language/translator/GremlinTranslator.js';
import { TranslatorException } from '../../../lib/language/translator/TranslatorException.js';

/** One query per literal form of the grammar. */
const FORMS = [
  'g.inject(Binary("AQID"))',
  'g.inject(Duration(9000, 0))',
  'g.inject(Duration(9000, 500, false))',
  'g.inject(datetime("2023-08-08T00:00:00Z"))',
  'g.inject(UUID("f47af10b-58cc-4372-a567-0f02b2f3d479"))',
  'g.inject("a"c)',
  'g.inject(1b)',
  'g.inject(1s)',
  'g.inject(1i)',
  'g.inject(1l)',
  'g.inject(1n)',
  'g.inject(1)',
  'g.inject(1.5f)',
  'g.inject(1.5d)',
  'g.inject(1.5m)',
  'g.inject(1.5)',
  'g.inject(NaN)',
  'g.inject(Infinity)',
  'g.inject(-Infinity)',
  'g.inject([])',
  'g.inject([1, 2])',
  'g.inject({})',
  'g.inject({1, 2})',
  'g.inject([:])',
  'g.inject(["a": 1, "b": 2])',
  'g.withStrategies(ReadOnlyStrategy).V()',
  'g.withStrategies(new SubgraphStrategy(vertices: __.hasLabel("person"))).V()',
  'g.withStrategies(new OptionsStrategy(a: 1)).V()',
  'g.withStrategies(new PartitionStrategy(partitionKey: "p", writePartition: "a", readPartitions: ["a"])).V()',
  'g.withoutStrategies(ReadOnlyStrategy).V()',
];

/**
 * Where a translator writes a host form that holds less than the literal (Python has no byte, short or float type,
 * JavaScript writes every number as a number, Groovy reads an unsuffixed decimal as a BigDecimal, and the .NET and
 * Go translators write PartitionStrategy's readPartitions as a set), what its output reads back as.
 */
const TRANSLATOR_LOSSES = {
  'g.inject(1b)': { python: 'g.inject(1)', javascript: 'g.inject(1)' },
  'g.inject(1s)': { python: 'g.inject(1)', javascript: 'g.inject(1)' },
  'g.inject(1l)': { javascript: 'g.inject(1)' },
  'g.inject(1n)': { javascript: 'g.inject(1)' },
  'g.inject(1.5f)': { python: 'g.inject(1.5)', javascript: 'g.inject(1.5)' },
  'g.inject(1.5m)': { javascript: 'g.inject(1.5)' },
  'g.inject(1.5)': { groovy: 'g.inject(1.5m)' },
  'g.withStrategies(new PartitionStrategy(partitionKey: "p", writePartition: "a", readPartitions: ["a"])).V()': {
    dotnet:
      'g.withStrategies(new PartitionStrategy(partitionKey: "p", writePartition: "a", readPartitions: {"a"})).V()',
    go: 'g.withStrategies(new PartitionStrategy(partitionKey: "p", writePartition: "a", readPartitions: {"a"})).V()',
  },
};

/** Literal table rows that no translator writes, each with its flavor and the canonical text it reads as. */
const HAND_WRITTEN = [
  ['java', 'g.inject(new Integer(5))', 'g.inject(5)'],
  ['go', 'g.Inject(int(5))', 'g.inject(5)'],
  ['python', 'g.inject(short(5))', 'g.inject(5s)'],
  ['go', 'g.Inject(time.Date(2023, 8, 8, 0, 0, 0, 0, time.UTC))', 'g.inject(datetime("2023-08-08T00:00:00Z"))'],
];

const TRANSLATORS = {
  groovy: 'GROOVY',
  java: 'JAVA',
  python: 'PYTHON',
  javascript: 'JAVASCRIPT',
  dotnet: 'DOTNET',
  go: 'GO',
};

/** A flavor's duration precision in nanoseconds: Python keeps microseconds, C# 100 ns ticks. */
const DURATION_PRECISION = { python: 1000, dotnet: 100 };

/**
 * A canonical text with the differences that do not change its meaning taken out: number suffixes that name the
 * type the number has without one (`1i`, `1.5d`), the space after a comma or colon, a datetime by its instant, a
 * duration at the flavor's precision.
 */
function normalize(text, flavor) {
  const precision = BigInt(DURATION_PRECISION[flavor] ?? 1);
  return text
    .replace(/,\s*/g, ',')
    .replace(/:\s*/g, ':')
    .replace(/(^|[^\w.])(\d+)i\b/g, '$1$2')
    .replace(/(\d+\.\d+)d\b/g, '$1')
    .replace(/datetime\("([^"]*)"\)/g, (_, d) => `datetime(${new Date(d).getTime()})`)
    .replace(/Duration\((\d+),(\d+)(,false)?\)/g, (_, s, n, negative) => {
      return `Duration(${s},${(BigInt(n) / precision) * precision}${negative ?? ''})`;
    });
}

function translate(query, flavor) {
  try {
    return GremlinTranslator.translate(query, 'g', TRANSLATORS[flavor]).getTranslated();
  } catch (e) {
    if (e instanceof TranslatorException) return undefined;
    throw e;
  }
}

function readBack(text, flavor) {
  const result = readGremlin(text, flavor);
  assert.ok(result.ok, result.ok ? '' : `${flavor} ${text}: ${result.error.code}: ${result.error.message}`);
  return canonicalize(result.tree);
}

describe('canonicalize reads every translator literal form', function () {
  for (const query of FORMS) {
    describe(query, function () {
      FLAVOR_NAMES.forEach((flavor) => {
        // canonical Gremlin is its own literal form; its translator is not, as it quotes keyword configuration keys
        const written = flavor === 'canonical' ? query : translate(query, flavor);
        if (written === undefined) return; // the flavor's translator has no form for this literal
        it(`in ${flavor}: ${written}`, function () {
          const result = readBack(written, flavor);
          assert.deepStrictEqual(result.unchecked, [], `${flavor} ${written} gives ${result.text}`);
          const expected = TRANSLATOR_LOSSES[query]?.[flavor] ?? query;
          assert.strictEqual(normalize(result.text, flavor), normalize(expected, flavor), `from ${written}`);
        });
      });
    });
  }

  for (const [flavor, query, expected] of HAND_WRITTEN) {
    it(`in ${flavor}: ${query}`, function () {
      const result = readBack(query, flavor);
      assert.deepStrictEqual(result.unchecked, []);
      assert.strictEqual(result.text, expected);
    });
  }

  it('has a literal table entry for every host call and constructor the reader reads as a literal', function () {
    for (const spec of Object.values(FLAVOR_SPECS)) {
      for (const name of spec.bareLiteralCalls) {
        assert.ok(spec.literals.calls[name] !== undefined, `${spec.name} ${name}(..)`);
      }
      for (const name of [...spec.newCollections, ...spec.newValues]) {
        assert.ok(spec.literals.news[name] !== undefined, `${spec.name} new ${name}(..)`);
      }
    }
  });
});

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
import { canonicalize, readGremlin } from '../../../lib/language/flavor/index.js';

function canonical(query, flavor, sourceName) {
  const result = readGremlin(query, flavor, sourceName !== undefined ? { sourceName } : undefined);
  assert.ok(result.ok, result.ok ? '' : `${result.error.code}: ${result.error.message}`);
  return canonicalize(result.tree);
}

/** Asserts the canonical text and the reasons of the unchecked spans, in order. */
function expectCanonical(query, flavor, text, reasons = [], sourceName) {
  const result = canonical(query, flavor, sourceName);
  assert.strictEqual(result.text, text, `${flavor} ${query}`);
  assert.deepStrictEqual(
    result.unchecked.map((u) => u.reason),
    reasons,
    `${flavor} ${query}`,
  );
  return result;
}

const HAS = { groovy: 'has', java: 'has', python: 'has', javascript: 'has', dotnet: 'Has', go: 'Has' };

/**
 * One string per row of the accepted escapes, per flavor: the string as the flavor writes it and the content it is
 * copied as, or the reason it is not.
 */
const ESCAPES = {
  groovy: [
    ['"a\\nb"', 'a\\nb'],
    ['"\\u0041"', '\\u0041'],
    ['"\\uu0041"', 'string-escape'],
    ['"\\101"', '\\101'],
    ['"\\7"', '\\7'],
    ['"a\\\nb"', 'string-escape'],
    ['"a\\$b"', 'string-escape'],
  ],
  java: [
    ['"a\\nb"', 'a\\nb'],
    ['"\\u0041"', '\\u0041'],
    ['"\\uu0041"', '\\uu0041'],
    ['"\\101"', '\\101'],
    ['"\\7"', '\\7'],
    ['"a\\\nb"', 'string-escape'],
  ],
  python: [
    ['"a\\nb"', 'a\\nb'],
    ['"\\u0041"', '\\u0041'],
    ['"\\uu0041"', 'string-escape'],
    ['"\\101"', '\\101'],
    ['"\\7"', '\\7'],
    ['"\\477"', 'string-escape'],
    ['"a\\\nb"', 'string-escape'],
    ['"\\x41"', 'string-escape'],
  ],
  javascript: [
    ['"a\\nb"', 'a\\nb'],
    ['"\\u0041"', '\\u0041'],
    ['"\\uu0041"', 'string-escape'],
    ['"\\101"', '\\101'],
    ['"\\7"', '\\7'],
    ['"a\\\nb"', 'string-escape'],
    ['`a\\nb`', 'string-escape'],
    ['`ab`', 'ab'],
  ],
  dotnet: [
    ['"a\\nb"', 'a\\nb'],
    ['"\\u0041"', '\\u0041'],
    ['"\\uu0041"', 'string-escape'],
    ['"\\0"', '\\0'],
    ['"\\101"', 'string-escape'],
    ['"\\7"', 'string-escape'],
    ['"a\\\nb"', 'string-escape'],
  ],
  go: [
    ['"a\\nb"', 'a\\nb'],
    ['"\\u0041"', '\\u0041'],
    ['"\\uu0041"', 'string-escape'],
    ['"\\101"', '\\101'],
    ['"\\7"', 'string-escape'],
    ['"a\\\nb"', 'string-escape'],
  ],
};

/** String forms other than the ordinary quoted string, per flavor. */
const STRING_FORMS = [
  ['groovy', "'a\"b'", 'a\\"b'],
  ['groovy', '"""a"""', 'a'],
  ['groovy', "'''a\nb'''", 'string-form'],
  ['groovy', '/a/', 'a'],
  ['groovy', '/a\\/b/', 'string-form'],
  ['groovy', '$/a/$', 'a'],
  ['java', '"""\n  a"""', 'string-form'],
  ['python', "'a\"b'", 'a\\"b'],
  ['python', "u'a'", 'a'],
  ['python', "r'a'", 'a'],
  ['python', "r'a\\n'", 'string-form'],
  ['python', "'''a'''", 'a'],
  ['python', "b'abc'", 'string-form'],
  ['python', "rb'abc'", 'string-form'],
  ['python', "'a' 'b'", 'string-form'],
  ['dotnet', '@"a""b"', 'a\\"b'],
  ['dotnet', '@"a\\b"', 'string-form'],
  ['dotnet', '"""a"""', 'a'],
  ['go', '`a`', 'a'],
  ['go', '`a\nb`', 'string-form'],
];

const INTERPOLATED = [
  ['groovy', '"a$x"'],
  ['python', 'f"a"'],
  ['javascript', '`a${x}`'],
  ['dotnet', '$"a"'],
];

/** Literal table rows: the host form inside inject() or Inject(), and the canonical literal it reads as. */
const LITERALS = {
  groovy: [
    ['(byte)1', '1b'],
    ['(short) 1', '1s'],
    ['1g', '1n'],
    ['1G', '1n'],
    ['1i', '1i'],
    ['1L', '1l'],
    ['1.5', '1.5m'],
    ['new BigDecimal(5L)', '5m'],
    ['1.5f', '1.5f'],
    ['1.5d', '1.5d'],
    ['1.5g', '1.5m'],
    ['Double.NaN', 'NaN'],
    ['Double.POSITIVE_INFINITY', 'Infinity'],
    ['Double.NEGATIVE_INFINITY', '-Infinity'],
    ['NaN', 'NaN'],
    ['Infinity', 'Infinity'],
    ['-Infinity', '-Infinity'],
    ['datetime("2023-08-08T00:00:00Z")', 'datetime("2023-08-08T00:00:00Z")'],
    ['UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")', 'UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")'],
    ['UUID.fromString("f47af10b-58cc-4372-a567-0f02b2f3d479")', 'UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")'],
    ["'a' as char", '"a"c'],
    ['Duration.ofSeconds(9000, 500)', 'Duration(9000, 500)'],
    ['Duration.ofSeconds(9000, 500).negated()', 'Duration(9000, 500, false)'],
    ['ByteBuffer.wrap(Base64.getDecoder().decode("AQID"))', 'Binary("AQID")'],
    ['null as Map', 'null'],
    ['[1, 2] as Set', '{1, 2}'],
    ['[1, 2]', '[1, 2]'],
    ['[a: 1, "b": 2]', '[a: 1, "b": 2]'],
    ['[(T.id): 1]', '[(T.id): 1]'],
    ['[:]', '[:]'],
    ['(String) null', 'null'],
  ],
  java: [
    ['new Byte(1)', '1b'],
    ['new Short(1)', '1s'],
    ['1l', '1l'],
    ['1L', '1l'],
    ['new BigInteger("1")', '1n'],
    ['new Integer(5)', '5'],
    ['new Long(5)', '5l'],
    ['new Float(1.5)', '1.5f'],
    ['new Double(1.5)', '1.5d'],
    ['1.5F', '1.5f'],
    ['1.5D', '1.5d'],
    ['new BigDecimal("1.5")', '1.5m'],
    ['1.5', '1.5'],
    ['1_000', '1000'],
    ['0x1F', '0x1F'],
    ['Double.NaN', 'NaN'],
    ['Double.POSITIVE_INFINITY', 'Infinity'],
    ['Double.NEGATIVE_INFINITY', '-Infinity'],
    ['OffsetDateTime.parse("2023-08-08T00:00Z")', 'datetime("2023-08-08T00:00Z")'],
    ['UUID.fromString("f47af10b-58cc-4372-a567-0f02b2f3d479")', 'UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")'],
    ["'a'", '"a"c'],
    ["'\"'", '"\\""c'],
    ["'\\''", '"\\\'"c'],
    ['Duration.ofSeconds(9000, 500)', 'Duration(9000, 500)'],
    ['Duration.ofSeconds(9000, 500).negated()', 'Duration(9000, 500, false)'],
    ['ByteBuffer.wrap(Base64.getDecoder().decode("AQID"))', 'Binary("AQID")'],
    ['new ArrayList<Object>() {{ add(1); add(2); }}', '[1, 2]'],
    ['new HashSet<Object>() {{ add(1); }}', '{1}'],
    ['new LinkedHashSet<Object>() {{ }}', '{}'],
    ['new LinkedHashMap<Object, Object>() {{ put("a", 1); put("b", 2); }}', '["a": 1, "b": 2]'],
    ['new HashMap<Object, Object>() {{ }}', '[:]'],
    ['(Object) null', 'null'],
  ],
  python: [
    ['long(1)', '1l'],
    ['bigint(1)', '1n'],
    ['bigdecimal(1.5)', '1.5m'],
    ['short(5)', '5s'],
    ['SingleByte(1)', '1b'],
    ['1.5', '1.5'],
    ['0o17', '15'],
    ["float('nan')", 'NaN'],
    ["float('inf')", 'Infinity'],
    ["float('-inf')", '-Infinity'],
    ["datetime.datetime.fromisoformat('2023-08-08T00:00+00:00')", 'datetime("2023-08-08T00:00+00:00")'],
    ["uuid.UUID('f47af10b-58cc-4372-a567-0f02b2f3d479')", 'UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")'],
    ["SingleChar('a')", '"a"c'],
    ['timedelta(seconds=9000)', 'Duration(9000, 0)'],
    ['timedelta(seconds=9000,microseconds=5)', 'Duration(9000, 5000)'],
    ['timedelta(seconds=-9000,microseconds=-5)', 'Duration(9000, 5000, false)'],
    ["base64.b64decode('AQID')", 'Binary("AQID")'],
    ['set()', '{}'],
    ['{1, 2}', '{1, 2}'],
    ['[1, 2]', '[1, 2]'],
    ['{}', '[:]'],
    ["{ 'a': 1, T.id_: 2 }", '["a": 1, T.id: 2]'],
    ['True', 'true'],
    ['False', 'false'],
    ['None', 'null'],
  ],
  javascript: [
    ['1', '1'],
    ['1.5', '1.5'],
    ['1n', '1n'],
    ['Number.NaN', 'NaN'],
    ['Number.POSITIVE_INFINITY', 'Infinity'],
    ['Number.NEGATIVE_INFINITY', '-Infinity'],
    ["new Date('2023-08-08T00:00Z')", 'datetime("2023-08-08T00:00Z")'],
    ["uuid.parse('f47af10b-58cc-4372-a567-0f02b2f3d479')", 'UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")'],
    ["Buffer.from('AQID','base64')", 'Binary("AQID")'],
    ["Buffer.from('AQID', 'base64')", 'Binary("AQID")'],
    ['new Map([["a", 1], ["b", 2]])', '["a": 1, "b": 2]'],
    ['new Map([])', '[:]'],
    ['new Set([1, 2])', '{1, 2}'],
    ['[1, 2]', '[1, 2]'],
  ],
  dotnet: [
    ['(sbyte) 1', '1b'],
    ['(short) 1', '1s'],
    ['1l', '1l'],
    ['1L', '1l'],
    ['BigInteger.Parse("1")', '1n'],
    ['1.5f', '1.5f'],
    ['1.5d', '1.5d'],
    ['(decimal) 1.5', '1.5m'],
    ['(byte) 1', '1b'],
    ['(int) 1', '1'],
    ['(long) 1', '1l'],
    ['(float) 1', '1f'],
    ['(double) 1', '1d'],
    ['Double.NaN', 'NaN'],
    ['Double.PositiveInfinity', 'Infinity'],
    ['Double.NegativeInfinity', '-Infinity'],
    ['DateTimeOffset.Parse("2023-08-08T00:00Z")', 'datetime("2023-08-08T00:00Z")'],
    ['Guid.Parse("f47af10b-58cc-4372-a567-0f02b2f3d479")', 'UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")'],
    ["'a'", '"a"c'],
    ["'\\u00E9'", '"\\u00E9"c'],
    ['TimeSpan.FromTicks(90000000005L)', 'Duration(9000, 500)'],
    ['TimeSpan.FromTicks(90000000005L).Negate()', 'Duration(9000, 500, false)'],
    ['Convert.FromBase64String("AQID")', 'Binary("AQID")'],
    ['new List<object> { 1, 2 }', '[1, 2]'],
    ['new HashSet<string> { "a" }', '{"a"}'],
    ['new Dictionary<object, object> {{ "a", 1 }, { "b", 2 }}', '["a": 1, "b": 2]'],
    ['new Dictionary<object, object> {}', '[:]'],
    ['(IDictionary<object, object>) null', 'null'],
    ['(long) x', 'x'],
  ],
  go: [
    ['int8(1)', '1b'],
    ['int16(1)', '1s'],
    ['int32(1)', '1'],
    ['int64(1)', '1l'],
    ['int(5)', '5'],
    ['uint8(1)', '1b'],
    ['float32(1.5)', '1.5f'],
    ['float64(1.5)', '1.5d'],
    ['gremlingo.ParseBigInt("1")', '1n'],
    ['gremlingo.ParseBigDecimal("1.5")', '1.5m'],
    ['math.NaN()', 'NaN'],
    ['math.Inf(1)', 'Infinity'],
    ['math.Inf(-1)', '-Infinity'],
    ['time.Date(2023, 8, 8, 1, 2, 3, 500000000, time.FixedZone("UTC+00:00", 0))', 'datetime("2023-08-08T01:02:03.5Z")'],
    ['time.Date(2023, 8, 8, 0, 0, 0, 0, time.UTC)', 'datetime("2023-08-08T00:00:00Z")'],
    ['time.Date(2023, 8, 8, 0, 0, 0, 0, time.FixedZone("x", -18000))', 'datetime("2023-08-08T00:00:00-05:00")'],
    ['uuid.MustParse("f47af10b-58cc-4372-a567-0f02b2f3d479")', 'UUID("f47af10b-58cc-4372-a567-0f02b2f3d479")'],
    ["gremlingo.Char('a')", '"a"c'],
    ['gremlingo.Char(0o351)', '"\\u00E9"c'],
    ['time.Duration(9000000000500)', 'Duration(9000, 500)'],
    ['time.Duration(-9000000000500)', 'Duration(9000, 500, false)'],
    ['gremlingo.ByteBuffer{Data: []byte{1,2,3}}', 'Binary("AQID")'],
    ['gremlingo.ByteBuffer{Data: []byte{1,2,3,4}}', 'Binary("AQIDBA==")'],
    ['gremlingo.NewSimpleSet(1, 2)', '{1, 2}'],
    ['[]interface{}{1, 2}', '[1, 2]'],
    ['[]string{"a"}', '["a"]'],
    ['map[interface{}]interface{}{"a": 1 }', '["a": 1]'],
    ['map[interface{}]interface{}{ }', '[:]'],
    ["'a'", '97'],
    ['nil', 'null'],
  ],
};

/** Host forms that stay unchecked: the query and its reason. */
const UNCHECKED = [
  ['java', 'g.inject(UUID.randomUUID())', 'host-expression'],
  ['groovy', 'g.inject(Geometry.fromWkt("POINT(1 2)"))', 'host-expression'],
  ['python', 'g.inject(uuid.uuid4())', 'host-expression'],
  ['javascript', 'g.inject(uuid.v4())', 'host-expression'],
  ['dotnet', 'g.Inject(Guid.NewGuid())', 'host-expression'],
  ['go', 'g.Inject(uuid.New())', 'host-expression'],
  ['java', 'g.inject(1b)', 'host-expression'],
  ['dotnet', 'g.Inject(1u)', 'unsigned-number'],
  ['dotnet', 'g.Inject(1UL)', 'unsigned-number'],
  ['javascript', 'g.inject({a: 1})', 'host-expression'],
  ['python', "g.inject(float('x'))", 'host-expression'],
  ['go', 'g.Inject(gremlingo.ByteBuffer{Data: []byte{256}})', 'host-expression'],
  ['python', 'g.inject(timedelta(seconds=1,microseconds=-1))', 'host-expression'],
];

describe('canonicalize', function () {
  describe('escapes', function () {
    for (const [flavor, strings] of Object.entries(ESCAPES)) {
      for (const [literal, expected] of strings) {
        const query = `g.V().${HAS[flavor]}("name", ${literal})`;
        if (expected === 'string-escape') {
          it(`keeps the ${flavor} string ${JSON.stringify(literal)} unchecked`, function () {
            const result = expectCanonical(query, flavor, 'g.V().identity()', ['string-escape']);
            const start = query.indexOf(literal);
            assert.deepStrictEqual(result.unchecked[0].span, { start, end: start + literal.length });
          });
        } else {
          it(`copies the ${flavor} string ${JSON.stringify(literal)}`, function () {
            expectCanonical(query, flavor, `g.V().has("name", "${expected}")`);
          });
        }
      }
    }
  });

  describe('string forms', function () {
    for (const [flavor, literal, expected] of STRING_FORMS) {
      const query = `g.V().${HAS[flavor]}("name", ${literal})`;
      if (expected === 'string-form') {
        it(`keeps the ${flavor} string ${JSON.stringify(literal)} unchecked`, function () {
          const result = expectCanonical(query, flavor, 'g.V().identity()', ['string-form']);
          const start = query.indexOf(literal);
          assert.deepStrictEqual(result.unchecked[0].span, { start, end: start + literal.length });
        });
      } else {
        it(`reads the ${flavor} string ${JSON.stringify(literal)} by its content`, function () {
          expectCanonical(query, flavor, `g.V().has("name", "${expected}")`);
        });
      }
    }

    it('gives a Python byte string in a spawn the stand-in V()', function () {
      const result = expectCanonical("g.inject(b'abc')", 'python', 'g.V()', ['string-form']);
      assert.deepStrictEqual(result.unchecked[0].span, { start: 9, end: 15 });
    });

    it('gives a Python implicit concatenation the stand-in of its step', function () {
      const result = expectCanonical("g.V().has('a' 'b')", 'python', 'g.V().identity()', ['string-form']);
      assert.deepStrictEqual(result.unchecked[0].span, { start: 10, end: 17 });
    });

    it('copies canonical strings as written', function () {
      expectCanonical('g.V().has(\'a\', "b\\$c")', 'canonical', 'g.V().has(\'a\', "b\\$c")');
    });
  });

  describe('interpolated strings', function () {
    for (const [flavor, literal] of INTERPOLATED) {
      it(`keeps the ${flavor} string ${literal} unchecked`, function () {
        const query = `g.V().${HAS[flavor]}("name", ${literal})`;
        expectCanonical(query, flavor, 'g.V().identity()', ['interpolated-string']);
      });
    }
  });

  describe('literal table', function () {
    for (const [flavor, rows] of Object.entries(LITERALS)) {
      const inject = flavor === 'go' || flavor === 'dotnet' ? 'Inject' : 'inject';
      for (const [host, expected] of rows) {
        it(`reads the ${flavor} ${host} as ${expected}`, function () {
          expectCanonical(`g.${inject}(${host})`, flavor, `g.inject(${expected})`);
        });
      }
    }

    for (const [flavor, query, reason] of UNCHECKED) {
      it(`keeps the ${flavor} ${query} unchecked as ${reason}`, function () {
        const spawn = query.indexOf('(') + 1;
        const result = expectCanonical(query, flavor, 'g.V()', [reason]);
        assert.strictEqual(result.unchecked[0].span.start, spawn);
      });
    }

    it('reads every strategy form as the strategy and its configuration', function () {
      const subgraph = 'g.withStrategies(new SubgraphStrategy(vertices: __.hasLabel("person"))).V()';
      const forms = [
        ['java', 'g.withStrategies(SubgraphStrategy.build().vertices(__.hasLabel("person")).create()).V()'],
        ['groovy', 'g.withStrategies(new SubgraphStrategy(vertices:__.hasLabel("person"))).V()'],
        ['python', "g.with_strategies(SubgraphStrategy(vertices=__.has_label('person'))).V()"],
        ['javascript', 'g.withStrategies(new SubgraphStrategy({vertices: __.hasLabel("person")})).V()'],
        ['dotnet', 'g.WithStrategies(new SubgraphStrategy(vertices: __.HasLabel("person"))).V()'],
        [
          'go',
          'g.WithStrategies(gremlingo.SubgraphStrategy(gremlingo.SubgraphStrategyConfig{Vertices: gremlingo.T__.HasLabel("person")})).V()',
        ],
      ];
      for (const [flavor, query] of forms) expectCanonical(query, flavor, subgraph);

      const options = 'g.withStrategies(new OptionsStrategy(a: 1)).V()';
      expectCanonical('g.withStrategies(OptionsStrategy.build().with("a", 1).create()).V()', 'java', options);
      expectCanonical(
        'g.WithStrategies(new OptionsStrategy(new Dictionary<string, object> {{"a",1},})).V()',
        'dotnet',
        options,
      );
      expectCanonical('g.WithStrategies(gremlingo.OptionsStrategy(map[string]interface{}{"a": 1})).V()', 'go', options);

      const partition = 'g.withStrategies(new PartitionStrategy(partitionKey: "p", writePartition: "a")).V()';
      expectCanonical(
        "g.with_strategies(PartitionStrategy(partition_key='p', write_partition='a')).V()",
        'python',
        partition,
      );
      expectCanonical(
        'g.WithStrategies(gremlingo.PartitionStrategy(gremlingo.PartitionStrategyConfig{PartitionKey: "p", WritePartition: "a"})).V()',
        'go',
        partition,
      );

      const readOnly = 'g.withStrategies(ReadOnlyStrategy).V()';
      for (const [flavor, query] of [
        ['java', 'g.withStrategies(ReadOnlyStrategy.instance()).V()'],
        ['java', 'g.withStrategies(ReadOnlyStrategy.build().create()).V()'],
        ['java', 'g.withStrategies(new ReadOnlyStrategy()).V()'],
        ['groovy', 'g.withStrategies(ReadOnlyStrategy).V()'],
        ['python', 'g.with_strategies(ReadOnlyStrategy()).V()'],
        ['javascript', 'g.withStrategies(new ReadOnlyStrategy()).V()'],
        ['javascript', 'g.withStrategies(new ReadOnlyStrategy({})).V()'],
        ['dotnet', 'g.WithStrategies(new ReadOnlyStrategy()).V()'],
        ['go', 'g.WithStrategies(gremlingo.ReadOnlyStrategy()).V()'],
        ['go', 'g.WithStrategies(gremlingo.ReadOnlyStrategy(gremlingo.ReadOnlyStrategyConfig{})).V()'],
      ]) {
        expectCanonical(query, flavor, readOnly);
      }
    });

    it('reads every class form in withoutStrategies as the class name', function () {
      const expected = 'g.withoutStrategies(ReadOnlyStrategy).V()';
      for (const [flavor, query] of [
        ['java', 'g.withoutStrategies(ReadOnlyStrategy.class).V()'],
        ['groovy', 'g.withoutStrategies(ReadOnlyStrategy).V()'],
        ['python', 'g.without_strategies(ReadOnlyStrategy).V()'],
        ['javascript', 'g.withoutStrategies(ReadOnlyStrategy).V()'],
        ['dotnet', 'g.WithoutStrategies(typeof(ReadOnlyStrategy)).V()'],
        ['go', 'g.WithoutStrategies(gremlingo.ReadOnlyStrategy()).V()'],
      ]) {
        expectCanonical(query, flavor, expected);
      }
    });

    it('drops the strategy source method whose strategy has no canonical form', function () {
      expectCanonical('g.withStrategies(new SubgraphStrategy({vertices: x + 1})).V()', 'javascript', 'g.V()', [
        'host-expression',
      ]);
    });
  });

  describe('names and dropped tokens', function () {
    it('writes steps, enum members and predicates by their grammar names', function () {
      expectCanonical(
        "g.V().has_label('person').order().by('age', Order.desc).values('name').is_(P.within('a')).to_list()",
        'python',
        'g.V().hasLabel("person").order().by("age", Order.desc).values("name").is(P.within("a")).toList()',
      );
      expectCanonical(
        'g.V().HasLabel("person").Has("age", gremlingo.P.Gt(30)).Order().By("age", gremlingo.Order.Desc).Next()',
        'go',
        'g.V().hasLabel("person").has("age", P.gt(30)).order().by("age", Order.desc).next()',
      );
      expectCanonical(
        'g.V().Property(Cardinality.Single, "a", 1).Has(T.Id, 1).Values<object>("age").ToList()',
        'dotnet',
        'g.V().property(Cardinality.single, "a", 1).has(T.id, 1).values("age").toList()',
      );
      expectCanonical(
        "g.V().property(CardinalityValue.single('a')).has(T.id_, 1).has('a', gt(1).and_(lt(5)))",
        'python',
        'g.V().property(Cardinality.single("a")).has(T.id, 1).has("a", gt(1).and(lt(5)))',
      );
    });

    it('drops type arguments, casts that select an overload, await, the semicolon and trailing commas', function () {
      expectCanonical(
        'await g.V().Values<string>((string) "name").Fold<object>().Promise(t => t.ToList());',
        'dotnet',
        'g.V().values("name").fold()',
        ['host-terminal'],
      );
      expectCanonical('g.V().<String>values("name").toList();', 'java', 'g.V().values("name").toList()');
      expectCanonical("(g.V()\n  .has('a', 1,)\n  .out())", 'python', 'g.V().has("a", 1).out()');
      expectCanonical('g.V().has("a" , 1 )', 'javascript', 'g.V().has("a", 1)');
    });

    it('writes the anonymous root as __', function () {
      expectCanonical('gremlingo.T__.Out().In()', 'go', '__.out().in()');
      expectCanonical('__.Out()', 'go', '__.out()');
      expectCanonical('__.out_e()', 'python', '__.outE()');
    });
  });

  describe('source names and variables', function () {
    it('writes the source name as g and copies the same word elsewhere', function () {
      expectCanonical('x.V()', 'java', 'g.V()', [], 'x');
      const result = expectCanonical('x.V(x).out()', 'java', 'g.V(x).out()', [], 'x');
      assert.deepStrictEqual(
        result.variables.map((v) => [v.node.token.text, v.cStart, v.cEnd]),
        [['x', 4, 5]],
      );
      expectCanonical('src.V().Has("name", "marko").Out()', 'dotnet', 'g.V().has("name", "marko").out()', [], 'src');
    });

    it('copies host identifiers by their value', function () {
      for (const flavor of ['javascript', 'java', 'groovy']) {
        expectCanonical('$g.V($ids).count()', flavor, 'g.V($ids).count()', [], '$g');
      }
      expectCanonical('λ.V(κ).count()', 'python', 'g.V(κ).count()', [], 'λ');
      expectCanonical('ｇ.V(ｉds).ｃount()', 'python', 'g.V(ids).count()');
      expectCanonical('图.V(ïds).Count()', 'go', 'g.V(ïds).count()', [], '图');
      const result = expectCanonical('@graph.V(@ids).Count()', 'dotnet', 'g.V(ids).count()', [], 'graph');
      assert.deepStrictEqual(
        result.variables.map((v) => [v.node.token.text, v.cStart, v.cEnd]),
        [['@ids', 4, 7]],
      );
    });

    it('lists no variable that a stand-in replaced', function () {
      const result = expectCanonical('g.V(x).has("a", y, b\'z\')', 'python', 'g.V(x).identity()', ['string-form']);
      assert.deepStrictEqual(
        result.variables.map((v) => v.node.token.text),
        ['x'],
      );
    });
  });
});

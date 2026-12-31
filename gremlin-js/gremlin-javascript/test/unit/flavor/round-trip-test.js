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
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FLAVOR_NAMES, canonicalize, readGremlin } from '../../../lib/language/flavor/index.js';
import { decodeStringLiteral } from '../../../lib/language/translator/TranslateVisitor.js';
import { translationEntries } from './corpus.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The traversals whose canonical text differs from the translations.json canonical text because the flavor's
 * translator writes a number of another type or a list as a set, each `{ scenario, index, flavor, observed }` with
 * the text canonicalize gives.
 */
const KNOWN_DIFFERENCES = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'known-round-trip-differences.json'), 'utf8'),
);

/**
 * The unchecked spans a translator may write, each matched by flavor, reason and source text: Groovy writes `$` in a
 * string as `\$`, the JVM translators write geometries as `Geometry.fromWkt(..)`, and every translator writes a
 * random UUID as a host call.
 */
const ALLOWED_UNCHECKED = [
  { flavors: ['groovy'], reason: 'string-escape', test: (text) => text.includes('\\$') },
  { flavors: ['groovy', 'java'], reason: 'host-expression', test: (text) => text.startsWith('Geometry.fromWkt(') },
  { flavors: ['groovy', 'java'], reason: 'host-expression', test: (text) => text === 'UUID.randomUUID()' },
  { flavors: ['python'], reason: 'host-expression', test: (text) => text === 'uuid.uuid4()' },
  { flavors: ['javascript'], reason: 'host-expression', test: (text) => text === 'uuid.v4()' },
  { flavors: ['dotnet'], reason: 'host-expression', test: (text) => text === 'Guid.NewGuid()' },
  { flavors: ['go'], reason: 'host-expression', test: (text) => text === 'uuid.New()' },
];

/** A flavor's duration precision in nanoseconds: Python keeps microseconds, C# 100 ns ticks, the others nanoseconds. */
const DURATION_PRECISION = { python: 1000n, dotnet: 100n };

const TOKEN =
  /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')([sc]?)|(0[xX][0-9a-fA-F]+|(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)([a-zA-Z]?)|([A-Za-z_$][\w$]*)|(\s+)|([\s\S])/g;

const INT_MAX = 2n ** 31n - 1n;
const LONG_MAX = 2n ** 63n - 1n;

/**
 * A number token written so that two spellings of the same Gremlin.g4 type and value are equal: an integer without
 * a suffix is an int, a long or a BigInteger by its size, `i` is an int, and a decimal without a suffix or with `d`
 * is a double.
 */
function normalizeNumber(digits, suffix, negative) {
  const s = suffix.toLowerCase();
  const decimal = !/^0x/i.test(digits) && /[.e]/i.test(digits);
  if (decimal || s === 'f' || s === 'd' || s === 'm') {
    if (s === 'm') return `${digits.startsWith('.') ? '0' : ''}${digits}m`;
    const n = Number(digits);
    const written = Number.isInteger(n) && !String(n).includes('e') ? `${n}.0` : String(n);
    return s === 'f' ? `${written}f` : written;
  }
  const value = BigInt(digits) * (negative ? -1n : 1n);
  const magnitude = value < 0n ? -value - 1n : value;
  let type = s;
  if (s === '') type = magnitude <= INT_MAX ? 'i' : magnitude <= LONG_MAX ? 'l' : 'n';
  return `${BigInt(digits)}${type === 'i' ? '' : type}`;
}

/**
 * A canonical text with the differences that do not change its meaning taken out: number suffixes that name the
 * same Gremlin.g4 type, a `+` on Infinity, whitespace after a comma or a colon, quote style and escapes, a parenthesized or naked map
 * key, a strategy written with or without `new` and `()`, datetimes by their instant, durations at the flavor's
 * precision and binaries by their bytes.
 */
function normalize(text, flavor) {
  const tokens = [];
  for (const m of text.matchAll(TOKEN)) {
    const previous = tokens.at(-1);
    if (m[1] !== undefined) tokens.push(JSON.stringify(decodeStringLiteral(m[1])) + (m[2] === 'c' ? 'c' : ''));
    else if (m[3] !== undefined) tokens.push(normalizeNumber(m[3], m[4], previous === '-'));
    else if (m[6] !== undefined) tokens.push(previous === ',' || previous === ':' ? '' : ' ');
    else tokens.push(m[0]);
  }
  const precision = DURATION_PRECISION[flavor] ?? 1n;
  return tokens
    .join('')
    .replace(/\(((?:T\.|Direction\.)?\w+)\):/g, '$1:')
    .replace(/([[,])([A-Za-z_]\w*):/g, (_, before, key) => `${before}${JSON.stringify(key)}:`)
    .replace(/(^|[^\w)\]])\+Infinity\b/g, '$1Infinity')
    .replace(/\bnew (?=[A-Z])/g, '')
    .replace(/\b(\w+Strategy)\(\)/g, '$1')
    .replace(/datetime\(("(?:[^"\\]|\\.)*")\)/gi, (_, d) => `datetime(${new Date(JSON.parse(d)).getTime()})`)
    .replace(/Duration\((\d+)l?,(\d+)l?(,false)?\)/g, (_, s, n, negative) => {
      return `Duration(${s},${(BigInt(n) / precision) * precision}${negative ?? ''})`;
    })
    .replace(
      /Binary\(("(?:[^"\\]|\\.)*")\)/g,
      (_, b) => `Binary(${Buffer.from(JSON.parse(b), 'base64').toString('hex')})`,
    );
}

/**
 * A normalized text with the two known translator differences also taken out: every number is written by its value
 * alone, and a set is written as a list.
 */
function withoutKnownDifferences(normalized) {
  return normalized
    .replace(/(^|[^\w.])(\d+(?:\.\d+)?(?:e[+-]?\d+)?)[bsilnfdm]?(?![\w.])/gi, (_, before, n) => `${before}${Number(n)}`)
    .replace(/\{/g, '[')
    .replace(/\}/g, ']');
}

const key = (e) => `${e.scenario} #${e.index} ${e.flavor}`;

/** Every entry of a flavor with what canonicalize gives for it, read once for all the tests. */
const results = new Map();
function canonicalized(flavor) {
  if (!results.has(flavor)) {
    const entries = translationEntries().filter((e) => e.flavor === flavor);
    assert.ok(entries.length > 0, `translations.json has no ${flavor} entry`);
    results.set(
      flavor,
      entries.map((e) => {
        const read = readGremlin(e.query, flavor);
        assert.ok(read.ok, read.ok ? '' : `[${key(e)}] ${e.query}: ${read.error.code}: ${read.error.message}`);
        return { ...e, result: canonicalize(read.tree) };
      }),
    );
  }
  return results.get(flavor);
}

/** The unchecked spans of a result that are not allowed, as `reason: text` strings. */
function unexpectedUnchecked(entry) {
  return entry.result.unchecked
    .map((u) => ({ reason: u.reason, text: entry.query.slice(u.span.start, u.span.end) }))
    .filter(
      (u) =>
        !ALLOWED_UNCHECKED.some((d) => d.flavors.includes(entry.flavor) && d.reason === u.reason && d.test(u.text)),
    )
    .map((u) => `${u.reason}: ${u.text}`);
}

describe('canonicalize over translations.json', function () {
  this.timeout(120000);

  const known = new Map(KNOWN_DIFFERENCES.map((d) => [key(d), d]));

  FLAVOR_NAMES.forEach((flavor) => {
    it(`leaves nothing unchecked in a ${flavor} entry but the allowed host forms`, function () {
      const failures = canonicalized(flavor).flatMap((e) => {
        const spans = unexpectedUnchecked(e);
        return spans.length === 0 ? [] : [`[${key(e)}] ${e.query}: ${spans.join('; ')}`];
      });
      assert.deepStrictEqual(failures, [], `${failures.length} entries have unchecked spans`);
    });

    it(`gives the canonical text of every ${flavor} entry`, function () {
      const failures = [];
      for (const e of canonicalized(flavor)) {
        // an allowed unchecked span gets a stand-in, so the text cannot be the translator's canonical text
        if (e.result.unchecked.length > 0) continue;
        const same = normalize(e.result.text, flavor) === normalize(e.canonical, flavor);
        const listed = known.get(key(e));
        if (listed === undefined) {
          if (!same) {
            const entry = { scenario: e.scenario, index: e.index, flavor, observed: e.result.text };
            failures.push(`${JSON.stringify(entry)} for ${JSON.stringify(e.canonical)}`);
          }
        } else if (same) {
          failures.push(`[${key(e)}] is listed as a known difference but gives the canonical text again`);
        } else if (listed.observed !== e.result.text) {
          failures.push(
            `[${key(e)}] gives ${JSON.stringify(e.result.text)}, listed as ${JSON.stringify(listed.observed)}`,
          );
        }
      }
      assert.deepStrictEqual(failures, [], `${failures.length} entries differ from their canonical text`);
    });
  });

  it('lists only number type and list-to-set differences, once each, for entries that exist', function () {
    const entries = new Map(translationEntries().map((e) => [key(e), e]));
    const seen = new Set();
    const failures = [];
    for (const d of KNOWN_DIFFERENCES) {
      const k = key(d);
      if (seen.has(k)) failures.push(`[${k}] is listed twice`);
      seen.add(k);
      const e = entries.get(k);
      if (e === undefined) {
        failures.push(`[${k}] is not a translations.json entry`);
      } else if (
        withoutKnownDifferences(normalize(d.observed, d.flavor)) !==
        withoutKnownDifferences(normalize(e.canonical, d.flavor))
      ) {
        failures.push(
          `[${k}] ${JSON.stringify(d.observed)} differs from ${JSON.stringify(e.canonical)} in more than numbers and sets`,
        );
      }
    }
    assert.deepStrictEqual(failures, []);
  });
});

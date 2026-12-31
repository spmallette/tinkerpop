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

/**
 * Formats the corpus of each host flavor with the built gremlint and writes one JSON array per flavor,
 * `<out>/<flavor>.json`, of `{ id, scenario, index, input, options, output }`, for host-check.sh to hand to that host's
 * parser; `scenario` and `index` name the translations.json entry and are null for a hand fixture. The
 * inputs are every translations.json entry at width 40 with trailing dots (Python also with leading dots), the 300
 * longest entries of each flavor also at width 20, and every hand fixture of the flavor at each of its widths. An
 * entry that format returns no text for is written with `output: null`, which the checker counts as a failure.
 * Needs the built package (npm run build). Usage: node format-corpus.mjs <out directory>
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { format } from '../../lib/esm/index.js';

const HOST_FLAVORS = ['groovy', 'java', 'python', 'javascript', 'dotnet', 'go'];
const LONGEST_COUNT = 300;

const here = path.dirname(fileURLToPath(import.meta.url));
const TRANSLATIONS =
  'gremlin-test/src/main/resources/org/apache/tinkerpop/gremlin/language/translator/translations.json';
const FIXTURES = path.join(here, '..', '..', 'src', '__tests__', 'fixtures', 'flavor-fixtures.json');

const out = process.argv[2];
if (out === undefined) {
  console.error('Usage: node format-corpus.mjs <out directory>');
  process.exit(2);
}

function findUp(relative) {
  for (let current = here; current !== path.parse(current).root; current = path.dirname(current)) {
    const p = path.join(current, relative);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Could not find ${relative} above ${here}. Run mvn generate-resources -pl gremlin-test.`);
}

/** Every flavor text of translations.json as { scenario, index, flavor, text }. */
function translationEntries() {
  const entries = [];
  for (const { scenario, traversals } of JSON.parse(fs.readFileSync(findUp(TRANSLATIONS), 'utf8'))) {
    traversals.forEach((traversal, index) => {
      for (const flavor of HOST_FLAVORS) {
        const text = traversal[flavor];
        if (typeof text === 'string') entries.push({ scenario, index, flavor, text });
      }
    });
  }
  if (entries.length === 0) throw new Error(`No entry found in ${TRANSLATIONS}.`);
  return entries;
}

/** Sorted by the UTF-16 length of the text, descending, ties broken by scenario name and then index. */
function longest(entries, count) {
  return [...entries]
    .sort(
      (a, b) =>
        b.text.length - a.text.length ||
        (a.scenario < b.scenario ? -1 : a.scenario > b.scenario ? 1 : 0) ||
        a.index - b.index,
    )
    .slice(0, count);
}

function formatted(id, entry, input, flavor, options) {
  const { scenario = null, index = null } = entry;
  return { id, scenario, index, input, options, output: format(input, flavor, options).formatted };
}

const translations = translationEntries();
const fixtures = JSON.parse(fs.readFileSync(FIXTURES, 'utf8'));
fs.mkdirSync(out, { recursive: true });

for (const flavor of HOST_FLAVORS) {
  const entries = translations.filter((e) => e.flavor === flavor);
  const runs = [{ maxLineLength: 40, shouldPlaceDotsAfterLineBreaks: false }];
  if (flavor === 'python') runs.push({ maxLineLength: 40, shouldPlaceDotsAfterLineBreaks: true });
  const results = [];
  for (const e of entries) {
    const id = `translations.json ${flavor} [${e.scenario}] #${e.index}`;
    for (const options of runs) results.push(formatted(id, e, e.text, flavor, options));
  }
  for (const e of longest(entries, LONGEST_COUNT)) {
    const id = `translations.json ${flavor} [${e.scenario}] #${e.index}`;
    results.push(formatted(id, e, e.text, flavor, { maxLineLength: 20, shouldPlaceDotsAfterLineBreaks: false }));
  }
  for (const f of fixtures.filter((f) => f.flavor === flavor)) {
    for (const width of f.widths) {
      results.push(
        formatted(`flavor-fixtures.json ${f.id}`, {}, f.input, flavor, { ...f.options, maxLineLength: width }),
      );
    }
  }
  fs.writeFileSync(path.join(out, `${flavor}.json`), JSON.stringify(results));
  const empty = results.filter((r) => r.output === null).length;
  console.log(`${flavor}: ${results.length} inputs formatted, ${empty} with no output`);
}

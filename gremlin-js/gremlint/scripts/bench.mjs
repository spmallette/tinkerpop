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
 * Measures the cost of format, which reads its input, lays it out and checks that the output keeps the input's
 * meaning. Takes the 300 longest translations.json texts over every flavor (chosen as `longest` in
 * src/__tests__/corpus.ts chooses them), runs warm-up passes and then timed passes over them, and takes each input's
 * median time. Prints the median and p95, over the inputs, of one readGremlin call, of one format call and of the web
 * app's keystroke path (format, then lint with the default rules), of one format call from gremlint/check, which
 * adds the grammar check, and the ratio of the readGremlin and format medians. Exits 1 when the ratio, a format
 * bound, a keystroke bound or the check bound below is exceeded. Not part of npm test or CI;
 * run it with the Node of the root pom on the machine that changes the formatter. Needs the built package (npm run
 * build).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FLAVOR_NAMES, readGremlin } from 'gremlin/language/flavor';
import { format, lint } from '../lib/esm/index.js';
import { format as checkedFormat } from '../lib/esm/check.js';

const COUNT = 300;
const WARM_UP_PASSES = 20;
const TIMED_PASSES = 50;
const MAX_RATIO = 6;
const MAX_FORMAT_MEDIAN_MS = 5;
const MAX_FORMAT_P95_MS = 16;
const MAX_KEYSTROKE_MEDIAN_MS = 8;
const MAX_KEYSTROKE_P95_MS = 24;
const MAX_CHECK_P95_MS = 100;

const here = path.dirname(fileURLToPath(import.meta.url));
const TRANSLATIONS =
  'gremlin-test/src/main/resources/org/apache/tinkerpop/gremlin/language/translator/translations.json';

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
      for (const flavor of FLAVOR_NAMES) {
        const text = traversal[flavor];
        if (typeof text === 'string') entries.push({ scenario, index, flavor, text });
      }
    });
  }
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

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** The nearest-rank 95th percentile. */
const p95 = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1];
};

const inputs = longest(translationEntries(), COUNT);
if (inputs.length < COUNT) throw new Error(`Only ${inputs.length} translations.json texts were found.`);

const readTimes = inputs.map(() => []);
const formatTimes = inputs.map(() => []);
const keystrokeTimes = inputs.map(() => []);
const checkTimes = inputs.map(() => []);
for (let pass = 0; pass < WARM_UP_PASSES + TIMED_PASSES; pass++) {
  const timed = pass >= WARM_UP_PASSES;
  inputs.forEach(({ text, flavor }, i) => {
    let start = performance.now();
    readGremlin(text, flavor, { sourceName: 'g' });
    const read = performance.now() - start;
    start = performance.now();
    format(text, flavor);
    const formatted = performance.now() - start;
    start = performance.now();
    format(text, flavor);
    lint(text, flavor);
    const keystroke = performance.now() - start;
    start = performance.now();
    checkedFormat(text, flavor);
    const checked = performance.now() - start;
    if (timed) {
      readTimes[i].push(read);
      formatTimes[i].push(formatted);
      keystrokeTimes[i].push(keystroke);
      checkTimes[i].push(checked);
    }
  });
}

const readMedians = readTimes.map(median);
const formatMedians = formatTimes.map(median);
const read = { median: median(readMedians), p95: p95(readMedians) };
const formatted = { median: median(formatMedians), p95: p95(formatMedians) };
const keystrokeMedians = keystrokeTimes.map(median);
const keystroke = { median: median(keystrokeMedians), p95: p95(keystrokeMedians) };
const checkMedians = checkTimes.map(median);
const checked = { median: median(checkMedians), p95: p95(checkMedians) };
const ratio = formatted.median / read.median;

const ms = (value) => `${value.toFixed(3)} ms`;
console.log(
  `node ${process.version}, ${inputs.length} inputs, ${WARM_UP_PASSES} warm-up and ${TIMED_PASSES} timed passes`,
);
console.log(`readGremlin: median ${ms(read.median)}, p95 ${ms(read.p95)}`);
console.log(`format:      median ${ms(formatted.median)}, p95 ${ms(formatted.p95)}`);
console.log(`format+lint: median ${ms(keystroke.median)}, p95 ${ms(keystroke.p95)}`);
console.log(`check format: median ${ms(checked.median)}, p95 ${ms(checked.p95)}`);
console.log(`ratio of medians (format / readGremlin): ${ratio.toFixed(2)}`);

const problems = [];
if (ratio > MAX_RATIO) problems.push(`the ratio ${ratio.toFixed(2)} is above ${MAX_RATIO}`);
if (formatted.median > MAX_FORMAT_MEDIAN_MS) {
  problems.push(`the format median ${ms(formatted.median)} is above ${MAX_FORMAT_MEDIAN_MS} ms`);
}
if (formatted.p95 > MAX_FORMAT_P95_MS) {
  problems.push(`the format p95 ${ms(formatted.p95)} is above ${MAX_FORMAT_P95_MS} ms`);
}
if (keystroke.median > MAX_KEYSTROKE_MEDIAN_MS) {
  problems.push(`the format and lint median ${ms(keystroke.median)} is above ${MAX_KEYSTROKE_MEDIAN_MS} ms`);
}
if (keystroke.p95 > MAX_KEYSTROKE_P95_MS) {
  problems.push(`the format and lint p95 ${ms(keystroke.p95)} is above ${MAX_KEYSTROKE_P95_MS} ms`);
}
if (checked.p95 > MAX_CHECK_P95_MS) {
  problems.push(`the gremlint/check format p95 ${ms(checked.p95)} is above ${MAX_CHECK_P95_MS} ms`);
}
for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exit(1);

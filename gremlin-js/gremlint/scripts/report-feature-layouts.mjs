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
 * Prints the multi-line feature traversals that gremlint's layout rules reproduce, up to the space after a comma, but
 * that src/__tests__/fixtures/feature-layouts.json does not list, each with the smallest width that reproduces it.
 * Changes no file; adding an entry to the list is a manual edit with a reason. Needs the built package (npm run build).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { format } from '../lib/esm/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FEATURES = 'gremlin-test/src/main/resources/org/apache/tinkerpop/gremlin/test/features';

function findUp(relative) {
  for (let current = here; current !== path.parse(current).root; current = path.dirname(current)) {
    const p = path.join(current, relative);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Could not find ${relative} above ${here}. Run mvn generate-resources -pl gremlin-test.`);
}

/** Every feature traversal as { file, scenario, index, text }, read as the corpus tests read it. */
function featureTraversals(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.name.endsWith('.feature')) files.push(p);
    }
  };
  walk(root);
  const traversals = [];
  for (const file of files) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    let scenario = '';
    let index = 0;
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed.startsWith('Scenario:')) {
        scenario = trimmed.slice('Scenario:'.length).trim();
        index = 0;
        continue;
      }
      if (trimmed !== 'And the traversal of') continue;
      let open = i + 1;
      while (open < lines.length && (lines[open].trim() === '' || lines[open].trim().startsWith('#'))) open++;
      if (open === lines.length || lines[open].trim() !== '"""') continue;
      const indent = lines[open].indexOf('"""');
      let close = open + 1;
      while (close < lines.length && lines[close].trim() !== '"""') close++;
      const text = lines
        .slice(open + 1, close)
        .map((l) => l.slice(Math.min(indent, l.length - l.trimStart().length)))
        .join('\n');
      traversals.push({ file: relative, scenario, index: index++, text });
      i = close;
    }
  }
  return traversals;
}

const commaSpaced = (text) => text.replace(/,[ \t]*/g, ', ').replace(/, (?=\n|$)/g, ',');
const key = (t) => `${t.file}\n${t.scenario}\n${t.index}`;

const listed = new Set(
  JSON.parse(
    fs.readFileSync(path.join(here, '..', 'src', '__tests__', 'fixtures', 'feature-layouts.json'), 'utf8'),
  ).map(key),
);

const unlisted = [];
for (const t of featureTraversals(findUp(FEATURES))) {
  if (!t.text.includes('\n') || listed.has(key(t))) continue;
  const longestLine = Math.max(...t.text.split('\n').map((l) => l.length));
  const widths = [...new Set([40, 50, 60, 80, 100, 120, longestLine])].sort((a, b) => a - b);
  const expected = commaSpaced(t.text);
  const width = widths.find((w) => {
    const out = format(t.text, 'canonical', { maxLineLength: w }).formatted;
    return out !== null && commaSpaced(out) === expected;
  });
  if (width !== undefined) unlisted.push({ file: t.file, scenario: t.scenario, index: t.index, width });
}

console.log(JSON.stringify(unlisted, null, 2));
console.log(`${unlisted.length} reproduced feature traversals are not in feature-layouts.json`);

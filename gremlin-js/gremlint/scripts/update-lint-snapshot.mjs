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
 * Rewrites src/__tests__/fixtures/lint-snapshot.json: lints every feature traversal, every translations.json text and
 * every hand fixture with every rule on, and records, per rule, the sorted identities of the texts it reports. The
 * corpus tests fail when lint's findings differ from the snapshot; run this script after a rule or the corpus
 * changes, and review the diff. Needs the built package (npm run build).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FLAVOR_NAMES } from 'gremlin/language/flavor';
import { lint } from '../lib/esm/index.js';
import { RULES } from '../lib/esm/lint/rules/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RESOURCES = 'gremlin-test/src/main/resources/org/apache/tinkerpop/gremlin';
const FIXTURES = path.join(here, '..', 'src', '__tests__', 'fixtures');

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
      if (close === lines.length) continue;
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

/** The texts to lint as { id, flavor, text, sourceName? }, with the identities the corpus tests give them. */
function entries() {
  const all = featureTraversals(findUp(`${RESOURCES}/test/features`)).map((t) => ({
    id: `${t.file} [${t.scenario}] #${t.index}`,
    flavor: 'canonical',
    text: t.text,
  }));
  const translations = JSON.parse(
    fs.readFileSync(findUp(`${RESOURCES}/language/translator/translations.json`), 'utf8'),
  );
  for (const { scenario, traversals } of translations) {
    traversals.forEach((traversal, index) => {
      for (const flavor of FLAVOR_NAMES) {
        const text = traversal[flavor];
        if (typeof text === 'string')
          all.push({ id: `translations.json ${flavor} [${scenario}] #${index}`, flavor, text });
      }
    });
  }
  for (const f of JSON.parse(fs.readFileSync(path.join(FIXTURES, 'flavor-fixtures.json'), 'utf8'))) {
    all.push({
      id: `flavor-fixtures.json ${f.id}`,
      flavor: f.flavor,
      text: f.input,
      sourceName: f.options?.sourceName,
    });
  }
  return all;
}

const rules = Object.fromEntries(RULES.map((rule) => [rule.id, 'warning']));
const snapshot = Object.fromEntries(RULES.map((rule) => [rule.id, new Set()]));
for (const { id, flavor, text, sourceName } of entries()) {
  const result = lint(text, flavor, { rules, ...(sourceName !== undefined ? { sourceName } : {}) });
  for (const d of result.diagnostics) {
    if (d.source !== 'lint') continue;
    if (!(d.code in snapshot)) throw new Error(`${id}: lint reported ${d.code}: ${d.message}`);
    snapshot[d.code].add(id);
  }
}

const sorted = Object.fromEntries(Object.entries(snapshot).map(([rule, ids]) => [rule, [...ids].sort()]));
fs.writeFileSync(path.join(FIXTURES, 'lint-snapshot.json'), `${JSON.stringify(sorted, null, 2)}\n`);
for (const [rule, ids] of Object.entries(sorted)) console.log(`${rule}: ${ids.length}`);

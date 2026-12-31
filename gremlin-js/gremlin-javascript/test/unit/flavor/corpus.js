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

/**
 * The reader's test corpus, read in place from gremlin-test: every flavor string of translations.json and every
 * traversal of the Gherkin feature files. Each loader throws when its files are missing, so a test that uses it
 * fails rather than passing over nothing.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FLAVOR_NAMES } from '../../../lib/language/flavor/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const RESOURCES = 'gremlin-test/src/main/resources/org/apache/tinkerpop/gremlin';
const TRANSLATIONS = `${RESOURCES}/language/translator/translations.json`;
const FEATURES = `${RESOURCES}/test/features`;

/** Searches up from this directory for a path below the repository root. */
function findUp(relative) {
  let current = __dirname;
  while (current !== path.parse(current).root) {
    const p = path.join(current, relative);
    if (fs.existsSync(p)) return p;
    current = path.dirname(current);
  }
  throw new Error(`Could not find ${relative} in the project structure. Run mvn generate-resources in gremlin-test.`);
}

let translations;

/**
 * The translations.json entries, as `{ scenario, index, flavor, query, canonical }`, one per flavor string of each
 * traversal, in file order: `index` is the traversal's position in its scenario and `canonical` its canonical text. A
 * flavor whose translator cannot write the traversal has no string and no entry.
 */
export function translationEntries() {
  if (translations === undefined) {
    const scenarios = JSON.parse(fs.readFileSync(findUp(TRANSLATIONS), 'utf8'));
    if (scenarios.length === 0) throw new Error('translations.json is empty');
    translations = [];
    for (const { scenario, traversals } of scenarios) {
      traversals.forEach((traversal, index) => {
        for (const flavor of FLAVOR_NAMES) {
          const query = traversal[flavor];
          if (typeof query === 'string') {
            translations.push({ scenario, index, flavor, query, canonical: traversal.canonical });
          }
        }
      });
    }
  }
  return translations;
}

let features;

/**
 * The traversal of every `And the traversal of` step in the feature files, as `{ file, line, query }`. The query is
 * the step's doc string with the indentation of its opening `"""` removed from each line, as Gherkin reads it.
 */
export function featureTraversals() {
  if (features === undefined) {
    const root = findUp(FEATURES);
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (entry.name.endsWith('.feature')) files.push(p);
      }
    };
    walk(root);
    features = [];
    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim() !== 'And the traversal of') continue;
        // Gherkin allows comment lines between a step and its doc string.
        let open = i + 1;
        while (open < lines.length && (lines[open].trim() === '' || lines[open].trim().startsWith('#'))) open++;
        if (open === lines.length || lines[open].trim() !== '"""')
          throw new Error(`${file}:${open + 1}: expected a doc string`);
        const indent = lines[open].indexOf('"""');
        let close = open + 1;
        while (close < lines.length && lines[close].trim() !== '"""') close++;
        if (close === lines.length) throw new Error(`${file}:${open + 1}: unclosed doc string`);
        const query = lines
          .slice(open + 1, close)
          .map((l) => l.slice(Math.min(indent, l.length - l.trimStart().length)))
          .join('\n');
        features.push({ file: path.relative(root, file), line: open + 2, query });
        i = close;
      }
    }
    if (features.length === 0) throw new Error(`No traversals found in ${root}`);
  }
  return features;
}

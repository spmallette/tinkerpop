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

import fs from 'fs';
import path from 'path';
import { FLAVOR_NAMES } from 'gremlin/language/flavor';
import { RULES } from '../../lint/rules/index.js';
import {
  featureStepCount,
  featureTraversals,
  fixtureIdentity,
  flavorEntries,
  HAND_FIXTURES,
  identity,
  LINT_SNAPSHOT,
  lintSnapshotProblems,
  translationEntries,
  UPDATE_LINT_SNAPSHOT,
} from '../corpus.js';

describe('the corpus', () => {
  test('every "And the traversal of" step of the feature files gives one traversal', () => {
    expect(featureTraversals().length).toBe(featureStepCount());
  });

  test('every feature traversal has a scenario and a text', () => {
    const bad = featureTraversals().filter((t) => t.scenario === '' || t.text.trim() === '');
    expect(bad.map((t) => `${t.file}:${t.line}`)).toEqual([]);
  });

  test('every top-level features directory and every flavor has its own test file', () => {
    const files = new Set(fs.readdirSync(__dirname));
    const directories = new Set(featureTraversals().map((t) => t.file.split('/')[0]));
    const missing = [
      ...[...directories].map((d) => `features-${d}.test.ts`),
      ...FLAVOR_NAMES.filter((f) => flavorEntries(f).length > 0).map((f) => `translations-${f}.test.ts`),
    ].filter((name) => !files.has(name));
    expect(missing.map((name) => path.join(__dirname, name))).toEqual([]);
  });
});

describe('the lint snapshot', () => {
  test('it lists every rule once, in rule order, with sorted identities of the corpus and the hand fixtures', () => {
    const ids = new Set([
      ...featureTraversals().map(identity),
      ...translationEntries().map(identity),
      ...HAND_FIXTURES.map(fixtureIdentity),
    ]);
    const problems: string[] = [];
    const rules = Object.keys(LINT_SNAPSHOT);
    if (rules.join() !== RULES.map((r) => r.id).join()) {
      problems.push(`the snapshot's rules are ${rules.join(', ')}, not ${RULES.map((r) => r.id).join(', ')}`);
    }
    for (const [rule, listed] of Object.entries(LINT_SNAPSHOT)) {
      const sorted = [...new Set(listed)].sort();
      if (sorted.join('\n') !== listed.join('\n')) problems.push(`${rule}: the identities are not sorted and unique`);
      for (const id of listed) if (!ids.has(id)) problems.push(`${rule}: ${id} is not a corpus entry or hand fixture`);
    }
    expect(problems.map((p) => `${p}; run ${UPDATE_LINT_SNAPSHOT}`)).toEqual([]);
  });

  test("lint reports exactly the snapshot's findings for every hand fixture", () => {
    const entries = HAND_FIXTURES.map((f) => ({
      id: fixtureIdentity(f),
      flavor: f.flavor,
      text: f.input,
      sourceName: f.options?.sourceName,
    }));
    expect(lintSnapshotProblems(entries)).toEqual([]);
  });

  test('a finding the snapshot lacks and a listed finding that is gone both name the update script', () => {
    const entries = [{ id: 'q', flavor: 'groovy', text: "g.V().has('name', 'a')" }] as const;
    expect(lintSnapshotProblems(entries, { 'string-quotes': [] })).toEqual([
      `q: string-quotes reports it but the lint snapshot does not list it; run ${UPDATE_LINT_SNAPSHOT}`,
    ]);
    expect(lintSnapshotProblems(entries, { 'string-quotes': ['q'], 'deprecated-step': ['q'] })).toEqual([
      `q: the lint snapshot lists it under deprecated-step but the rule does not report it; run ${UPDATE_LINT_SNAPSHOT}`,
    ]);
  });
});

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
import { featureStepCount, featureTraversals, flavorEntries } from '../corpus.js';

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

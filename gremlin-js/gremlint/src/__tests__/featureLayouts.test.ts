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
import { format } from '../api/format.js';
import { commaSpaced, featureTraversals, identity } from './corpus.js';

interface LockedLayout {
  readonly file: string;
  readonly scenario: string;
  readonly index: number;
  readonly width: number;
  readonly reason: string;
}

const LOCKED: readonly LockedLayout[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'feature-layouts.json'), 'utf8'),
);

describe('the locked feature layouts', () => {
  test('every entry names a feature traversal once, with a width and a reason', () => {
    const ids = LOCKED.map(identity);
    expect(new Set(ids).size).toBe(ids.length);
    const traversals = new Set(featureTraversals().map(identity));
    expect(ids.filter((id) => !traversals.has(id))).toEqual([]);
    expect(LOCKED.filter((l) => !Number.isInteger(l.width) || l.width < 1 || l.reason.trim() === '')).toEqual([]);
  });

  test.each(LOCKED.map((l) => [identity(l), l] as const))('%s formats to its own text', (_, locked) => {
    const traversal = featureTraversals().find((t) => identity(t) === identity(locked));
    expect(traversal).toBeDefined();
    const result = format(traversal!.text, 'canonical', { maxLineLength: locked.width });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(commaSpaced(result.formatted!)).toBe(commaSpaced(traversal!.text));
  });
});

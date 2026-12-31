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

import { identity, KNOWN_FAILURES, corpusProblems, featureTraversals, translationEntries } from './corpus.js';

describe('the known-failure registry', () => {
  test('every listed entry names a corpus entry and its failure text', () => {
    const ids = new Set([...featureTraversals(), ...translationEntries()].map(identity));
    expect(KNOWN_FAILURES.filter((k) => !ids.has(identity(k)) || k.failure.trim() === '').map(identity)).toEqual([]);
  });

  const entries = [
    { scenario: 'g_V', index: 0, flavor: 'go', text: 'g.V()' },
    { scenario: 'g_E', index: 0, flavor: 'go', text: 'g.E()' },
  ] as const;
  const failing = (e: { text: string }) => (e.text === 'g.E()' ? ['width 40, trailing dots: no output'] : []);

  test('an unlisted failure is a problem', () => {
    expect(corpusProblems(entries, failing, [])).toEqual([
      'translations.json go [g_E] #0: width 40, trailing dots: no output',
    ]);
  });

  test('a listed failure with its recorded text is not', () => {
    const registry = [
      { scenario: 'g_E', index: 0, flavor: 'go', failure: 'width 40, trailing dots: no output' },
    ] as const;
    expect(corpusProblems(entries, failing, registry)).toEqual([]);
  });

  test('a listed failure that fails differently is a problem', () => {
    const registry = [
      { scenario: 'g_E', index: 0, flavor: 'go', failure: 'width 20, trailing dots: no output' },
    ] as const;
    expect(corpusProblems(entries, failing, registry)).toEqual([
      'translations.json go [g_E] #0: fails differently from its known-failures.json text: width 40, trailing dots: no output',
    ]);
  });

  test('a listed entry that passes is a problem', () => {
    const registry = [
      { scenario: 'g_V', index: 0, flavor: 'go', failure: 'width 40, trailing dots: no output' },
    ] as const;
    expect(corpusProblems(entries, () => [], registry)).toEqual([
      'translations.json go [g_V] #0: passes but is listed in known-failures.json; remove it from the list',
    ]);
  });
});

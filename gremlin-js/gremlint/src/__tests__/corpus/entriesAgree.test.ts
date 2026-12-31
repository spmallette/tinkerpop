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

import { format } from '../../index.js';
import { format as checkedFormat } from '../../check.js';
import { identity, longest, translationEntries } from '../corpus.js';

describe('gremlint and gremlint/check', () => {
  test('format the 300 longest translations.json entries of every flavor to the same text', () => {
    const entries = longest(translationEntries());
    expect(entries).toHaveLength(300);
    const problems: string[] = [];
    for (const entry of entries) {
      const plain = format(entry.text, entry.flavor).formatted;
      const checked = checkedFormat(entry.text, entry.flavor).formatted;
      if (plain === null) problems.push(`${identity(entry)}: gremlint returns no text`);
      else if (checked !== plain) {
        problems.push(
          `${identity(entry)}: gremlint returns ${JSON.stringify(plain)}, gremlint/check ${JSON.stringify(checked)}`,
        );
      }
    }
    expect(problems).toEqual([]);
  });
});

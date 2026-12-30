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

import assert from 'assert';
import { positionOf } from '../../../lib/language/flavor/index.js';

describe('positionOf', function () {
  it('gives line and column 1 at the start of the text', function () {
    assert.deepStrictEqual(positionOf('g.V()', 0), { line: 1, column: 1 });
  });

  it('counts a \\n as one line break', function () {
    const text = 'g.V()\n  .out()';
    assert.deepStrictEqual(positionOf(text, 5), { line: 1, column: 6 });
    assert.deepStrictEqual(positionOf(text, 6), { line: 2, column: 1 });
    assert.deepStrictEqual(positionOf(text, 9), { line: 2, column: 4 });
  });

  it('counts a \\r\\n as one line break', function () {
    const text = 'g.V()\r\n  .out()\r\n.count()';
    assert.deepStrictEqual(positionOf(text, 6), { line: 1, column: 7 });
    assert.deepStrictEqual(positionOf(text, 7), { line: 2, column: 1 });
    assert.deepStrictEqual(positionOf(text, 10), { line: 2, column: 4 });
    assert.deepStrictEqual(positionOf(text, 17), { line: 3, column: 1 });
  });

  it('counts a lone \\r as one line break', function () {
    const text = 'g.V()\r.out()\r\r.count()';
    assert.deepStrictEqual(positionOf(text, 6), { line: 2, column: 1 });
    assert.deepStrictEqual(positionOf(text, 13), { line: 3, column: 1 });
    assert.deepStrictEqual(positionOf(text, 14), { line: 4, column: 1 });
  });

  it('counts an astral character as two UTF-16 columns', function () {
    const text = 'g.V().has("😀", 1)';
    // The emoji takes offsets 11 and 12, so its closing quote is at offset 13.
    assert.strictEqual(text.indexOf('"', 11), 13);
    assert.deepStrictEqual(positionOf(text, 13), { line: 1, column: 14 });
    assert.deepStrictEqual(positionOf('a\n😀b', 4), { line: 2, column: 3 });
  });

  it('accepts the end of the text', function () {
    assert.deepStrictEqual(positionOf('', 0), { line: 1, column: 1 });
    assert.deepStrictEqual(positionOf('g.V()', 5), { line: 1, column: 6 });
    assert.deepStrictEqual(positionOf('g.V()\n', 6), { line: 2, column: 1 });
    assert.deepStrictEqual(positionOf('g.V()\r\n', 7), { line: 2, column: 1 });
  });

  it('throws a RangeError for an offset outside the text', function () {
    assert.throws(() => positionOf('g', -1), RangeError);
    assert.throws(() => positionOf('g', 2), RangeError);
    assert.throws(() => positionOf('g', 0.5), RangeError);
  });
});

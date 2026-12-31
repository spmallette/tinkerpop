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

import { FlavorName } from 'gremlin/language/flavor';

jest.mock('gremlin/language/flavor', () => {
  const actual = jest.requireActual('gremlin/language/flavor');
  return { ...actual, readGremlin: jest.fn(actual.readGremlin), canonicalize: jest.fn(actual.canonicalize) };
});

import { canonicalize, readGremlin } from 'gremlin/language/flavor';
import { format } from '../format.js';
import { lint } from '../lint.js';

describe('the work of one format call', () => {
  beforeEach(() => jest.clearAllMocks());

  test.each<[FlavorName, string, number]>([
    ['canonical', "g.V().has('person', 'name', 'marko').out('knows').values('name')", 80],
    ['groovy', "g.V().map{ it.get() }.has('age', x).out('knows') // c", 20],
    ['python', "g.V().has('person', 'name', 'marko').out('knows').values('name').to_list()", 20],
    ['go', 'g.V().Has("person", "name", "marko").Out("knows")', 20],
  ])('%s makes two reads and two canonicalize calls', (flavor, text, maxLineLength) => {
    expect(format(text, flavor, { maxLineLength }).formatted).not.toBeNull();
    expect(readGremlin).toHaveBeenCalledTimes(2);
    expect(canonicalize).toHaveBeenCalledTimes(2);
  });
});

describe('the work of one fixing lint call', () => {
  beforeEach(() => jest.clearAllMocks());

  test('with no safe fix makes one read and one canonicalize call', () => {
    const text = "g.V().has_label('person').to_list()";
    expect(lint(text, 'python', { fix: true }).fixed).toBe(text);
    expect(readGremlin).toHaveBeenCalledTimes(1);
    expect(canonicalize).toHaveBeenCalledTimes(1);
  });

  test('with two safe fixes makes four reads and four canonicalize calls', () => {
    const result = lint("g.V().hasLabel('person').toList()", 'python', { fix: true });
    expect(result.fixed).toBe("g.V().has_label('person').to_list()");
    expect(readGremlin).toHaveBeenCalledTimes(4);
    expect(canonicalize).toHaveBeenCalledTimes(4);
  });

  test('with a failing combined check makes four reads and four canonicalize calls and applies no fix', () => {
    const actual = jest.requireActual('gremlin/language/flavor').canonicalize;
    jest
      .mocked(canonicalize)
      .mockImplementationOnce(actual)
      .mockImplementationOnce(actual)
      .mockImplementationOnce(actual)
      .mockImplementationOnce((tree) => ({ ...actual(tree), text: 'g.E()' }));
    const text = "g.V().hasLabel('person').toList()";
    const result = lint(text, 'python', { fix: true });
    expect(result.fixed).toBe(text);
    expect(result.diagnostics.filter((d) => d.code === 'fix-changed-meaning')).toHaveLength(1);
    expect(result.diagnostics.filter((d) => d.code === 'deprecated-alias').map((d) => d.fix)).toEqual([
      undefined,
      undefined,
    ]);
    expect(readGremlin).toHaveBeenCalledTimes(4);
    expect(canonicalize).toHaveBeenCalledTimes(4);
  });
});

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

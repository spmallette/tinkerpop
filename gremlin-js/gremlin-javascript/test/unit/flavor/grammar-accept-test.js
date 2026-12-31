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

import assert from 'assert';
import { FLAVOR_NAMES, canonicalize, readGremlin } from '../../../lib/language/flavor/index.js';
import { parseGremlin, parseGremlinRule } from '../../../lib/language/translator/parseGremlin.js';
import { featureTraversals, translationEntries } from './corpus.js';

/**
 * Reads a query, canonicalizes it and parses the canonical text with the grammar: from `queryList` for a query on
 * the traversal source, from `nestedTraversal` for an anonymous one. Returns what went wrong, or null when the
 * grammar accepts the text.
 */
function problem(query, flavor) {
  const read = readGremlin(query, flavor);
  if (!read.ok) return `${read.error.code} at ${read.error.span.start}: ${read.error.message}`;
  const { text } = canonicalize(read.tree);
  const parsed = read.tree.anonymous ? parseGremlinRule(text, 'nestedTraversal') : parseGremlin(text);
  if (parsed.errors.length === 0) return null;
  const [error] = parsed.errors;
  return `${JSON.stringify(text)} is rejected at ${error.line}:${error.column}: ${error.message}`;
}

function assertAccepted(cases) {
  assert.ok(cases.length > 0, 'no queries to check');
  const failures = cases.flatMap((c) => {
    const p = problem(c.query, c.flavor);
    return p === null ? [] : [`${c.where} ${JSON.stringify(c.query)}: ${p}`];
  });
  assert.deepStrictEqual(failures, [], `${failures.length} of ${cases.length} canonical texts are rejected`);
}

describe('the grammar accepts every canonical text of the corpus', function () {
  this.timeout(180000);

  FLAVOR_NAMES.forEach((flavor) => {
    it(`for every ${flavor} entry of translations.json, stand-ins included`, function () {
      assertAccepted(
        translationEntries()
          .filter((e) => e.flavor === flavor)
          .map((e) => ({ flavor, query: e.query, where: `[${e.scenario} #${e.index}]` })),
      );
    });
  });

  it('for every feature-file traversal', function () {
    assertAccepted(
      featureTraversals().map((t) => ({ flavor: 'canonical', query: t.query, where: `${t.file}:${t.line}` })),
    );
  });
});

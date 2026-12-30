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
import { FLAVOR_NAMES, readGremlin } from '../../../lib/language/flavor/index.js';
import { lex } from '../../../lib/language/flavor/lexer.js';
import { FLAVOR_SPECS } from '../../../lib/language/flavor/spec/index.js';
import { featureTraversals, translationEntries } from './corpus.js';

/** The tokens of a tree, walking every node's children in order. */
function treeTokens(node) {
  const out = [];
  const walk = (c) => {
    if ('kind' in c) c.children.forEach(walk);
    else out.push(c);
  };
  walk(node);
  return out;
}

/**
 * Reads a query and returns what is wrong with the result: the reader's error, a token the tree holds twice, drops
 * or holds out of order against the lexer's tokens, or a printed tree that differs from the input. Null when the
 * query reads losslessly.
 */
function problem(query, flavor) {
  const result = readGremlin(query, flavor);
  if (!result.ok) return `${result.error.code} at ${result.error.span.start}: ${result.error.message}`;
  const lexed = lex(query, FLAVOR_SPECS[flavor]);
  if (!lexed.ok) return `the lexer fails on a query that reads: ${lexed.error.message}`;
  const expected = lexed.lexemes.map((l) => l.token);
  const tokens = treeTokens(result.tree.root);
  if (new Set(tokens).size !== tokens.length) return 'the tree holds a token twice';
  if (tokens.length !== expected.length) return `the tree holds ${tokens.length} tokens, the lexer ${expected.length}`;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const e = expected[i];
    if (t.text !== e.text || t.span.start !== e.span.start || t.span.end !== e.span.end) {
      return `token ${i} is ${JSON.stringify(t.text)} at ${t.span.start}, the lexer has ${JSON.stringify(e.text)} at ${e.span.start}`;
    }
  }
  const printed = tokens.map((t) => [...t.leading, t, ...t.trailing].map((x) => x.text).join('')).join('');
  if (printed !== query) return `prints back as ${JSON.stringify(printed)}`;
  return null;
}

function assertNoProblems(cases) {
  const failures = cases.flatMap((c) => {
    const p = problem(c.query, c.flavor);
    return p === null ? [] : [`${c.where} ${JSON.stringify(c.query)}: ${p}`];
  });
  assert.deepStrictEqual(failures, [], `${failures.length} of ${cases.length} queries fail`);
}

describe('readGremlin over the corpus', function () {
  this.timeout(60000);

  FLAVOR_NAMES.forEach((flavor) => {
    it(`reads every ${flavor} entry of translations.json losslessly`, function () {
      const cases = translationEntries()
        .filter((e) => e.flavor === flavor)
        .map((e) => ({ flavor, query: e.query, where: `[${e.scenario}]` }));
      assert.ok(cases.length > 0, `translations.json has no ${flavor} entry`);
      assertNoProblems(cases);
    });
  });

  it('reads every feature-file traversal losslessly in canonical', function () {
    const cases = featureTraversals().map((t) => ({
      flavor: 'canonical',
      query: t.query,
      where: `${t.file}:${t.line}`,
    }));
    assertNoProblems(cases);
  });
});

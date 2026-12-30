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
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FLAVOR_NAMES, readGremlin } from '../../../lib/language/flavor/index.js';
import { featureTraversals, translationEntries } from './corpus.js';
import { describeNode, reprint } from './tree-types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The input on one line with its trivia collapsed: each token's text, from a walk of the tree's children, and one
 * space wherever the input has anything between a token and the one before.
 */
function collapsed(tree) {
  const tokens = [];
  const walk = (c) => {
    if ('kind' in c) c.children.forEach(walk);
    else tokens.push(c);
  };
  walk(tree.root);
  let out = '';
  let end = 0;
  for (const token of tokens) {
    if (token.text === '') continue;
    if (out !== '' && token.span.start > end) out += ' ';
    out += token.text;
    end = token.span.end;
  }
  return out;
}

/** Every node of a tree, depth first. */
function nodesOf(tree) {
  const out = [];
  const walk = (c) => {
    if (!('kind' in c)) return;
    out.push(c);
    c.children.forEach(walk);
  };
  walk(tree.root);
  return out;
}

/** What is wrong with the typed view of a read query, or null. */
function problem(query, flavor, options) {
  const result = readGremlin(query, flavor, options);
  if (!result.ok) return `${result.error.code}: ${result.error.message}`;
  for (const node of nodesOf(result.tree)) {
    try {
      describeNode(node);
    } catch (e) {
      return `a ${node.kind} node holds a value its type does not declare: ${e.message}`;
    }
  }
  const printed = reprint(result.tree);
  const expected = collapsed(result.tree);
  return printed === expected ? null : `reprints as ${JSON.stringify(printed)}, expected ${JSON.stringify(expected)}`;
}

function assertNoProblems(cases) {
  const failures = cases.flatMap((c) => {
    const p = problem(c.query, c.flavor, c.options);
    return p === null ? [] : [`${c.where} ${JSON.stringify(c.query)}: ${p}`];
  });
  assert.deepStrictEqual(failures, [], `${failures.length} of ${cases.length} queries fail`);
}

describe('the typed reader tree', function () {
  this.timeout(60000);

  it('reprints every reader fixture that reads from its typed fields', function () {
    const cases = FLAVOR_NAMES.flatMap((flavor) =>
      JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${flavor}.json`), 'utf8'))
        .filter((c) => c.expect.error === undefined)
        .map((c) => ({
          flavor,
          query: c.query,
          options: c.sourceName !== undefined ? { sourceName: c.sourceName } : undefined,
          where: flavor,
        })),
    );
    assert.ok(cases.length > 0);
    assertNoProblems(cases);
  });

  FLAVOR_NAMES.forEach((flavor) => {
    it(`reprints every ${flavor} entry of translations.json from its typed fields`, function () {
      const cases = translationEntries()
        .filter((e) => e.flavor === flavor)
        .map((e) => ({ flavor, query: e.query, where: `[${e.scenario}]` }));
      assertNoProblems(cases);
    });
  });

  it('reprints every feature-file traversal from its typed fields', function () {
    const cases = featureTraversals().map((t) => ({
      flavor: 'canonical',
      query: t.query,
      where: `${t.file}:${t.line}`,
    }));
    assertNoProblems(cases);
  });

  it('collapses comments and line breaks to one space', function () {
    const result = readGremlin('g.V()  // first\n  .out() /* then */ .count()', 'java');
    assert.ok(result.ok);
    assert.strictEqual(reprint(result.tree), 'g.V() .out() .count()');
  });
});

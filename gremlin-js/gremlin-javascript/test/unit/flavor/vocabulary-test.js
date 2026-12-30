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
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { vocabulary } from '../../../lib/language/flavor/generated/vocabulary.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const grammarPath = path.resolve(__dirname, '../../../../../gremlin-language/src/main/antlr4/Gremlin.g4');
const grammarText = fs.readFileSync(grammarPath, 'utf8');

// A small reader of Gremlin.g4, independent of the generator: each parser rule becomes its list of flat
// alternatives (a group with `|` gives one sequence per choice, `?` and `*` with and without the part,
// `+` one copy), and each lexer rule that is one quoted string becomes its text.
function readRules(text) {
  const tokenPattern =
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\])*'|\[(?:\\.|[^\]\\])*\]|\{[^}]*\}|#\s*\w+|->|\w+|\S/g;
  const tokens = (text.match(tokenPattern) || []).filter((t) => !t.startsWith('//') && !t.startsWith('/*'));
  const parser = new Map();
  const lexer = new Map();
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i] === 'grammar') {
      i = tokens.indexOf(';', i) + 1;
      continue;
    }
    if (tokens[i] === 'fragment') {
      i++;
    }
    const name = tokens[i];
    assert.strictEqual(tokens[i + 1], ':', `rule ${name} should be followed by ':'`);
    let depth = 0;
    let end = i + 2;
    while (depth > 0 || tokens[end] !== ';') {
      depth += tokens[end] === '(' ? 1 : tokens[end] === ')' ? -1 : 0;
      end++;
    }
    const body = tokens.slice(i + 2, end).filter((t) => !t.startsWith('#'));
    if (/^[a-z]/.test(name)) {
      parser.set(name, expand(body));
    } else if (body.length === 1 && body[0].startsWith("'")) {
      lexer.set(name, body[0].slice(1, -1));
    }
    i = end + 1;
  }
  return { parser, lexer };
}

function expand(body) {
  let pos = 0;
  const alternatives = () => {
    const result = [];
    let sequences = [[]];
    while (pos < body.length && body[pos] !== ')') {
      const t = body[pos++];
      if (t === '|') {
        result.push(...sequences);
        sequences = [[]];
        continue;
      }
      let choices = t === '(' ? alternatives() : [[t]];
      if (t === '(') {
        pos++;
      }
      const suffix = body[pos];
      if (suffix === '?' || suffix === '*' || suffix === '+') {
        pos++;
        if (suffix !== '+') {
          choices = [[], ...choices];
        }
      }
      sequences = sequences.flatMap((s) => choices.map((c) => [...s, ...c]));
    }
    result.push(...sequences);
    return result;
  };
  return alternatives();
}

const { parser, lexer } = readRules(grammarText);
const isK = (t) => typeof t === 'string' && /^K_/.test(t) && lexer.has(t);
const isRuleRef = (seq) => seq.length === 1 && parser.has(seq[0]);
const leaves = (aggregate) =>
  parser
    .get(aggregate)
    .filter(isRuleRef)
    .map((s) => s[0]);

const byRuleAndKeyword = (a, b) => a.rule.localeCompare(b.rule) || String(a.keyword).localeCompare(String(b.keyword));
const sorted = (entries) => [...entries].sort(byRuleAndKeyword);

function assertNoDuplicates(entries, key) {
  const seen = new Set(entries.map(key));
  assert.strictEqual(seen.size, entries.length, 'the vocabulary should hold each entry once');
}

describe('Generated Gremlin vocabulary', function () {
  const methodCategories = {
    steps: 'traversalMethod',
    sourceSelfMethods: 'traversalSourceSelfMethod',
    spawnMethods: 'traversalSourceSpawnMethod',
    terminals: 'traversalTerminalMethod',
  };

  for (const [field, aggregate] of Object.entries(methodCategories)) {
    it(`lists every leaf rule of ${aggregate} with its keyword as ${field}`, function () {
      const expected = leaves(aggregate).map((rule) => {
        const firsts = [...new Set(parser.get(rule).map((s) => s[0]))];
        assert.strictEqual(firsts.length, 1, `${rule} should start with one keyword`);
        assert.ok(isK(firsts[0]), `${rule} should start with a keyword token`);
        return { rule, keyword: lexer.get(firsts[0]) };
      });
      assertNoDuplicates(vocabulary[field], (e) => e.rule);
      assert.deepStrictEqual(sorted(vocabulary[field]), sorted(expected));
    });
  }

  it('lists traversalMethod_and, which has no alternative label, as a step', function () {
    assert.ok(vocabulary.steps.some((e) => e.rule === 'traversalMethod_and' && e.keyword === 'and'));
  });

  it('lists every predicate with its class and every method that chains predicates', function () {
    const expected = [];
    for (const seq of parser.get('traversalPredicate')) {
      if (isRuleRef(seq)) {
        const rule = seq[0];
        const qualified = parser.get(rule).filter((s) => s[1] === 'DOT');
        const classes = [...new Set(qualified.map((s) => lexer.get(s[0])))];
        const members = [...new Set(qualified.map((s) => lexer.get(s[2])))];
        assert.strictEqual(classes.length, 1, `${rule} should have one class`);
        assert.strictEqual(members.length, 1, `${rule} should have one member`);
        expected.push({ rule, classKeyword: classes[0], keyword: members[0] });
      } else {
        assert.strictEqual(seq[0], 'traversalPredicate');
        expected.push({ rule: 'traversalPredicate', classKeyword: null, keyword: lexer.get(seq[2]) });
      }
    }
    const unique = expected.filter(
      (e, i) => expected.findIndex((o) => o.rule === e.rule && o.keyword === e.keyword) === i,
    );
    assertNoDuplicates(vocabulary.predicates, (e) => `${e.rule} ${e.keyword}`);
    assert.deepStrictEqual(sorted(vocabulary.predicates), sorted(unique));
  });

  describe('enums', function () {
    const predicateRules = new Set(['traversalPredicate', ...leaves('traversalPredicate')]);

    // A member form: K_M or K_C DOT K_M, then nothing or an argument list from LPAREN to the last RPAREN.
    const form = (s) => {
      const tail = (n) => s.length === n || (s[n] === 'LPAREN' && s.at(-1) === 'RPAREN');
      if (isK(s[0]) && s[1] === 'DOT' && isK(s[2]) && tail(3)) {
        return { cls: lexer.get(s[0]), member: lexer.get(s[2]), qualified: true, call: s.length > 3 };
      }
      if (isK(s[0]) && tail(1)) {
        return { cls: null, member: lexer.get(s[0]), qualified: false, call: s.length > 1 };
      }
      return null;
    };

    // The member forms a rule collects through the rules it references, or null when any alternative is
    // neither a member form nor a single reference to a rule that collects forms.
    const collect = (rule, stack = []) => {
      if (predicateRules.has(rule) || stack.includes(rule)) {
        return null;
      }
      const forms = [];
      for (const seq of parser.get(rule)) {
        const f = form(seq);
        if (f) {
          forms.push(f);
          continue;
        }
        const inner = isRuleRef(seq) ? collect(seq[0], [...stack, rule]) : null;
        if (inner === null) {
          return null;
        }
        forms.push(...inner);
      }
      return forms;
    };

    const shaped = new Map();
    for (const rule of parser.keys()) {
      const forms = collect(rule);
      if (forms === null) {
        continue;
      }
      const classes = new Set(forms.filter((f) => f.qualified).map((f) => f.cls));
      if (classes.size === 1) {
        shaped.set(rule, { cls: [...classes][0], forms });
      }
    }
    const referencedByShaped = new Set(
      [...shaped.keys()].flatMap((rule) =>
        parser
          .get(rule)
          .filter(isRuleRef)
          .map((s) => s[0]),
      ),
    );
    const expected = [...shaped]
      .filter(([rule]) => !referencedByShaped.has(rule))
      .map(([rule, { cls, forms }]) => {
        const members = new Map();
        for (const f of forms) {
          const m = members.get(f.member) || { keyword: f.member, qualified: false, bare: false, call: false };
          m.qualified ||= f.qualified;
          m.bare ||= !f.qualified;
          m.call ||= f.call;
          members.set(f.member, m);
        }
        return { rule, classKeyword: cls, members: [...members.values()] };
      });

    const normalize = (enums) =>
      [...enums]
        .map((e) => ({
          rule: e.rule,
          classKeyword: e.classKeyword,
          members: [...e.members].map((m) => ({ ...m })).sort((a, b) => a.keyword.localeCompare(b.keyword)),
        }))
        .sort((a, b) => a.rule.localeCompare(b.rule));

    it('lists every enum root with every member and its qualified, bare and call forms', function () {
      assertNoDuplicates(vocabulary.enums, (e) => e.rule);
      for (const e of vocabulary.enums) {
        assertNoDuplicates(e.members, (m) => m.keyword);
      }
      assert.deepStrictEqual(normalize(vocabulary.enums), normalize(expected));
    });

    const member = (classKeyword, keyword, rule) => {
      const e = vocabulary.enums.find((x) => x.classKeyword === classKeyword && (!rule || x.rule === rule));
      assert.ok(e, `an enum with class ${classKeyword} should be listed`);
      const m = e.members.find((x) => x.keyword === keyword);
      assert.ok(m, `${classKeyword} should have member ${keyword}`);
      return m;
    };

    it('reads T.id and bare id as members of T', function () {
      const m = member('T', 'id');
      assert.strictEqual(m.bare, true);
      assert.strictEqual(m.qualified, true);
    });

    it('reads Direction.OUT and bare OUT as members of Direction', function () {
      const m = member('Direction', 'OUT');
      assert.strictEqual(m.bare, true);
      assert.strictEqual(m.qualified, true);
    });

    it('reads single(x) as a call form of Cardinality', function () {
      assert.strictEqual(member('Cardinality', 'single').call, true);
    });

    it('reads Model.CARTESIAN of geoModel only with its class', function () {
      assert.strictEqual(member('Model', 'CARTESIAN', 'geoModel').bare, false);
    });
  });

  it('lists every literal constructor reachable from genericLiteral', function () {
    const enumOrPredicate = new Set(['traversalPredicate', ...leaves('traversalPredicate')]);
    for (const e of vocabulary.enums) {
      enumOrPredicate.add(e.rule);
    }
    // the rules an enum root reaches are enum rules too
    const reachUnder = (rule) => {
      for (const s of parser.get(rule)) {
        if (isRuleRef(s) && !enumOrPredicate.has(s[0])) {
          enumOrPredicate.add(s[0]);
          reachUnder(s[0]);
        }
      }
    };
    vocabulary.enums.forEach((e) => reachUnder(e.rule));
    const skip = new Set(['nestedTraversal', 'terminatedTraversal', ...enumOrPredicate]);
    const expected = [];
    const seen = new Set();
    const visit = (rule) => {
      if (seen.has(rule) || skip.has(rule)) {
        return;
      }
      seen.add(rule);
      for (const s of parser.get(rule)) {
        if (isK(s[0]) && s[1] === 'LPAREN' && !expected.some((e) => e.rule === rule && e.keyword === lexer.get(s[0]))) {
          expected.push({ rule, keyword: lexer.get(s[0]) });
        }
        s.filter((t) => parser.has(t)).forEach(visit);
      }
    };
    visit('genericLiteral');
    assertNoDuplicates(vocabulary.literalConstructors, (e) => `${e.rule} ${e.keyword}`);
    assert.deepStrictEqual(sorted(vocabulary.literalConstructors), sorted(expected));
    assert.ok(vocabulary.literalConstructors.some((e) => e.rule === 'pdtLiteral' && e.keyword === 'PDT'));
  });

  it('lists exactly the alternatives marked deprecated', function () {
    const expected = [];
    let rule = null;
    for (const line of grammarText.split(/\r?\n/)) {
      const start = /^(?:fragment\s+)?([A-Za-z]\w*)\s*$/.exec(line);
      if (start) {
        rule = start[1];
      }
      if (/\/\/\s*deprecated\s*$/.test(line)) {
        const label = /#\s*(\w+)/.exec(line);
        const keyword = /^\s*[:|]\s*(K_\w+)/.exec(line);
        expected.push({
          rule,
          label: label ? label[1] : null,
          keyword: keyword ? lexer.get(keyword[1]) : null,
        });
      }
    }
    assert.deepStrictEqual(sorted(vocabulary.deprecated), sorted(expected));
  });

  for (const field of ['identifierStart', 'identifierPart']) {
    it(`gives ${field} as non-empty sorted ranges`, function () {
      const ranges = vocabulary[field];
      assert.ok(ranges.length > 0);
      ranges.forEach(([lo, hi], i) => {
        assert.ok(lo <= hi, `range ${i} should not be reversed`);
        if (i > 0) {
          assert.ok(lo > ranges[i - 1][1], `range ${i} should follow range ${i - 1}`);
        }
      });
    });
  }
});

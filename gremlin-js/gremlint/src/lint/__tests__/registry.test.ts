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
import { FLAVOR_NAMES } from 'gremlin/language/flavor';
import type { LintRule } from '../rule.js';
import { RULES } from '../rules/index.js';
import { missingCases, RuleCases } from './ruleCases.js';

const RULE_TESTS = path.join(__dirname, '..', 'rules', '__tests__');
const README = path.join(__dirname, '..', '..', '..', 'README.md');
const OPERATIONAL_CODES = ['rule-failed', 'fix-changed-meaning'];

/** The rule ids of the README's lint rules table, from the first cell of each row after the header. */
const readmeRuleIds = (): string[] => {
  const lines = fs.readFileSync(README, 'utf8').split(/\r?\n/);
  const heading = lines.findIndex((line) => /^#+ Lint rules$/.test(line));
  if (heading < 0) throw new Error('README.md has no "Lint rules" section');
  const table = lines.slice(heading + 1).findIndex((line) => line.startsWith('|'));
  if (table < 0) throw new Error('The "Lint rules" section of README.md has no table');
  const rows: string[] = [];
  for (const line of lines.slice(heading + 1 + table + 2)) {
    if (!line.startsWith('|')) break;
    rows.push(line);
  }
  return rows.map((row) =>
    row
      .split('|')[1]
      .trim()
      .replace(/^`(.*)`$/, '$1'),
  );
};

/**
 * The cases a rule's test file passes to ruleCases, found by loading the file with ruleCases set to record them and
 * the test globals stubbed, so that loading it defines no tests here.
 */
const casesOf = (rule: LintRule<any>): RuleCases[] => {
  const found: { rule: LintRule<any>; cases: RuleCases }[] = [];
  const globals = globalThis as Record<string, unknown>;
  const names = ['describe', 'test', 'it', 'beforeAll', 'beforeEach', 'afterAll', 'afterEach'];
  const saved = names.map((name) => globals[name]);
  const noop = Object.assign(() => undefined, { each: () => () => undefined, skip: () => undefined });
  for (const name of names) globals[name] = noop;
  globals.describe = Object.assign((_name: string, body: () => void) => body(), { each: () => () => undefined });
  try {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const helper = require('./ruleCases') as typeof import('./ruleCases.js');
      helper.collectRuleCases(found);
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require(path.join(RULE_TESTS, `${rule.id}.test.ts`));
    });
  } finally {
    names.forEach((name, i) => (globals[name] = saved[i]));
  }
  return found.filter((f) => f.rule.id === rule.id).map((f) => f.cases);
};

describe('the lint rule registry', () => {
  test('has unique rule ids', () => {
    const ids = RULES.map((rule) => rule.id);
    expect(ids).toEqual([...new Set(ids)]);
  });

  test('uses no lint code of a gremlint failure as a rule id', () => {
    expect(RULES.map((rule) => rule.id).filter((id) => OPERATIONAL_CODES.includes(id))).toEqual([]);
  });

  test('lists exactly its rules in the README table', () => {
    expect(readmeRuleIds().sort()).toEqual(RULES.map((rule) => rule.id).sort());
  });

  for (const rule of RULES) {
    describe(rule.id, () => {
      test('has a kebab-case id', () => {
        expect(rule.id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      });

      test('names only known flavors', () => {
        if (rule.flavors !== 'all') {
          expect(rule.flavors.length).toBeGreaterThan(0);
          expect(rule.flavors.filter((flavor) => !FLAVOR_NAMES.includes(flavor))).toEqual([]);
        }
      });

      test('has a test file that defines the cases the rule needs', () => {
        expect(fs.existsSync(path.join(RULE_TESTS, `${rule.id}.test.ts`))).toBe(true);
        const cases = casesOf(rule);
        expect(cases.length).toBeGreaterThan(0);
        const merged: RuleCases = {
          valid: cases.flatMap((c) => c.valid),
          invalid: cases.flatMap((c) => c.invalid),
        };
        expect(missingCases(rule, merged)).toEqual([]);
      });
    });
  }
});

describe('the case contract of a rule', () => {
  const rule = (flavors: LintRule['flavors']): LintRule => ({
    id: 'sample-rule',
    description: 'A rule for this test.',
    defaultSetting: 'warning',
    flavors,
    check: () => undefined,
  });

  test('asks every flavor of a rule for all flavors for a valid and an invalid case', () => {
    expect(missingCases(rule('all'), { valid: [], invalid: [] })).toHaveLength(2 * FLAVOR_NAMES.length);
  });

  test('asks a rule for some flavors for a case in a flavor it does not apply to', () => {
    const cases: RuleCases = {
      valid: [{ flavor: 'python', query: 'g.V()' }],
      invalid: [{ flavor: 'python', query: 'g.V()', diagnostics: [] }],
    };
    expect(missingCases(rule(['python']), cases)).toEqual(['a case in a flavor the rule does not apply to']);
    expect(
      missingCases(rule(['python']), { ...cases, valid: [...cases.valid, { flavor: 'go', query: 'g.V()' }] }),
    ).toEqual([]);
  });
});

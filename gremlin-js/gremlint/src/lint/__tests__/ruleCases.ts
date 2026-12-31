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

import { FLAVOR_NAMES, FlavorName, positionOf } from 'gremlin/language/flavor';
import { lint } from '../../api/lint.js';
import type { FixEdit, GremlintDiagnostic, RuleConfig } from '../../api/types.js';
import type { LintRule } from '../rule.js';

export interface ValidCase {
  readonly flavor: FlavorName;
  readonly query: string;
  readonly options?: unknown;
}

export interface InvalidCase extends ValidCase {
  /** The rule's findings, in order: the line and column of each span's start and the column of its end. */
  readonly diagnostics: readonly { readonly line: number; readonly column: number; readonly endColumn: number }[];
  /** The text after the findings' safe fixes are applied. */
  readonly output?: string;
}

export interface RuleCases {
  readonly valid: readonly ValidCase[];
  readonly invalid: readonly InvalidCase[];
}

/**
 * When set, `ruleCases` records its arguments here and defines no tests, so the registry test can check that each
 * rule's test file has the cases the rule contract asks for.
 */
let collector: { rule: LintRule<any>; cases: RuleCases }[] | undefined;

export const collectRuleCases = (into: { rule: LintRule<any>; cases: RuleCases }[]): void => {
  collector = into;
};

/** What a rule's cases lack: for each flavor it applies to, a valid and an invalid case; for a rule that applies to
 *  some flavors only, a valid case in a flavor it does not apply to. */
export const missingCases = (rule: LintRule<any>, cases: RuleCases): string[] => {
  const flavors = rule.flavors === 'all' ? FLAVOR_NAMES : rule.flavors;
  const missing: string[] = [];
  for (const flavor of flavors) {
    if (!cases.valid.some((c) => c.flavor === flavor)) missing.push(`a valid ${flavor} case`);
    if (!cases.invalid.some((c) => c.flavor === flavor)) missing.push(`an invalid ${flavor} case`);
  }
  if (rule.flavors !== 'all' && !cases.valid.some((c) => !flavors.includes(c.flavor))) {
    missing.push('a case in a flavor the rule does not apply to');
  }
  return missing;
};

const configFor = (rule: LintRule<any>, options: unknown): RuleConfig => {
  const setting = rule.defaultSetting === 'off' ? 'warning' : rule.defaultSetting;
  return { [rule.id]: options === undefined ? setting : [setting, options] };
};

const findings = (rule: LintRule<any>, c: ValidCase): GremlintDiagnostic[] => {
  const result = lint(c.query, c.flavor, { rules: configFor(rule, c.options) });
  expect(result.fixed).not.toBeNull();
  expect(result.diagnostics.filter((d) => d.code === 'rule-failed')).toEqual([]);
  return result.diagnostics.filter((d) => d.source === 'lint' && d.code === rule.id);
};

const applyEdits = (text: string, edits: readonly FixEdit[]): string =>
  [...edits]
    .sort((a, b) => b.span.start - a.span.start)
    .reduce((out, edit) => out.slice(0, edit.span.start) + edit.text + out.slice(edit.span.end), text);

/** Defines the tests of one rule: each valid case reports nothing, each invalid case reports exactly its findings. */
export function ruleCases(rule: LintRule<any>, cases: RuleCases): void {
  if (collector) {
    collector.push({ rule, cases });
    return;
  }
  describe(rule.id, () => {
    test('has the cases every rule needs', () => {
      expect(missingCases(rule, cases)).toEqual([]);
    });

    if (cases.valid.length > 0)
      describe('valid', () => {
        test.each(cases.valid.map((c) => [c.flavor, c.query, c] as const))('%s: %s', (_flavor, _query, c) => {
          expect(findings(rule, c)).toEqual([]);
        });
      });

    if (cases.invalid.length > 0)
      describe('invalid', () => {
        test.each(cases.invalid.map((c) => [c.flavor, c.query, c] as const))('%s: %s', (_flavor, _query, c) => {
          const found = findings(rule, c);
          expect(
            found.map((d) => ({ line: d.line, column: d.column, endColumn: positionOf(c.query, d.span.end).column })),
          ).toEqual(c.diagnostics);
          if (c.output !== undefined) {
            const edits = found.filter((d) => d.fix?.kind === 'safe').flatMap((d) => d.fix!.edits);
            expect(applyEdits(c.query, edits)).toBe(c.output);
          }
        });
      });
  });
}

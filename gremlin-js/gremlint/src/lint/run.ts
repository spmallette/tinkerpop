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

import type { CanonicalResult, FlavorName, GremlinTree } from 'gremlin/language/flavor';
import { diagnosticAt } from '../api/result.js';
import type { FixEdit, GremlintDiagnostic, RuleConfig, RuleSetting, Severity } from '../api/types.js';
import { appliesTo, LintRule, RuleReport } from './rule.js';
import { RULES } from './rules/index.js';

/** A rule that is on, with its parsed options. */
export interface EnabledRule {
  readonly rule: LintRule<any>;
  readonly severity: Severity;
  readonly options: unknown;
}

const SETTINGS: readonly RuleSetting[] = ['error', 'warning', 'info', 'off'];

const isSetting = (value: unknown): value is RuleSetting => SETTINGS.includes(value as RuleSetting);

const settingError = (id: string): RangeError =>
  new RangeError(
    `The setting of rule ${JSON.stringify(id)} must be one of ${SETTINGS.join(', ')}, or a two-element array of a setting and the rule's options`,
  );

/**
 * Resolves the `rules` option against the registry, in registry order: each rule's configured or default setting
 * and its options, parsed by the rule. Rules that are off are left out; so are rules for another flavor.
 *
 * @throws RangeError for an unknown rule id, a bad setting or array shape, or options the rule rejects
 */
export function resolveRules(
  config: RuleConfig | undefined,
  flavor: FlavorName,
  registry: readonly LintRule<any>[] = RULES,
): EnabledRule[] {
  const byId = new Map(registry.map((rule) => [rule.id, rule]));
  for (const id of Object.keys(config ?? {})) {
    if (!byId.has(id)) {
      const known = registry.length > 0 ? registry.map((rule) => rule.id).join(', ') : 'none';
      throw new RangeError(`Unknown lint rule ${JSON.stringify(id)}; the rules are ${known}`);
    }
  }
  const enabled: EnabledRule[] = [];
  for (const rule of registry) {
    const value: unknown = config?.[rule.id];
    let setting: RuleSetting = rule.defaultSetting;
    let options: unknown = rule.options?.defaults;
    if (Array.isArray(value)) {
      if (value.length !== 2 || !isSetting(value[0])) throw settingError(rule.id);
      setting = value[0];
      if (rule.options) {
        options = rule.options.parse(value[1]);
      } else if (value[1] !== undefined) {
        throw new RangeError(`Rule ${JSON.stringify(rule.id)} takes no options`);
      }
    } else if (value !== undefined) {
      if (!isSetting(value)) throw settingError(rule.id);
      setting = value;
    }
    if (setting !== 'off' && appliesTo(rule, flavor)) enabled.push({ rule, severity: setting, options });
  }
  return enabled;
}

const describeEdit = (text: string, edit: FixEdit): string => {
  const old = text.slice(edit.span.start, edit.span.end);
  if (old === '') return `Insert \`${edit.text}\``;
  return edit.text === '' ? `Remove \`${old}\`` : `Replace \`${old}\` with \`${edit.text}\``;
};

const START = { start: 0, end: 0 };

/**
 * Runs the enabled rules over a read query, in order, and returns their reports as diagnostics. A rule that throws
 * has its reports dropped and gives one `rule-failed` error at the start of the text; the other rules still run.
 */
export function runRules(
  text: string,
  tree: GremlinTree,
  canonical: CanonicalResult,
  flavor: FlavorName,
  enabled: readonly EnabledRule[],
): GremlintDiagnostic[] {
  const diagnostics: GremlintDiagnostic[] = [];
  for (const { rule, severity, options } of enabled) {
    const reports: RuleReport[] = [];
    try {
      rule.check(tree, {
        flavor,
        options,
        report: (report) => {
          if (report.fix && !rule.fix) throw new Error(`rule ${rule.id} reported a fix but declares no fix kind`);
          reports.push(report);
        },
        canonical: () => canonical,
      });
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      const message = `The lint rule ${rule.id} failed: ${reason}. This is a gremlint bug; please report it.`;
      diagnostics.push(
        diagnosticAt(text, { source: 'lint', code: 'rule-failed', severity: 'error', message, span: START }),
      );
      continue;
    }
    for (const { span, message, fix } of reports) {
      diagnostics.push(
        diagnosticAt(text, {
          source: 'lint',
          code: rule.id,
          severity,
          message,
          span,
          ...(fix && rule.fix
            ? {
                fix: {
                  kind: rule.fix,
                  description: fix.map((edit) => describeEdit(text, edit)).join('; '),
                  edits: fix.map((edit) => ({ span: { ...edit.span }, text: edit.text })),
                },
              }
            : {}),
        }),
      );
    }
  }
  return diagnostics;
}

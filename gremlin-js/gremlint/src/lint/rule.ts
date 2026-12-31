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

import type { CanonicalResult, FlavorName, GremlinTree, SourceSpan } from 'gremlin/language/flavor';
import type { FixEdit, RuleSetting } from '../api/types.js';

export type { FixEdit, RuleSetting, Severity } from '../api/types.js';

/** One report of a rule. The kind of its fix is the rule's own `fix`. */
export interface RuleReport {
  readonly span: SourceSpan;
  /** One English sentence that names the offending text as the user wrote it, in the flavor's spelling. */
  readonly message: string;
  readonly fix?: FixEdit[];
}

export interface RuleContext<O> {
  readonly flavor: FlavorName;
  readonly options: O;
  report(report: RuleReport): void;
  /** canonicalize(tree), computed once per call. */
  canonical(): CanonicalResult;
}

/**
 * A lint rule: one module in `rules/<id>.ts`, registered in the array of `rules/index.ts`. A rule reads only the
 * classified tree, finding structure through the tree's typed fields and names through their canonical names, so a
 * rule written against one flavor's spelling sees every flavor's.
 */
export interface LintRule<O = undefined> {
  /** Kebab-case and unique, never reused for another meaning. */
  readonly id: string;
  /** One sentence, for the README rules table. */
  readonly description: string;
  readonly defaultSetting: RuleSetting;
  readonly flavors: readonly FlavorName[] | 'all';
  /** The kind of fix its reports may carry. */
  readonly fix?: 'safe' | 'suggestion';
  readonly options?: {
    readonly defaults: O;
    /** Throws RangeError naming the rule and the bad field. */
    parse(raw: unknown): O;
  };
  check(tree: GremlinTree, context: RuleContext<O>): void;
}

/** Whether `rule` applies to queries written in `flavor`. */
export const appliesTo = (rule: LintRule<any>, flavor: FlavorName): boolean =>
  rule.flavors === 'all' || rule.flavors.includes(flavor);

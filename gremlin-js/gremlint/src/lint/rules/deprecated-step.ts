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

import type { ArgsNode, FlavorName, Token } from 'gremlin/language/flavor';
import type { LintRule } from '../rule.js';
import { walk } from '../walk.js';

/** A step form that Gremlin.g4 marks deprecated: one alternative of a step's rule, told apart by its arguments. */
export interface DeprecatedStepForm {
  /** The label of the Gremlin.g4 alternative whose line ends in `// deprecated`. */
  readonly alternative: string;
  /** The step's canonical name. */
  readonly step: string;
  /** What the message says about the arguments. */
  readonly shape: string;
  /** Whether a call with these arguments is this form. */
  matches(args: ArgsNode): boolean;
  /** The form to use instead, in the GLV's own spelling. */
  replacement(flavor: FlavorName): string;
}

/** An argument the reader knows to be a traversal: an anonymous traversal, or a bare step that starts one. */
const isTraversal = (item: ArgsNode['items'][number]): boolean =>
  (item.kind === 'Chain' && item.role === 'nested-traversal') ||
  (item.kind === 'BareCall' && item.role === 'bare-step');

/** One entry per alternative of Gremlin.g4 marked deprecated. */
export const DEPRECATED_STEP_FORMS: readonly DeprecatedStepForm[] = [
  {
    alternative: 'traversalMethod_match_traversal',
    step: 'match',
    shape: 'traversal arguments',
    matches: (args) => args.items.some(isTraversal),
    replacement: (flavor) =>
      flavor === 'python' ? 'match(str)' : flavor === 'dotnet' || flavor === 'go' ? 'Match(string)' : 'match(String)',
  },
];

const formsByStep = new Map<string, DeprecatedStepForm[]>();
for (const form of DEPRECATED_STEP_FORMS) formsByStep.set(form.step, [...(formsByStep.get(form.step) ?? []), form]);

export const deprecatedStep: LintRule = {
  id: 'deprecated-step',
  description:
    'Reports a step form that the Gremlin grammar marks deprecated, such as `match()` with traversal arguments.',
  defaultSetting: 'warning',
  flavors: 'all',
  check(tree, context) {
    const visit = (call: { readonly name: Token; readonly args?: ArgsNode; readonly canonical?: string }): void => {
      if (call.canonical === undefined || call.args === undefined) return;
      const form = formsByStep.get(call.canonical)?.find((f) => f.matches(call.args!));
      if (form === undefined) return;
      context.report({
        span: call.name.span,
        message:
          `\`${call.name.text}()\` with ${form.shape} is deprecated since 4.0; ` +
          `use \`${form.replacement(context.flavor)}\``,
      });
    };
    walk(tree, {
      Link: (link) => {
        if (link.role === 'step') visit(link);
      },
      BareCall: (call) => {
        if (call.role === 'bare-step') visit(call);
      },
    });
  },
};

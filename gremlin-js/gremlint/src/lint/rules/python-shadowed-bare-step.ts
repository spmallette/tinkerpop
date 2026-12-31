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

import type { LintRule } from '../rule.js';
import { walk } from '../walk.js';

export const pythonShadowedBareStep: LintRule = {
  id: 'python-shadowed-bare-step',
  description:
    'Reports a bare gremlin-python call such as `values()` whose name `load_statics` binds to an enum member ' +
    'instead of the step, and suggests the `__.` prefix.',
  defaultSetting: 'error',
  flavors: ['python'],
  fix: 'suggestion',
  check(tree, context) {
    walk(tree, {
      BareCall: (call) => {
        if (call.role !== 'shadowed-step') return;
        const name = call.name.text;
        context.report({
          span: call.name.span,
          message:
            `\`${name}()\` does not call the step in gremlin-python, because \`load_statics\` binds \`${name}\` to ` +
            `an enum member; use \`__.${name}()\``,
          fix: [{ span: { start: call.name.span.start, end: call.name.span.start }, text: '__.' }],
        });
      },
    });
  },
};

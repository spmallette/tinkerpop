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

export const deprecatedAlias: LintRule = {
  id: 'deprecated-alias',
  description:
    'Reports a gremlin-python spelling that warns with a `DeprecationWarning`, such as `hasLabel`, and fixes it to ' +
    'the current spelling.',
  defaultSetting: 'warning',
  flavors: ['python'],
  fix: 'safe',
  check(tree, context) {
    walk(tree, {
      Link: (link) => {
        if (link.deprecated === undefined) return;
        const { current } = link.deprecated;
        context.report({
          span: link.name.span,
          message: `\`${link.name.text}\` is deprecated in gremlin-python; use \`${current}\``,
          fix: [{ span: link.name.span, text: current }],
        });
      },
    });
  },
};

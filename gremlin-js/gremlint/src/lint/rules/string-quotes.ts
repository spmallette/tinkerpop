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

import type { LiteralNode } from 'gremlin/language/flavor';
import type { LintRule } from '../rule.js';
import { walk } from '../walk.js';

export interface StringQuotesOptions {
  readonly prefer: 'double' | 'single';
}

const QUOTE = { double: '"', single: "'" } as const;

const optionError = (field: string, detail: string): RangeError =>
  new RangeError(`Rule "string-quotes" option ${JSON.stringify(field)} ${detail}`);

/**
 * The body of a string literal whose quote kinds mean the same, or undefined: a plain `'..'` or `".."` string with
 * no backslash and neither quote character in its body, and in Groovy no `$`, since a double-quoted Groovy string
 * with `$` interpolates. Python prefixed and triple-quoted strings, JavaScript templates, canonical suffixed strings
 * and anything canonicalize does not copy are left alone.
 */
const requotable = (literal: LiteralNode, groovy: boolean): { quote: string; body: string } | undefined => {
  if (literal.literal !== 'string' || literal.interpolated || literal.undecoded !== undefined) return undefined;
  if (literal.continued !== undefined) return undefined;
  const { text } = literal.token;
  const quote = text[0];
  if ((quote !== '"' && quote !== "'") || text.length < 2 || text[text.length - 1] !== quote) return undefined;
  const body = text.slice(1, -1);
  if (/["'\\]/.test(body) || (groovy && body.includes('$'))) return undefined;
  return { quote, body };
};

export const stringQuotes: LintRule<StringQuotesOptions> = {
  id: 'string-quotes',
  description:
    "Reports a string whose quotes differ from the `prefer` option (`'double'`, the default, or `'single'`) where " +
    'both quote kinds mean the same, and fixes its quotes.',
  defaultSetting: 'off',
  flavors: ['canonical', 'groovy', 'python', 'javascript'],
  fix: 'safe',
  options: {
    defaults: { prefer: 'double' },
    parse(raw) {
      if (raw === undefined) return { prefer: 'double' };
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new RangeError('The options of rule "string-quotes" must be an object such as { prefer: \'double\' }');
      }
      for (const key of Object.keys(raw)) {
        if (key !== 'prefer') throw optionError(key, 'is unknown; the only option is "prefer"');
      }
      const { prefer } = raw as { prefer?: unknown };
      if (prefer === undefined) return { prefer: 'double' };
      if (prefer !== 'double' && prefer !== 'single') throw optionError('prefer', "must be 'double' or 'single'");
      return { prefer };
    },
  },
  check(tree, context) {
    const wanted = QUOTE[context.options.prefer];
    const groovy = context.flavor === 'groovy';
    walk(tree, {
      Literal: (literal) => {
        const found = requotable(literal, groovy);
        if (found === undefined || found.quote === wanted) return;
        const kind = found.quote === '"' ? 'double' : 'single';
        context.report({
          span: literal.token.span,
          message: `\`${literal.token.text}\` is ${kind}-quoted; use ${context.options.prefer} quotes`,
          fix: [{ span: literal.token.span, text: wanted + found.body + wanted }],
        });
      },
    });
  },
};

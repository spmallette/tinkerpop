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

import type { FlavorName } from 'gremlin/language/flavor';

export type DotPosition = 'trailing' | 'leading';

/**
 * How the query's wrapper is printed.
 * - `as-written`: `await` and `;` are printed when the input has them, `await ` before the first line and `;` after
 *   the last token.
 * - `parens-on-root-break`: the query is rendered unwrapped first; when a break falls at bracket depth 0 it is
 *   rendered again inside `(` `)`. Parentheses in the input are not kept by themselves.
 * - `none`: the flavor has no wrapper.
 */
export type WrapperRule = 'as-written' | 'parens-on-root-break' | 'none';

/** The printing rules that differ between flavors. Everything else is shared by every flavor. */
export interface FlavorLayout {
  /** The dot positions the flavor allows; the first one is the default. */
  readonly dots: readonly DotPosition[];
  readonly wrapper: WrapperRule;
  /** Print a C# collection or object initializer as `{ 1, 2 }` flat, `{ }` empty, and one item per line after `{ `. */
  readonly paddedInitializer: boolean;
  /** How a keyed `=` is printed: tight in Python keyword arguments, spaced elsewhere. */
  readonly keyedEquals: '=' | ' = ';
  /** What goes before a trailing or end-of-query line comment. */
  readonly lineCommentGap: string;
  /** Write `,` after the last item when a comment puts the closing bracket of a list on its own line. */
  readonly commaBeforeLoneBracket: boolean;
}

const BRACE_FLAVOR: FlavorLayout = Object.freeze({
  dots: Object.freeze(['trailing', 'leading'] as const),
  wrapper: 'as-written',
  paddedInitializer: false,
  keyedEquals: ' = ',
  lineCommentGap: ' ',
  commaBeforeLoneBracket: false,
});

export const FLAVOR_LAYOUTS: Readonly<Record<FlavorName, FlavorLayout>> = Object.freeze({
  canonical: BRACE_FLAVOR,
  groovy: BRACE_FLAVOR,
  java: BRACE_FLAVOR,
  javascript: BRACE_FLAVOR,
  dotnet: Object.freeze({ ...BRACE_FLAVOR, paddedInitializer: true }),
  python: Object.freeze({
    ...BRACE_FLAVOR,
    wrapper: 'parens-on-root-break',
    keyedEquals: '=',
    lineCommentGap: '  ',
  }),
  go: Object.freeze({
    ...BRACE_FLAVOR,
    dots: Object.freeze(['trailing'] as const),
    wrapper: 'none',
    commaBeforeLoneBracket: true,
  }),
});

/** The dot position a call gets: leading only when asked for and the flavor allows it. */
export const dotPosition = (layout: FlavorLayout, leadingRequested: boolean): DotPosition =>
  leadingRequested && layout.dots.includes('leading') ? 'leading' : 'trailing';

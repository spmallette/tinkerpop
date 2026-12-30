/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * The flavor specs: for each flavor, the lexical forms and syntax switches the reader follows, and the host names it
 * accepts beside the Gremlin grammar's own. Internal to gremlin/language/flavor. A switch that is off makes the
 * construct a reader error; a sugar switch that is on only means the form is recognized and kept as written.
 */

import type { FlavorName } from '../spelling.js';
import { canonical } from './canonical.js';
import { groovy } from './groovy.js';
import { java } from './java.js';
import { python } from './python.js';
import { javascript } from './javascript.js';
import { dotnet } from './dotnet.js';
import { go } from './go.js';

/**
 * A string form, found by its delimiters only:
 * - `single` `'..'`, `double` `".."`;
 * - `triple-single` `'''..'''`, `triple-double` `"""..."""` (Groovy and Python);
 * - `char` a char or rune literal `'a'` (Java, C#, Go), `char-suffix` canonical `"a"c`;
 * - `text-block` Java `"""` followed by a line break;
 * - `slashy` Groovy `/../`, `dollar-slashy` Groovy `$/../$`;
 * - `template` JavaScript `` `..` ``;
 * - `verbatim` C# `@".."`, `interpolated` C# `$".."`, `interpolated-verbatim` C# `$@".."` and `@$".."`,
 *   `raw` C# `"""..."""` with three or more quotes, `interpolated-raw` C# `$"""..."""` with any number of `$`;
 * - `raw-backtick` Go `` `..` ``.
 */
export type StringForm =
  | 'single'
  | 'double'
  | 'triple-single'
  | 'triple-double'
  | 'char'
  | 'char-suffix'
  | 'text-block'
  | 'slashy'
  | 'dollar-slashy'
  | 'template'
  | 'verbatim'
  | 'interpolated'
  | 'interpolated-verbatim'
  | 'raw'
  | 'interpolated-raw'
  | 'raw-backtick';

/**
 * Which strings interpolate host values (kept unchecked):
 * - `none`;
 * - `dollar` Groovy: a `"`, `"""` or slashy string holding an unescaped `$` followed by an identifier start or `{`;
 * - `f-prefix` Python: a string whose prefix holds `f`;
 * - `template-placeholder` JavaScript: a template holding `${`;
 * - `dollar-prefix` C#: a string whose prefix holds `$`.
 */
export type InterpolationRule = 'none' | 'dollar' | 'f-prefix' | 'template-placeholder' | 'dollar-prefix';

/**
 * Where the host ends a statement at a line break, which the reader then rejects:
 * - `none`;
 * - `python` a break at bracket depth 0 that does not follow a `\`;
 * - `go` a break after an identifier, literal, `)`, `]` or `}` (a `/* *\/` comment holding a break counts as one);
 * - `groovy` a break between a name and `(` or `{`.
 */
export type LineRule = 'none' | 'python' | 'go' | 'groovy';

/**
 * A lambda or method-reference head:
 * - `arrow` `x ->` and `(..) ->`; `fat-arrow` `x =>` and `(..) =>`; `python-lambda` `lambda ..:`;
 * - `method-reference` `A::b`; `method-pointer` Groovy `a.&b`.
 */
export type LambdaHead = 'arrow' | 'fat-arrow' | 'python-lambda' | 'method-reference' | 'method-pointer';

/**
 * Where type arguments may stand: `none`; `witness` Java `.<T>name(` on any dotted call; `after-name` JavaScript
 * `name<T>(` and C# `Name<T>(`.
 */
export type TypeArgumentForm = 'none' | 'witness' | 'after-name';

/**
 * The variadic spread of an argument: `none`; `star` `*x` (Groovy, Python); `prefix-dots` `...x` (JavaScript);
 * `suffix-dots` `x...` as the last argument (Go).
 */
export type SpreadForm = 'none' | 'star' | 'prefix-dots' | 'suffix-dots';

/**
 * Property sugar, an uncalled link read as a property access:
 * - `none`;
 * - `groovy` any uncalled link after a source, spawn, step, sugar or `__`;
 * - `python` an uncalled link after a step, an index, sugar or `__` whose name is no step, spawn or alias.
 */
export type PropertySugar = 'none' | 'groovy' | 'python';

export interface SugarSwitches {
  readonly property: PropertySugar;
  /** A zero-argument call of a name that is not a grammar step, terminal or alias (Groovy `g.V().age()`). */
  readonly method: boolean;
  /** `[i]` after a traversal. */
  readonly index: boolean;
  /** `[a..b]` and `[a..<b]` after a traversal. */
  readonly range: boolean;
  /** `[a:b]` and `[a:b:c]` after a traversal. */
  readonly slice: boolean;
  /** `&` and `|` between two traversals. */
  readonly traversalOperators: boolean;
}

export interface CommentSyntax {
  /** The token that starts a comment to the end of the line. */
  readonly line: '//' | '#';
  /** Whether `/* .. *\/` comments exist. */
  readonly block: boolean;
}

export interface Wrappers {
  /** A leading `await`. */
  readonly await: boolean;
  /** A trailing `;`. */
  readonly semicolon: boolean;
  /** Parentheses enclosing the whole query. */
  readonly parentheses: boolean;
}

/** The host's spelling of the grammar's `true`, `false` and `null`. */
export interface LiteralWords {
  readonly true: string;
  readonly false: string;
  readonly null: string;
}

/**
 * A spelling the GLV keeps only with a deprecation warning, on the GLV class that defines it, and the current
 * spelling it delegates to.
 */
export interface DeprecatedAlias {
  readonly owner: string;
  readonly name: string;
  readonly current: string;
}

/** An enum member spelling the GLV accepts beside its own spelling of the grammar name. */
export interface MemberAlias {
  readonly classKeyword: string;
  readonly name: string;
  /** The member's keyword in the grammar. */
  readonly keyword: string;
}

export interface FlavorSpec {
  readonly name: FlavorName;
  readonly comments: CommentSyntax;
  readonly strings: readonly StringForm[];
  /** Python's string prefix letters, matched without case and in any combination; empty elsewhere. */
  readonly stringPrefixLetters: string;
  readonly interpolation: InterpolationRule;
  readonly integerSuffixes: readonly string[];
  /** Integer suffixes of unsigned types, which the grammar has none of (C#). */
  readonly unsignedIntegerSuffixes: readonly string[];
  readonly floatSuffixes: readonly string[];
  /** What a decimal number without a suffix means in the host. */
  readonly unsuffixedDecimal: 'double' | 'bigdecimal';
  readonly sugar: SugarSwitches;
  /** Groovy closures `{ .. }`. */
  readonly closures: boolean;
  readonly lambdaHeads: readonly LambdaHead[];
  readonly typeArguments: TypeArgumentForm;
  readonly wrappers: Wrappers;
  readonly lineRule: LineRule;
  readonly literalWords: LiteralWords;
  /** The names a query or nested traversal may start from as the anonymous root. */
  readonly anonymousRoots: readonly string[];
  /** Whether steps, predicates and enum members may be written bare, as static imports allow. */
  readonly bareStatics: boolean;
  readonly spread: SpreadForm;
  /** Host methods that end a query, which the grammar lacks; nothing may follow them. */
  readonly hostTerminals: readonly string[];
  /** Host source methods the grammar lacks, kept and unchecked. */
  readonly hostSourceMethods: readonly string[];
  readonly deprecatedAliases: readonly DeprecatedAlias[];
  readonly memberAliases: readonly MemberAlias[];
  /** Bare names the host binds to an enum member rather than to the step of the same name. */
  readonly shadowedBareNames: readonly string[];
  /** The package that qualifies the grammar's classes (Go `gremlingo`), or null. */
  readonly classQualifier: string | null;
  /** Grammar class names the host also declares unqualified, as its documentation recommends. */
  readonly classAliases: readonly string[];
}

export const FLAVOR_SPECS: Readonly<Record<FlavorName, FlavorSpec>> = Object.freeze({
  canonical,
  groovy,
  java,
  python,
  javascript,
  dotnet,
  go,
});

/** The spec of a flavor, or undefined for a name that is no flavor. */
export function flavorSpec(flavor: string): FlavorSpec | undefined {
  return Object.prototype.hasOwnProperty.call(FLAVOR_SPECS, flavor) ? FLAVOR_SPECS[flavor as FlavorName] : undefined;
}

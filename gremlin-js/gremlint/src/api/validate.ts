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

import { FLAVOR_NAMES, FlavorName } from 'gremlin/language/flavor';

const NAMES = FLAVOR_NAMES.join(', ');

const describe = (value: unknown): string =>
  value === null ? 'null' : Array.isArray(value) ? 'an array' : typeof value;

export const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const integerIn = (name: string, value: unknown, min: number, max: number): void => {
  const limits = max === Infinity ? `an integer of at least ${min}` : `an integer from ${min} to ${max}`;
  if (typeof value !== 'number') throw new TypeError(`${name} must be ${limits}, not ${describe(value)}`);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be ${limits}; got ${value}`);
  }
};

/** The check of each option, by name. An option given as `undefined` counts as omitted. */
const OPTION_CHECKS: Readonly<Record<string, (value: unknown) => void>> = {
  indentation: (value) => integerIn('indentation', value, 0, 1000),
  maxLineLength: (value) => integerIn('maxLineLength', value, 0, Infinity),
  shouldPlaceDotsAfterLineBreaks: (value) => {
    if (typeof value !== 'boolean') {
      throw new TypeError(`shouldPlaceDotsAfterLineBreaks must be a boolean, not ${describe(value)}`);
    }
  },
  // The identifier rule of the flavor is the reader's, which checks it before it reads anything.
  sourceName: (value) => {
    if (typeof value !== 'string') {
      throw new RangeError(`sourceName must be one identifier, as a string; got ${describe(value)}`);
    }
  },
  // The rule ids, settings and rule options are checked against the rule registry by the lint entry.
  rules: (value) => {
    if (!isPlainObject(value)) throw new TypeError(`rules must be a plain object, not ${describe(value)}`);
  },
  fix: (value) => {
    if (typeof value !== 'boolean') throw new TypeError(`fix must be a boolean, not ${describe(value)}`);
  },
};

/** The options `format` accepts. */
export const FORMAT_OPTIONS: readonly string[] = [
  'indentation',
  'maxLineLength',
  'shouldPlaceDotsAfterLineBreaks',
  'sourceName',
];

/** The options `lint` accepts. */
export const LINT_OPTIONS: readonly string[] = ['sourceName', 'rules', 'fix'];

/**
 * Checks the arguments of an entry function before any work is done, and throws on the first one that is wrong:
 * `TypeError` for a value of the wrong type, `RangeError` for a value out of range or an unknown option.
 *
 * @param accepted the option names the entry function takes
 */
export function validateInputs(text: unknown, flavor: unknown, options: unknown, accepted: readonly string[]): void {
  if (typeof text !== 'string') throw new TypeError(`text must be a string, not ${describe(text)}`);
  if (typeof flavor !== 'string') {
    const hint =
      typeof flavor === 'object' && flavor !== null
        ? '. The second argument is now the flavor: formatQuery(query, options) became format(query, flavor, options)'
        : '';
    throw new TypeError(`flavor must be one of ${NAMES}, not ${describe(flavor)}${hint}`);
  }
  if (!FLAVOR_NAMES.includes(flavor as FlavorName)) {
    throw new RangeError(`flavor must be one of ${NAMES}; got ${JSON.stringify(flavor)}`);
  }
  if (options === undefined) return;
  if (!isPlainObject(options)) throw new TypeError(`options must be a plain object, not ${describe(options)}`);
  for (const [key, value] of Object.entries(options)) {
    if (!accepted.includes(key)) {
      throw new RangeError(`Unknown option ${JSON.stringify(key)}; the options are ${accepted.join(', ')}`);
    }
    if (value !== undefined) OPTION_CHECKS[key](value);
  }
}

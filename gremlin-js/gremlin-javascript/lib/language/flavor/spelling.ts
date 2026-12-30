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
 * The spelling of Gremlin grammar names (steps, enum members, predicates, configuration keys) in each
 * Gremlin flavor. The translators use it to write a canonical name the way a flavor's GLV spells it.
 * This module imports nothing from antlr4ng or the generated grammar.
 */

export type FlavorName = 'canonical' | 'groovy' | 'java' | 'python' | 'javascript' | 'dotnet' | 'go';

/** The grammar context of a symbol, for flavors that spell a name differently by context. */
export type SpellingRule = 'step' | 'enum-member' | 'predicate' | 'gtype';

type Speller = (symbol: string, rule?: SpellingRule) => string;

const identity: Speller = (symbol) => symbol;

const TO_PYTHON_MAP: Record<string, string> = {
    'global': 'global_',
    'all': 'all_',
    'and': 'and_',
    'any': 'any_',
    'as': 'as_',
    'filter': 'filter_',
    'format': 'format_',
    'from': 'from_',
    'id': 'id_',
    'in': 'in_',
    'is': 'is_',
    'list': 'list_',
    'max': 'max_',
    'min': 'min_',
    'or': 'or_',
    'not': 'not_',
    'range': 'range_',
    'set': 'set_',
    'sum': 'sum_',
    'with': 'with_',
};

function toPython(symbol: string): string {
    return TO_PYTHON_MAP[symbol] ?? convertCamelCaseToSnakeCase(symbol);
}

function convertCamelCaseToSnakeCase(camelCase: string): string {
    if (!camelCase) return camelCase;
    // skip if this is a class/enum indicated by the first letter being upper case
    if (camelCase.charAt(0) === camelCase.charAt(0).toUpperCase() && /[A-Z]/.test(camelCase.charAt(0))) {
        return camelCase;
    }
    let result = '';
    for (const c of camelCase) {
        if (c >= 'A' && c <= 'Z') {
            result += '_' + c.toLowerCase();
        } else {
            result += c;
        }
    }
    return result;
}

const TO_JS_MAP: Record<string, string> = {
    'from': 'from_',
    'in': 'in_',
    'with': 'with_',
    'bigdecimal': 'bigDecimal',
    'bigint': 'bigInt',
};

function toJavascript(symbol: string): string {
    return TO_JS_MAP[symbol] ?? symbol;
}

const SPELLERS: Partial<Record<FlavorName, Speller>> = {
    canonical: identity,
    groovy: identity,
    java: identity,
    python: toPython,
    javascript: toJavascript,
};

/**
 * Spells a canonical Gremlin symbol as the given flavor writes it.
 *
 * @param flavor the flavor to spell for
 * @param canonicalSymbol the name as Gremlin.g4 writes it
 * @param rule the grammar context of the name, for flavors that spell by context
 */
export function toFlavor(flavor: FlavorName, canonicalSymbol: string, rule?: SpellingRule): string {
    const speller = SPELLERS[flavor];
    if (speller === undefined) {
        throw new Error(`No spelling is defined for flavor '${flavor}'`);
    }
    return speller(canonicalSymbol, rule);
}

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
export type SpellingRule = 'step' | 'enum-member' | 'predicate' | 'gtype' | 'terminal';

type Speller = (symbol: string, rule?: SpellingRule, argumentCount?: number) => string;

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

const GO_PACKAGE_NAME = 'gremlingo.';

const TO_GO_MAP: Record<string, string> = {
    'OUT': 'Out',
    'IN': 'In',
    'BOTH': 'Both',
    'bigdecimal': 'BigDecimal',
    'bigint': 'BigInt',
    'datetime': 'DateTime',
    'uuid': 'UUID',
    'vproperty': 'VProperty',
    'WithOptions': GO_PACKAGE_NAME + 'WithOptions',
    'IO': GO_PACKAGE_NAME + 'IO',
    '__': GO_PACKAGE_NAME + 'T__',
};

/**
 * Go has no method overloading, so a terminal is spelled by its argument count: the spelling at index n is
 * the one taking n arguments.
 */
const GO_TERMINALS_BY_ARGUMENT_COUNT: Record<string, readonly string[]> = {
    'next': ['Next', 'NextN'],
};

function toGo(symbol: string, rule?: SpellingRule, argumentCount?: number): string {
    if (rule === 'gtype') {
        return toGo(symbol.toLowerCase());
    }
    if (rule === 'terminal' && Object.prototype.hasOwnProperty.call(GO_TERMINALS_BY_ARGUMENT_COUNT, symbol)) {
        const spelling = GO_TERMINALS_BY_ARGUMENT_COUNT[symbol][argumentCount ?? 0];
        if (spelling !== undefined) return spelling;
    }
    if (symbol in TO_GO_MAP) {
        return TO_GO_MAP[symbol];
    }
    // Capitalize first letter (mirrors Java StringUtils.capitalize)
    return capitalize(symbol);
}

const TO_CS_MAP: Record<string, string> = {
    'graphml': 'GraphML',
    'graphson': 'GraphSON',
    'bigdecimal': 'BigDecimal',
    'bigint': 'BigInt',
    'datetime': 'DateTime',
    'uuid': 'UUID',
    'vproperty': 'VProperty',
};

// .NET enum members are capitalized without TO_CS_MAP; Direction's upper-case members are spelled in Pascal case.
const TO_CS_ENUM_MEMBER_MAP: Record<string, string> = {
    'OUT': 'Out',
    'IN': 'In',
    'BOTH': 'Both',
};

function toDotNet(symbol: string, rule?: SpellingRule): string {
    if (rule === 'enum-member') {
        return TO_CS_ENUM_MEMBER_MAP[symbol] ?? capitalize(symbol);
    }
    if (rule === 'gtype') {
        return toDotNet(symbol.toLowerCase());
    }
    return TO_CS_MAP[symbol] ?? capitalize(symbol);
}

function capitalize(s: string): string {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
}

const SPELLERS: Record<FlavorName, Speller> = {
    canonical: identity,
    groovy: identity,
    java: identity,
    python: toPython,
    javascript: toJavascript,
    go: toGo,
    dotnet: toDotNet,
};

/**
 * Spells a canonical Gremlin symbol as the given flavor writes it.
 *
 * @param flavor the flavor to spell for
 * @param canonicalSymbol the name as Gremlin.g4 writes it
 * @param rule the grammar context of the name, for flavors that spell by context
 * @param argumentCount the number of arguments of a `terminal`, for flavors that spell a terminal by it
 */
export function toFlavor(flavor: FlavorName, canonicalSymbol: string, rule?: SpellingRule,
                         argumentCount?: number): string {
    const speller = SPELLERS[flavor];
    if (speller === undefined) {
        throw new Error(`No spelling is defined for flavor '${flavor}'`);
    }
    return speller(canonicalSymbol, rule, argumentCount);
}

/**
 * Spells a member of a Gremlin enum class (`T.id`, `Direction.OUT`, `GType.INT`) as the flavor's GLV declares it.
 * GType members are written in one case per GLV, and .NET spells the other enum members in Pascal case.
 *
 * @param flavor the flavor to spell for
 * @param classKeyword the class as Gremlin.g4 writes it
 * @param keyword the member as Gremlin.g4 writes it
 */
export function toFlavorMember(flavor: FlavorName, classKeyword: string, keyword: string): string {
    if (classKeyword === 'GType') return GTYPE_MEMBER_SPELLERS[flavor](keyword);
    return flavor === 'dotnet' ? toDotNet(keyword, 'enum-member') : toFlavor(flavor, keyword);
}

const GTYPE_MEMBER_SPELLERS: Record<FlavorName, (keyword: string) => string> = {
    canonical: (keyword) => keyword,
    groovy: (keyword) => keyword,
    java: (keyword) => keyword,
    python: (keyword) => toPython(keyword.toUpperCase()),
    javascript: (keyword) => toJavascript(keyword.toLowerCase()),
    go: (keyword) => toGo(keyword, 'gtype'),
    dotnet: (keyword) => toDotNet(keyword, 'gtype'),
};

// spelled here rather than through toFlavor, whose spelling tables would look the name up on Object.prototype
const TO_STRING: Record<FlavorName, string> = {
    canonical: 'toString',
    groovy: 'toString',
    java: 'toString',
    python: 'to_string',
    javascript: 'toString',
    go: 'ToString',
    dotnet: 'ToString',
};

/** The flavor's spelling of the `toString()` that may end a query. */
export function toStringName(flavor: FlavorName): string {
    return TO_STRING[flavor];
}

const TERMINALS_BY_ARGUMENT_COUNT: Record<FlavorName, boolean> = {
    canonical: false,
    groovy: false,
    java: false,
    python: false,
    javascript: false,
    go: true,
    dotnet: false,
};

/**
 * Whether the flavor spells a terminal by its argument count (Go's `Next()` and `NextN(n)`), so that a terminal's
 * name is only known together with its arguments.
 */
export function spellsTerminalsByArgumentCount(flavor: FlavorName): boolean {
    return TERMINALS_BY_ARGUMENT_COUNT[flavor];
}

// the GLVs other than Java and Groovy write a cardinality call on a class of its own, CardinalityValue.single(x)
const CARDINALITY_VALUE_CLASS: Record<FlavorName, string | null> = {
    canonical: null,
    groovy: null,
    java: null,
    python: 'CardinalityValue',
    javascript: 'CardinalityValue',
    go: 'CardinalityValue',
    dotnet: 'CardinalityValue',
};

/** The class a flavor writes a cardinality call on, beside `Cardinality`, or null when it writes it on `Cardinality`. */
export function cardinalityValueClass(flavor: FlavorName): string | null {
    return CARDINALITY_VALUE_CLASS[flavor];
}

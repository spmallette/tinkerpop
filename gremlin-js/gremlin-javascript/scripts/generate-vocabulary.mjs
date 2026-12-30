#!/usr/bin/env node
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

/**
 * Generates lib/language/flavor/generated/vocabulary.ts from Gremlin.g4.
 *
 * The vocabulary lists the names the flavor reader needs to classify a query without loading the
 * ANTLR parser: the source, spawn, step and terminal names, the enum classes and their members, the
 * predicates, the literal constructors, the alternatives marked deprecated and the identifier
 * character ranges. Every list is derived from an aggregate rule of the grammar or from the shape of
 * its rules, never from alternative labels or a hand-written list of rule names, so a rule added to
 * the grammar shows up here when the vocabulary is regenerated.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GRAMMAR_PATH = path.resolve(__dirname, '../../../gremlin-language/src/main/antlr4/Gremlin.g4');
const QUOTE = String.fromCharCode(39);
const OUTPUT_PATH = path.resolve(__dirname, '../lib/language/flavor/generated/vocabulary.ts');

// ---------------------------------------------------------------------------------------------------------------
// Reading the grammar
// ---------------------------------------------------------------------------------------------------------------

/**
 * Splits grammar text into tokens. Comments are dropped, except that a line comment reading `deprecated`
 * becomes a `deprecated` token so the alternative it ends can be marked.
 */
function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) {
      i++;
    } else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) {
        throw new Error('Unterminated block comment in Gremlin.g4');
      }
      i = end + 2;
    } else if (text.startsWith('//', i)) {
      let end = text.indexOf('\n', i);
      if (end < 0) {
        end = text.length;
      }
      if (text.slice(i + 2, end).trim() === 'deprecated') {
        tokens.push({ type: 'deprecated' });
      }
      i = end;
    } else if (c === QUOTE) {
      let j = i + 1;
      let value = '';
      while (j < text.length && text[j] !== QUOTE) {
        if (text[j] === '\\') {
          value += text.slice(j, j + 2);
          j += 2;
        } else {
          value += text[j];
          j++;
        }
      }
      tokens.push({ type: 'string', value });
      i = j + 1;
    } else if (c === '[') {
      let j = i + 1;
      while (j < text.length && text[j] !== ']') {
        j += text[j] === '\\' ? 2 : 1;
      }
      tokens.push({ type: 'set', value: text.slice(i + 1, j) });
      i = j + 1;
    } else if (c === '{') {
      let depth = 0;
      let j = i;
      do {
        if (text[j] === '{') {
          depth++;
        } else if (text[j] === '}') {
          depth--;
        }
        j++;
      } while (depth > 0 && j < text.length);
      i = j;
    } else if (c === '#') {
      const m = /^#\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(text.slice(i));
      tokens.push({ type: 'label', value: m[1] });
      i += m[0].length;
    } else if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i));
      tokens.push({ type: 'name', value: m[0] });
      i += m[0].length;
    } else if (text.startsWith('->', i)) {
      tokens.push({ type: 'punct', value: '->' });
      i += 2;
    } else {
      tokens.push({ type: 'punct', value: c });
      i++;
    }
  }
  return tokens;
}

/** Groups the tokens into rules: `{ name, fragment, body }` with the body's tokens up to the closing `;`. */
function splitRules(tokens) {
  const rules = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t.type === 'name' && t.value === 'grammar') {
      while (tokens[i].value !== ';') {
        i++;
      }
      i++;
      continue;
    }
    let fragment = false;
    if (t.type === 'name' && t.value === 'fragment') {
      fragment = true;
      i++;
    }
    const name = tokens[i].value;
    if (tokens[i + 1].value !== ':') {
      throw new Error(`Expected ':' after rule ${name} in Gremlin.g4`);
    }
    i += 2;
    const body = [];
    let depth = 0;
    while (!(depth === 0 && tokens[i].type === 'punct' && tokens[i].value === ';')) {
      if (tokens[i].value === '(') {
        depth++;
      } else if (tokens[i].value === ')') {
        depth--;
      }
      body.push(tokens[i]);
      i++;
    }
    i++;
    rules.push({ name, fragment, body });
  }
  return rules;
}

/**
 * Parses a parser rule body into alternatives: `{ label, deprecated, elements }`, where an element is
 * `{ kind: 'ref', name, suffix }` or `{ kind: 'group', alternatives, suffix }`.
 */
function parseAlternatives(tokens) {
  let pos = 0;

  function parseBlock() {
    const alternatives = [];
    let current = { label: null, deprecated: false, elements: [] };
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'punct' && t.value === ')') {
        break;
      }
      pos++;
      if (t.type === 'punct' && t.value === '|') {
        alternatives.push(current);
        current = { label: null, deprecated: false, elements: [] };
      } else if (t.type === 'label') {
        current.label = t.value;
      } else if (t.type === 'deprecated') {
        // the comment closes the line of the alternative just read
        current.deprecated = true;
      } else if (t.type === 'punct' && t.value === '(') {
        const inner = parseBlock();
        pos++; // ')'
        current.elements.push({ kind: 'group', alternatives: inner, suffix: readSuffix() });
      } else if (t.type === 'name') {
        current.elements.push({ kind: 'ref', name: t.value, suffix: readSuffix() });
      } else if (t.type === 'string') {
        current.elements.push({ kind: 'literal', value: t.value, suffix: readSuffix() });
      } else {
        throw new Error(`Unexpected '${t.value}' in a parser rule of Gremlin.g4`);
      }
    }
    alternatives.push(current);
    return alternatives;
  }

  function readSuffix() {
    const t = tokens[pos];
    if (t && t.type === 'punct' && (t.value === '?' || t.value === '*' || t.value === '+')) {
      pos++;
      return t.value;
    }
    return '';
  }

  return parseBlock();
}

function readGrammar(text) {
  const rules = splitRules(tokenize(text));
  const parserRules = new Map();
  const lexerLiterals = new Map();
  const fragments = new Map();
  for (const rule of rules) {
    if (/^[a-z]/.test(rule.name)) {
      parserRules.set(rule.name, parseAlternatives(rule.body));
    } else if (rule.fragment) {
      fragments.set(rule.name, rule.body);
    } else if (rule.body.length === 1 && rule.body[0].type === 'string') {
      lexerLiterals.set(rule.name, rule.body[0].value);
    }
  }
  return { parserRules, lexerLiterals, fragments };
}

// ---------------------------------------------------------------------------------------------------------------
// Flat alternatives
// ---------------------------------------------------------------------------------------------------------------

function product(left, right) {
  const out = [];
  for (const a of left) {
    for (const b of right) {
      out.push(a.concat(b));
    }
  }
  return out;
}

/** Expands an alternative into flat sequences of token and rule names: `?` and `*` with and without, `+` once. */
function flatten(elements) {
  let sequences = [[]];
  for (const element of elements) {
    let options;
    if (element.kind === 'group') {
      options = element.alternatives.flatMap((alternative) => flatten(alternative.elements));
    } else if (element.kind === 'ref') {
      options = [[element.name]];
    } else {
      options = [[`'${element.value}'`]];
    }
    if (element.suffix === '?' || element.suffix === '*') {
      options = [[], ...options];
    }
    sequences = product(sequences, options);
  }
  return sequences;
}

// ---------------------------------------------------------------------------------------------------------------
// The vocabulary
// ---------------------------------------------------------------------------------------------------------------

function buildVocabulary({ parserRules, lexerLiterals, fragments }) {
  const flatCache = new Map();
  const flatOf = (name) => {
    if (!flatCache.has(name)) {
      flatCache.set(
        name,
        parserRules.get(name).flatMap((alternative) => flatten(alternative.elements)),
      );
    }
    return flatCache.get(name);
  };
  const isKeyword = (name) => name !== undefined && name.startsWith('K_') && lexerLiterals.has(name);
  const text = (name) => lexerLiterals.get(name);
  const isRule = (name) => parserRules.has(name);

  // The parser rules an aggregate rule lists as alternatives. An alternative that is not a single rule
  // reference is skipped only where the caller allows it (the predicate rule's `and`, `or`, `negate`).
  function leafRules(aggregate, allowOthers = false) {
    const leaves = [];
    for (const sequence of flatOf(aggregate)) {
      if (sequence.length === 1 && isRule(sequence[0])) {
        leaves.push(sequence[0]);
      } else if (!allowOthers) {
        throw new Error(`${aggregate} has an alternative that is not a single rule: ${sequence.join(' ')}`);
      }
    }
    return leaves;
  }

  function methods(aggregate) {
    return leafRules(aggregate).map((rule) => {
      const starts = new Set(flatOf(rule).map((sequence) => sequence[0]));
      if (starts.size !== 1 || !isKeyword([...starts][0])) {
        throw new Error(`${rule} does not start every alternative with the same keyword token`);
      }
      return { rule, keyword: text([...starts][0]) };
    });
  }

  // Predicates: each leaf rule of traversalPredicate is `K_<C> DOT K_<M> ...` or `K_<M> ...`; the
  // aggregate's own alternatives that chain predicates (`and`, `or`, `negate`) are methods on a predicate.
  const predicateRules = new Set(['traversalPredicate', ...leafRules('traversalPredicate', true)]);
  const predicates = [];
  for (const rule of leafRules('traversalPredicate', true)) {
    const classes = new Set();
    const members = new Set();
    for (const sequence of flatOf(rule)) {
      if (isKeyword(sequence[0]) && sequence[1] === 'DOT' && isKeyword(sequence[2])) {
        classes.add(sequence[0]);
        members.add(sequence[2]);
      } else if (isKeyword(sequence[0])) {
        members.add(sequence[0]);
      } else {
        throw new Error(`${rule} has an alternative that is no predicate form: ${sequence.join(' ')}`);
      }
    }
    if (classes.size !== 1 || members.size !== 1) {
      throw new Error(`${rule} does not name one predicate class and one member`);
    }
    predicates.push({ rule, classKeyword: text([...classes][0]), keyword: text([...members][0]) });
  }
  for (const sequence of flatOf('traversalPredicate')) {
    if (sequence.length === 1 && isRule(sequence[0])) {
      continue;
    }
    if (sequence[0] !== 'traversalPredicate' || sequence[1] !== 'DOT' || !isKeyword(sequence[2])) {
      throw new Error(`traversalPredicate has an unexpected alternative: ${sequence.join(' ')}`);
    }
    if (!predicates.some((p) => p.classKeyword === null && p.keyword === text(sequence[2]))) {
      predicates.push({ rule: 'traversalPredicate', classKeyword: null, keyword: text(sequence[2]) });
    }
  }

  // Enums. A member form is `K_<M>` (bare) or `K_<C> DOT K_<M>` (qualified), optionally followed by an
  // argument list from LPAREN to the final RPAREN (a call form).
  function memberForm(sequence) {
    const callFrom = (index) =>
      sequence.length === index || (sequence[index] === 'LPAREN' && sequence[sequence.length - 1] === 'RPAREN');
    if (isKeyword(sequence[0]) && sequence[1] === 'DOT' && isKeyword(sequence[2]) && callFrom(3)) {
      return { classToken: sequence[0], member: sequence[2], qualified: true, call: sequence.length > 3 };
    }
    if (isKeyword(sequence[0]) && callFrom(1)) {
      return { classToken: null, member: sequence[0], qualified: false, call: sequence.length > 1 };
    }
    return null;
  }

  // Rules whose every flat alternative is a member form or a single reference to another such rule.
  const candidates = new Set();
  for (const name of parserRules.keys()) {
    if (predicateRules.has(name)) {
      continue;
    }
    const ok = flatOf(name).every(
      (sequence) => memberForm(sequence) !== null || (sequence.length === 1 && isRule(sequence[0])),
    );
    if (ok) {
      candidates.add(name);
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const name of [...candidates]) {
      const refsOk = flatOf(name).every((sequence) => memberForm(sequence) !== null || candidates.has(sequence[0]));
      if (!refsOk) {
        candidates.delete(name);
        changed = true;
      }
    }
  }

  const formsCache = new Map();
  function formsOf(name, seen = new Set()) {
    if (formsCache.has(name)) {
      return formsCache.get(name);
    }
    if (seen.has(name)) {
      throw new Error(`The enum rule ${name} references itself`);
    }
    seen.add(name);
    const forms = [];
    for (const sequence of flatOf(name)) {
      const form = memberForm(sequence);
      forms.push(...(form !== null ? [form] : formsOf(sequence[0], seen)));
    }
    formsCache.set(name, forms);
    return forms;
  }

  const enumShaped = [...parserRules.keys()].filter((name) => {
    if (!candidates.has(name)) {
      return false;
    }
    const classes = new Set(
      formsOf(name)
        .filter((form) => form.qualified)
        .map((form) => form.classToken),
    );
    return classes.size === 1;
  });
  const referenced = new Set();
  for (const name of enumShaped) {
    for (const sequence of flatOf(name)) {
      if (memberForm(sequence) === null) {
        referenced.add(sequence[0]);
      }
    }
  }
  const enums = enumShaped
    .filter((name) => !referenced.has(name))
    .map((rule) => {
      const forms = formsOf(rule);
      const members = new Map();
      for (const form of forms) {
        const keyword = text(form.member);
        if (!members.has(keyword)) {
          members.set(keyword, { keyword, qualified: false, bare: false, call: false });
        }
        const member = members.get(keyword);
        if (form.qualified) {
          member.qualified = true;
        } else {
          member.bare = true;
        }
        if (form.call) {
          member.call = true;
        }
      }
      const classToken = forms.find((form) => form.qualified).classToken;
      return { rule, classKeyword: text(classToken), members: [...members.values()] };
    });

  // Literal constructors: every flat alternative starting with a keyword token and LPAREN, in every rule
  // reachable from genericLiteral, without entering traversals, enum rules or predicate rules.
  const excluded = new Set(['nestedTraversal', 'terminatedTraversal', ...enumShaped, ...predicateRules]);
  const literalConstructors = [];
  const visited = new Set();
  const queue = ['genericLiteral'];
  while (queue.length > 0) {
    const name = queue.shift();
    if (visited.has(name) || excluded.has(name)) {
      continue;
    }
    visited.add(name);
    for (const sequence of flatOf(name)) {
      if (isKeyword(sequence[0]) && sequence[1] === 'LPAREN') {
        const keyword = text(sequence[0]);
        if (!literalConstructors.some((entry) => entry.rule === name && entry.keyword === keyword)) {
          literalConstructors.push({ rule: name, keyword });
        }
      }
      for (const part of sequence) {
        if (isRule(part)) {
          queue.push(part);
        }
      }
    }
  }

  // Alternatives whose line ends in `// deprecated`.
  const deprecated = [];
  for (const [rule, alternatives] of parserRules) {
    for (const alternative of alternatives) {
      if (alternative.deprecated) {
        const first = flatten(alternative.elements)[0][0];
        deprecated.push({ rule, label: alternative.label, keyword: isKeyword(first) ? text(first) : null });
      }
    }
  }

  const identifierStart = ranges(fragments, 'IdentifierStart');
  const identifierPart = ranges(fragments, 'IdentifierPart');

  return {
    steps: methods('traversalMethod'),
    sourceSelfMethods: methods('traversalSourceSelfMethod'),
    spawnMethods: methods('traversalSourceSpawnMethod'),
    terminals: methods('traversalTerminalMethod'),
    enums,
    predicates,
    literalConstructors,
    deprecated,
    identifierStart,
    identifierPart,
  };
}

/** The code point ranges of a fragment made of `[...]` sets and references to other fragments, merged and sorted. */
function ranges(fragments, name) {
  const collected = [];
  for (const token of fragments.get(name)) {
    if (token.type === 'set') {
      const pattern = /\\u([0-9A-Fa-f]{4})(?:-\\u([0-9A-Fa-f]{4}))?/g;
      let rest = token.value;
      let m;
      while ((m = pattern.exec(token.value)) !== null) {
        const lo = parseInt(m[1], 16);
        collected.push([lo, m[2] ? parseInt(m[2], 16) : lo]);
        rest = rest.replace(m[0], '');
      }
      if (rest !== '') {
        throw new Error(`Unsupported character set [${token.value}] in ${name}`);
      }
    } else if (token.type === 'name') {
      collected.push(...ranges(fragments, token.value));
    } else if (!(token.type === 'punct' && token.value === '|')) {
      throw new Error(`Unsupported element in ${name}`);
    }
  }
  collected.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [lo, hi] of collected) {
    const last = merged[merged.length - 1];
    if (last && lo <= last[1] + 1) {
      last[1] = Math.max(last[1], hi);
    } else {
      merged.push([lo, hi]);
    }
  }
  return merged;
}

// ---------------------------------------------------------------------------------------------------------------
// Writing vocabulary.ts
// ---------------------------------------------------------------------------------------------------------------

const HEADER = `/*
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

// Generated from gremlin-language/src/main/antlr4/Gremlin.g4 by scripts/generate-vocabulary.mjs. Do not edit.

/** A step, source method, spawn or terminal: the grammar rule and the keyword it is written with. */
export interface VocabularyMethod {
  readonly rule: string;
  readonly keyword: string;
}

/** A member of an enum class and the forms the grammar accepts for it. */
export interface VocabularyEnumMember {
  readonly keyword: string;
  /** Written with its class, as in \`T.id\`. */
  readonly qualified: boolean;
  /** Written alone, as in \`id\`. */
  readonly bare: boolean;
  /** Written with an argument list, as in \`single(x)\`. */
  readonly call: boolean;
}

/** An enum class: the root rule that collects its members and the class keyword. */
export interface VocabularyEnum {
  readonly rule: string;
  readonly classKeyword: string;
  readonly members: readonly VocabularyEnumMember[];
}

/**
 * A predicate (\`P.gt\`, \`TextP.containing\`) with its class keyword, or, with a null class keyword,
 * a method called on a predicate (\`and\`, \`or\`, \`negate\`).
 */
export interface VocabularyPredicate {
  readonly rule: string;
  readonly classKeyword: string | null;
  readonly keyword: string;
}

/** A literal constructor such as \`datetime(..)\` or \`PDT(..)\`. */
export interface VocabularyLiteralConstructor {
  readonly rule: string;
  readonly keyword: string;
}

/** A grammar alternative marked deprecated, with its label and the keyword it starts with. */
export interface VocabularyDeprecated {
  readonly rule: string;
  readonly label: string | null;
  readonly keyword: string | null;
}

/** An inclusive range of UTF-16 code units. */
export type CodeRange = readonly [number, number];

export interface Vocabulary {
  readonly steps: readonly VocabularyMethod[];
  readonly sourceSelfMethods: readonly VocabularyMethod[];
  readonly spawnMethods: readonly VocabularyMethod[];
  readonly terminals: readonly VocabularyMethod[];
  readonly enums: readonly VocabularyEnum[];
  readonly predicates: readonly VocabularyPredicate[];
  readonly literalConstructors: readonly VocabularyLiteralConstructor[];
  readonly deprecated: readonly VocabularyDeprecated[];
  readonly identifierStart: readonly CodeRange[];
  readonly identifierPart: readonly CodeRange[];
}
`;

function literal(value) {
  if (value === null || typeof value !== 'object') {
    return typeof value === 'string' ? `'${value.replace(/\\/g, '\\\\').replace(/'/g, `\\${QUOTE}`)}'` : String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(literal).join(', ')}]`;
  }
  return `{ ${Object.entries(value)
    .map(([key, v]) => `${key}: ${literal(v)}`)
    .join(', ')} }`;
}

function render(vocabulary) {
  const lines = [HEADER, 'export const vocabulary: Vocabulary = {'];
  for (const [key, entries] of Object.entries(vocabulary)) {
    lines.push(`  ${key}: [`);
    for (const entry of entries) {
      if (key === 'enums') {
        lines.push('    {');
        lines.push(`      rule: ${literal(entry.rule)},`);
        lines.push(`      classKeyword: ${literal(entry.classKeyword)},`);
        lines.push('      members: [');
        for (const member of entry.members) {
          lines.push(`        ${literal(member)},`);
        }
        lines.push('      ],');
        lines.push('    },');
      } else if (key === 'identifierStart' || key === 'identifierPart') {
        const hex = (n) => `0x${n.toString(16).toUpperCase().padStart(4, '0')}`;
        lines.push(`    [${hex(entry[0])}, ${hex(entry[1])}],`);
      } else {
        lines.push(`    ${literal(entry)},`);
      }
    }
    lines.push('  ],');
  }
  lines.push('};', '');
  return lines.join('\n');
}

const vocabulary = buildVocabulary(readGrammar(fs.readFileSync(GRAMMAR_PATH, 'utf8')));
fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, render(vocabulary));

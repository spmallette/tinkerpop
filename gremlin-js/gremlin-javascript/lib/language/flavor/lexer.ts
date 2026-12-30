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
 * The lossless lexer of the flavor reader. It splits a query into significant tokens and the trivia between them
 * (whitespace, line breaks, comments and Python `\` continuations), so that concatenating each token's leading
 * trivia, text and trailing trivia gives the input back. It finds where each token ends by the flavor's lexical
 * table and never computes a value: strings are not decoded and numbers are not converted.
 *
 * Trivia up to the end of the line, the line break included, trails the previous token; the rest leads the next
 * token, and the end-of-input token carries the final leading trivia. Offsets are UTF-16 code units, and the lexer
 * steps through the input by code point, so no span splits a surrogate pair.
 */

import type { Diagnostic, ReaderErrorCode, SourceSpan, Token, Trivia } from './types.js';
import type { FlavorSpec, StringForm } from './spec/index.js';
import { positionOf } from './position.js';

/** What a significant token is. A `punct` token is an operator or a separator, told apart by its text. */
export type LexemeType = 'name' | 'number' | 'string' | 'char' | 'punct' | 'eof';

export interface Lexeme {
  readonly type: LexemeType;
  readonly token: Token;
  /** Strings and chars: the form the token is written in. */
  readonly form?: StringForm;
  /** Strings: whether the host interpolates values into it (Groovy GString, Python f, JavaScript template, C# $). */
  readonly interpolated?: boolean;
}

/** The significant tokens of a query in order, the last one the end of input; or the first lexer error. */
export type LexResult = { ok: true; lexemes: readonly Lexeme[] } | { ok: false; error: Diagnostic };

/** Lexes a query in a flavor. */
export function lex(text: string, spec: FlavorSpec): LexResult {
  try {
    return { ok: true, lexemes: new Lexer(text, spec).run() };
  } catch (e) {
    if (e instanceof LexFailure) {
      const { line, column } = positionOf(text, e.span.start);
      return { ok: false, error: { code: e.code, message: e.message, span: e.span, line, column } };
    }
    throw e;
  }
}

class LexFailure extends Error {
  constructor(
    readonly code: ReaderErrorCode,
    message: string,
    readonly span: SourceSpan,
  ) {
    super(message);
  }
}

interface MutableToken extends Token {
  readonly trailing: Trivia[];
}

interface StringScan {
  readonly end: number;
  readonly form: StringForm;
  readonly type: 'string' | 'char';
  readonly interpolated: boolean;
}

/** How the body of a quoted string is scanned. */
interface QuotedRules {
  /** A `\` escapes the next character. */
  readonly escapes: boolean;
  /** Line breaks may stand in the body. */
  readonly multiline: boolean;
  /** The closing quote doubled is a quote in the body (C# verbatim strings). */
  readonly doubledQuote: boolean;
  /**
   * Where host expressions are embedded: `dollar` `$` followed by `{` holds one, and `$` followed by an identifier
   * start or `{` interpolates (Groovy); `dollar-brace` only `${` (JavaScript templates); `brace` `{`, with `{{` and
   * `}}` standing for braces (Python f-strings, C# interpolated strings).
   */
  readonly holes: 'none' | 'dollar' | 'dollar-brace' | 'brace';
}

const CODE_LF = 0x0a;
const CODE_CR = 0x0d;
const CODE_BACKSLASH = 0x5c;

const IDENTIFIER_START = /[\p{L}\p{Nl}_$]/u;
const IDENTIFIER_PART = /[\p{L}\p{Nl}_$\p{Mn}\p{Mc}\p{Nd}\p{Pc}\u200c\u200d]/u;

/** Separators and the operators every flavor lexes; host operators stand in arguments as operator expressions. */
const COMMON_PUNCTUATION = [
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  '.',
  ':',
  ';',
  '=',
  '+',
  '-',
  '*',
  '/',
  '%',
  '^',
  '<',
  '>',
  '!',
  '?',
  '&',
  '|',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '**',
  '<<',
  '===',
  '!==',
  '??',
  '?.',
];

// '>' is never joined into '>>' or '>>>': the parser balances the '<' and '>' of type arguments such as
// List<List<String>>, and two adjacent '>' tokens are still read as one shift operator in an argument.

const punctuationCache = new Map<string, Map<string, readonly string[]>>();

/** The punctuation of a flavor, by first character, longest first. */
function punctuationOf(spec: FlavorSpec): Map<string, readonly string[]> {
  let byFirst = punctuationCache.get(spec.name);
  if (byFirst) return byFirst;
  const all = [...COMMON_PUNCTUATION];
  if (spec.lambdaHeads.includes('arrow')) all.push('->');
  if (spec.lambdaHeads.includes('fat-arrow')) all.push('=>');
  if (spec.lambdaHeads.includes('method-reference')) all.push('::');
  if (spec.lambdaHeads.includes('method-pointer')) all.push('.&');
  if (spec.spread === 'prefix-dots' || spec.spread === 'suffix-dots') all.push('...');
  if (spec.sugar.range) all.push('..', '..<');
  all.push(...spec.extraPunctuation);
  byFirst = new Map();
  for (const p of all) {
    const list = (byFirst.get(p[0]) as string[] | undefined) ?? [];
    if (!list.includes(p)) list.push(p);
    byFirst.set(p[0], list);
  }
  for (const list of byFirst.values()) (list as string[]).sort((a, b) => b.length - a.length);
  punctuationCache.set(spec.name, byFirst);
  return byFirst;
}

/** The tokens after which a Groovy slashy string may start, where an expression can start. */
const SLASHY_AFTER = new Set(['(', ',', '[', ':', '=', '{']);

/** The tokens after which a `.` followed by a digit is a member access, not the start of a number. */
const OPERAND_END = new Set([')', ']', '}']);

/** Whitespace other than a line break, in every flavor: space, tab and form feed. */
function isBlank(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\f';
}

function isDigit(c: number): boolean {
  return c >= 0x30 && c <= 0x39;
}

function isAsciiLetter(c: number): boolean {
  return (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
}

function isIdentifierStart(cp: number): boolean {
  if (cp < 0x80) return isAsciiLetter(cp) || cp === 0x5f || cp === 0x24;
  return cp < 0xd800 || cp > 0xdfff ? IDENTIFIER_START.test(String.fromCodePoint(cp)) : false;
}

function isIdentifierPart(cp: number): boolean {
  if (cp < 0x80) return isAsciiLetter(cp) || isDigit(cp) || cp === 0x5f || cp === 0x24;
  return cp < 0xd800 || cp > 0xdfff ? IDENTIFIER_PART.test(String.fromCodePoint(cp)) : false;
}

/** Whether a text is one identifier by the rule every flavor shares. */
export function isIdentifier(text: string): boolean {
  if (text.length === 0) return false;
  let i = 0;
  while (i < text.length) {
    const cp = text.codePointAt(i) as number;
    if (!(i === 0 ? isIdentifierStart(cp) : isIdentifierPart(cp))) return false;
    i += codePointLength(cp);
  }
  return true;
}

function codePointLength(cp: number): number {
  return cp > 0xffff ? 2 : 1;
}

/** A character as an error message names it. */
function describe(cp: number): string {
  if (cp < 0x20 || cp === 0x7f || (cp >= 0xd800 && cp <= 0xdfff)) {
    return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return `'${String.fromCodePoint(cp)}'`;
}

class Lexer {
  private pos = 0;
  private readonly lexemes: Lexeme[] = [];
  private pending: Trivia[] = [];
  private readonly punctuation: Map<string, readonly string[]>;
  private readonly strings: ReadonlySet<StringForm>;

  constructor(
    private readonly text: string,
    private readonly spec: FlavorSpec,
  ) {
    this.punctuation = punctuationOf(spec);
    this.strings = new Set(spec.strings);
  }

  run(): Lexeme[] {
    const { text } = this;
    while (this.pos < text.length) {
      const start = this.pos;
      const c = text.charCodeAt(start);
      if (isBlank(text[start])) {
        let end = start + 1;
        while (end < text.length && isBlank(text[end])) end++;
        this.trivia('whitespace', start, end);
      } else if (c === CODE_LF || c === CODE_CR) {
        this.trivia('newline', start, this.lineBreakEnd(start));
      } else if (c === CODE_BACKSLASH && this.spec.lineContinuation && this.isLineBreak(start + 1)) {
        this.trivia('line-continuation', start, this.lineBreakEnd(start + 1));
      } else if (this.startsLineComment(start)) {
        let end = start;
        while (end < text.length && text.charCodeAt(end) !== CODE_LF && text.charCodeAt(end) !== CODE_CR) end++;
        this.trivia('comment', start, end);
      } else if (this.spec.comments.block && text.startsWith('/*', start)) {
        const close = text.indexOf('*/', start + 2);
        if (close < 0) {
          throw new LexFailure('unterminated-comment', "The comment starting with '/*' is never closed.", {
            start,
            end: text.length,
          });
        }
        this.trivia('comment', start, close + 2);
      } else {
        this.significant(start);
      }
    }
    this.emit('eof', this.pos, this.pos);
    return this.lexemes;
  }

  private startsLineComment(i: number): boolean {
    return this.spec.comments.line === '#' ? this.text[i] === '#' : this.text.startsWith('//', i);
  }

  private isLineBreak(i: number): boolean {
    const c = this.text.charCodeAt(i);
    return c === CODE_LF || c === CODE_CR;
  }

  /** The end of the line break at i: `\r\n`, `\n` or `\r`. */
  private lineBreakEnd(i: number): number {
    return this.text.charCodeAt(i) === CODE_CR && this.text.charCodeAt(i + 1) === CODE_LF ? i + 2 : i + 1;
  }

  private trivia(kind: Trivia['kind'], start: number, end: number): void {
    this.pending.push({ kind, text: this.text.slice(start, end), span: { start, end } });
    this.pos = end;
  }

  private significant(start: number): void {
    const { text } = this;
    const cp = text.codePointAt(start) as number;
    const str = this.stringAt(start, true);
    if (str) {
      this.emit(str.type, start, str.end, str.form, str.interpolated);
      return;
    }
    if (this.spec.verbatimIdentifiers && cp === 0x40) {
      // A C# verbatim identifier, @name, whose value drops the '@'.
      const next = text.codePointAt(start + 1);
      if (next !== undefined && isIdentifierStart(next)) {
        this.emit('name', start, this.identifierEnd(start + 1));
        return;
      }
    }
    if (isIdentifierStart(cp)) {
      this.emit('name', start, this.identifierEnd(start));
      return;
    }
    if (isDigit(cp) || (cp === 0x2e && isDigit(text.charCodeAt(start + 1)) && !this.afterOperand())) {
      this.emit('number', start, this.numberEnd(start));
      return;
    }
    // without block comments, a '/*' in a flavor whose comments start with '//' is a comment it lacks, not an operator
    const { comments } = this.spec;
    if (comments.block || comments.line !== '//' || !text.startsWith('/*', start)) {
      for (const p of this.punctuation.get(text[start]) ?? []) {
        if (!text.startsWith(p, start)) continue;
        if (p === '?.' && isDigit(text.charCodeAt(start + 2))) continue;
        this.emit('punct', start, start + p.length);
        return;
      }
    }
    throw new LexFailure('unexpected-character', `Unexpected character ${describe(cp)}.`, {
      start,
      end: start + codePointLength(cp),
    });
  }

  private afterOperand(): boolean {
    const prev = this.lexemes[this.lexemes.length - 1];
    if (!prev) return false;
    return prev.type !== 'punct' || OPERAND_END.has(prev.token.text);
  }

  private identifierEnd(i: number): number {
    const { text } = this;
    while (i < text.length) {
      const cp = text.codePointAt(i) as number;
      if (!isIdentifierPart(cp)) break;
      i += codePointLength(cp);
    }
    return i;
  }

  /** A number takes every identifier character after it, so a suffix is part of the token. */
  private numberEnd(start: number): number {
    const { text } = this;
    let i = start;
    const digits = () => {
      while (i < text.length && (isDigit(text.charCodeAt(i)) || text[i] === '_')) i++;
    };
    if (text[i] === '0' && /[xXbBoO]/.test(text[i + 1] ?? '')) {
      i += 2;
    } else {
      if (text[i] === '.') i++;
      digits();
      if (text[i] === '.' && isDigit(text.charCodeAt(i + 1)) && text[start] !== '.') {
        i++;
        digits();
      }
      if (text[i] === 'e' || text[i] === 'E') {
        const sign = text[i + 1] === '+' || text[i + 1] === '-' ? 1 : 0;
        if (isDigit(text.charCodeAt(i + 1 + sign))) {
          i += 1 + sign;
          digits();
        }
      }
    }
    return this.identifierEnd(i);
  }

  /**
   * The string or char starting at i, or undefined. `significant` is false inside an embedded host expression,
   * where a slashy string is not looked for.
   */
  private stringAt(i: number, significant: boolean): StringScan | undefined {
    const { text, strings } = this;
    const c = text[i];
    if (this.spec.stringPrefixLetters) {
      const prefix = this.pythonPrefix(i);
      if (prefix !== undefined) return this.pythonString(i, prefix);
    }
    if (c === '"') {
      const run = this.quoteRun(i);
      if (strings.has('raw') && run >= 3) return this.rawString(i, i, run, 'raw', false);
      if (strings.has('triple-double') && run >= 3) {
        const { end, interpolated } = this.quoted(i, i + 3, '"""', this.groovyRules(true));
        return { end, form: 'triple-double', type: 'string', interpolated };
      }
      if (strings.has('text-block') && run >= 3 && this.lineBreakAfterBlanks(i + 3)) {
        const { end } = this.quoted(i, i + 3, '"""', {
          escapes: true,
          multiline: true,
          doubledQuote: false,
          holes: 'none',
        });
        return { end, form: 'text-block', type: 'string', interpolated: false };
      }
      if (strings.has('double')) {
        const rules = this.spec.interpolation === 'dollar' ? this.groovyRules(false) : this.plainRules();
        const { end, interpolated } = this.quoted(i, i + 1, '"', rules);
        return this.withSuffix(end, 'double', interpolated);
      }
    }
    if (c === "'") {
      if (strings.has('triple-single') && text.startsWith("'''", i)) {
        const { end } = this.quoted(i, i + 3, "'''", {
          escapes: true,
          multiline: true,
          doubledQuote: false,
          holes: 'none',
        });
        return { end, form: 'triple-single', type: 'string', interpolated: false };
      }
      if (strings.has('single')) {
        const { end } = this.quoted(i, i + 1, "'", this.plainRules());
        return this.withSuffix(end, 'single', false);
      }
      if (strings.has('char')) {
        const { end } = this.quoted(i, i + 1, "'", this.plainRules());
        return { end, form: 'char', type: 'char', interpolated: false };
      }
    }
    if (c === '`') {
      if (strings.has('template')) {
        const rules: QuotedRules = { escapes: true, multiline: true, doubledQuote: false, holes: 'dollar-brace' };
        const { end, interpolated } = this.quoted(i, i + 1, '`', rules);
        return { end, form: 'template', type: 'string', interpolated };
      }
      if (strings.has('raw-backtick')) {
        const { end } = this.quoted(i, i + 1, '`', {
          escapes: false,
          multiline: true,
          doubledQuote: false,
          holes: 'none',
        });
        return { end, form: 'raw-backtick', type: 'string', interpolated: false };
      }
    }
    if (c === '@' && text[i + 1] === '"' && strings.has('verbatim')) {
      const { end } = this.quoted(i, i + 2, '"', {
        escapes: false,
        multiline: true,
        doubledQuote: true,
        holes: 'none',
      });
      return { end, form: 'verbatim', type: 'string', interpolated: false };
    }
    if (strings.has('interpolated-verbatim') && (text.startsWith('$@"', i) || text.startsWith('@$"', i))) {
      const { end } = this.quoted(i, i + 3, '"', {
        escapes: false,
        multiline: true,
        doubledQuote: true,
        holes: 'brace',
      });
      return { end, form: 'interpolated-verbatim', type: 'string', interpolated: true };
    }
    if (c === '$') {
      let dollars = 1;
      while (text[i + dollars] === '$') dollars++;
      const quotes = this.quoteRun(i + dollars);
      if (strings.has('interpolated-raw') && quotes >= 3) {
        return this.rawString(i, i + dollars, quotes, 'interpolated-raw', true);
      }
      if (strings.has('interpolated') && dollars === 1 && quotes >= 1) {
        const rules: QuotedRules = { escapes: true, multiline: false, doubledQuote: false, holes: 'brace' };
        const { end } = this.quoted(i, i + 2, '"', rules);
        return { end, form: 'interpolated', type: 'string', interpolated: true };
      }
      if (strings.has('dollar-slashy') && text[i + 1] === '/') return this.dollarSlashy(i);
    }
    if (c === '/' && significant && strings.has('slashy') && this.atExpressionStart()) {
      const { end, interpolated } = this.slashy(i);
      return { end, form: 'slashy', type: 'string', interpolated };
    }
    return undefined;
  }

  /** The rules of a single-line or triple-quoted string with `\` escapes; Groovy's `"` strings interpolate. */
  private groovyRules(multiline: boolean): QuotedRules {
    const holes = this.spec.interpolation === 'dollar' ? 'dollar' : 'none';
    return { escapes: true, multiline, doubledQuote: false, holes };
  }

  /** A quoted string with `\` escapes; it may span lines where the flavor's strings do, as Gremlin.g4's do. */
  private plainRules(): QuotedRules {
    return { escapes: true, multiline: this.spec.multilineStrings, doubledQuote: false, holes: 'none' };
  }

  /** Canonical Gremlin's `"a"c` char and `"a"s` string suffixes (Gremlin.g4 CharacterLiteral, StringSuffixLiteral). */
  private withSuffix(end: number, form: 'single' | 'double', interpolated: boolean): StringScan {
    const s = this.text[end];
    if (this.strings.has('char-suffix') && (s === 'c' || s === 's')) {
      const after = this.text.codePointAt(end + 1);
      if (after === undefined || !isIdentifierPart(after)) {
        return s === 'c'
          ? { end: end + 1, form: 'char-suffix', type: 'char', interpolated: false }
          : { end: end + 1, form, type: 'string', interpolated: false };
      }
    }
    return { end, form, type: 'string', interpolated };
  }

  /** Whether only spaces, tabs and form feeds stand between i and a line break, as after Java's opening `"""`. */
  private lineBreakAfterBlanks(i: number): boolean {
    while (i < this.text.length && isBlank(this.text[i])) i++;
    return this.isLineBreak(i);
  }

  private quoteRun(i: number): number {
    let n = 0;
    while (this.text[i + n] === '"') n++;
    return n;
  }

  private atExpressionStart(): boolean {
    const prev = this.lexemes[this.lexemes.length - 1];
    return prev !== undefined && prev.type === 'punct' && SLASHY_AFTER.has(prev.token.text);
  }

  /** A Python string prefix of r, b, f or u letters at i that a quote follows, or undefined. */
  private pythonPrefix(i: number): string | undefined {
    const { text } = this;
    let n = 0;
    while (n < 2 && /[rbfuRBFU]/.test(text[i + n] ?? '')) n++;
    for (let len = n; len >= 1; len--) {
      const q = text[i + len];
      if (q !== "'" && q !== '"') continue;
      const prefix = text.slice(i, i + len).toLowerCase();
      if (len === 1 || prefix === 'rb' || prefix === 'br' || prefix === 'rf' || prefix === 'fr') return prefix;
    }
    if (text[i] === "'" || text[i] === '"') return '';
    return undefined;
  }

  /** A Python string: the prefix, then `'`, `"`, `'''` or `"""`. A `\` escapes the next character, raw or not. */
  private pythonString(i: number, prefix: string): StringScan {
    const open = i + prefix.length;
    const q = this.text[open];
    const triple = this.text.startsWith(q + q + q, open);
    const interpolated = prefix.includes('f');
    const rules: QuotedRules = {
      escapes: true,
      multiline: triple,
      doubledQuote: false,
      holes: interpolated ? 'brace' : 'none',
    };
    const { end } = this.quoted(i, open + (triple ? 3 : 1), triple ? q + q + q : q, rules);
    const form: StringForm = triple ? (q === "'" ? 'triple-single' : 'triple-double') : q === "'" ? 'single' : 'double';
    return { end, form, type: 'string', interpolated };
  }

  /**
   * Scans a quoted body from contentStart to the closing delimiter. `start` is where the token starts, for the
   * error. Returns the end of the token and whether it interpolates.
   */
  private quoted(
    start: number,
    contentStart: number,
    close: string,
    rules: QuotedRules,
  ): { end: number; interpolated: boolean } {
    const { text } = this;
    let interpolated = false;
    let i = contentStart;
    while (i < text.length) {
      const c = text[i];
      if (rules.escapes && c === '\\') {
        i += text.startsWith('\r\n', i + 1) ? 3 : 2;
        continue;
      }
      if (text.startsWith(close, i)) {
        if (rules.doubledQuote && text[i + 1] === close) {
          i += 2;
          continue;
        }
        return { end: i + close.length, interpolated };
      }
      if (!rules.multiline && (c === '\n' || c === '\r')) break;
      if (rules.holes === 'dollar' && c === '$') {
        const next = text.codePointAt(i + 1);
        if (next === 0x7b) {
          interpolated = true;
          i = this.hole(start, i + 2);
          continue;
        }
        if (next !== undefined && isIdentifierStart(next)) interpolated = true;
      } else if (rules.holes === 'dollar-brace' && c === '$' && text[i + 1] === '{') {
        interpolated = true;
        i = this.hole(start, i + 2);
        continue;
      } else if (rules.holes === 'brace' && (c === '{' || c === '}')) {
        if (text[i + 1] === c) {
          i += 2;
          continue;
        }
        if (c === '{') {
          interpolated = true;
          i = this.hole(start, i + 1);
          continue;
        }
      }
      i++;
    }
    return this.unterminated(start);
  }

  /** Scans an embedded host expression from just after its `{` to just after its `}`. */
  private hole(stringStart: number, i: number): number {
    const { text } = this;
    let depth = 1;
    while (i < text.length) {
      const c = text[i];
      const str =
        c === '"' || c === "'" || c === '`' || c === '@' || c === '$' || /[rbfuRBFU]/.test(c)
          ? this.stringAt(i, false)
          : undefined;
      if (str) {
        i = str.end;
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}' && --depth === 0) return i + 1;
      i++;
    }
    return this.unterminated(stringStart);
  }

  /** A C# raw string: `quotes` quotes open it and the next run of as many quotes closes it; nothing escapes. */
  private rawString(start: number, open: number, quotes: number, form: StringForm, interpolated: boolean): StringScan {
    const close = '"'.repeat(quotes);
    const at = this.text.indexOf(close, open + quotes);
    if (at < 0) this.unterminated(start);
    return { end: at + quotes, form, type: 'string', interpolated };
  }

  /** A Groovy slashy string `/../`: only `\/` escapes, and `$` interpolates as in a `"` string. */
  private slashy(start: number): { end: number; interpolated: boolean } {
    const { text } = this;
    let interpolated = false;
    let i = start + 1;
    while (i < text.length) {
      const c = text[i];
      if (c === '\\' && text[i + 1] === '/') {
        i += 2;
        continue;
      }
      if (c === '/') return { end: i + 1, interpolated };
      if (c === '$') {
        const next = text.codePointAt(i + 1);
        if (next === 0x7b) {
          interpolated = true;
          i = this.hole(start, i + 2);
          continue;
        }
        if (next !== undefined && isIdentifierStart(next)) interpolated = true;
      }
      i++;
    }
    return this.unterminated(start);
  }

  /** A Groovy dollar-slashy string `$/../$`: `$$` and `$/` escape, and `$` interpolates as in a `"` string. */
  private dollarSlashy(start: number): StringScan {
    const { text } = this;
    let interpolated = false;
    let i = start + 2;
    while (i < text.length) {
      const c = text[i];
      if (c === '/' && text[i + 1] === '$') return { end: i + 2, form: 'dollar-slashy', type: 'string', interpolated };
      if (c === '$') {
        const next = text[i + 1];
        if (next === '$' || next === '/') {
          i += 2;
          continue;
        }
        if (next === '{') {
          interpolated = true;
          i = this.hole(start, i + 2);
          continue;
        }
        const cp = text.codePointAt(i + 1);
        if (cp !== undefined && isIdentifierStart(cp)) interpolated = true;
      }
      i++;
    }
    return this.unterminated(start);
  }

  private unterminated(start: number): never {
    const opening = this.text.slice(start, start + 3).split(/[\r\n]/)[0];
    throw new LexFailure('unterminated-string', `The string starting with ${opening} is never closed.`, {
      start,
      end: this.text.length,
    });
  }

  private emit(type: LexemeType, start: number, end: number, form?: StringForm, interpolated?: boolean): void {
    const pending = this.pending;
    this.pending = [];
    const prev = this.lexemes[this.lexemes.length - 1];
    let leading = pending;
    if (prev) {
      let k = 0;
      while (k < pending.length) {
        const kind = pending[k++].kind;
        if (kind === 'newline' || kind === 'line-continuation') break;
      }
      (prev.token as MutableToken).trailing.push(...pending.slice(0, k));
      leading = pending.slice(k);
    }
    const text = this.text.slice(start, end);
    let value = text;
    if (type === 'name') {
      if (this.spec.verbatimIdentifiers && text[0] === '@') value = text.slice(1);
      else if (this.spec.nameNormalization === 'nfkc') value = text.normalize('NFKC');
    }
    const token: MutableToken = {
      text,
      value,
      gapBefore: pending.length > 0 ? 'space' : 'none',
      span: { start, end },
      leading,
      trailing: [],
    };
    const lexeme: Lexeme =
      type === 'string' || type === 'char'
        ? { type, token, form, interpolated: interpolated ?? false }
        : { type, token };
    this.lexemes.push(lexeme);
    this.pos = end;
  }
}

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
 * The hand fixtures: queries the generated corpus lacks (host line rules, sugar, lambdas, terminal callbacks,
 * comments, margins, C# initializers, operator expressions). Each one is formatted at every width it lists and must
 * keep its meaning, format to itself again, and match its expected output, check status and diagnostics where given.
 * A fixture taken from the repo cites the file and line it comes from, and its input must be those lines with only
 * the leading indentation, a leading `>>> ` prompt and a trailing AsciiDoc callout removed.
 *
 * Every form of Groovy and Python sugar, and each of them written with extra spacing where its shape allows it, has
 * a fixture with an exact expected output at every width it runs, since sugar and host calls print as written.
 */

import fs from 'fs';
import path from 'path';
import { validateGremlin } from 'gremlin/language';
import { CstNode, FLAVOR_NAMES, FlavorName, readGremlin, Token } from 'gremlin/language/flavor';
import { format } from '../api/format.js';
import type { FormatOptions } from '../api/types.js';

interface ExpectedDiagnostic {
  readonly code: string;
  readonly reason?: string;
  /** The input text the diagnostic's span covers. */
  readonly text: string;
}

interface FlavorFixture {
  readonly id: string;
  readonly flavor: FlavorName;
  readonly input: string;
  /** `<path>:<line>` relative to the repository root, or `constructed: <the rule it exercises>`. */
  readonly source: string;
  readonly widths: readonly number[];
  readonly options?: Omit<FormatOptions, 'maxLineLength'>;
  /** The output for every width, or per width (keyed by the width as a string). */
  readonly expected?: string | Readonly<Record<string, string>>;
  /** What the Gremlin grammar check reports for the query, before and after formatting. */
  readonly status?: 'valid' | 'partial' | 'invalid';
  /** Every non-error diagnostic of the format result, in order. */
  readonly diagnostics?: readonly ExpectedDiagnostic[];
}

const FIXTURES: readonly FlavorFixture[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'flavor-fixtures.json'), 'utf8'),
);

const REPO_SOURCE = /^(.+):([1-9]\d*)$/;
const CONSTRUCTED = /^constructed: \S/;
const OPTION_KEYS = new Set(['indentation', 'shouldPlaceDotsAfterLineBreaks', 'sourceName']);

/** Searches up from this directory for the repository root. */
function repoRoot(): string {
  let current = __dirname;
  while (current !== path.parse(current).root) {
    if (fs.existsSync(path.join(current, 'gremlin-test')) && fs.existsSync(path.join(current, 'docs'))) return current;
    current = path.dirname(current);
  }
  throw new Error(`Could not find the repository root above ${__dirname}.`);
}

/** The three removals a quoted line may have: leading indentation, a `>>> ` prompt, a trailing callout. */
function withoutDecoration(line: string): string {
  return line
    .replace(/^[ \t]+/, '')
    .replace(/^>>> /, '')
    .replace(/\s*<\d+>$/, '');
}

function expectedAt(fixture: FlavorFixture, width: number): string | undefined {
  if (fixture.expected === undefined || typeof fixture.expected === 'string') return fixture.expected;
  return fixture.expected[String(width)];
}

/** Every width runs against an exact expected output. */
function expectedAtEveryWidth(fixture: FlavorFixture): boolean {
  return fixture.widths.every((w) => expectedAt(fixture, w) !== undefined);
}

/** The sugar forms of each flavor that has sugar, with the forms that must also appear with extra spacing. */
const SUGAR_FORMS: Readonly<Partial<Record<FlavorName, readonly string[]>>> = {
  groovy: [
    'spawn link',
    'link after a step',
    'link after __',
    'zero-argument call',
    'index',
    'index, spaced',
    'range',
    'range, spaced',
    'exclusive range',
    'and',
    'and, spaced',
    'or',
    'or, spaced',
    'zero-argument call, spaced',
    'host call, spaced',
  ],
  python: [
    'link after a step',
    'link after __',
    'index',
    'index, spaced',
    'slice',
    'slice, spaced',
    'slice with a step',
    'host call, spaced',
  ],
};

const isToken = (x: CstNode | Token): x is Token => !('kind' in x);

/** Two or more whitespace characters in a row, or a space just inside a bracket. */
const SPACED = /\s{2}|[[(]\s|\s[\])]/;

/** The sugar forms and spaced host calls in a fixture's input, as `SUGAR_FORMS` names them. */
function sugarForms(fixture: FlavorFixture): string[] {
  const read = readGremlin(fixture.input, fixture.flavor, { sourceName: fixture.options?.sourceName ?? 'g' });
  if (!read.ok) return [];
  const { text } = read.tree;
  const forms: string[] = [];
  const add = (form: string, node: CstNode, from = node.span.start) =>
    forms.push(form, ...(SPACED.test(text.slice(from, node.span.end)) ? [`${form}, spaced`] : []));
  const walk = (node: CstNode): void => {
    if (node.kind === 'Chain') {
      node.links.forEach((link, i) => {
        if (link.kind === 'Index') {
          const form =
            link.form === 'element'
              ? 'index'
              : link.form === 'slice'
                ? link.colons.length === 2
                  ? 'slice with a step'
                  : 'slice'
                : link.range.inclusive
                  ? 'range'
                  : 'exclusive range';
          add(form, link);
        } else if (link.role === 'sugar') {
          const head = node.head;
          const form =
            link.args !== undefined
              ? 'zero-argument call'
              : i === 0 && head.kind === 'Name' && head.role === 'source'
                ? 'spawn link'
                : i === 0 && head.kind === 'Name' && head.role === 'anonymous-root'
                  ? 'link after __'
                  : 'link after a step';
          add(form, link, link.name.span.start);
        }
      });
      if (node.role === 'host-expression') add('host call', node);
    } else if (node.kind === 'SugarOperator') {
      add(node.op === '&' ? 'and' : 'or', node);
    } else if (node.kind === 'BareCall' && node.role === 'host-call') {
      add('host call', node);
    }
    for (const child of node.children) if (!isToken(child)) walk(child);
  };
  walk(read.tree.root);
  return forms;
}

function grammarStatus(text: string, fixture: FlavorFixture): string {
  const read = readGremlin(text, fixture.flavor, { sourceName: fixture.options?.sourceName ?? 'g' });
  if (!read.ok) return `unreadable: ${read.error.message}`;
  return validateGremlin(read.tree).status;
}

describe('the flavor fixtures', () => {
  test('every fixture has a unique id, a flavor, widths and a source', () => {
    const ids = FIXTURES.map((f) => f.id);
    expect(ids.filter((id, i) => typeof id !== 'string' || id === '' || ids.indexOf(id) !== i)).toEqual([]);
    const problems = FIXTURES.flatMap((f) => {
      const found: string[] = [];
      if (!FLAVOR_NAMES.includes(f.flavor)) found.push('unknown flavor');
      if (typeof f.input !== 'string') found.push('input is not a string');
      if (!REPO_SOURCE.test(f.source) && !CONSTRUCTED.test(f.source)) found.push('source has neither form');
      if (
        !Array.isArray(f.widths) ||
        f.widths.length === 0 ||
        new Set(f.widths).size !== f.widths.length ||
        f.widths.some((w) => !Number.isInteger(w) || w < 0)
      ) {
        found.push('widths are not distinct non-negative integers');
      }
      if (f.expected !== undefined && typeof f.expected !== 'string') {
        const extra = Object.keys(f.expected).filter((w) => !f.widths.map(String).includes(w));
        if (extra.length > 0) found.push(`expected names widths it does not run: ${extra.join(', ')}`);
      }
      const unknown = Object.keys(f.options ?? {}).filter((k) => !OPTION_KEYS.has(k));
      if (unknown.length > 0) found.push(`unknown options: ${unknown.join(', ')}`);
      if (f.status !== undefined && !['valid', 'partial', 'invalid'].includes(f.status)) found.push('unknown status');
      return found.map((p) => `${f.id}: ${p}`);
    });
    expect(problems).toEqual([]);
  });

  const quoted = FIXTURES.filter((f) => REPO_SOURCE.test(f.source));

  test('the fixtures quote queries from the repo', () => {
    expect(quoted.length).toBeGreaterThan(0);
  });

  test.each(quoted.map((f) => [f.id, f] as const))('%s is the query at its cited lines', (_, fixture) => {
    const [, file, line] = REPO_SOURCE.exec(fixture.source)!;
    const p = path.join(repoRoot(), file);
    expect(fs.existsSync(p)).toBe(true);
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
    const inputLines = fixture.input.split('\n');
    const start = Number(line) - 1;
    expect(start + inputLines.length).toBeLessThanOrEqual(lines.length);
    expect(lines.slice(start, start + inputLines.length).map(withoutDecoration)).toEqual(inputLines);
  });

  test('every sugar form has a fixture with an exact output at every width', () => {
    const missing = Object.entries(SUGAR_FORMS).flatMap(([flavor, forms]) =>
      forms!
        .filter(
          (form) =>
            !FIXTURES.some((f) => f.flavor === flavor && expectedAtEveryWidth(f) && sugarForms(f).includes(form)),
        )
        .map((form) => `${flavor}: ${form}`),
    );
    expect(missing).toEqual([]);
  });

  test('every fixture with sugar or a spaced host call has an exact output at every width', () => {
    const missing = FIXTURES.filter((f) => sugarForms(f).length > 0 && !expectedAtEveryWidth(f)).map(
      (f) => `${f.id} at ${f.widths.filter((w) => expectedAt(f, w) === undefined).join(', ')}`,
    );
    expect(missing).toEqual([]);
  });

  const runs = FIXTURES.flatMap((f) => f.widths.map((w) => [f.id, w, f] as const));

  test.each(runs)('%s at width %d', (_, width, fixture) => {
    const options: FormatOptions = { ...fixture.options, maxLineLength: width };
    const result = format(fixture.input, fixture.flavor, options);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(result.formatted).not.toBeNull();
    const formatted = result.formatted!;

    const again = format(formatted, fixture.flavor, options);
    expect(again.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(again.formatted).toBe(formatted);

    const expected = expectedAt(fixture, width);
    if (expected !== undefined) expect(formatted).toBe(expected);

    if (fixture.diagnostics !== undefined) {
      expect(
        result.diagnostics.map((d) => ({
          code: d.code,
          ...(d.reason === undefined ? {} : { reason: d.reason }),
          text: fixture.input.slice(d.span.start, d.span.end),
        })),
      ).toEqual(fixture.diagnostics);
    }

    if (fixture.status !== undefined) {
      expect(grammarStatus(fixture.input, fixture)).toBe(fixture.status);
      expect(grammarStatus(formatted, fixture)).toBe(fixture.status);
    }
  });
});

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
 * gremlint's test corpus, read in place from gremlin-test: every traversal of the Gherkin feature files and every
 * flavor text of translations.json. Nothing is copied. A missing file or an empty corpus throws, naming the path and
 * the command that generates it, so a test that uses this module fails rather than passing over nothing.
 */

import fs from 'fs';
import path from 'path';
import { FLAVOR_NAMES, FlavorName } from 'gremlin/language/flavor';
import { format } from '../api/format.js';
import { lint } from '../api/lint.js';
import type { RuleConfig } from '../api/types.js';
import { RULES } from '../lint/rules/index.js';

const RESOURCES = 'gremlin-test/src/main/resources/org/apache/tinkerpop/gremlin';
const TRANSLATIONS = `${RESOURCES}/language/translator/translations.json`;
const FEATURES = `${RESOURCES}/test/features`;
const GENERATE = 'mvn generate-resources -pl gremlin-test';

/** Searches up from this directory for a path below the repository root. */
function findUp(relative: string): string {
  let current = __dirname;
  while (current !== path.parse(current).root) {
    const p = path.join(current, relative);
    if (fs.existsSync(p)) return p;
    current = path.dirname(current);
  }
  throw new Error(`Could not find ${relative} above ${__dirname}. Run ${GENERATE}.`);
}

/** A feature traversal: `file` is relative to the features directory, `index` counts the scenario's traversals. */
export interface FeatureTraversal {
  readonly file: string;
  readonly scenario: string;
  readonly index: number;
  readonly line: number;
  readonly text: string;
}

/** A translations.json text of one flavor: `index` is the traversal's position in its scenario. */
export interface TranslationEntry {
  readonly scenario: string;
  readonly index: number;
  readonly flavor: FlavorName;
  readonly text: string;
}

export type CorpusEntry = FeatureTraversal | TranslationEntry;

const STEP = 'And the traversal of';

let features: { root: string; steps: number; traversals: FeatureTraversal[] } | undefined;

function readFeatures() {
  if (features === undefined) {
    const root = findUp(FEATURES);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (entry.name.endsWith('.feature')) files.push(p);
      }
    };
    walk(root);
    if (files.length === 0) throw new Error(`No .feature file in ${root}. Run ${GENERATE}.`);
    let steps = 0;
    const traversals: FeatureTraversal[] = [];
    for (const file of files) {
      const relative = path.relative(root, file).split(path.sep).join('/');
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      let scenario = '';
      let index = 0;
      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (trimmed.startsWith('Scenario:')) {
          scenario = trimmed.slice('Scenario:'.length).trim();
          index = 0;
          continue;
        }
        if (trimmed !== STEP) continue;
        steps++;
        // Gherkin allows blank and comment lines between a step and its doc string.
        let open = i + 1;
        while (open < lines.length && (lines[open].trim() === '' || lines[open].trim().startsWith('#'))) open++;
        if (open === lines.length || lines[open].trim() !== '"""') continue;
        const indent = lines[open].indexOf('"""');
        let close = open + 1;
        while (close < lines.length && lines[close].trim() !== '"""') close++;
        if (close === lines.length) continue;
        const text = lines
          .slice(open + 1, close)
          .map((l) => l.slice(Math.min(indent, l.length - l.trimStart().length)))
          .join('\n');
        traversals.push({ file: relative, scenario, index: index++, line: open + 2, text });
        i = close;
      }
    }
    if (traversals.length === 0) throw new Error(`No traversal found in ${root}. Run ${GENERATE}.`);
    features = { root, steps, traversals };
  }
  return features;
}

/** Every feature traversal, in file order, files sorted by path. */
export function featureTraversals(): readonly FeatureTraversal[] {
  return readFeatures().traversals;
}

/** The number of `And the traversal of` lines the feature files hold, counted while they are read. */
export function featureStepCount(): number {
  return readFeatures().steps;
}

/** The features directory. */
export function featuresRoot(): string {
  return readFeatures().root;
}

let translations: TranslationEntry[] | undefined;

/** Every flavor text of translations.json, in file order. A flavor its translator cannot write has no entry. */
export function translationEntries(): readonly TranslationEntry[] {
  if (translations === undefined) {
    const file = findUp(TRANSLATIONS);
    const scenarios: { scenario: string; traversals: Record<string, unknown>[] }[] = JSON.parse(
      fs.readFileSync(file, 'utf8'),
    );
    const entries: TranslationEntry[] = [];
    for (const { scenario, traversals: list } of scenarios) {
      list.forEach((traversal, index) => {
        for (const flavor of FLAVOR_NAMES) {
          const text = traversal[flavor];
          if (typeof text === 'string') entries.push({ scenario, index, flavor, text });
        }
      });
    }
    if (entries.length === 0) throw new Error(`No entry found in ${file}. Run ${GENERATE}.`);
    translations = entries;
  }
  return translations;
}

/** The translations.json entries of one flavor. */
export function flavorEntries(flavor: FlavorName): readonly TranslationEntry[] {
  return translationEntries().filter((e) => e.flavor === flavor);
}

/**
 * "The 300 longest" (or `count`) of `entries`: sorted by the UTF-16 length of the text, descending, ties broken by
 * scenario name and then index.
 */
export function longest<T extends CorpusEntry>(entries: readonly T[], count = 300): T[] {
  return [...entries]
    .sort(
      (a, b) =>
        b.text.length - a.text.length ||
        (a.scenario < b.scenario ? -1 : a.scenario > b.scenario ? 1 : 0) ||
        a.index - b.index,
    )
    .slice(0, count);
}

/** The flavor an entry is written in: feature traversals are canonical. */
export function flavorOf(entry: CorpusEntry): FlavorName {
  return 'flavor' in entry ? entry.flavor : 'canonical';
}

/** The entry's identity, `{ file, scenario, index }` or `{ scenario, index, flavor }`, as one string. */
export function identity(entry: { file?: string; scenario: string; index: number; flavor?: string }): string {
  return entry.file !== undefined
    ? `${entry.file} [${entry.scenario}] #${entry.index}`
    : `translations.json ${entry.flavor} [${entry.scenario}] #${entry.index}`;
}

export interface FormatRun {
  readonly maxLineLength: number;
  readonly shouldPlaceDotsAfterLineBreaks: boolean;
}

/**
 * Formats `text` once per run and the output once more. Returns every failed check: no output (the read or the
 * meaning check failed) or output that does not format to itself. Empty when every check passes.
 */
export function formatFailures(text: string, flavor: FlavorName, runs: readonly FormatRun[]): string[] {
  const failures: string[] = [];
  for (const run of runs) {
    const where = `width ${run.maxLineLength}, ${run.shouldPlaceDotsAfterLineBreaks ? 'leading' : 'trailing'} dots`;
    const first = format(text, flavor, run);
    if (first.formatted === null) {
      const errors = first.diagnostics.filter((d) => d.severity === 'error');
      failures.push(`${where}: no output: ${errors.map((d) => `${d.code}: ${d.message}`).join('; ')}`);
      continue;
    }
    const second = format(first.formatted, flavor, run);
    if (second.formatted !== first.formatted) {
      failures.push(
        `${where}: not idempotent: ${JSON.stringify(first.formatted)} formats to ${JSON.stringify(second.formatted)}`,
      );
    }
  }
  return failures;
}

/** An entry of `fixtures/known-failures.json`: the identity and the observed failure text. */
export interface KnownFailure {
  readonly file?: string;
  readonly scenario: string;
  readonly index: number;
  readonly flavor?: FlavorName;
  readonly failure: string;
}

/** The committed registry of corpus entries that gremlint is known to fail. */
export const KNOWN_FAILURES: readonly KnownFailure[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'known-failures.json'), 'utf8'),
);

/**
 * Checks `entries` and returns one line per problem: an entry that fails and is not in the registry, a listed entry
 * that fails differently from its recorded text, and a listed entry that passes. Empty when there is nothing to fix.
 */
export function corpusProblems<T extends CorpusEntry>(
  entries: readonly T[],
  check: (entry: T) => string[],
  registry: readonly KnownFailure[] = KNOWN_FAILURES,
): string[] {
  const listed = new Map(registry.map((k) => [identity(k), k.failure]));
  const problems: string[] = [];
  for (const entry of entries) {
    const id = identity(entry);
    const failure = check(entry).join('\n');
    const known = listed.get(id);
    if (known === undefined) {
      if (failure !== '') problems.push(`${id}: ${failure}`);
    } else if (failure === '') {
      problems.push(`${id}: passes but is listed in known-failures.json; remove it from the list`);
    } else if (failure !== known) {
      problems.push(`${id}: fails differently from its known-failures.json text: ${failure}`);
    }
  }
  return problems;
}

/** Splits entries into chunks by `key`, in first-seen order. */
export function chunksBy<T>(entries: readonly T[], key: (entry: T) => string): [string, T[]][] {
  const chunks = new Map<string, T[]>();
  for (const entry of entries) {
    const k = key(entry);
    const chunk = chunks.get(k);
    if (chunk === undefined) chunks.set(k, [entry]);
    else chunk.push(entry);
  }
  return [...chunks];
}

/** Feature traversals run at every width of the layout rules, with both dot positions. */
export const FEATURE_RUNS: readonly FormatRun[] = [80, 40, 20].flatMap((maxLineLength) =>
  [false, true].map((shouldPlaceDotsAfterLineBreaks) => ({ maxLineLength, shouldPlaceDotsAfterLineBreaks })),
);

/** translations.json texts run at width 40 with the default dot position, and the 300 longest also at width 20. */
export const TRANSLATION_RUN: FormatRun = { maxLineLength: 40, shouldPlaceDotsAfterLineBreaks: false };
export const LONGEST_RUN: FormatRun = { maxLineLength: 20, shouldPlaceDotsAfterLineBreaks: false };

/** Declares one test per feature file below the top-level features directory `directory`. */
export function describeFeatureDirectory(directory: string): void {
  describe(`format over the feature traversals of ${directory}`, () => {
    const entries = featureTraversals().filter((t) => t.file.startsWith(`${directory}/`));
    test('the directory has traversals', () => {
      expect(entries.length).toBeGreaterThan(0);
    });
    for (const [file, chunk] of chunksBy(entries, (t) => t.file)) {
      test(`every traversal of ${file} formats, keeps its meaning and is idempotent`, () => {
        expect(corpusProblems(chunk, (t) => formatFailures(t.text, 'canonical', FEATURE_RUNS))).toEqual([]);
      });
      test(`lint reports exactly the snapshot's findings for every traversal of ${file}`, () => {
        expect(
          lintSnapshotProblems(chunk.map((t) => ({ id: identity(t), flavor: 'canonical', text: t.text }))),
        ).toEqual([]);
      });
    }
  });
}

/** Declares one test per first character (case-folded) of the scenario names of a flavor's translations. */
export function describeTranslations(flavor: FlavorName): void {
  describe(`format over the ${flavor} entries of translations.json`, () => {
    const entries = flavorEntries(flavor);
    const longer = new Set(longest(entries));
    test('the flavor has entries', () => {
      expect(entries.length).toBeGreaterThan(0);
    });
    for (const [first, chunk] of chunksBy(entries, (e) => e.scenario.charAt(0).toLowerCase())) {
      test(`every entry whose scenario starts with ${first} formats, keeps its meaning and is idempotent`, () => {
        const check = (e: TranslationEntry) =>
          formatFailures(e.text, flavor, longer.has(e) ? [TRANSLATION_RUN, LONGEST_RUN] : [TRANSLATION_RUN]);
        expect(corpusProblems(chunk, check)).toEqual([]);
      });
      test(`lint reports exactly the snapshot's findings for every entry whose scenario starts with ${first}`, () => {
        expect(lintSnapshotProblems(chunk.map((e) => ({ id: identity(e), flavor, text: e.text })))).toEqual([]);
      });
    }
  });
}

/** A hand fixture of `fixtures/flavor-fixtures.json`, with the fields the lint snapshot uses. */
export interface HandFixture {
  readonly id: string;
  readonly flavor: FlavorName;
  readonly input: string;
  readonly options?: { readonly sourceName?: string };
}

/** The hand fixtures, in file order. */
export const HAND_FIXTURES: readonly HandFixture[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'flavor-fixtures.json'), 'utf8'),
);

/** A hand fixture's identity in the lint snapshot. */
export function fixtureIdentity(fixture: HandFixture): string {
  return `flavor-fixtures.json ${fixture.id}`;
}

/** A text the lint snapshot covers: its identity, flavor and text, and the traversal source name when not `g`. */
export interface LintedEntry {
  readonly id: string;
  readonly flavor: FlavorName;
  readonly text: string;
  readonly sourceName?: string;
}

/** Per rule id, in rule order, the sorted identities of the texts the rule reports. */
export type LintSnapshot = Readonly<Record<string, readonly string[]>>;

export const UPDATE_LINT_SNAPSHOT = 'npm run update-lint-snapshot';

/** The committed lint snapshot, written by `npm run update-lint-snapshot`. */
export const LINT_SNAPSHOT: LintSnapshot = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'lint-snapshot.json'), 'utf8'),
);

/** Every rule on, with its default options, so the snapshot also covers the rules that are off by default. */
export const SNAPSHOT_RULES: RuleConfig = Object.fromEntries(RULES.map((rule) => [rule.id, 'warning']));

/**
 * Lints each entry with every rule on and returns one line per difference from `snapshot`: a rule that reports an
 * entry the snapshot does not list under it, or a listed entry the rule no longer reports. Each line names the
 * script that rewrites the snapshot. Empty when the findings match.
 */
export function lintSnapshotProblems(
  entries: readonly LintedEntry[],
  snapshot: LintSnapshot = LINT_SNAPSHOT,
): string[] {
  const listed = new Map<string, Set<string>>();
  for (const [rule, ids] of Object.entries(snapshot)) {
    for (const id of ids) {
      const rules = listed.get(id) ?? new Set<string>();
      rules.add(rule);
      listed.set(id, rules);
    }
  }
  const problems: string[] = [];
  for (const { id, flavor, text, sourceName } of entries) {
    const result = lint(text, flavor, { rules: SNAPSHOT_RULES, ...(sourceName !== undefined ? { sourceName } : {}) });
    const reported = new Set(result.diagnostics.filter((d) => d.source === 'lint').map((d) => d.code));
    const expected = listed.get(id) ?? new Set<string>();
    for (const rule of reported) {
      if (!expected.has(rule)) {
        problems.push(`${id}: ${rule} reports it but the lint snapshot does not list it; run ${UPDATE_LINT_SNAPSHOT}`);
      }
    }
    for (const rule of expected) {
      if (!reported.has(rule)) {
        problems.push(
          `${id}: the lint snapshot lists it under ${rule} but the rule does not report it; run ${UPDATE_LINT_SNAPSHOT}`,
        );
      }
    }
  }
  return problems;
}

/** Writes every comma with exactly one space after it, or none at the end of a line. */
export function commaSpaced(text: string): string {
  return text.replace(/,[ \t]*/g, ', ').replace(/, (?=\n|$)/g, ',');
}

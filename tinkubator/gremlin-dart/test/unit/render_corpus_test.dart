// Licensed to the Apache Software Foundation (ASF) under one
// or more contributor license agreements. See the NOTICE file
// distributed with this work for additional information
// regarding copyright ownership. The ASF licenses this file
// to you under the Apache License, Version 2.0 (the
// "License"); you may not use this file except in compliance
// with the License. You may obtain a copy of the License at
//
//   http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing,
// software distributed under the License is distributed on an
// "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
// KIND, either express or implied. See the License for the
// specific language governing permissions and limitations
// under the License.

import 'dart:io';

import 'package:gremlin_dart/gremlin_dart.dart';
import 'package:test/test.dart';

// The render corpus: render-corpus.tsv gives, per Java overload, the gremlin
// gremlin-dart must send, and DartRenderCorpusTest (src/test/java) checks
// that the text builds the same traversal as Java's. This test renders each
// row's Dart call and checks that every overload in java-overloads.tsv has
// either a corpus row or an exclusion.

const _resources = 'src/test/resources';

/// The changes that may own a temporary exclusion. After them, an owner is a
/// JIRA issue.
const allowedExclusionOwners = <String>{
  'A0b', 'A0c', 'A0d', 'A0e', 'A0f', 'A2', 'A3', 'A4a', 'A4b-2', //
  'A5a', 'A5b', 'A5c', 'A5d', 'A5e', 'A6a', 'A8', 'T9',
};

final _jiraOwner = RegExp(r'^TINKERPOP-\d+$');

GraphTraversalSource _g() =>
    GraphTraversalSource(Graph(), TraversalStrategies());

/// The Dart call of each corpus case id.
final Map<String, Traversal Function(GraphTraversalSource g)> corpusCases = {
  'source-V-none': (g) => g.V(),
  'source-E-objects': (g) => g.E(1, 1),
  'source-E-traversal': (g) => g.E(Anon.out()),
  'source-V-traversal': (g) => g.V(Anon.out()),
  'source-addE-string': (g) => g.addE('a'),
  'source-addE-traversal': (g) => g.addE(Anon.out()),
  'source-addV-none': (g) => g.addV(),
  'source-call-none': (g) => g.call(),
  'source-call-string': (g) => g.call('a'),
  'source-call-string-map': (g) => g.call('a', {'a': 1}),
  'source-call-string-map-traversal': (g) => g.call('a', {'a': 1}, Anon.out()),
  'source-call-string-traversal': (g) => g.call('a', Anon.out()),
  'source-inject-objects': (g) => g.inject(1, 1),
  'source-io-string': (g) => g.io('a'),
  'source-mergeE-map': (g) => g.mergeE({'a': 1}),
  'source-mergeE-traversal': (g) => g.mergeE(Anon.out()),
  'source-mergeV-map': (g) => g.mergeV({'a': 1}),
  'source-mergeV-traversal': (g) => g.mergeV(Anon.out()),
  'source-union-traversals': (g) => g.union(Anon.out(), Anon.in_()),
  'source-with-string': (g) => g.with_('a').V(),
  'source-with-string-object': (g) => g.with_('a', 1).V(),
  'source-withBulk-boolean': (g) => g.withBulk(true).V(),
  'source-withPath-none': (g) => g.withPath().V(),
  'source-withSack-object': (g) => g.withSack(1).V(),
  'source-withSack-object-operator': (g) => g.withSack(1, operator_.sum).V(),
  'source-withSideEffect-string-object': (g) => g.withSideEffect('a', 1).V(),
  'source-withSideEffect-string-object-operator': (g) =>
      g.withSideEffect('a', 1, operator_.sum).V(),
  'source-withStrategies-strategies': (g) =>
      g.withStrategies(ReadOnlyStrategy(), ReadOnlyStrategy()).V(),
  'source-withoutStrategies-classes': (g) =>
      g.withoutStrategies(ReadOnlyStrategy, ReadOnlyStrategy).V(),
  'traversal-out-string': (g) => g.V().out('a'),
  'anon-out-string': (g) => g.inject(1).map_(Anon.out('a')),
};

/// The non-comment, non-blank lines of [file], split into columns.
List<List<String>> readTsv(String file) => [
  for (final line in File(file).readAsLinesSync())
    if (line.isNotEmpty && !line.startsWith('#')) line.split('\t'),
];

/// A row of render-corpus.tsv.
class CorpusRow {
  final String javaClass;
  final String overload;
  final String caseId;
  final String dart;

  CorpusRow(this.javaClass, this.overload, this.caseId, this.dart);

  String get key => '$javaClass\t$overload';
}

/// A row of exclusions.tsv.
class ExclusionRow {
  final String javaClass;
  final String overload;
  final String kind;
  final String ownerOrEvidence;

  ExclusionRow(this.javaClass, this.overload, this.kind, this.ownerOrEvidence);

  String get key => '$javaClass\t$overload';
}

List<CorpusRow> parseCorpus(List<List<String>> rows) => [
  for (final cols in rows)
    if (cols.length == 5 || cols.length == 6)
      CorpusRow(cols[0], cols[1], cols[2], cols[3])
    else
      throw FormatException('corpus row needs 5 or 6 columns', cols.join('\t')),
];

List<ExclusionRow> parseExclusions(List<List<String>> rows) => [
  for (final cols in rows)
    if (cols.length == 4)
      ExclusionRow(cols[0], cols[1], cols[2], cols[3])
    else
      throw FormatException('exclusion row needs 4 columns', cols.join('\t')),
];

/// Problems with one exclusion row: an unknown kind, a permanent row without
/// evidence or a temporary row whose owner is not accepted.
String? exclusionProblem(ExclusionRow row) {
  switch (row.kind) {
    case 'permanent':
      return row.ownerOrEvidence.trim().isEmpty ? 'no evidence' : null;
    case 'temporary':
      final owner = row.ownerOrEvidence;
      return allowedExclusionOwners.contains(owner) ||
              _jiraOwner.hasMatch(owner)
          ? null
          : 'unknown owner $owner';
    default:
      return 'unknown kind ${row.kind}';
  }
}

/// Overloads of [overloads] with no corpus row and no exclusion, with both, or
/// listed twice in exclusions; and rows naming an overload that is not listed.
List<String> coverageProblems(
  List<String> overloads,
  List<CorpusRow> corpus,
  List<ExclusionRow> exclusions,
) {
  final problems = <String>[];
  final listed = overloads.toSet();
  final covered = {for (final row in corpus) row.key};
  final excluded = <String>{};
  for (final row in exclusions) {
    if (!excluded.add(row.key)) problems.add('excluded twice: ${row.key}');
  }
  for (final key in overloads) {
    final inCorpus = covered.contains(key);
    final isExcluded = excluded.contains(key);
    if (!inCorpus && !isExcluded)
      problems.add('neither corpus nor excluded: $key');
    if (inCorpus && isExcluded) problems.add('both corpus and excluded: $key');
  }
  for (final key in {...covered, ...excluded}) {
    if (!listed.contains(key)) problems.add('not in java-overloads.tsv: $key');
  }
  return problems;
}

void main() {
  final corpus = parseCorpus(readTsv('$_resources/render-corpus.tsv'));
  final exclusions = parseExclusions(readTsv('$_resources/exclusions.tsv'));
  final overloads = [
    for (final cols in readTsv('$_resources/java-overloads.tsv'))
      cols.join('\t'),
  ];

  group('render corpus', () {
    for (final row in corpus) {
      test(row.caseId, () {
        final call = corpusCases[row.caseId];
        expect(call, isNotNull, reason: 'no Dart call for ${row.caseId}');
        expect(call!(_g()).gremlinLang.getGremlin(), row.dart);
      });
    }

    test('case ids are unique and each has a corpus row', () {
      final ids = [for (final row in corpus) row.caseId];
      expect(ids.toSet(), hasLength(ids.length));
      expect(corpusCases.keys.toSet(), ids.toSet());
    });
  });

  group('exclusions', () {
    test('every Java overload has exactly one corpus row or exclusion', () {
      expect(overloads, isNotEmpty);
      expect(coverageProblems(overloads, corpus, exclusions), isEmpty);
    });

    test('every exclusion has evidence or an accepted owner', () {
      expect([
        for (final row in exclusions)
          if (exclusionProblem(row) case final problem?) '${row.key}: $problem',
      ], isEmpty);
    });

    test('the checks reject a missing, doubled or wrongly owned row', () {
      final corpusRow = CorpusRow('__', 'out(String...)', 'c', "__.out('a')");
      ExclusionRow excluded(String owner) =>
          ExclusionRow('__', 'in(String...)', 'temporary', owner);
      const listed = ['__\tin(String...)', '__\tout(String...)'];
      expect(coverageProblems(listed, [corpusRow], [excluded('A0f')]), isEmpty);
      expect(coverageProblems(listed, [corpusRow], []), [
        'neither corpus nor excluded: __\tin(String...)',
      ]);
      expect(
        coverageProblems(
          listed,
          [corpusRow],
          [
            excluded('A0f'),
            ExclusionRow('__', 'out(String...)', 'temporary', 'A0f'),
          ],
        ),
        ['both corpus and excluded: __\tout(String...)'],
      );
      expect(exclusionProblem(excluded('TINKERPOP-1234')), isNull);
      expect(exclusionProblem(excluded('A9')), 'unknown owner A9');
      expect(
        exclusionProblem(ExclusionRow('__', 'x()', 'permanent', ' ')),
        'no evidence',
      );
    });
  });

  test(
    'each excluded overload shape in the fixture is an analyzer error',
    () async {
      const fixture = 'test/fixtures/excluded_overloads.dart';
      final lines = File(fixture).readAsLinesSync();
      final rejected = <int>[];
      final accepted = <int>[];
      final until = RegExp(r'// accepted until (\S+)$');
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].endsWith('// rejected')) rejected.add(i + 1);
        final owner = until.firstMatch(lines[i])?.group(1);
        if (owner != null) {
          expect(allowedExclusionOwners, contains(owner), reason: lines[i]);
          accepted.add(i + 1);
        }
      }
      expect(rejected, isNotEmpty);

      final result = await Process.run(Platform.resolvedExecutable, [
        'analyze',
        '--format=machine',
        fixture,
      ]);
      final output = '${result.stdout}${result.stderr}';
      final errorLines = [
        for (final line in output.split('\n'))
          if (line.startsWith('ERROR|')) int.parse(line.split('|')[4]),
      ]..sort();
      expect(errorLines, rejected, reason: output);
    },
    timeout: const Timeout(Duration(minutes: 5)),
  );
}

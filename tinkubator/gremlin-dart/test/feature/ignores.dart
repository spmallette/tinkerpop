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

/// The feature scenarios gremlin-dart does not run yet, or never runs, and
/// why. Every entry is reported as skipped by the feature suite, never as
/// passed, and test/unit/ignores_registry_test.dart checks that each one
/// carries the fields its kind requires.
library;

/// A temporary entry is removed by the work its [FeatureIgnore.owner] names;
/// an inherent entry stays, and names an official GLV that makes the same
/// exception as its [FeatureIgnore.precedent].
enum IgnoreKind { temporary, inherent }

class FeatureIgnore {
  /// The scenario name this entry ignores; null for a tag entry.
  final String? scenario;

  /// The tag (without '@') whose scenarios this entry ignores; null for a
  /// scenario entry.
  final String? tag;

  /// The failure the scenario showed when it was run.
  final String observed;

  /// Why the scenario fails, and what makes it pass.
  final String reason;

  final IgnoreKind kind;

  /// The change set whose work removes the entry; required for a temporary
  /// entry.
  final String? owner;

  /// An official GLV file:line that makes the same exception; required for an
  /// inherent entry.
  final String? precedent;

  const FeatureIgnore({
    this.scenario,
    this.tag,
    required this.observed,
    required this.reason,
    required this.kind,
    this.owner,
    this.precedent,
  });

  String get key => scenario ?? '@$tag';

  String get describe {
    final source = kind == IgnoreKind.temporary
        ? 'owner $owner'
        : 'precedent $precedent';
    return '${kind.name}, $source: $reason (observed: $observed)';
  }
}

/// Returns the registry entry that ignores a scenario, matching its name first
/// and then its tags, or null when the scenario runs.
FeatureIgnore? findIgnore(String scenarioName, Set<String> tags) {
  for (final entry in featureIgnores) {
    if (entry.scenario == scenarioName) return entry;
  }
  for (final entry in featureIgnores) {
    if (entry.tag != null && tags.contains(entry.tag)) return entry;
  }
  return null;
}

final featureIgnores = <FeatureIgnore>[
  FeatureIgnore(
    tag: 'GraphComputerOnly',
    observed:
        'ResponseError(Server error (code 500), status=500, '
        'serverMessage=VertexComputing steps must be executed with a '
        'GraphComputer: [...]) in 31 scenarios; the other 2 have no generated '
        'traversal',
    reason:
        'the scenarios need g.withComputer(), as gremlin-dotnet routes '
        'them (CommonSteps.cs:168-171); GraphTraversalSource has no '
        'withComputer() yet',
    kind: IgnoreKind.temporary,
    owner: 'A3',
  ),
  FeatureIgnore(
    scenario: 'g_injectXaX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type GChar',
    reason: _charReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXescaped_quoteX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type GChar',
    reason: _charReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXunicodeX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type GChar',
    reason: _charReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_valuesXinitialX_isXtypeOfXGType_CHARXX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type GChar',
    reason: _charReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXaX_isXeqXaXX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type GChar',
    reason: _charReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXDurationX9000_0XX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXDurationX0_0XX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXDurationX0_500000000XX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXDurationX30_0XX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXDurationX30_0_falseXX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXDurationX1_500000000_falseXX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_valuesXlengthX_isXtypeOfXGType_DURATIONXX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXDurationX9000_0XX_isXgtXDurationX3600_0XXX',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_injectXBinaryXAQIDXX_isXeqXBinaryXAQIDXXX',
    observed: 'Expected: <1> Actual: <0> result: []',
    reason:
        'GremlinLang renders a Uint8List inside a predicate as a list, '
        'g.inject(Binary("AQID")).is(eq([1,2,3])), because P treats any List '
        'value as a collection; the inject() argument renders as Binary("AQID") '
        'and the runner and value parser are not involved',
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_recordPaymentFromAnaToFreshMart',
    observed:
        'Expected: <1> Actual: <0> in FeatureSteps._assertGraphCount for '
        'g.V().has("account","holder","Ana Ruiz").outE("payment")'
        '.has("amount",P.typeOf(GType.BIGDECIMAL)).has("amount",23.45m)...',
    reason: _bigDecimalReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_totalPaidToGroceryMerchants',
    observed:
        'Expected: a non-negative value Actual: <-1>: expected 20.05 in '
        '[20.049999999999997]',
    reason: _bigDecimalReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_netTransferFlowPerAccount',
    observed:
        'Expected: a non-negative value Actual: <-1>: expected '
        '{holder: Ana Ruiz, net: -99.7} in [{holder: Ana Ruiz, net: '
        '-99.69999999999999}, {holder: Ben Okafor, net: 69.8}, '
        '{holder: Chen Wei, net: 29.9}]',
    reason: _bigDecimalReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_devicesUpMoreThan30Days',
    observed: 'Invalid argument(s): GremlinLang cannot represent type Duration',
    reason: _durationReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  FeatureIgnore(
    scenario: 'g_employeesWithGradeA',
    observed: 'Invalid argument(s): GremlinLang cannot represent type GChar',
    reason: _charReason,
    kind: IgnoreKind.temporary,
    owner: 'A1',
  ),
  for (final name in _multilabelOption)
    FeatureIgnore(
      scenario: name,
      observed:
          'Expected: a non-negative value Actual: <-1>: the server returns '
          'T.label as one String (e.g. expected {T.id: 1, T.label: {person}, '
          'name: marko, age: 29} in [{T.id: 1, T.label: person, name: marko, '
          'age: 29}])',
      reason: _multilabelReason,
      kind: IgnoreKind.temporary,
      owner: 'R2',
    ),
];

const _charReason =
    'GremlinLang cannot render a GChar argument; the scenario '
    'passes once char literals render';
const _durationReason =
    'GremlinLang cannot render a Duration argument; the '
    'scenario passes once duration literals render';
const _bigDecimalReason =
    'the translator writes GDouble for a BigDecimal literal such as 23.45m, '
    'so the server stores and sums doubles; the scenario passes once 1m '
    'translates to a BigDecimal value and GremlinLang renders it';
const _multilabelReason =
    "with_('multilabel') is not rendered into the gremlin text, so the "
    'server returns single labels; the scenario passes once with_ renders '
    '.with("multilabel")';

/// Scenarios that read labels through g.with_('multilabel').
const _multilabelOption = <String>[
  // map/ElementMap.feature
  'g_withXmultilabelX_VXmarkoX_elementMap',
  'g_withXmultilabelX_V_elementMap_multilabel',
  'g_withXmultilabelX_V_elementMap_zero_label_vertex',
  'g_withXmultilabelX_E_elementMap',
  // map/ValueMap.feature
  'g_withXmultilabelX_VXmarkoX_valueMap_withXtokensX',
  'g_withXmultilabelX_V_valueMap_withXtokensX_multilabel',
  'g_withXmultilabelX_V_valueMapXtrueX_zero_label_vertex',
];

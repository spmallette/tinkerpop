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
    scenario: 'g_injectXaX',
    observed:
        'FormatException: Invalid Unicode code point in GraphBinary char: '
        '0x61020000',
    reason: _charWireReason,
    kind: IgnoreKind.temporary,
    owner: 'R3',
  ),
  FeatureIgnore(
    scenario: 'g_injectXescaped_quoteX',
    observed:
        'FormatException: Invalid Unicode code point in GraphBinary char: '
        '0x22020000',
    reason: _charWireReason,
    kind: IgnoreKind.temporary,
    owner: 'R3',
  ),
  FeatureIgnore(
    scenario: 'g_injectXunicodeX',
    observed:
        'FormatException: Invalid Unicode code point in GraphBinary char: '
        '0x-3c56fe00',
    reason: _charWireReason,
    kind: IgnoreKind.temporary,
    owner: 'R3',
  ),
  FeatureIgnore(
    scenario: 'g_valuesXinitialX_isXtypeOfXGType_CHARXX',
    observed:
        'FormatException: Invalid Unicode code point in GraphBinary char: '
        '0x61fe0109',
    reason: _charWireReason,
    kind: IgnoreKind.temporary,
    owner: 'R3',
  ),
  FeatureIgnore(
    scenario: 'g_injectXaX_isXeqXaXX',
    observed:
        'FormatException: Invalid Unicode code point in GraphBinary char: '
        '0x61020000',
    reason: _charWireReason,
    kind: IgnoreKind.temporary,
    owner: 'R3',
  ),
  FeatureIgnore(
    scenario: 'g_employeesWithGradeA',
    observed:
        'FormatException: Invalid Unicode code point in GraphBinary char: '
        '0x43fe0109',
    reason: _charWireReason,
    kind: IgnoreKind.temporary,
    owner: 'R3',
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
  for (final MapEntry(key: step, value: names) in _graphComputerOnly.entries)
    for (final name in names)
      FeatureIgnore(
        scenario: name,
        observed:
            'ResponseError(Server error (code 500), status=500, '
            'serverMessage=VertexComputing steps must be executed with a '
            'GraphComputer: [${step}VertexProgramStep(...)], '
            'exception=ServerErrorException)',
        reason: _graphComputerReason,
        kind: IgnoreKind.temporary,
        owner: 'A3',
      ),
];

const _charWireReason =
    'the GraphBinary reader reads a char as a 4-byte code point, but the '
    'server writes it as 1 to 4 UTF-8 bytes; the scenario passes once char '
    'is read as UTF-8';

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

const _graphComputerReason =
    'the @GraphComputerOnly scenario needs g.withComputer(), as gremlin-dotnet '
    'routes these scenarios (CommonSteps.cs:168-171); GraphTraversalSource '
    'has no withComputer() yet';

/// The @GraphComputerOnly scenarios that fail without g.withComputer(), by the
/// vertex program step the server rejects.
const _graphComputerOnly = <String, List<String>>{
  // map/ConnectedComponent.feature
  'ConnectedComponent': [
    'g_V_connectedComponent_hasXcomponentX',
    'g_V_connectedComponent_withXEDGES_bothEXknowsXX_withXPROPERTY_NAME_clusterX_project_byXnameX_byXclusterX',
    'g_V_dedup_connectedComponent_hasXcomponentX',
    'g_V_hasLabelXsoftwareX_connectedComponent_project_byXnameX_byXcomponentX',
  ],
  // map/PageRank.feature
  'PageRank': [
    'g_V_hasLabelXpersonX_pageRank_withXpropertyName_kpageRankX_project_byXnameX_byXvaluesXpageRankX_mathX',
    'g_V_hasLabelXsoftwareX_hasXname_rippleX_pageRankX1X_withXedges_inEXcreatedX_withXtimes_1X_withXpropertyName_priorsX_inXcreatedX_unionXboth__identityX_valueMapXname_priorsX',
    'g_V_outXcreatedX_groupXmX_byXlabelX_pageRankX1X_withXpropertyName_pageRankX_withXedges_inEX_withXtimes_1X_inXcreatedX_groupXmX_byXpageRankX_capXmX',
    'g_V_outXcreatedX_pageRank_withXedges_bothEX_withXpropertyName_projectRankX_withXtimes_0X_valueMapXname_projectRankX',
    'g_V_pageRank_hasXpageRankX',
    'g_V_pageRank_order_byXpageRank_descX_byXnameX_name',
    'g_V_pageRank_order_byXpageRank_descX_name_limitX2X',
    'g_V_pageRank_withXedges_outEXknowsXX_withXpropertyName_friendRankX_project_byXnameX_byXvaluesXfriendRankX_mathX',
    'g_V_pageRank_withXpropertyName_pageRankX_asXaX_outXknowsX_pageRank_asXbX_selectXa_bX_by_byXmathX',
  ],
  // map/PeerPressure.feature
  'PeerPressure': [
    'g_V_hasXname_rippleX_inXcreatedX_peerPressure_withXedges_outEX_withyXpropertyName_clusterX_repeatXunionXidentity__bothX_timesX2X_dedup_valueMapXname_clusterX',
    'g_V_peerPressure_hasXclusterX',
    'g_V_peerPressure_withXpropertyName_clusterX_withXedges_outEXknowsXX_pageRankX1X_byXrankX_withXedges_outEXknowsX_withXtimes_2X_group_byXclusterX_byXrank_sumX_limitX100X',
  ],
  // map/ShortestPath.feature
  'ShortestPath': [
    'g_V_both_dedup_shortestPath',
    'g_V_hasXname_danielX_shortestPath_targetXhasXname_stephenXX_edgesXbothEXusesXX',
    'g_V_hasXname_markoX_shortestPath',
    'g_V_hasXname_markoX_shortestPath_maxDistanceX1X',
    'g_V_hasXname_markoX_shortestPath_targetXhasLabelXsoftwareXX',
    'g_V_hasXname_markoX_shortestPath_targetXhasXname_joshXX_distanceXweightX',
    'g_V_hasXname_vadasX_shortestPath_distanceXweightX_maxDistanceX1_3X',
    'g_V_hasXsong_name_MIGHT_AS_WELLX_shortestPath_targetXhasXsong_name_MAYBE_YOU_KNOW_HOW_I_FEELXX_edgesXoutEXfollowedByXX_distanceXweightX',
    'g_V_shortestPath',
    'g_V_shortestPath_directionXINX',
    'g_V_shortestPath_edgesIncluded',
    'g_V_shortestPath_edgesIncluded_edgesXoutEX',
    'g_V_shortestPath_edgesXoutEX',
    'g_V_shortestPath_targetXhasXname_markoXX',
    'g_V_shortestPath_targetXvaluesXnameX_isXmarkoXX',
  ],
};

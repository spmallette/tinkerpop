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
    scenario:
        'g_withStrategiesXReservedKeysVerificationStrategyXthrowException_trueXX_addVXpersonX_propertyXid_123X_propertyXname_markoX',
    observed:
        'Bad state: No generated traversal for scenario g_withStrategiesXReservedKeysVerificationStrategyXthrowException_trueXX_addVXpersonX_propertyXid_123X_propertyXname_markoX '
        '(script 0) while executing traversal under test',
    reason:
        '$_noTraversalReason. If the @WithReservedKeysVerificationStrategy '
        'scenario still fails once generated, it gets an inherent entry with '
        'the precedent '
        'gremlin-python/src/main/python/tests/feature/feature_steps.py:87-89 '
        '(TINKERPOP-3055)',
    kind: IgnoreKind.temporary,
    owner: 'T3b',
  ),
  FeatureIgnore(
    scenario:
        'g_withStrategiesXReservedKeysVerificationStrategyXthrowException_trueXX_addVXpersonX_propertyXage_29X_propertyXname_markoX',
    observed:
        'Bad state: No generated traversal for scenario g_withStrategiesXReservedKeysVerificationStrategyXthrowException_trueXX_addVXpersonX_propertyXage_29X_propertyXname_markoX '
        '(script 0) while executing traversal under test',
    reason:
        '$_noTraversalReason. If the @WithReservedKeysVerificationStrategy '
        'scenario still fails once generated, it gets an inherent entry with '
        'the precedent '
        'gremlin-python/src/main/python/tests/feature/feature_steps.py:87-89 '
        '(TINKERPOP-3055)',
    kind: IgnoreKind.temporary,
    owner: 'T3b',
  ),
  for (final name in _noGeneratedInitializer)
    FeatureIgnore(
      scenario: name,
      observed:
          'Bad state: No generated traversal for scenario $name '
          '(script 0) while executing graph initializer',
      reason: _noTraversalReason,
      kind: IgnoreKind.temporary,
      owner: 'T3b',
    ),
  for (final name in _noGeneratedTraversal)
    FeatureIgnore(
      scenario: name,
      observed:
          'Bad state: No generated traversal for scenario $name '
          '(script 0) while executing traversal under test',
      reason: _noTraversalReason,
      kind: IgnoreKind.temporary,
      owner: 'T3b',
    ),
];

const _charReason =
    'GremlinLang cannot render a GChar argument; the scenario '
    'passes once char literals render';
const _durationReason =
    'GremlinLang cannot render a Duration argument; the '
    'scenario passes once duration literals render';
const _noTraversalReason =
    'the committed test/feature/gremlin.dart predates '
    'the scenario; regenerating it adds the traversal';

/// Scenarios whose graph initializer has no generated traversal.
const _noGeneratedInitializer = <String>[
  // data/BigDecimal.feature
  'g_V_valuesXintX_asNumberXGType_BIGDECIMALX_negative_isXtypeOfXGType_BIGDECIMALXX',
  // data/BigInt.feature
  'g_V_valuesXintX_asNumberXGType_BIGINTX_negative_isXtypeOfXGType_BIGINTXX',
  // filter/Drop.feature
  'g_V_hasXperson_age_gtX30XX_propertiesXageX_drop',
  'g_V_hasXperson_name_peterX_drop',
  // filter/TypeOf.feature
  'g_V_hasLabelXpersonX_hasXage_typeOfXGType_STRINGXX_name',
  // map/AddEdge.feature
  'g_V_hasXname_markoX_unionXidentity_identityX_barrier_addEXknowsX_toXV_hasXname_vadasXX',
  'g_injectX1_1X_addEXknowsX_fromXV_hasXname_markoXX_toXV_hasXname_vadasXX',
  'g_recordPaymentFromAnaToFreshMart',
  // map/AddVertex.feature
  'g_V_both_both_addVXanimalX',
  'g_V_constantX1X_barrier_addVXanimalX',
  'g_V_hasXperson_name_aliceX_unionXidentity_identityX_barrier_propertyXlist_nickname_alX',
  // map/AsBool.feature
  'g_V_hasLabelXproductX_whereXvaluesXinStockX_asBool_isXtrueXX_name',
  // map/AsDate.feature
  'g_V_hasLabelXorderX_whereXvaluesXplacedX_asDate_isXltX2024_04_01XXX_number',
  // map/AsNumber.feature
  'g_V_hasLabelXproductX_valuesXpriceX_asNumber_sum',
  // map/DateAdd.feature
  'g_V_hasLabelXorderX_projectXnumber_dueX_byXnumberX_byXvaluesXplacedX_asDate_dateAddXday_30XX',
  // map/DateDiff.feature
  'g_V_hasLabelXorderX_asXoX_projectXnumber_millisX_byXnumberX_byXvaluesXshippedX_asDate_dateDiffXselectXoX_valuesXplacedX_asDateXX',
  // map/ElementMap.feature
  'g_E_elementMap_single_label_default',
  'g_V_elementMap_single_label_default',
  'g_V_elementMap_zero_label_vertex_single_label_default',
  'g_withXmultilabelX_V_elementMap_zero_label_vertex',
  'g_withXsinglelabelX_E_elementMap',
  'g_withXsinglelabelX_V_elementMap_zero_label_vertex',
  // map/Label.feature
  'g_E_label_deprecated_multilabel_graph',
  // map/Labels.feature
  'g_addVXa_bX_labels_count',
  'g_addV_labels',
  // map/MatchString.feature
  'g_match_airportXparallelRoute_1X_airportXroute_1X_cycle_selectXa_bX_byXnameX',
  'g_match_airportXparallelRoute_1X_airport_selectXbX_byXnameX',
  'g_match_airportXreversedRouteXrVar_2X_hub_selectXrX',
  'g_match_airportXrouteXrVar_2_3X_hub_selectXrX',
  'g_match_airportXundirectedRouteXrVar_2X_hub_selectXrX',
  // map/MergeEdge.feature
  'g_V_hasXperson_name_markoX_asXmX_V_hasXperson_name_peterX_asXpX_mergeEXlabel_knows_out_inX_optionXoutV_selectXmXX_optionXinV_selectXpXX',
  'g_injectX1_1X_mergeEXlabel_knows_out_marko_in_vadasX_optionXonMatch_matched_YX',
  'g_injectXlabel_knows_out_marko_in_vadas_label_knows_out_marko_in_vadasX_mergeE_optionXonMatch_matched_YX',
  'g_injectXlabel_knows_out_marko_in_vadas_x4X_mergeE_optionXonMatch_projectXmatchCountX_byXE_hasLabelXknowsX_coalesceXvaluesXmatchCountX_mathX_plus_1X_constantX1XXXX',
  // map/MergeVertex.feature
  'g_mergeVXlabel_ab_name_markoX_multilabel_match',
  'g_mergeVXlabel_ab_name_markoX_multilabel_nomatch',
  'g_mergeVXlabel_person_name_markoX_optionXonMatch_label_emptyX',
  'g_mergeVXlabel_person_name_markoX_optionXonMatch_label_existingX',
  'g_mergeVXlabel_person_name_markoX_optionXonMatch_label_managerX',
  'g_mergeVXlabel_person_name_markoX_optionXonMatch_label_managerX_single_label_graph',
  'g_mergeVXlabel_person_name_markoX_optionXonMatch_label_manager_directorX',
  'g_mergeVXlabel_person_name_marko_age_29X_optionXonMatch_age_nullX',
  'g_mergeVXlabel_person_name_vadasX_optionXonCreate_age_0X_optionXonMatch_age_28X',
  'g_registerDeviceBySerial',
  // map/ValueMap.feature
  'g_V_valueMapXtrueX_zero_label_vertex_single_label_default',
  'g_V_valueMap_withXtokensX_single_label_default',
  'g_withXmultilabelX_V_valueMapXtrueX_zero_label_vertex',
  'g_withXsinglelabelX_V_valueMapXtrueX_zero_label_vertex',
  // patterns/Aggregation.feature
  'g_averageTemperaturePerSite',
  'g_contactCountPerAgeBand',
  'g_employeeCountPerCity',
  'g_firmwareBuildsPerModel',
  'g_netTransferFlowPerAccount',
  'g_totalAllocationPerProject',
  'g_totalPaidToGroceryMerchants',
  'g_totalScoreOfAllContacts',
  // patterns/Comparison.feature
  'g_accountsOpenedIn2023WithoutPayments',
  'g_contactsWhoJoinedBefore2024',
  'g_devicesUpMoreThan30Days',
  'g_frozenAccountsCreditedSinceMarch2024',
  'g_managersAtAnyTimeIn2022',
  'g_offlineDevicesInstalledBefore2023',
  // patterns/Exploration.feature
  'g_reportingHierarchyAsTree',
  // patterns/Lookup.feature
  'g_activeContacts',
  'g_ageOfEachContactAsNumber',
  'g_contactExportWithPhoneAsText',
  'g_contactsWithAgeNotStoredAsNumber',
  'g_currentTitleOfEachEmployee',
  'g_employeesWhoKnowKafka',
  'g_employeesWithGradeA',
  'g_holderOfAccountNumber',
  'g_modelOfDeviceWithSerial',
  'g_sensorsReportingFaults',
  'g_transfersWithMemos',
  // patterns/Paths.feature
  'g_accountsInTransferRings',
  'g_chainOfCommandFromMei',
  'g_uplinkLatencyToGatewayFromTH200',
  // patterns/Ranking.feature
  'g_largestTransfer',
  'g_latestReadingOfEachTemperatureSensor',
  'g_mostSensorErrorsPerSite',
  // patterns/Reachability.feature
  'g_accountsReachedByMoneyFromFarah',
  'g_everyoneWhoWorksUnderLena',
  'g_gatewayOfEachDevice',
  // patterns/Recommendation.feature
  'g_kubernetesHelpForPlatformProjects',
  // sideEffect/AddLabel.feature
  'g_E_addLabelXfriendX_labels_fold',
  'g_V_addLabelXa_bX_labels_count',
  'g_V_addLabelXa_bX_single_label_graph',
  'g_V_addLabelXconstantXaX_constantXbXX_labels_count',
  'g_V_addLabelXconstantXemployeeXX_labels_count',
  'g_V_addLabelXconstantXlistXa_bXXX_labels_count',
  'g_V_addLabelXconstantXlistXa_bXX_constantXcXX_labels',
  'g_V_addLabelXemployeeX_single_label_graph',
  'g_V_addLabelXexistingX_labels_count',
  'g_V_hasLabelXpersonX_hasXname_markoX_addLabelXemployeeX_labels',
  // sideEffect/DropLabel.feature
  'g_E_dropLabelXknowsX_labels',
  'g_E_dropLabels_labels',
  'g_V_dropLabelXaX_labels',
  'g_V_dropLabelXa_bX_labels',
  'g_V_dropLabelXconstantXaXX_labels',
  'g_V_dropLabelXconstantXaX_constantXbXX_labels',
  'g_V_dropLabelXconstantXlistXa_bXXX_labels',
  'g_V_dropLabelXconstantXlistXa_bXX_constantXcXX_labels',
  'g_V_dropLabelXnonExistentX_labels',
  'g_V_dropLabelXpersonX_single_label_graph',
  'g_V_dropLabels_defaultLabel',
  'g_V_dropLabels_labels',
  'g_V_dropLabels_single_label_graph',
  // sideEffect/Property.feature
  'g_VXvid1X_propertyXVXvid1X_groupX_byXidX_byXvaluesXnameXXX',
  'g_VXvid1X_propertyXcreatorCount_VXvid1X_inXcreatedX_countX',
  'g_VXvid1X_propertyXcreator_inXcreatedX_valuesXnameXX',
  'g_VXvid1X_propertyXknownCount_outXknowsX_countX',
  'g_VXvid1X_propertyXlist_friends_outXknowsX_valuesXnameXX',
  'g_VXvid1X_propertyXset_langs_outXcreatedX_valuesXlangXX',
  'g_VXvid1X_propertyXsingle_friend_outXknowsX_valuesXnameXX',
  'g_VXvid2X_propertyXVXvid1X_projectXfriendCount_softwareCreatedXX',
  'g_VXvid2X_propertyXVXvid1X_projectXoriginalName_originalLabelX_byXnameX_byXlabelXX',
  'g_VXvid2X_propertyXalias_VXvid1X_valuesXnameXX',
  'g_addRustToInesSkills',
  'g_promoteOmarToManager',
  // strategies/PartitionStrategy.feature
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_V_bothE_weight',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_V_both_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_V_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_V_out_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_injectX0X__mergeV_optionXonCreateX',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_injectX0XmergeE',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_mergeE',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_mergeVXlabel_person_name_aliceX_optionXonMatch_name_bobX',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_mergeV_optionXonCreateX',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_a_bXX_V_bothE_dedup_weight',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_a_bXX_V_both_dedup_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_a_bXX_V_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_a_bXX_V_out_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_bXX_V_bothE_weight',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_bXX_V_both_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_bXX_V_in_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_cXX_V_bothE_weight',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_cXX_V_both_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_cXX_V_name',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_cXX_V_out_name',
];

/// Scenarios whose traversal under test has no generated traversal.
const _noGeneratedTraversal = <String>[
  // branch/Branch.feature
  'g_V_hasLabelXhabitat_reptileX_branchXidentityX_optionXhasLabelXaquaticXX_optionXhasLabelXreptileXX_optionXhasLabelXhabitatXX_multilabel',
  // branch/Choose.feature
  'g_V_chooseXlabelX_optionXperson_outXcreatedXX_optionXsoftware_inXcreatedXX_name',
  'g_V_chooseXlabelX_optionXperson_projectXpersonX_byXnameXX_optionXsoftware_projectXproductX_byXnameXX',
  'g_V_hasLabelXhabitat_reptileX_chooseXhasLabelXaquaticX_constantXwetX_constantXdryXX_multilabel',
  'g_V_hasLabelXpersonX_groupCount_byXvaluesXageX_chooseXisXltX28XX_constantXyoungX_chooseXisXltX30XX_constantXoldX_constantXvery_oldXXXX',
  'g_V_hasXname_tuxX_chooseXlabelX_optionXanimal_bird_aquatic_endangeredX_multilabel',
  // branch/Local.feature
  'g_V_asXpersonX_localXpropertiesXlocationX_order_byXstartTime_ascX_limitX2XX_value_asXlocationX_selectXperson_locationX_byXnameX_by',
  'g_V_hasXname_markoX_unionXprojectXdegreeX_byXbothE_countX_valueMap_withXtokensXX_unfold_group_byXkeysX_byXselectXvaluesX_unfoldX',
  'g_V_localXunionXidentity_bothE_countX_foldX',
  // branch/Repeat.feature
  'g_VX1X_repeatXloopsX_timesX100000X',
  'g_V_hasXperson_name_markoX_emitXhasLabelXpersonXX_repeatXoutX_path_byXnameX',
  'g_V_untilXhasXname_rippleXX_repeatXoutX_path_byXnameX',
  // branch/Union.feature
  'g_unionXV_hasXperson_name_vadasX_V_hasXsoftware_name_lopX_inXcreatedXX_name',
  // filter/All.feature
  'g_V_hasLabelXsoftwareX_whereXinXcreatedX_valuesXageX_fold_allXgtX30XXX_name',
  // filter/And.feature
  'g_V_andXhasLabelXmammalX_hasLabelXendangeredXX_name_multilabel',
  'g_V_andXoutEXknowsX_valuesXageX_isXltX30XXX_name',
  'g_V_whereXoutEXcreatedX_and_outEXknowsXX_name',
  // filter/Any.feature
  'g_V_hasLabelXpersonX_whereXoutXknowsX_valuesXageX_fold_anyXeqX32XXX_name',
  // filter/CyclicPath.feature
  'g_V_hasXperson_name_markoX_both_both_cyclicPath_path',
  // filter/Dedup.feature
  'g_V_hasLabelXhabitatX_dedup_byXlabels_order_foldX_localXlabels_order_foldX_multilabel',
  // filter/Filter.feature
  'g_V_filterXoutXknowsX_hasXname_joshXX_name',
  // filter/Has.feature
  'g_VXvid1X_asXaX_V_hasXage_gtXselectXaX_valuesXageXXX_valuesXnameX',
  'g_VXvid1X_outEXknowsX_filterXinV_hasXname_withinXunionXV_hasXname_lopX_inXcreatedX_valuesXnameX_V_hasXname_rippleX_inXcreatedX_valuesXnameXX_foldXXXX',
  'g_V_hasIdXVXvid1X_idXX',
  'g_V_hasIdXeqXVXvid1X_idXX',
  'g_V_hasLabelXconstantXpersonXX',
  'g_V_hasLabelXpersonX_valuesXageX_isXwithinXunionXVXvid1X_valuesXageX_V_hasXname_lopX_inXcreatedX_valuesXageXX_foldXX',
  'g_V_hasLabelXsoftwareX_hasXname_withoutXunionXVXvid1X_outXcreatedX_valuesXnameX_VXvid4X_outXcreatedX_valuesXnameXX_foldXX',
  'g_V_hasXage_eqXvaluesXnonexistentXXX',
  'g_V_hasXage_gtXconstantX29XXX',
  'g_V_hasXage_gteXconstantX32XXX',
  'g_V_hasXage_ltXconstantX29XXX',
  'g_V_hasXage_lteXconstantX27XXX',
  'g_V_hasXage_neqXconstantX32XXX',
  'g_V_hasXlabel_aquaticX_name_multilabel',
  'g_V_hasXlabel_constantXpersonXX',
  'g_V_hasXlabel_withinXreptile_birdXX_name_multilabel',
  'g_V_hasXlabel_withoutXanimalXX_name_multilabel',
  'g_V_hasXname_VXvid1X_outXknowsX_valuesXnameXX',
  'g_V_hasXname_constantXmarkoXX',
  'g_V_hasXname_eqXconstantXmarkoXXX',
  'g_V_hasXname_markoX_outEXknowsX_hasXweight_gteXconstantX05XXX',
  'g_V_hasXname_notXidentityXX',
  'g_V_hasXname_valuesXnonexistentXX',
  'g_V_hasXname_withinXunionXVXvid1X_outXknowsX_valuesXnameX_VXvid3X_outXcreatedX_valuesXnameXX_foldXX',
  'g_V_hasXname_withinXunionXVXvid1X_outXknowsX_valuesXnameX_constantXpeterXX_foldXX',
  'g_V_hasXname_withinXvaluesXnonexistentX_constantXmarkoXXX',
  'g_V_hasXname_withinXvaluesXnonexistentX_valuesXnonexistent2XXX',
  'g_V_hasXname_withoutXconstantXmarkoX_constantXvadasX_constantXpeterXXX',
  'g_V_hasXperson_name_constantXmarkoXX_age',
  'g_V_propertiesXageX_hasKeyXconstantXageXX',
  'g_V_propertiesXageX_hasKeyXeqXconstantXageXXX',
  'g_V_propertiesXageX_hasValueXconstantX29XX',
  'g_V_propertiesXageX_hasValueXeqXconstantX29XXX',
  'g_withSackX29X_V_hasXage_gtXsackXX_valuesXnameX',
  // filter/HasId.feature
  'g_VX1X_out_hasIdX2_listXid3_id4XX',
  // filter/HasKey.feature
  'g_V_propertiesXlocationX_properties_hasKeyXstartTimeX_value',
  // filter/HasLabel.feature
  'g_V_hasLabelXV_hasXname_markoX_labelX_name',
  'g_V_hasLabelXaquaticX_name_multilabel',
  'g_V_hasLabelXbirdX_name_multilabel',
  'g_V_hasLabelXperson_softwareX',
  'g_V_hasLabelXreptile_birdX_name_multilabel',
  // filter/HasNot.feature
  'g_V_hasLabelXpersonX_hasNotXageX_name',
  // filter/HasValue.feature
  'g_V_properties_hasValueXjavaX_key',
  // filter/Is.feature
  'g_VXvid1X_asXaX_V_valuesXageX_isXgtXselectXaX_valuesXageXXX',
  'g_VXvid1X_outXknowsX_valuesXageX_fold_allXgtXconstantX27XXX',
  'g_VXvid1X_outXknowsX_valuesXageX_fold_allXgteXconstantX27XXX',
  'g_VXvid1X_outXknowsX_valuesXageX_fold_anyXeqXconstantX32XXX',
  'g_VXvid1X_outXknowsX_valuesXageX_fold_noneXeqXconstantX32XXX',
  'g_VXvid1X_outXknowsX_valuesXageX_fold_noneXeqXconstantX35XXX',
  'g_V_hasLabelXpersonX_valuesXageX_chooseXgtXconstantX29XX_olderX',
  'g_V_hasLabelXpersonX_valuesXageX_chooseXgteXmeanAgeX_aboveX',
  'g_V_hasXname_eqXV9999_valuesXnameXXX',
  'g_V_valuesXageX_isXconstantX29XX',
  'g_V_valuesXageX_isXconstantX99999XX',
  'g_V_valuesXageX_isXgtXconstantX29XXX',
  'g_V_valuesXageX_isXltXconstantX32XXX',
  'g_V_valuesXageX_isXneqXconstantX35XXX',
  'g_V_valuesXageX_isXoutsideX28_33XX',
  'g_V_valuesXageX_isXwithinXVXvid1X_outXknowsX_valuesXageXXX',
  'g_V_valuesXageX_isXwithoutXconstantX29X_constantX32XXX',
  'g_V_valuesXnameX_isXconstantXmarkoXX',
  'g_V_whereXinXcreatedX_valuesXageX_mean_isXinsideX30_35XXX_name',
  'g_injectXlistX_noneXeqXV9999_valuesXnameXXX',
  'g_injectXmarkoX_chooseXeqXV9999_valuesXnameXX_matched_unmatchedX',
  'g_injectXmarkoX_isXV9999_valuesXnameXX',
  'g_injectXnullX_isXeqXV9999_valuesXnameXXX',
  'g_withSackX30X_V_valuesXageX_isXgtXsackXX',
  // filter/None.feature
  'g_V_hasLabelXpersonX_whereXoutEXcreatedXX_whereXoutEXcreatedX_valuesXweightX_fold_noneXltX0_3XXX_name',
  // filter/Not.feature
  'g_V_notXhasLabelXanimalXX_name_multilabel',
  // filter/Or.feature
  'g_V_orXhasLabelXbirdX_hasLabelXreptileXX_name_multilabel',
  'g_V_whereXoutEXcreatedX_or_outEXknowsXX_name',
  // filter/Where.feature
  'g_VX1X_asXaX_V_valuesXageX_whereXeqXVXvid1X_valuesXageXX_orXeqXaXXX_byX_byXageX',
  'g_VX1X_asXaX_V_valuesXageX_whereXgteXconstantX0XX_andXneqXaXXX_byX_byXageX',
  'g_VX1X_asXaX_V_valuesXageX_whereXneqXaX_andXgtXVXvid1X_valuesXageXXXX_byX_byXageX',
  'g_V_hasXperson_name_markoX_asXexcludeX_outXcreatedX_inXcreatedX_whereXneqXexcludeXX_name',
  'g_V_hasXperson_name_markoX_bothE_whereXotherV_hasXname_vadasXX',
  'g_V_valuesXageX_whereXeqXconstantX29XXX',
  'g_V_valuesXageX_whereXeqXconstantX99999XXX',
  'g_V_valuesXageX_whereXgtXconstantX29XXX',
  'g_V_valuesXageX_whereXltXconstantX32XXX',
  'g_V_valuesXageX_whereXwithinXVXvid1X_outXknowsX_valuesXageXXX',
  'g_V_valuesXnameX_whereXneqXconstantXmarkoXXX',
  'g_V_whereXgtXVXvid1X_valuesXageXXX_byXageX_valuesXnameX',
  'g_V_whereXnotXoutXcreatedXX_and_inXknowsXX_name',
  // map/AddVertex.feature
  'g_addVXa_bX_labels',
  'g_addVXa_b_cX_labels_count',
  'g_addVXconstantX_a_b_XX_labels',
  'g_addVXconstantXaX_constantXbXX_labels',
  'g_addVXconstantXaX_constantXbX_constantXcXX_labels_count',
  'g_addVXconstantXa_bX_constantXcXX_label_error',
  'g_injectX1_1X_addVXanimalX',
  'g_injectX1_1X_addVXanimalX_propertyXT_id_1X',
  'g_injectXperson_person_person_person_softwareX_localXaddVXanimalX_propertyXsource_identityX_limitX1XX',
  // map/AsString.feature
  'g_V_outEXknowsX_subgraphXsgX_capXsgX_asString',
  // map/Coalesce.feature
  'g_V_projectXname_age_langX_byXnameX_byXcoalesceXvaluesXageX_constantXn_aXXX_byXcoalesceXvaluesXlangX_constantXn_aXXX',
  // map/Combine.feature
  'g_V_hasXperson_name_markoX_outXcreatedX_valuesXnameX_order_fold_combineXjoshs_creations_order_foldX',
  // map/Difference.feature
  'g_V_hasXperson_name_joshX_outXcreatedX_valuesXnameX_fold_differenceXmarkos_creationsX',
  // map/Disjunct.feature
  'g_V_hasXperson_name_markoX_outXknowsX_valuesXnameX_fold_disjunctXlops_creatorsX',
  // map/Edge.feature
  'g_EXVXvid1X_outE_idX',
  'g_E_hasLabelXcreatedX_toVXINX_name',
  'g_VXvid1X_EXoutE_idX',
  'g_VXvid1X_outEXknowsX_hasXinV_name_vadasX_id_EXidentityX',
  'g_injectX9999X_EXidentityX',
  // map/ElementMap.feature
  'g_V_elementMap_single_label_only_graph_default',
  'g_V_hasXperson_name_markoX_outEXknowsX_whereXinV_hasXname_joshXX_elementMap',
  'g_withXmultilabelX_E_elementMap',
  'g_withXmultilabelX_VXmarkoX_elementMap',
  'g_withXmultilabelX_V_elementMap_multilabel',
  // map/FlatMap.feature
  'g_V_hasLabelXpersonX_flatMapXoutEXcreatedX_order_byXweight_descX_limitX1X_inVX_name',
  // map/Label.feature
  'g_V_label_deprecated_multilabel',
  'g_V_label_deprecated_multilabel_value_is_one_of_labels',
  'g_V_label_single_label_graph',
  // map/Labels.feature
  'g_E_labels',
  'g_E_labels_single_label_graph',
  'g_V_hasLabelXanimalX_projectXname_labelsX_byXnameX_byXlabels_order_foldX',
  'g_V_hasLabelXpersonX_labels',
  'g_V_hasLabelXpersonX_labels_single_label_graph',
  'g_V_labels_multilabel',
  'g_V_labels_single_label_graph',
  // map/MatchString.feature
  'g_inject_match_midTraversal_noMatch_emptyResult',
  'g_inject_match_midTraversal_selectXa_bX_byXnameX',
  'g_match_absentAgeProperty_selectXvX_byXnameX',
  'g_match_airportXcode_ATTX_routeXrVar_1_3X_cycle_selectXrX',
  'g_match_airportXcode_ATTX_route_airportXcode_KUKX_routeXrVar_1_3X_airport_route_triangle_selectXc_rX',
  'g_match_airportXcode_BGCX_routeXr1Var_1_3X_airportXrouteXr2Var_1_3X_cycle_selectXr1_r2X',
  'g_match_airportXcode_BGCX_route_1_3X_airportXroute_1_3X_cycle_selectXa_bX_byXcodeX',
  'g_match_airportXcode_BGCX_undirectedRoute_1_2X_airport_selectXbX_byXcodeX',
  'g_match_airportXcode_BQJX_routeXrVar_1X_airport_selectXrX',
  'g_match_airportXcode_GYGX_route_2_X_airport_selectXbX_byXcodeX',
  'g_match_airportXcode_GYGX_route_plusX_airport_selectXbX_byXcodeX',
  'g_match_airportXcode_KUKX_routeXrVar_2X_airport_selectXrX',
  'g_match_airportXcode_KUKX_route_1_2X_airport_selectXbX_byXcodeX',
  'g_match_airportXcode_KUKX_undirectedRoute_1X_airport_selectXbX_byXcodeX',
  'g_match_airportXcode_NUPX_reversedRoute_1_2X_airport_selectXbX_byXcodeX',
  'g_match_anonymousXknowsX_person_selectXbX_byXnameX',
  'g_match_anyXknowsX_any_selectXaX_byXnameX_concatXconstant_selectXbX_byXnameXX',
  'g_match_anyXrVar_1_3X_selfLoop_selectXrX',
  'g_match_cyclicPattern_personXknowsX_personXcreatedX_softwareXcreatedX_selectXa_b_sX_byXnameX',
  'g_match_messageXundirectedLinkXrVarX_selfLoop_selectXa_r_bX_byXnameX_by_byXnameX',
  'g_match_messageXundirectedLinkXrVar_1_2X_selfLoop_selectXa_b_rX_byXnameX_byXnameX_by',
  'g_match_multiPattern_bridgeVariable_selectXa_b_sX_byXnameX',
  'g_match_multiPattern_sharedVariable_whereXa_neqXbXX_selectXa_b_sX_byXnameX',
  'g_match_noMatchPattern_emptyResult',
  'g_match_personXage_29iX_selectXpX_byXnameX',
  'g_match_personXage_paramX_knowsPerson_selectXp_fX_byXnameX_integer',
  'g_match_personXanyEdgeX_software_selectXa_bX_byXnameX',
  'g_match_personXknowsX_anyXcreatedX_software_selectXa_sX_byXnameX',
  'g_match_personXknowsX_personXcreatedX_software_selectXa_b_sX_byXnameX',
  'g_match_personXknowsX_person_selectXa_bX_byXnameX',
  'g_match_personXknowsXeVar_weight_1X_person_selectXa_e_bX',
  'g_match_personXknowsXeX_person_selectXeX',
  'g_match_personXknowsXrVar_1_2X_personXcreatedXrVarX_software_selectXrX',
  'g_match_personXknowsXweight_1X_person_selectXa_bX_byXnameX',
  'g_match_personXknows_0_2X_person_selectXa_bX_byXnameX',
  'g_match_personXknows_1_2147483647X_person_selectXa_bX_byXnameX',
  'g_match_personXknows_1_2X_person_selectXa_bX_byXnameX',
  'g_match_personXknows_noMin_2X_person_selectXa_bX_byXnameX',
  'g_match_personXknows_starX_person_selectXa_bX_byXnameX',
  'g_match_personXname_markoX_knowsPerson_selectXp_fX_byXnameX',
  'g_match_personXname_marko_age_29iX_selectXpX_byXnameX',
  'g_match_personXname_paramX_knowsPerson_selectXp_fX_byXnameX',
  'g_match_personXundirectedKnowsX_person_selectXa_bX_byXnameX',
  'g_match_person_selectXpX_byXnameX',
  'g_match_softwareXreversedCreatedX_person_selectXp_sX_byXnameX',
  'g_match_terminalBindingMap',
  // map/Merge.feature
  'g_V_hasXperson_name_markoX_outXknowsX_valuesXnameX_fold_mergeXlops_creatorsX',
  // map/MergeEdge.feature
  'g_mergeEXxx1X_optionXinV_selectXvXX_optionXinV_selectXvXX_repeated',
  'g_mergeEXxx1X_optionXonCreate_xx2X_optionXonCreate_xx2X_repeated',
  'g_mergeEXxx1X_optionXonMatch_xx2X_optionXonMatch_xx2X_repeated',
  'g_mergeEXxx1X_optionXoutV_selectXvXX_optionXoutV_selectXvXX_repeated',
  // map/MergeVertex.feature
  'g_injectX1_1X_mergeVXlabel_person_name_aliceX_optionXonMatch_matched_YX',
  'g_injectXlabel_person_name_alice_label_person_name_aliceX_mergeV_optionXonMatch_matched_YX',
  'g_injectXlabel_person_name_alice_x4X_mergeV_optionXonMatch_projectXmatchCountX_byXV_hasXname_aliceX_coalesceXvaluesXmatchCountX_mathX_plus_1X_constantX1XXXX',
  'g_mergeVXlabel_ab_name_markoX_multilabel_create',
  'g_mergeVXlabel_ab_name_markoX_single_label_graph',
  'g_mergeVXlabel_abc_name_testX_multilabel_create',
  'g_mergeVXlabel_person_name_markoX_optionXonCreate_label_abX_single_label_graph',
  'g_mergeVXname_markoX_optionXonCreate_label_ab_name_markoX',
  'g_mergeVXxx1X_optionXonCreate_xx2X_optionXonCreate_xx2X_repeated',
  'g_mergeVXxx1X_optionXonMatch_xx2X_optionXonMatch_xx2X_repeated',
  // map/Min.feature
  'g_V_groupCount_byXlabelX_selectXvaluesX_minXlocalX',
  // map/Order.feature
  'g_V_hasLabelXhabitatX_order_byXlabels_order_foldX_name_multilabel',
  // map/Product.feature
  'g_V_hasXperson_name_markoX_outXknowsX_valuesXnameX_order_fold_productXjoshs_creations_order_foldX_unfold',
  // map/Replace.feature
  'g_V_hasLabelXairportX_hasXcity_startingWithXSaint_XX_valuesXcityX_replaceXSaint__St_X_dedup',
  // map/Reverse.feature
  'g_V_hasLabelXpersonX_valuesXnameX_reverse',
  // map/Split.feature
  'g_V_hasXcode_AUSX_valuesXdescX_splitXspaceX',
  // map/ValueMap.feature
  'g_V_hasXsoftware_name_rippleX_inE_hasXweight_gteX0_5XX_outV_valueMap_byXunfoldX',
  'g_V_valueMap_withXtokensX_single_label_only_graph_default',
  'g_withXmultilabelX_VXmarkoX_valueMap_withXtokensX',
  'g_withXmultilabelX_V_valueMap_withXtokensX_multilabel',
  // map/Vertex.feature
  'g_VX2X_bothE',
  'g_VXVXvid1X_idX_name',
  'g_VXvid1X_VXoutXknowsX_idX_name',
  'g_VXvid1X_id_VXidentityX_name',
  'g_VXvid1X_id_asXbookmarkX_V_hasXname_joshX_VXselectXbookmarkXX_name',
  'g_VXvid1_vid2X_id_VXidentityX_name',
  'g_injectX9999X_VXidentityX',
  // patterns/Aggregation.feature
  'g_airportAndRouteCounts',
  'g_airportCountPerContinent',
  'g_airportCountsByElevationCategory',
  'g_airportCountsByRunwayBucket',
  'g_airportsWith95To100Routes',
  'g_airportsWithMoreThan400Routes',
  'g_airportsWithThreeRunways',
  'g_averageRoutesPerAirport',
  'g_citiesWithMoreThanThreeAirports',
  'g_routeCountFromDFW',
  'g_routeDistanceFromLondonMunichParisAndAmongThem',
  'g_routesToUSPerEuropeanAirport',
  'g_runwayRatioNewMexicoToArizona',
  'g_standardDeviationOfRunwayCounts',
  'g_totalLengthOfCityNamesAUSFliesTo',
  'g_totalLongestRunwayLengthAndRunwayCount',
  'g_totalRoutesInAndOutOfAUS',
  'g_totalRunwaysOneFlightFromAUS',
  // patterns/Comparison.feature
  'g_AUSDestinationsWithSameRunwayCountAsAUS',
  'g_DFWRoutesLongerThanIADsLongest',
  'g_airportsInCitiesStartingLikeIADs',
  'g_airportsInSameRegionAsNCE',
  'g_oneWayRoutesFromJFK',
  'g_routesWithoutReturnFlight',
  // patterns/Exploration.feature
  'g_codesLinkedToAUSByLabel',
  'g_edgeCountsByLabel',
  'g_edgeLabelPathCounts',
  'g_labelOfLBB',
  'g_propertyCountOfDFW',
  'g_propertyKeysOnRoutesFromDFW',
  'g_routeCount',
  'g_vertexCount',
  'g_verticesWithNoOutgoingEdges',
  // patterns/Lookup.feature
  'g_AUSDestinationsWithMoreThanSixOrExactlyFourRunways',
  'g_airportsNearThePrimeMeridian',
  'g_airportsSouthOf50SOrNorthOf77N',
  'g_citiesStartingWithDal',
  'g_citiesWithoutVowelsButWithYOrH',
  'g_codeAndRegionOfAirportsInTXLAAZOK',
  'g_codeAndRunwaysOfAirportsWithSixOrMore',
  'g_distanceOfRouteFromDFWToMIA',
  'g_longestRunwayAtDFWInFeetAndMeters',
  'g_routesLongerThan8000MilesEachPairOnce',
  'g_virginiaAirportsAsDelimitedRows',
  'g_whichCityEachOfIADMIALAXIsIn',
  // patterns/Miscellaneous.feature
  'g_V_coworker',
  'g_V_coworker_with_midV',
  'g_V_openTriads',
  // patterns/Paths.feature
  'g_V_pathsFromMarkoToJavaWithMeanWeight',
  'g_V_playlist_paths',
  'g_V_shortestpath',
  'g_cyclesInEitherDirection',
  'g_fewestFlightsFromAUSToYPOAvoidingYYZ',
  'g_oneStopAUSToSYDAvoidingDFWAndLAX',
  'g_oneStopJourneysFromLondonViaChosenCities',
  'g_oneStopRoutesAUSToLHRWithDistances',
  'g_oneStopRoutesFromAUSToSYD',
  'g_routesAmongLondonMunichParisAirports',
  'g_routesFromAUSToLASViaTexasHubs',
  'g_stopsBetweenBNEAndAUS',
  'g_weightedShortestPathsBetweenAllPairs',
  // patterns/Ranking.feature
  'g_AUSDestinationsWithMostRunways',
  'g_busiestSingleRunwayAirportsAndLGW',
  'g_longestRoutesIncludingTies',
  'g_mostOutgoingRoutesFromAnyAirport',
  'g_tenAirportsWithMostIncomingRoutes',
  // patterns/Reachability.feature
  'g_airportsOnlyReachableFromAUSWithOneStop',
  'g_airportsTwoFlightsFromLondonEngland',
  'g_cityOfSYDIfAUSFliesThereElseAustin',
  'g_countriesReachableFromIrelandExcludingDomestic',
  'g_directAndTwoFlightJourneysFromAUS',
  'g_flightsIntoAUSFromUKAndOutToMexico',
  'g_nonStopCitiesFromHawaii',
  'g_southAmericanAirportsWithDirectFlightsToMIA',
  'g_virginiaAirportsReachableFromVirginia',
  // patterns/Recommendation.feature
  'g_V_classic_recommendation',
  'g_V_classic_recommendation_ranked',
  'g_V_songsTwoStepsAfterDarkStar',
  // sideEffect/Group.feature
  'g_V_group_byXvaluesXnameXX_byXout_fold_countXlocalX_isXgtX0XXX',
  'g_V_group_byXvaluesXnameXX_byXvaluesXageX_fold_unfoldX',
  'g_V_hasLabelXhabitatX_group_byXlabelX_byXcountX',
  'g_V_hasLabelXreptileX_group_byXlabels_order_foldX_byXname_foldX',
  'g_V_hasXname_tuxX_group_byXlabelX_byXcountX',
  // sideEffect/GroupCount.feature
  'g_V_groupCount_byXlabelX',
  'g_V_hasXname_tuxX_groupCount_byXlabelX',
  'g_V_labels_groupCount',
  // sideEffect/Inject.feature
  'g_injectXbigintBoundaryValuesX',
  'g_injectXpoint5X',
  'g_injectXpoint5dX',
  'g_injectXpoint5fX',
  // strategies/AdjacentToIncidentStrategy.feature
  'g_withStrategiesXAdjacentToIncidentStrategyX_V',
  'g_withStrategiesXAdjacentToIncidentStrategyX_V_out_count',
  'g_withStrategiesXAdjacentToIncidentStrategyX_V_whereXoutX',
  'g_withoutStrategiesXAdjacentToIncidentStrategyX_V',
  // strategies/ByModulatorOptimizationStrategy.feature
  'g_withStrategiesXByModulatorOptimizationStrategyX_V_order_byXvaluesXnameXX',
  'g_withoutStrategiesXByModulatorOptimizationStrategyX_V_order_byXvaluesXnameXX',
  // strategies/ComputerFinalizationStrategy.feature
  'g_withStrategiesXComputerFinalizationStrategyX_V',
  'g_withoutStrategiesXByModulatorOptimizationStrategyX_V',
  // strategies/ComputerVerificationStrategy.feature
  'g_withStrategiesXComputerVerificationStrategyX_V',
  'g_withoutStrategiesXComputerVerificationStrategyX_V',
  // strategies/ConnectiveStrategy.feature
  'g_withStrategiesXConnectiveStrategyStrategyX_V_hasXname_markoX_or_whereXinXknowsX_hasXname_markoXX',
  'g_withoutStrategiesXConnectiveStrategyX_V_hasXname_markoX_or_whereXinXknowsX_hasXname_markoXX',
  // strategies/CountStrategy.feature
  'g_withStrategiesXCountStrategyX_V_count_isXnotXlteX2XXX',
  'g_withStrategiesXCountStrategyX_V_filterXoutE_count_isXgtX1X_andXltXconstantX3XXXXX_name',
  'g_withStrategiesXCountStrategyX_V_mapXoutE_count_isXgtX1XXX',
  'g_withStrategiesXCountStrategyX_V_outE_count_asXaX_isXgtX1X_andXlteXselectXaXXXX',
  'g_withStrategiesXCountStrategyX_V_outE_count_isXgtX2XX',
  'g_withStrategiesXCountStrategyX_V_unionXidentity_hasXname_markoXX_count_isXwithoutX2_6_4XX',
  'g_withStrategiesXCountStrategyX_V_whereXoutE_count_isX0XX',
  'g_withStrategiesXCountStrategyX_V_whereXoutE_count_isXgtX1XX_isXltX3XXX',
  'g_withStrategiesXCountStrategyX_V_whereXoutE_count_isXltX3XX_isXgtX1XXX',
  'g_withoutStrategiesXCountStrategyX_V_whereXoutE_count_isX0XX',
  // strategies/EarlyLimitStrategy.feature
  'g_withStrategiesXEarlyLimitStrategyX_V_out_order_byXnameX_valueMap_limitX3X_selectXnameX',
  'g_withoutStrategiesXEarlyLimitStrategyX_V_out_order_byXnameX_valueMap_limitX3X_selectXnameX',
  // strategies/EdgeLabelVerificationStrategy.feature
  'g_withStrategiesXEdgeLabelVerificationStrategyXthrowException_false_logWarning_falseXX_V',
  'g_withStrategiesXEdgeLabelVerificationStrategyXthrowException_true_logWarning_falseXX_V',
  'g_withoutStrategiesXEdgeLabelVerificationStrategyX_V',
  // strategies/ElementIdStrategy.feature
  'g_withStrategiesXElementIdStrategyX_V',
  'g_withoutStrategiesXElementIdStrategyX_V',
  // strategies/FilterRankingStrategy.feature
  'g_withStrategiesXFilterRankingStrategyX_V_out_order_dedup',
  'g_withoutStrategiesXFilterRankingStrategyX_V_out_order_dedup',
  // strategies/GraphFilterStrategy.feature
  'g_withStrategiesXGraphFilterStrategyX_V',
  'g_withoutStrategiesXGraphFilterStrategyX_V',
  // strategies/HaltedTraverserStrategy.feature
  'g_withStrategiesXHaltedTraverserStrategyXDetachedFactoryXX_V',
  'g_withStrategiesXHaltedTraverserStrategyXReferenceFactoryXX_V',
  'g_withoutStrategiesXHaltedTraverserStrategyX_V',
  // strategies/IdentityRemovalStrategy.feature
  'g_withStrategiesXIdentityRemovalStrategyX_V_identity_out',
  'g_withoutStrategiesXIdentityRemovalStrategyX_V_identity_out',
  // strategies/IncidentToAdjacentStrategy.feature
  'g_withStrategiesXIncidentToAdjacentStrategyX_V_outE_inV',
  'g_withoutStrategiesXIncidentToAdjacentStrategyX_V_outE_inV',
  // strategies/InlineFilterStrategy.feature
  'g_withStrategiesXInlineFilterStrategyX_V_filterXhasXname_markoXX',
  'g_withoutStrategiesXInlineFilterStrategyX_V_filterXhasXname_markoXX',
  // strategies/LambdaRestrictionStrategy.feature
  'g_withStrategiesXLambdaRestrictionStrategyX_V',
  'g_withoutStrategiesXLambdaRestrictionStrategyX_V',
  // strategies/LazyBarrierStrategy.feature
  'g_withStrategiesXLazyBarrierStrategyX_V_out_bothE_count',
  'g_withoutStrategiesXLazyBarrierStrategyX_V_out_bothE_count',
  // strategies/MatchAlgorithmStrategy.feature
  'g_withStrategiesXMatchAlgorithmStrategyXmatchAlgorithm_CountMatchAlgorithmXX_V_matchXa_knows_b__a_created_cX',
  'g_withStrategiesXMatchAlgorithmStrategyXmatchAlgorithm_GreedyMatchAlgorithmXX_V_matchXa_knows_b__a_created_cX',
  'g_withoutStrategiesXMatchAlgorithmStrategyX_V_matchXa_knows_b__a_created_cX',
  // strategies/MatchPredicateStrategy.feature
  'g_withStrategiesXMatchPredicateStrategyX_V_matchXa_created_lop_b__b_0created_29_cX_whereXc_repeatXoutX_timesX2XX_selectXa_b_cX',
  'g_withoutStrategiesXMatchPredicateStrategyX_V_matchXa_created_lop_b__b_0created_29_cX_whereXc_repeatXoutX_timesX2XX_selectXa_b_cX',
  // strategies/MessagePassingReductionStrategy.feature
  'g_withStrategiesXMessagePassingReductionStrategyX_V',
  'g_withoutStrategiesXMessagePassingReductionStrategyX_V',
  // strategies/OptionsStrategy.feature
  'g_withStrategiesXOptionsStrategyX_V',
  'g_withStrategiesXOptionsStrategyXmyVar_myValueXX_V',
  'g_withoutStrategiesXOptionsStrategyX_V',
  // strategies/OrderLimitStrategy.feature
  'g_withStrategiesXOrderLimitStrategyX_V',
  'g_withoutStrategiesXOrderLimitStrategyX_V',
  // strategies/PartitionStrategy.feature
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_addVXpersonX_propertyXname_aliceX_addXselfX',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_injectX0X_mergeV',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_injectXzeroX_addVXpersonX_propertyXname_aliceX_addXselfX',
  'g_withStrategiesXPartitionStrategyXwrite_a_read_aXX_mergeV',
  // strategies/PathProcessorStrategy.feature
  'g_withStrategiesXPathProcessorStrategyX_V_asXaX_selectXaX_byXvaluesXnameXX',
  'g_withoutStrategiesXPathProcessorStrategyX_V_asXaX_selectXaX_byXvaluesXnameXX',
  // strategies/PathRetractionStrategy.feature
  'g_withStrategiesXPathRetractionStrategyX_V',
  'g_withoutStrategiesXPathRetractionStrategyX_V',
  // strategies/ProductiveByStrategy.feature
  'g_withStrategiesXProductiveByStrategyX_V_group_byXageX_byXnameX',
  'g_withoutStrategiesXProductiveByStrategyX_V_group_byXageX_byXnameX',
  // strategies/ProfileStrategy.feature
  'g_withStrategiesXProfileStrategyX_V',
  'g_withoutStrategiesXProfileStrategyX_V',
  // strategies/ReadOnlyStrategy.feature
  'g_withStrategiesXReadOnlyStrategyX_E_propertyXweight_0X',
  'g_withStrategiesXReadOnlyStrategyX_V',
  'g_withStrategiesXReadOnlyStrategyX_V_addVXpersonX_fromXVX1XX',
  'g_withStrategiesXReadOnlyStrategyX_V_outXknowsX_name',
  'g_withStrategiesXReadOnlyStrategyX_V_propertyXname_joshX',
  'g_withStrategiesXReadOnlyStrategyX_addVXpersonX',
  'g_withStrategiesXReadOnlyStrategyX_addVXpersonX_fromXVX1XX_toXVX2XX',
  // strategies/ReferenceElementStrategy.feature
  'g_withStrategiesXReferenceElementStrategyX_V',
  'g_withoutStrategiesXReferenceElementStrategyX_V',
  // strategies/RepeatUnrollStrategy.feature
  'g_withStrategiesXRepeatUnrollStrategyX_V_order_byXnameX_repeatXboth_order_byXnameX_aggregateXxXX_timesX2X_limitX10X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXbothE_otherV_hasXage_ltX30XXX_timesX2X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXboth_hasXage_ltX30XXX_timesX2X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXboth_limitX1XX_timesX2X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXboth_sampleX1XX_timesX2X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXinX_timesX2X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXin_hasXage_gtX20XXX_timesX2X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXoutX_timesX2X',
  'g_withStrategiesXRepeatUnrollStrategyX_V_repeatXout_hasXname_notStartingWithXzXXX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_order_byXnameX_repeatXboth_order_byXnameX_aggregateXxXX_timesX2X_limitX10X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXbothE_otherV_hasXage_ltX30XXX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXboth_hasXage_ltX30XXX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXboth_limitX1XX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXboth_sampleX1XX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXinX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXin_hasXage_gtX20XXX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXoutX_timesX2X',
  'g_withoutStrategiesXRepeatUnrollStrategyX_V_repeatXout_hasXname_notStartingWithXzXXX_timesX2X',
  // strategies/ReservedKeysVerificationStrategy.feature
  'g_withoutStrategiesXReservedKeysVerificationStrategyX_addVXpersonX_propertyXid_123X_propertyXname_markoX',
  // strategies/SeedStrategy.feature
  'g_withoutStrategiesXSeedStrategyX_V',
  // strategies/StandardVerificationStrategy.feature
  'g_EXaddVXxX_idX_rejected',
  'g_VXaddVXxX_idX_rejected',
  'g_V_EXaddVXxX_idX_rejected',
  'g_V_VXaddVXxX_idX_rejected',
  'g_V_VXoutXknowsX_idX_valuesXnameX_passes_verification',
  'g_V_hasXage_gtXVXvid1X_valuesXageXXX_passes_verification',
  'g_V_hasXage_gtXaddVXxX_valuesXageXXX_rejected',
  'g_V_hasXname_VXvid1X_valuesXnameXX_passes_verification',
  'g_V_hasXname_V_drop_constantXxXX_rejected',
  'g_V_hasXname_V_mapXaddVXxXX_valuesXnameXX_rejected',
  'g_V_hasXname_addVXxX_valuesXnameXX_rejected',
  'g_V_hasXname_eqXaddVXxX_valuesXnameXXX_rejected',
  'g_V_hasXname_withinXaddVXxX_valuesXnameXXX_rejected',
  'g_V_propertyXV_mapXdropX_projectXxX_byXnameXX_rejected',
  'g_V_propertyXaddVXtempX_projectXkX_byXnameXX_rejected',
  'g_V_valuesXageX_isXaddVXxX_valuesXageXX_rejected',
  'g_V_valuesXageX_isXgtXaddVXxX_valuesXageXXX_rejected',
  'g_withStrategiesXStandardVerificationStrategyX_V',
  'g_withoutStrategiesXStandardVerificationStrategyX_V',
  // strategies/SubgraphStrategy.feature
  'g_withStrategiesXSubgraphStrategyXcheckAdjacentVertices_subgraphDXX_E',
  'g_withStrategiesXSubgraphStrategyXcheckAdjacentVertices_subgraphDXX_EX9X_bothV',
  'g_withStrategiesXSubgraphStrategyXedges_hasLabelXusesX_hasXskill_5XXX_V_outE_valueMap_selectXvaluesX_unfold',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_E',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_EX11X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_EX12X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_V',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_VX4X_both',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_VX4X_bothE',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_VX4X_in',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_VX4X_inE',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_VX4X_localXbothE_limitX1XX',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_VX4X_out',
  'g_withStrategiesXSubgraphStrategyXsubgraphAXX_VX4X_outE',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_E',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_V',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX1X_out',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX1X_outE',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX1X_outXcreatedX',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX4X_both',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX4X_bothE',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX4X_out',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX4X_outE',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX4X_outV_outE',
  'g_withStrategiesXSubgraphStrategyXsubgraphBXX_VX4X_outXcreatedX',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_E',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_EX11X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_EX12X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_EX9X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_V',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_VX4X_both',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_VX4X_bothE',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_VX4X_in',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_VX4X_inE',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_VX4X_localXbothE_limitX1XX',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_VX4X_out',
  'g_withStrategiesXSubgraphStrategyXsubgraphCXX_VX4X_outE',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_E',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_EX11X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_EX12X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_EX9X_bothV',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_V',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_VX4X_both',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_VX4X_bothE',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_VX4X_in',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_VX4X_inE',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_VX4X_localXbothE_limitX1XX',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_VX4X_out',
  'g_withStrategiesXSubgraphStrategyXsubgraphDXX_VX4X_outE',
  'g_withStrategiesXSubgraphStrategyXuseMapStepsInFilterX_E',
  'g_withStrategiesXSubgraphStrategyXvertexProperties_hasXstartTime_gtX2005XXXX_V_asXaX_propertiesXlocationX_asXbX_selectXaX_outE_properties_selectXbX_value_dedup',
  'g_withStrategiesXSubgraphStrategyXvertexProperties_hasXstartTime_gtX2005XXXX_V_asXaX_valuesXlocationX_asXbX_selectXaX_outE_properties_selectXbX_dedup',
  'g_withStrategiesXSubgraphStrategyXvertexProperties_hasXstartTime_gtX2005XXXX_V_propertiesXlocationX_value',
  'g_withStrategiesXSubgraphStrategyXvertexProperties_hasXstartTime_gtX2005XXXX_V_valuesXlocationX',
  'g_withStrategiesXSubgraphStrategyXvertices_hasXname_neqXstephenXX_vertexProperties_hasXstartTime_gtX2005XXXX_V_propertiesXlocationX_value',
  'g_withStrategiesXSubgraphStrategyXvertices_hasXname_neqXstephenXX_vertexProperties_hasXstartTime_gtX2005XXXX_V_valuesXlocationX',
  'g_withStrategiesXSubgraphStrategyXvertices_hasXname_withinXripple_josh_markoXXX_V_asXaX_out_in_asXbX_dedupXa_bX_name',
  'g_withStrategiesXSubgraphStrategyXvertices_inXknowsX_hasXname_markoXXX_V_name',
  'g_withStrategiesXSubgraphStrategyXvertices_inXknowsX_whereXoutXcreatedX_hasXname_lopXXXX_V_name',
  'g_withStrategiesXSubgraphStrategyXvertices_in_hasXname_markoXXX_V_name',
  'g_withStrategiesXSubgraphStrategyXvertices_in_hasXname_markoX_outXcreatedX_hasXname_lopXXXX_V_name',
  'g_withStrategiesXSubgraphStrategyXvertices_orXboth_hasXname_markoX_hasXname_markoXXXX_V_name',
  // strategies/VertexProgramRestrictionStrategy.feature
  'g_withStrategiesXVertexProgramRestrictionStrategyX_withoutStrategiesXVertexProgramStrategyX_V',
  'g_withStrategiesXVertexProgramRestrictionStrategy_VertexProgramStrategyX_V',
  // strategies/VertexProgramStrategy.feature
  'g_withoutStrategiesXVertexProgramStrategyX_V',
];

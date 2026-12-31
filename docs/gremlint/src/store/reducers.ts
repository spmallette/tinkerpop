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

import { format, lint } from 'gremlint';
import type { FlavorName, GremlintDiagnostic } from 'gremlint';
import {
  CHECK_MODULE_FAILED,
  CHECK_MODULE_READY,
  CHECK_QUERY,
  FORMAT_QUERY,
  SET_FLAVOR,
  SET_INDENTATION,
  SET_MAX_LINE_LENGTH,
  SET_QUERY_INPUT,
  SET_SHOULD_PLACE_DOTS_AFTER_LINE_BREAKS,
  TOGGLE_SHOULD_SHOW_ADVANCED_OPTIONS,
} from './actions';
import { getCheckModule } from './checkModule';
import { State } from './types';

// The largest indentation gremlint accepts.
const MAX_INDENTATION = 1000;

const SOURCE_ORDER: Readonly<Record<GremlintDiagnostic['source'], number>> = {
  reader: 0,
  check: 1,
  lint: 2,
  format: 3,
};

// The order gremlint sorts its diagnostics in: span start, then source, then code.
const compareDiagnostics = (a: GremlintDiagnostic, b: GremlintDiagnostic): number =>
  a.span.start - b.span.start ||
  SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] ||
  (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);

const sortDiagnostics = (diagnostics: readonly GremlintDiagnostic[]): GremlintDiagnostic[] =>
  [...diagnostics].sort(compareDiagnostics);

const isEmptyQuery = (queryInput: string): boolean => queryInput.trim() === '';

const formatOptionsOf = (state: State) => ({
  indentation: state.indentation,
  maxLineLength: state.maxLineLength,
  shouldPlaceDotsAfterLineBreaks: state.shouldPlaceDotsAfterLineBreaks,
});

const handleSetQueryInput = (state: State, queryInput: string) => ({
  ...state,
  queryInput,
});

const handleSetFlavor = (state: State, flavor: FlavorName) => ({
  ...state,
  flavor,
});

const handleFormatQuery = (state: State): State => {
  const cleared = {
    ...state,
    queryOutput: '',
    status: 'not-run' as const,
    diagnostics: [],
    lintDiagnostics: [],
    formatError: null,
    revision: state.revision + 1,
  };
  if (isEmptyQuery(state.queryInput)) return cleared;
  try {
    const formatResult = format(state.queryInput, state.flavor, formatOptionsOf(state));
    const lintDiagnostics = lint(state.queryInput, state.flavor).diagnostics.filter(({ source }) => source === 'lint');
    return {
      ...cleared,
      queryOutput: formatResult.formatted ?? '',
      lintDiagnostics,
      diagnostics: sortDiagnostics([...formatResult.diagnostics, ...lintDiagnostics]),
    };
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) {
      return { ...cleared, formatError: error.message };
    }
    throw error;
  }
};

const handleCheckModuleReady = (state: State): State => ({
  ...state,
  checkModule: 'ready',
});

const handleCheckModuleFailed = (state: State): State => ({
  ...state,
  checkModule: 'failed',
});

const handleCheckQuery = (state: State, revision: number): State => {
  // A check for an older revision would show the result for text that is no longer there.
  if (revision !== state.revision || isEmptyQuery(state.queryInput)) return state;
  const checkModule = getCheckModule();
  if (checkModule === null) return state;
  try {
    const checkResult = checkModule.format(state.queryInput, state.flavor, formatOptionsOf(state));
    return {
      ...state,
      queryOutput: checkResult.formatted ?? '',
      status: checkResult.status,
      diagnostics: sortDiagnostics([...checkResult.diagnostics, ...state.lintDiagnostics]),
    };
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) {
      return {
        ...state,
        queryOutput: '',
        status: 'not-run',
        diagnostics: [],
        lintDiagnostics: [],
        formatError: error.message,
      };
    }
    throw error;
  }
};

const handleToggleShouldShowAdvancedOptions = (state: State) => ({
  ...state,
  shouldShowAdvancedOptions: !state.shouldShowAdvancedOptions,
});

const handleSetIndentation = (state: State, unparsedIndentation: string) => {
  const indentation = parseInt(unparsedIndentation);
  if (isNaN(indentation)) return { ...state };
  if (indentation < 0) return { ...state, indentation: 0 };
  const maxIndentation = Math.min(state.maxLineLength, MAX_INDENTATION);
  if (indentation > maxIndentation) {
    return { ...state, indentation: maxIndentation };
  }
  return { ...state, indentation };
};

const handleSetMaxLineLength = (state: State, unparsedMaxLineLength: string) => {
  const maxLineLength = parseInt(unparsedMaxLineLength);
  if (isNaN(maxLineLength)) return { ...state };
  const { indentation } = state;
  if (maxLineLength < indentation) {
    return { ...state, maxLineLength: indentation };
  }
  return { ...state, maxLineLength };
};

const handleSetShouldPlaceDotsAfterLineBreaks = (state: State, shouldPlaceDotsAfterLineBreaks: boolean) => ({
  ...state,
  shouldPlaceDotsAfterLineBreaks,
});

const reducers = {
  [SET_QUERY_INPUT]: handleSetQueryInput,
  [SET_FLAVOR]: handleSetFlavor,
  [FORMAT_QUERY]: handleFormatQuery,
  [CHECK_MODULE_READY]: handleCheckModuleReady,
  [CHECK_MODULE_FAILED]: handleCheckModuleFailed,
  [CHECK_QUERY]: handleCheckQuery,
  [TOGGLE_SHOULD_SHOW_ADVANCED_OPTIONS]: handleToggleShouldShowAdvancedOptions,
  [SET_INDENTATION]: handleSetIndentation,
  [SET_MAX_LINE_LENGTH]: handleSetMaxLineLength,
  [SET_SHOULD_PLACE_DOTS_AFTER_LINE_BREAKS]: handleSetShouldPlaceDotsAfterLineBreaks,
};

export default reducers;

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

// These tests share one store, as the app does, and run in order: the check module starts loading,
// then loads, and is finally replaced by a failed load.

import React from 'react';
import { render, screen } from '@testing-library/react';
import { dispatch } from '../libs/reduced-state';
import Diagnostics from '../components/Diagnostics';
import store from '.';
import reducers from './reducers';
import { CHECK_QUERY, SET_QUERY_INPUT } from './actions';
import { CHECK_DELAY_MS } from './routines';
import { loadCheckModule } from './checkModule';
import { State } from './types';

type CheckModule = typeof import('gremlint/check');

let state: State = store.state;
store.addChangeListener((nextState) => {
  state = nextState;
});

const checkFormat = vi.fn<CheckModule['format']>();

beforeEach(() => {
  vi.useFakeTimers();
  checkFormat.mockClear();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

test('an input change while the check module loads gets one check, for the newest input', async () => {
  let releaseImport!: () => void;
  const importReleased = new Promise<void>((resolve) => {
    releaseImport = resolve;
  });
  vi.doMock('gremlint/check', async (importOriginal) => {
    await importReleased;
    const checkModule = await importOriginal<CheckModule>();
    checkFormat.mockImplementation(checkModule.format);
    return { ...checkModule, format: checkFormat };
  });

  const loading = loadCheckModule();
  dispatch(SET_QUERY_INPUT, "g.V().out('created')");
  dispatch(SET_QUERY_INPUT, "g.V().out('knows')");
  vi.advanceTimersByTime(10 * CHECK_DELAY_MS);
  expect(state.checkModule).toBe('loading');
  expect(state.status).toBe('not-run');
  expect(checkFormat).not.toHaveBeenCalled();

  releaseImport();
  await loading;
  expect(state.checkModule).toBe('ready');
  vi.advanceTimersByTime(CHECK_DELAY_MS - 1);
  expect(checkFormat).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(checkFormat).toHaveBeenCalledTimes(1);
  expect(checkFormat.mock.calls[0][0]).toBe("g.V().out('knows')");
  expect(state.status).toBe('valid');
});

test('the check marks a query that follows the grammar valid and one that does not invalid', () => {
  dispatch(SET_QUERY_INPUT, "g.V().out('knows')");
  expect(state.status).toBe('not-run');
  vi.advanceTimersByTime(CHECK_DELAY_MS);
  expect(state.status).toBe('valid');

  dispatch(SET_QUERY_INPUT, 'g.V().out(1)');
  vi.advanceTimersByTime(CHECK_DELAY_MS);
  expect(state.status).toBe('invalid');
});

test('a check for an older revision leaves the state unchanged', () => {
  dispatch(SET_QUERY_INPUT, "g.V().out('knows')");
  const current = state;
  expect(reducers[CHECK_QUERY](current, current.revision - 1)).toBe(current);
  dispatch(CHECK_QUERY, current.revision - 1);
  expect(state).toBe(current);
  expect(checkFormat).not.toHaveBeenCalled();
});

test('two inputs within the delay cause one check, for the second input', () => {
  dispatch(SET_QUERY_INPUT, "g.V().out('created')");
  vi.advanceTimersByTime(CHECK_DELAY_MS - 50);
  dispatch(SET_QUERY_INPUT, "g.V().out('knows')");
  vi.advanceTimersByTime(CHECK_DELAY_MS);
  expect(checkFormat).toHaveBeenCalledTimes(1);
  expect(checkFormat.mock.calls[0][0]).toBe("g.V().out('knows')");
});

test('a failed load of the check module leaves formatting working and says so', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.doMock('gremlint/check', () => {
    throw new Error('chunk failed to load');
  });

  await loadCheckModule();
  expect(state.checkModule).toBe('failed');
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();

  dispatch(SET_QUERY_INPUT, 'g.V().out("knows").values("name")');
  expect(state.queryOutput).toBe('g.V().out("knows").values("name")');
  vi.advanceTimersByTime(CHECK_DELAY_MS);
  expect(checkFormat).not.toHaveBeenCalled();

  const { status, checkModule, formatError, diagnostics } = state;
  render(React.createElement(Diagnostics, { status, checkModule, formatError, diagnostics }));
  expect(screen.getByRole('status')).toHaveTextContent(
    'The grammar check could not be loaded. Formatting still works.',
  );
});
